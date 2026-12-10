export const STORES = ["costco", "winco", "tempakh", "other"] as const;
export type Store = (typeof STORES)[number];

export function store(value: unknown): Store {
  return STORES.includes(value as Store) ? (value as Store) : "other";
}

export function itemKey(name: string, unit: string): string {
  return `${name.toLowerCase().trim().replace(/\s+/g, " ")}|${unit.toLowerCase().trim()}`.slice(0, 240);
}

export function positiveQuantity(value: FormDataEntryValue | null, max = 99999): number | null {
  const quantity = Number(value);
  return Number.isFinite(quantity) && quantity > 0 && quantity <= max ? Math.round(quantity * 1000) / 1000 : null;
}

export function text(value: FormDataEntryValue | null, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= max ? trimmed : null;
}

export type AssignmentCounts = { memberId: string; shopper: number; distributor: number; coordinator: number; lastRoles?: string[] };
export function chooseAssignments(camps: string[], history: AssignmentCounts[], needs: Record<"shopper" | "distributor" | "coordinator", number>) {
  const counts = new Map(history.map((row) => [row.memberId, row]));
  const chosen: Record<string, string[]> = { shopper: [], distributor: [], coordinator: [] };
  for (const role of ["shopper", "distributor", "coordinator"] as const) {
    const pool = camps.filter((camp) => !Object.values(chosen).flat().includes(camp));
    for (let i = 0; i < needs[role] && pool.length; i++) {
      pool.sort((a, b) => score(counts.get(a), role, a) - score(counts.get(b), role, b));
      const camp = pool.shift()!;
      chosen[role].push(camp);
      const row = counts.get(camp);
      if (row) row[role]++;
    }
  }
  return chosen;
}
function score(row: AssignmentCounts | undefined, role: "shopper" | "distributor" | "coordinator", memberId: string): number {
  const total = (row?.shopper ?? 0) + (row?.distributor ?? 0) + (row?.coordinator ?? 0);
  const sameRole = row?.[role] ?? 0;
  const repeat = row?.lastRoles?.[0] === role ? 10 : 0;
  return total * 100 + sameRole * 20 + repeat + hash(memberId) / 1000;
}
function hash(value: string): number {
  let out = 0;
  for (const char of value) out = (out * 31 + char.charCodeAt(0)) % 997;
  return out;
}
