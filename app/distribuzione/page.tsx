import { AppShell } from "@/components/app-shell";
import { CyclePicker, NorthPoleLinks, chooseCycle } from "@/components/north-pole/cycle-picker";
import { adminAccess } from "@/lib/auth/access";
import { requireUserSession } from "@/lib/auth/session";
import { assignments, distributionList, listCycles } from "@/lib/north-pole/data";

export default async function DistributionPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await requireUserSession();
  const access = adminAccess(session.user);
  const cycles = await listCycles();
  const cycle = chooseCycle(cycles, (await searchParams).cycle);
  if (!cycle) return <main className="p-6">No ordering cycle exists yet.</main>;
  const [lines, roles] = await Promise.all([distributionList(cycle.cycleId), assignments(cycle.cycleId)]);
  const camps = [...new Set(lines.map((line) => line.camp))];
  return <AppShell email={session.user.email} name={session.user.fullName} admin={access} memberId={session.user.memberId!} personId={session.user.personId} layout="wide">
    <div className="space-y-5 print:space-y-3">
      <header className="flex flex-wrap justify-between gap-3"><div><h1 className="text-title font-black">Camp distribution list</h1><p className="text-sm text-secondary-foreground">{cycle.title}. Print or use large mobile text while packing boxes.</p></div></header>
      <NorthPoleLinks /><CyclePicker cycles={cycles} current={cycle.cycleId} path="/distribuzione" />
      <section className="rounded-card border border-border bg-card p-4 shadow-card print:hidden"><h2 className="font-bold">Distribution team</h2><p className="mt-1 text-sm">{roles.filter((row) => row.role === "distributor").map((row) => row.camp).join(", ") || "Assign camps from the camp hub."}</p></section>
      <div className="grid gap-4 lg:grid-cols-2 print:grid-cols-2">
        {camps.map((camp) => {
          const campLines = lines.filter((line) => line.camp === camp);
          const allocatedTotal = campLines.reduce((sum, line) => sum + (line.allocatedActualCost ?? 0), 0);
          const costed = campLines.filter((line) => line.allocatedActualCost != null).length;
          const receiptLinked = campLines.filter((line) => line.allocatedActualCost != null && line.receiptId).length;
          return <section key={camp} className="break-inside-avoid rounded-card border border-border bg-card p-4 shadow-card">
            <h2 className="border-b border-border pb-2 text-xl font-black">{camp}</h2>
            <ul className="divide-y divide-border">{campLines.map((line, index) => <li key={`${line.item}-${index}`} className="flex items-center justify-between gap-4 py-3 text-lg">
              <span>{line.item}<span className="ml-2 text-sm uppercase text-secondary-foreground">{line.store}</span>
                {line.allocatedActualCost != null ? <span className="block text-xs text-secondary-foreground">Allocated ${line.allocatedActualCost.toFixed(2)} · {line.receiptId ? <a className="underline" href={`/receipts/${line.receiptId}`}>receipt</a> : "no receipt linked"}</span> : null}
              </span>
              <strong className="whitespace-nowrap">{line.quantity} {line.unit}</strong>
            </li>)}</ul>
            <p className="mt-4 border-t border-border pt-3 text-sm">Actual cost allocation subtotal: ${allocatedTotal.toFixed(2)} · {receiptLinked} of {costed} costed lines linked to receipts.</p>
            <p className="mt-2 text-sm">☐ box checked &nbsp; ☐ picked up &nbsp; ☐ delivered</p>
          </section>;
        })}
      </div>
    </div>
  </AppShell>;
}
