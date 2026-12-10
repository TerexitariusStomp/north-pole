import { AppShell } from "@/components/app-shell";
import { CyclePicker, NorthPoleLinks, chooseCycle } from "@/components/north-pole/cycle-picker";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { adminAccess } from "@/lib/auth/access";
import { requireUserSession } from "@/lib/auth/session";
import { deleteCampMealPlan, generateWeekAssignments, reviewCustomItem, saveCampMealPlan, setCampParticipation, submitCustomItem } from "@/lib/actions/north-pole";
import { assignments, campMealPlans, campParticipation, customItems, listCycles } from "@/lib/north-pole/data";
import { CALFRESH_GUIDE_URL } from "@/lib/source-code";

export default async function CampHub({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await requireUserSession();
  const access = adminAccess(session.user);
  const params = await searchParams;
  const cycles = await listCycles();
  const cycle = chooseCycle(cycles, params.cycle);
  if (!cycle) return <main className="p-6">No ordering cycle exists yet.</main>;
  const [items, roles, optedIn, meals] = await Promise.all([
    customItems(cycle.cycleId, access ? undefined : session.user.memberId!),
    assignments(cycle.cycleId),
    campParticipation(cycle.cycleId, session.user.memberId!),
    campMealPlans(cycle.cycleId, access ? undefined : session.user.memberId!),
  ]);
  return <AppShell email={session.user.email} name={session.user.fullName} admin={access} memberId={session.user.memberId!} personId={session.user.personId} layout="wide">
    <div className="space-y-5">
      <header><h1 className="text-title font-black">North Pole camp hub</h1><p className="text-sm text-secondary-foreground">Weekly coordination for {cycle.title}.</p></header>
      <NorthPoleLinks />
      <CyclePicker cycles={cycles} current={cycle.cycleId} path="/camp" />
      <section className="rounded-card border border-border bg-card p-4 shadow-card">
        <h2 className="font-bold">CalFresh application guide</h2>
        <p className="mt-1 text-sm text-secondary-foreground">
          Step-by-step BenefitsCal guidance for individuals. Each person applies themselves; North Pole does not complete, sign, submit, or store benefits applications.
        </p>
        <a href={CALFRESH_GUIDE_URL} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-11 items-center font-semibold text-primary-text underline">
          Open the guide
        </a>
      </section>
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-card p-4 shadow-card">
        <div>
          <h2 className="font-bold">Shared sourcing for this camp</h2>
          <p className="mt-1 text-sm text-secondary-foreground">
            {optedIn ? "This camp is included in this cycle's shared shopping and distribution lists." : "This camp is not included in this cycle. Opt in to submit orders and join the shared lists."}
          </p>
          <p className="mt-1 text-xs text-secondary-foreground">Each camp keeps its own kitchen and meal plan. You can opt out before ordering.</p>
        </div>
        <form action={setCampParticipation}>
          <Input type="hidden" name="cycleId" value={cycle.cycleId} />
          <Input type="hidden" name="optedIn" value={optedIn ? "no" : "yes"} />
          <button className={`min-h-11 rounded-lg px-4 py-2 font-semibold ${optedIn ? "border border-border" : "bg-primary text-primary-foreground"}`}>
            {optedIn ? "Opt out of this cycle" : "Opt in to shared sourcing"}
          </button>
        </form>
      </section>
      <section className="rounded-card border border-border bg-card p-4 shadow-card">
        <h2 className="text-lg font-bold">This camp meal plan</h2>
        <p className="mt-1 text-sm text-secondary-foreground">Camps plan and cook independently. These are coordination notes, not nutrition or medical advice.</p>
        <form action={saveCampMealPlan} className="mt-3 grid gap-2 sm:grid-cols-5">
          <Input type="hidden" name="cycleId" value={cycle.cycleId} />
          <Input required name="mealDate" type="date" aria-label="Meal date" className="rounded-lg border border-input bg-background px-3 py-2" />
          <NativeSelect required name="mealSlot" aria-label="Meal" className="rounded-lg border border-input bg-background px-3 py-2">
            <option value="breakfast">Breakfast</option><option value="lunch">Lunch</option><option value="dinner">Dinner</option><option value="other">Other</option>
          </NativeSelect>
          <Input required name="menuText" aria-label="Meal or menu" maxLength={1000} placeholder="Meal or menu notes" className="rounded-lg border border-input bg-background px-3 py-2 sm:col-span-3" />
          <Textarea name="notes" aria-label="Preparation or sourcing notes" maxLength={500} placeholder="Preparation or sourcing notes" className="rounded-lg border border-input bg-background px-3 py-2 sm:col-span-4" />
          <button className="min-h-11 rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground">Save meal</button>
        </form>
        <ul className="mt-4 divide-y divide-border">
          {meals.map((meal) => <li key={meal.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
            <div>
              <p className="font-semibold">{meal.mealDate} · {meal.mealSlot}{access ? ` · ${meal.camp}` : ""}</p>
              <p className="text-sm">{meal.menuText}</p>
              {meal.notes ? <p className="text-sm text-secondary-foreground">{meal.notes}</p> : null}
            </div>
            {meal.memberId === session.user.memberId ? <form action={deleteCampMealPlan}>
              <Input type="hidden" name="mealPlanId" value={meal.id} />
              <button className="min-h-11 rounded-lg border border-border px-3 text-sm">Remove</button>
            </form> : null}
          </li>)}
          {!meals.length ? <li className="py-3 text-sm text-secondary-foreground">No meals planned yet.</li> : null}
        </ul>
      </section>
      <section className="rounded-card border border-border bg-card p-4 shadow-card">
        <h2 className="text-lg font-bold">Custom camp items <span className="text-sm font-normal text-secondary-foreground">up to 5 per camp each week</span></h2>
        {optedIn ? <form action={submitCustomItem} className="mt-3 grid gap-2 sm:grid-cols-6">
          <Input type="hidden" name="cycleId" value={cycle.cycleId} />
          <Input required name="name" placeholder="Item" className="rounded-lg border border-input bg-background px-3 py-2 sm:col-span-2" />
          <Input required name="quantity" type="number" step="0.001" min="0.001" placeholder="Qty" className="rounded-lg border border-input bg-background px-3 py-2" />
          <Input required name="unit" placeholder="lb/unit" className="rounded-lg border border-input bg-background px-3 py-2" />
          <Input name="maxPrice" type="number" step="0.01" min="0" placeholder="Max $" className="rounded-lg border border-input bg-background px-3 py-2" />
          <button className="rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground">Add</button>
          <Input name="notes" placeholder="Brand, substitutions, notes" className="rounded-lg border border-input bg-background px-3 py-2 sm:col-span-5" />
          <label className="flex items-center gap-2 text-sm"><Input type="checkbox" name="required" value="yes" /> required</label>
        </form> : <p className="mt-3 text-sm text-secondary-foreground">Opt in to shared sourcing before requesting items on this list.</p>}
        <div className="mt-4 space-y-2">
          {items.map((item) => <div key={item.id} className="rounded-xl border border-border p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2"><strong>{item.name}</strong><span>{item.quantity} {item.unit} · {item.camp} · <em>{item.status}</em></span></div>
            {item.notes ? <p className="mt-1 text-secondary-foreground">{item.notes}</p> : null}
            {access && item.status === "submitted" ? <form action={reviewCustomItem} className="mt-2 flex flex-wrap gap-2">
              <Input type="hidden" name="itemId" value={item.id} /><Input name="reviewNotes" placeholder="review note" className="min-w-40 flex-1 rounded border border-input bg-background px-2 py-1" />
              <button name="status" value="approved" className="rounded bg-primary px-3 py-1 text-primary-foreground">Approve</button>
              <button name="status" value="rejected" className="rounded border border-border px-3 py-1">Reject</button>
            </form> : null}
          </div>)}
          {!items.length ? <p className="text-sm text-secondary-foreground">No custom items yet.</p> : null}
        </div>
      </section>
      <section className="rounded-card border border-border bg-card p-4 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold">Weekly rotation</h2>
          {access ? <form action={generateWeekAssignments}><Input type="hidden" name="cycleId" value={cycle.cycleId} /><button className="rounded-lg border border-border px-3 py-2 text-sm font-semibold">Generate balanced assignments</button></form> : null}
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">{["coordinator", "shopper", "distributor"].map((role) => <div key={role} className="rounded-xl bg-background p-3"><h3 className="font-semibold capitalize">{role}s</h3><ul className="mt-1 text-sm">{roles.filter((row) => row.role === role).map((row) => <li key={row.id}>{row.camp}</li>)}</ul></div>)}</div>
      </section>
    </div>
  </AppShell>;
}
