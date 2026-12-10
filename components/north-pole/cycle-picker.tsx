import Link from "next/link";
import type { CycleChoice } from "@/lib/north-pole/data";

export function chooseCycle(cycles: CycleChoice[], requested?: string): CycleChoice | null {
  return cycles.find((cycle) => cycle.cycleId === requested) ?? cycles.find((cycle) => cycle.status === "open") ?? cycles[0] ?? null;
}

export function CyclePicker({ cycles, current, path }: { cycles: CycleChoice[]; current: string; path: string }) {
  return <div className="flex gap-2 overflow-x-auto pb-1 text-sm">
    {cycles.map((cycle) => <Link key={cycle.cycleId} href={`${path}?cycle=${cycle.cycleId}`} className={`whitespace-nowrap rounded-full border px-3 py-2 ${cycle.cycleId === current ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}>{cycle.title}</Link>)}
  </div>;
}

export function NorthPoleLinks() {
  return <nav className="grid grid-cols-2 gap-2 text-center text-sm font-semibold sm:grid-cols-4">
    {[["/camp", "Camp hub"], ["/spesa", "Shopping"], ["/distribuzione", "Distribution"], ["/avanzi", "Leftovers"]].map(([href, label]) =>
      <Link key={href} href={href} className="rounded-card border border-border bg-card px-3 py-4 shadow-card">{label}</Link>)}
  </nav>;
}
