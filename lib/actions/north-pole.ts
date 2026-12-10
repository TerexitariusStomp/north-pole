"use server";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { and, eq, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireActiveMember, requireOrderManager } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { campMealPlans, customOrderItems, leftoverPosts, receiptFiles, shoppingItemStates, wasteEvents, weekAssignments } from "@/lib/db/schema";
import { assignmentHistory } from "@/lib/north-pole/data";
import { campOptedIn } from "@/lib/north-pole/participation";
import { chooseAssignments, positiveQuantity, store, text } from "@/lib/north-pole/shared";

const id = () => crypto.randomUUID();
const refresh = () => {
  for (const path of ["/camp", "/spesa", "/distribuzione", "/avanzi", "/ordine"]) revalidatePath(path);
};

export async function submitCustomItem(formData: FormData) {
  const member = await requireActiveMember();
  const cycleId = text(formData.get("cycleId"), 80);
  const name = text(formData.get("name"), 120);
  const unit = text(formData.get("unit"), 30) ?? "unit";
  const quantity = positiveQuantity(formData.get("quantity"));
  if (!cycleId || !name || !quantity) return;
  if (!(await campOptedIn(cycleId, member.memberId))) return;
  const db = getDb();
  const open = await db.execute(sql`SELECT 1 FROM order_cycles WHERE cycle_id=${cycleId} AND status='open' LIMIT 1`);
  if (!open.rows.length) return;
  const count = await db.execute(sql`
    SELECT count(*)::int AS n FROM custom_order_items
    WHERE cycle_id=${cycleId} AND member_id=${member.memberId} AND status <> 'rejected'`);
  if (Number(count.rows[0]?.n ?? 0) >= 5) return;
  const maxPrice = formData.get("maxPrice") ? positiveQuantity(formData.get("maxPrice"), 99999) : null;
  await db.insert(customOrderItems).values({
    customItemId: id(), cycleId, memberId: member.memberId, itemName: name, quantity: String(quantity), unit,
    notes: text(formData.get("notes"), 500), maxPrice: maxPrice == null ? null : String(maxPrice),
    substitutionsAllowed: formData.get("substitutions") !== "no", required: formData.get("required") === "yes",
  });
  refresh();
  return;
}

export async function setCampParticipation(formData: FormData) {
  const member = await requireActiveMember();
  const cycleId = text(formData.get("cycleId"), 80);
  const optedIn = formData.get("optedIn") === "yes";
  if (!cycleId) return;
  const db = getDb();
  const cycle = await db.execute(sql`
    SELECT 1 FROM order_cycles
    WHERE cycle_id=${cycleId} AND status='open'
      AND (order_close_at IS NULL OR order_close_at > now())
    LIMIT 1`);
  if (!cycle.rows.length) return;
  if (!optedIn) {
    const existing = await db.execute(sql`
      SELECT 1 FROM orders WHERE cycle_id=${cycleId} AND member_id=${member.memberId}
      UNION ALL
      SELECT 1 FROM order_drafts WHERE cycle_id=${cycleId} AND member_id=${member.memberId}
      UNION ALL
      SELECT 1 FROM payments
        WHERE cycle_id=${cycleId} AND member_id=${member.memberId}
          AND kind='order' AND status IN ('pending','succeeded')
      LIMIT 1`);
    if (existing.rows.length) return;
  }
  await db.execute(sql`
    INSERT INTO cycle_camp_participation(cycle_id, member_id, opted_in, updated_at)
    VALUES (${cycleId}, ${member.memberId}, ${optedIn}, now())
    ON CONFLICT (cycle_id, member_id)
    DO UPDATE SET opted_in=EXCLUDED.opted_in, updated_at=now()`);
  refresh();
}

export async function saveCampMealPlan(formData: FormData) {
  const member = await requireActiveMember();
  const cycleId = text(formData.get("cycleId"), 80);
  const mealDate = text(formData.get("mealDate"), 10);
  const mealSlot = text(formData.get("mealSlot"), 20);
  const menuText = text(formData.get("menuText"), 1000);
  if (!cycleId || !mealDate || !/^\d{4}-\d{2}-\d{2}$/.test(mealDate) || !menuText) return;
  const parsedDate = new Date(`${mealDate}T00:00:00Z`);
  if (!Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== mealDate) return;
  if (!["breakfast", "lunch", "dinner", "other"].includes(mealSlot ?? "")) return;
  const cycle = await getDb().execute(sql`SELECT 1 FROM order_cycles WHERE cycle_id=${cycleId} LIMIT 1`);
  if (!cycle.rows.length) return;
  const notes = text(formData.get("notes"), 500);
  await getDb().insert(campMealPlans).values({
    mealPlanId: id(), cycleId, memberId: member.memberId, mealDate,
    mealSlot: mealSlot!, menuText, notes,
  }).onConflictDoUpdate({
    target: [campMealPlans.cycleId, campMealPlans.memberId, campMealPlans.mealDate, campMealPlans.mealSlot],
    set: { menuText, notes, updatedAt: new Date() },
  });
  refresh();
}

export async function deleteCampMealPlan(formData: FormData) {
  const member = await requireActiveMember();
  const mealPlanId = text(formData.get("mealPlanId"), 80);
  if (!mealPlanId) return;
  await getDb().delete(campMealPlans).where(and(
    eq(campMealPlans.mealPlanId, mealPlanId),
    eq(campMealPlans.memberId, member.memberId),
  ));
  refresh();
}

export async function reviewCustomItem(formData: FormData) {
  await requireOrderManager();
  const itemId = text(formData.get("itemId"), 80);
  const status = text(formData.get("status"), 20);
  if (!itemId || !["approved", "rejected"].includes(status!)) return;
  await getDb().update(customOrderItems)
    .set({ status: status!, reviewNotes: text(formData.get("reviewNotes"), 300), updatedAt: new Date() })
    .where(eq(customOrderItems.customItemId, itemId));
  refresh();
  return;
}

export async function updateShoppingState(formData: FormData) {
  const member = await requireOrderManager();
  const cycleId = text(formData.get("cycleId"), 80);
  const key = text(formData.get("itemKey"), 240);
  const name = text(formData.get("name"), 160);
  const unit = text(formData.get("unit"), 30);
  const status = text(formData.get("status"), 20);
  const needed = positiveQuantity(formData.get("needed"));
  if (!cycleId || !key || !name || !unit || !needed || !["pending", "purchased", "substituted", "unavailable"].includes(status!)) return;
  const selectedStore = store(formData.get("store"));
  const receiptId = text(formData.get("receiptId"), 80);
  if (receiptId) {
    const receipt = await getDb().select({ id: receiptFiles.receiptId }).from(receiptFiles).where(and(
      eq(receiptFiles.receiptId, receiptId),
      eq(receiptFiles.cycleId, cycleId),
      eq(receiptFiles.store, selectedStore),
    )).limit(1);
    if (!receipt.length) return;
  }
  const purchased = positiveQuantity(formData.get("purchasedQuantity"));
  const price = positiveQuantity(formData.get("actualPrice"), 999999);
  const values = {
    cycleId, store: selectedStore, itemKey: key, itemName: name, neededQuantity: String(needed), unit,
    status: status!, purchasedQuantity: purchased == null ? null : String(purchased), actualPrice: price == null ? null : String(price),
    receiptId, substitutionNote: text(formData.get("substitutionNote"), 300), shopperMemberId: member.memberId, updatedAt: new Date(),
  };
  await getDb().insert(shoppingItemStates).values({ shoppingStateId: id(), ...values }).onConflictDoUpdate({
    target: [shoppingItemStates.cycleId, shoppingItemStates.store, shoppingItemStates.itemKey],
    set: values,
  });
  refresh();
  return;
}

export async function uploadReceipt(formData: FormData) {
  const member = await requireOrderManager();
  const cycleId = text(formData.get("cycleId"), 80);
  const file = formData.get("receipt");
  if (!cycleId || !(file instanceof File) || file.size <= 0 || file.size > 10 * 1024 * 1024) return;
  if (!["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(file.type)) return;
  const bytes = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const sha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const key = `receipts/${cycleId}/${id()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80)}`;
  const ctx = await getCloudflareContext({ async: true });
  const bucket = (ctx.env as { RECEIPTS_BUCKET?: { put: (key: string, value: ArrayBuffer, options?: unknown) => Promise<unknown> } }).RECEIPTS_BUCKET;
  if (!bucket) return;
  await bucket.put(key, bytes, { httpMetadata: { contentType: file.type } });
  await getDb().insert(receiptFiles).values({
    receiptId: id(), cycleId, store: store(formData.get("store")), objectKey: key, contentType: file.type,
    byteSize: file.size, sha256, uploadedBy: member.memberId,
    totalCents: positiveQuantity(formData.get("total"), 999999) ? Math.round(positiveQuantity(formData.get("total"), 999999)! * 100) : null,
  });
  refresh();
  return;
}

export async function generateWeekAssignments(formData: FormData) {
  await requireOrderManager();
  const cycleId = text(formData.get("cycleId"), 80);
  if (!cycleId) return;
  const db = getDb();
  const existing = await db.select({ id: weekAssignments.assignmentId }).from(weekAssignments).where(eq(weekAssignments.cycleId, cycleId)).limit(1);
  if (existing.length) return;
  const { camps, history } = await assignmentHistory(cycleId);
  const chosen = chooseAssignments(camps, history, { coordinator: 1, shopper: 2, distributor: 2 });
  const rows = Object.entries(chosen).flatMap(([role, ids]) => ids.map((memberId) => ({ assignmentId: id(), cycleId, memberId, role })));
  if (rows.length) await db.insert(weekAssignments).values(rows);
  refresh();
  return;
}

export async function postLeftover(formData: FormData) {
  const member = await requireActiveMember();
  const description = text(formData.get("description"), 300);
  if (!description) return;
  const quantity = positiveQuantity(formData.get("quantity"));
  const requestedHours = Number(formData.get("hours") || 24);
  const hours = Number.isFinite(requestedHours) ? Math.min(72, Math.max(1, requestedHours)) : 24;
  await getDb().insert(leftoverPosts).values({
    leftoverId: id(), memberId: member.memberId, cycleId: text(formData.get("cycleId"), 80), description,
    quantity: quantity == null ? null : String(quantity), unit: text(formData.get("unit"), 30),
    kind: ["cooked", "raw", "packaged"].includes(String(formData.get("kind"))) ? String(formData.get("kind")) : "raw",
    storageClass: text(formData.get("storageClass"), 30), ingredients: text(formData.get("ingredients"), 500),
    allergenTags: String(formData.get("allergens") ?? "").split(",").map((tag) => tag.trim()).filter(Boolean).slice(0, 12),
    allergenInfoStatus: formData.get("allergenInfoStatus") === "known" ? "known" : "unknown",
    availableUntil: new Date(Date.now() + hours * 3600_000),
  });
  refresh();
  return;
}

export async function claimLeftover(formData: FormData) {
  const member = await requireActiveMember();
  const leftoverId = text(formData.get("leftoverId"), 80);
  if (!leftoverId) return;
  await getDb().update(leftoverPosts)
    .set({ status: "claimed", claimedBy: member.memberId, claimedAt: new Date() })
    .where(and(eq(leftoverPosts.leftoverId, leftoverId), eq(leftoverPosts.status, "open"), ne(leftoverPosts.memberId, member.memberId)))
    .returning({ id: leftoverPosts.leftoverId });
  refresh();
  return;
}

export async function logWaste(formData: FormData) {
  const member = await requireActiveMember();
  const item = text(formData.get("item"), 160);
  if (!item) return;
  const quantity = positiveQuantity(formData.get("quantity"));
  const cost = positiveQuantity(formData.get("cost"), 99999);
  await getDb().insert(wasteEvents).values({
    wasteEventId: id(), memberId: member.memberId, cycleId: text(formData.get("cycleId"), 80), itemName: item,
    quantity: quantity == null ? null : String(quantity), unit: text(formData.get("unit"), 30),
    reason: ["spoiled", "overcooked", "overordered", "damaged", "expired", "other"].includes(String(formData.get("reason"))) ? String(formData.get("reason")) : "other",
    avoidable: formData.get("avoidable") !== "no", estimatedCostCents: cost == null ? null : Math.round(cost * 100),
  });
  refresh();
  return;
}
