import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { store, type Store } from "./shared";

export type CycleChoice = { cycleId: string; title: string; status: string; pickupDate: string | null };
export type ShoppingItem = {
  key: string; name: string; unit: string; store: Store; needed: number; estimated: number | null;
  packageQuantity: number | null; packageUnit: string | null; packages: number | null; storageClass: string | null;
  nutritionCategory: string | null; camps: string; custom: boolean; state?: string | null; purchasedQuantity?: number | null;
  actualPrice?: number | null; substitutionNote?: string | null;
  priceSource: string | null; priceVerifiedAt: string | null;
  receiptId: string | null;
};
export type DistributionLine = {
  camp: string; memberId: string; item: string; quantity: number; unit: string; store: Store;
  allocatedActualCost: number | null; receiptId: string | null;
};

const money = (value: unknown) => (value == null ? null : Number(value));
const num = (value: unknown) => Number(value ?? 0);

export async function listCycles(): Promise<CycleChoice[]> {
  const result = await getDb().execute(sql`
    SELECT cycle_id AS "cycleId", title, status, pickup_date::text AS "pickupDate"
    FROM order_cycles ORDER BY COALESCE(order_close_at, created_at) DESC LIMIT 12`);
  return result.rows as CycleChoice[];
}

export async function campParticipation(cycleId: string, memberId: string): Promise<boolean> {
  const result = await getDb().execute(sql`
    SELECT opted_in AS "optedIn" FROM cycle_camp_participation
    WHERE cycle_id=${cycleId} AND member_id=${memberId} LIMIT 1`);
  return result.rows[0]?.optedIn === true || result.rows[0]?.optedIn === 1;
}

export async function campMealPlans(cycleId: string, memberId?: string) {
  const result = await getDb().execute(sql`
    SELECT p.meal_plan_id AS id, p.member_id AS "memberId", m.full_name AS camp,
      p.meal_date::text AS "mealDate", p.meal_slot AS "mealSlot", p.menu_text AS "menuText", p.notes
    FROM camp_meal_plans p JOIN members m ON m.member_id=p.member_id
    WHERE p.cycle_id=${cycleId} ${memberId ? sql`AND p.member_id=${memberId}` : sql``}
    ORDER BY p.meal_date, p.meal_slot, m.full_name`);
  return result.rows as Array<{
    id: string; memberId: string; camp: string; mealDate: string; mealSlot: string; menuText: string; notes: string | null;
  }>;
}

export async function masterShopping(cycleId: string): Promise<ShoppingItem[]> {
  const result = await getDb().execute(sql`
    WITH catalog AS (
      SELECT lower(trim(p.name)) || '|' || lower(trim(COALESCE(p.unit,''))) AS key,
        p.name, COALESCE(p.unit,'unit') AS unit, COALESCE(p.actual_store,'other') AS store,
        SUM(o.quantity)::float8 AS needed, SUM(o.line_total::float8) AS estimated,
        p.package_quantity::float8 AS package_quantity, p.package_unit, p.storage_class, p.nutrition_category,
        group_concat(DISTINCT p.price_source) AS price_source,
        strftime('%Y-%m-%d', max(p.price_verified_at)) AS price_verified_at,
        group_concat(DISTINCT m.full_name) AS camps, false AS custom
      FROM orders o JOIN products p ON p.product_id=o.product_id JOIN members m ON m.member_id=o.member_id
      JOIN cycle_camp_participation cp ON cp.cycle_id=o.cycle_id AND cp.member_id=o.member_id AND cp.opted_in
      WHERE o.cycle_id=${cycleId}
      GROUP BY key,p.name,p.unit,p.actual_store,p.package_quantity,p.package_unit,p.storage_class,p.nutrition_category
    ), custom AS (
      SELECT 'custom:' || lower(trim(c.item_name)) || '|' || lower(trim(c.unit)) AS key,
        c.item_name AS name, c.unit, 'other' AS store, SUM(c.quantity::float8) AS needed,
        CASE WHEN min(c.max_price IS NOT NULL) = 1
          THEN SUM(c.quantity::float8 * c.max_price::float8) ELSE NULL END AS estimated,
        NULL::float8 AS package_quantity, NULL::text AS package_unit, NULL::text AS storage_class, NULL::text AS nutrition_category,
        NULL::text AS price_source, NULL::text AS price_verified_at,
        group_concat(DISTINCT m.full_name) AS camps, true AS custom
      FROM custom_order_items c JOIN members m ON m.member_id=c.member_id
      JOIN cycle_camp_participation cp ON cp.cycle_id=c.cycle_id AND cp.member_id=c.member_id AND cp.opted_in
      WHERE c.cycle_id=${cycleId} AND c.status IN ('approved','purchased','substituted','unavailable')
      GROUP BY key,c.item_name,c.unit
    ), merged AS (SELECT * FROM catalog UNION ALL SELECT * FROM custom)
    SELECT merged.*, s.status AS state, s.purchased_quantity::float8, s.actual_price::float8,
      s.receipt_id, s.substitution_note
    FROM merged LEFT JOIN shopping_item_states s ON s.cycle_id=${cycleId} AND s.store=merged.store AND s.item_key=merged.key`);
  return result.rows.map((row) => {
    const needed = num(row.needed);
    const pack = money(row.package_quantity);
    return {
      key: String(row.key), name: String(row.name), unit: String(row.unit), store: store(row.store), needed,
      estimated: money(row.estimated), packageQuantity: pack, packageUnit: row.package_unit as string | null,
      packages: pack && pack > 0 ? Math.ceil(needed / pack - 1e-9) : null,
      storageClass: row.storage_class as string | null, nutritionCategory: row.nutrition_category as string | null,
      priceSource: row.price_source as string | null, priceVerifiedAt: row.price_verified_at as string | null,
      receiptId: row.receipt_id as string | null,
      camps: String(row.camps ?? ""), custom: row.custom === true || row.custom === 1, state: row.state as string | null,
      purchasedQuantity: money(row.purchased_quantity), actualPrice: money(row.actual_price), substitutionNote: row.substitution_note as string | null,
    };
  }).sort((a, b) => a.store.localeCompare(b.store) || storageRank(a.storageClass) - storageRank(b.storageClass) || a.name.localeCompare(b.name));
}

function storageRank(value: string | null): number {
  return { shelf_stable: 0, produce: 1, refrigerated: 2, frozen: 3, hot: 4 }[value ?? ""] ?? 0;
}

export async function distributionList(cycleId: string): Promise<DistributionLine[]> {
  const result = await getDb().execute(sql`
    SELECT m.full_name AS camp, m.member_id AS "memberId", p.name AS item, o.quantity::float8 AS quantity,
      COALESCE(p.unit,'unit') AS unit, COALESCE(p.actual_store,'other') AS store,
      CASE WHEN s.actual_price IS NULL THEN NULL
        ELSE s.actual_price::float8 * o.quantity::float8 / NULLIF(SUM(o.quantity::float8) OVER (
          PARTITION BY lower(trim(p.name)), lower(trim(COALESCE(p.unit,''))), COALESCE(p.actual_store,'other')
        ), 0) END AS "allocatedActualCost",
      s.receipt_id AS "receiptId"
    FROM orders o JOIN members m ON m.member_id=o.member_id JOIN products p ON p.product_id=o.product_id
    JOIN cycle_camp_participation cp ON cp.cycle_id=o.cycle_id AND cp.member_id=o.member_id AND cp.opted_in
    LEFT JOIN shopping_item_states s ON s.cycle_id=o.cycle_id AND s.store=COALESCE(p.actual_store,'other')
      AND s.item_key=lower(trim(p.name)) || '|' || lower(trim(COALESCE(p.unit,'')))
    WHERE o.cycle_id=${cycleId}
    UNION ALL
    SELECT m.full_name, m.member_id, c.item_name, c.quantity::float8, c.unit, 'other',
      CASE WHEN s.actual_price IS NULL THEN NULL
        ELSE s.actual_price::float8 * c.quantity::float8 / NULLIF(SUM(c.quantity::float8) OVER (
          PARTITION BY lower(trim(c.item_name)), lower(trim(c.unit))
        ), 0) END,
      s.receipt_id
    FROM custom_order_items c JOIN members m ON m.member_id=c.member_id
    JOIN cycle_camp_participation cp ON cp.cycle_id=c.cycle_id AND cp.member_id=c.member_id AND cp.opted_in
    LEFT JOIN shopping_item_states s ON s.cycle_id=c.cycle_id AND s.store='other'
      AND s.item_key='custom:' || lower(trim(c.item_name)) || '|' || lower(trim(c.unit))
    WHERE c.cycle_id=${cycleId} AND c.status IN ('approved','purchased','substituted')
    ORDER BY camp, item`);
  return (result.rows as Record<string, unknown>[]).map((row) => ({
    ...row,
    quantity: num(row.quantity),
    store: store(row.store),
    allocatedActualCost: money(row.allocatedActualCost),
    receiptId: row.receiptId == null ? null : String(row.receiptId),
  }) as DistributionLine);
}

export async function customItems(cycleId: string, memberId?: string) {
  const result = await getDb().execute(sql`
    SELECT c.custom_item_id AS id, c.member_id AS "memberId", m.full_name AS camp, c.item_name AS name,
      c.quantity::float8 AS quantity, c.unit, c.notes, c.max_price::float8 AS "maxPrice", c.status, c.review_notes AS "reviewNotes"
    FROM custom_order_items c JOIN members m ON m.member_id=c.member_id
    WHERE c.cycle_id=${cycleId}
      AND EXISTS (SELECT 1 FROM cycle_camp_participation cp
        WHERE cp.cycle_id=c.cycle_id AND cp.member_id=c.member_id AND cp.opted_in)
      ${memberId ? sql`AND c.member_id=${memberId}` : sql``}
    ORDER BY c.created_at`);
  return result.rows as Array<{ id: string; memberId: string; camp: string; name: string; quantity: number; unit: string; notes: string | null; maxPrice: number | null; status: string; reviewNotes: string | null }>;
}

export async function assignments(cycleId: string) {
  const result = await getDb().execute(sql`
    SELECT a.assignment_id AS id, a.role, m.member_id AS "memberId", m.full_name AS camp
    FROM week_assignments a JOIN members m ON m.member_id=a.member_id WHERE a.cycle_id=${cycleId}
    ORDER BY a.role, m.full_name`);
  return result.rows as Array<{ id: string; role: string; memberId: string; camp: string }>;
}

export async function receipts(cycleId: string) {
  const result = await getDb().execute(sql`
    SELECT receipt_id AS id, store, object_key AS "objectKey", content_type AS "contentType", byte_size AS "byteSize",
      uploaded_at::text AS "uploadedAt", total_cents AS "totalCents"
    FROM receipt_files WHERE cycle_id=${cycleId} ORDER BY uploaded_at DESC`);
  return result.rows as Array<{ id: string; store: Store; objectKey: string; contentType: string; byteSize: number; uploadedAt: string; totalCents: number | null }>;
}

export async function leftovers() {
  const result = await getDb().execute(sql`
    SELECT l.leftover_id AS id, m.full_name AS camp, l.description, l.quantity::float8 AS quantity, l.unit, l.kind,
      l.storage_class AS "storageClass", l.ingredients, l.allergen_tags AS "allergenTags",
      l.allergen_info_status AS "allergenInfoStatus", l.available_until::text AS "availableUntil", l.status
    FROM leftover_posts l JOIN members m ON m.member_id=l.member_id
    WHERE l.status='open' AND (l.available_until IS NULL OR l.available_until > now())
    ORDER BY COALESCE(l.available_until, l.created_at + interval '2 days')`);
  return result.rows as Array<Record<string, unknown>>;
}

export async function wasteSummary(memberId?: string) {
  const result = await getDb().execute(sql`
    SELECT m.full_name AS camp, w.item_name AS item, w.quantity::float8 AS quantity, w.unit, w.reason, w.avoidable,
      w.estimated_cost_cents AS "costCents", w.occurred_at::text AS "occurredAt"
    FROM waste_events w JOIN members m ON m.member_id=w.member_id
    ${memberId ? sql`WHERE w.member_id=${memberId}` : sql``} ORDER BY w.occurred_at DESC LIMIT 50`);
  return result.rows as Array<Record<string, unknown>>;
}

export async function assignmentHistory(cycleId: string) {
  const camps = await getDb().execute(sql`
    SELECT m.member_id AS id FROM members m
    JOIN cycle_camp_participation cp ON cp.member_id=m.member_id AND cp.cycle_id=${cycleId} AND cp.opted_in
    WHERE m.active AND m.household_of IS NULL AND m.merged_into IS NULL AND m.role <> 'admin'
    ORDER BY m.full_name`);
  const history = await getDb().execute(sql`
    SELECT member_id AS id,
      sum(CASE WHEN role='shopper' THEN 1 ELSE 0 END) AS shopper,
      sum(CASE WHEN role='distributor' THEN 1 ELSE 0 END) AS distributor,
      sum(CASE WHEN role='coordinator' THEN 1 ELSE 0 END) AS coordinator,
      (SELECT a2.role FROM week_assignments a2 WHERE a2.member_id=wa.member_id ORDER BY a2.created_at DESC LIMIT 1) AS last_role
    FROM week_assignments wa GROUP BY member_id`);
  return {
    camps: (camps.rows as Array<{ id: string }>).map((row) => row.id),
    history: (history.rows as Array<Record<string, unknown>>).map((row) => ({
      memberId: String(row.id), shopper: num(row.shopper), distributor: num(row.distributor), coordinator: num(row.coordinator), lastRoles: [String(row.last_role ?? "")],
    })),
  };
}
