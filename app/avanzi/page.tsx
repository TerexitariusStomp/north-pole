import { AppShell } from "@/components/app-shell";
import { NorthPoleLinks } from "@/components/north-pole/cycle-picker";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { adminAccess } from "@/lib/auth/access";
import { requireUserSession } from "@/lib/auth/session";
import { claimLeftover, logWaste, postLeftover } from "@/lib/actions/north-pole";
import { leftovers, wasteSummary } from "@/lib/north-pole/data";

export default async function LeftoversPage() {
  const session = await requireUserSession();
  const access = adminAccess(session.user);
  const [posts, waste] = await Promise.all([leftovers(), wasteSummary(access ? undefined : session.user.memberId!)]);
  return <AppShell email={session.user.email} name={session.user.fullName} admin={access} memberId={session.user.memberId!} personId={session.user.personId} layout="wide">
    <div className="space-y-5">
      <header><h1 className="text-title font-black">Leftovers and food waste</h1><p className="text-sm text-secondary-foreground">Share surplus before ordering more; log waste so next week’s quantities improve.</p></header>
      <NorthPoleLinks />
      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-card border border-border bg-card p-4 shadow-card">
          <h2 className="text-lg font-bold">Offer leftovers</h2>
          <form action={postLeftover} className="mt-3 grid gap-2">
            <Textarea required name="description" placeholder="What is available? Include cooked/raw state." className="rounded-lg border border-input bg-background px-3 py-2" />
            <div className="grid grid-cols-2 gap-2"><Input name="quantity" type="number" step="0.001" placeholder="qty" className="rounded border border-input bg-background px-2 py-2" /><Input name="unit" placeholder="unit" className="rounded border border-input bg-background px-2 py-2" /></div>
            <div className="grid grid-cols-2 gap-2">
              <NativeSelect name="kind" className="rounded border border-input bg-background px-2 py-2"><option value="raw">raw</option><option value="cooked">cooked</option><option value="packaged">packaged</option></NativeSelect>
              <Input name="hours" type="number" min="1" max="72" defaultValue="24" aria-label="Listing visibility in hours" className="rounded border border-input bg-background px-2 py-2" />
            </div>
            <NativeSelect name="storageClass" className="rounded border border-input bg-background px-2 py-2">
              <option value="">Storage conditions not confirmed</option>
              <option value="shelf_stable">Shelf stable</option>
              <option value="refrigerated">Refrigerated</option>
              <option value="frozen">Frozen</option>
              <option value="produce">Produce</option>
              <option value="hot">Hot-held</option>
            </NativeSelect>
            <NativeSelect name="allergenInfoStatus" aria-label="Allergen information status" required defaultValue="unknown" className="rounded border border-input bg-background px-2 py-2">
              <option value="unknown">Allergen information not confirmed</option>
              <option value="known">Ingredients/allergens checked by poster</option>
            </NativeSelect>
            <Input name="ingredients" placeholder="Ingredients (important for cooked food)" className="rounded border border-input bg-background px-2 py-2" />
            <Input name="allergens" placeholder="Allergens, comma separated" className="rounded border border-input bg-background px-2 py-2" />
            <p className="text-xs text-secondary-foreground">A listing is not a safety guarantee. Confirm ingredients, allergens, cross-contact, and safe storage directly before serving.</p>
            <button className="rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground">Post</button>
          </form>
        </div>
        <div className="rounded-card border border-border bg-card p-4 shadow-card">
          <h2 className="text-lg font-bold">Available now</h2>
          <div className="mt-3 space-y-2">{posts.map((post) => <article key={String(post.id)} className="rounded-xl border border-border p-3 text-sm">
            <div className="flex justify-between gap-2"><strong>{String(post.description)}</strong><span>{String(post.camp)}</span></div>
            <p className="mt-1 text-secondary-foreground">{post.quantity ? `${post.quantity} ${post.unit ?? ""} · ` : ""}{String(post.kind)}{post.ingredients ? ` · ${post.ingredients}` : ""}</p>
            <p className="mt-1 text-destructive">
              {post.allergenInfoStatus === "known"
                ? `Poster-checked allergen notes: ${Array.isArray(post.allergenTags) && post.allergenTags.length ? (post.allergenTags as string[]).join(", ") : "none listed"}. Confirm directly; cross-contact may not be known.`
                : "Allergen information is unknown. Confirm ingredients and cross-contact directly before serving."}
            </p>
            <form action={claimLeftover} className="mt-2"><Input type="hidden" name="leftoverId" value={String(post.id)} /><button className="rounded border border-border px-3 py-1 font-semibold">Our camp can use this</button></form>
          </article>)}{!posts.length ? <p className="text-sm text-secondary-foreground">No leftovers posted.</p> : null}</div>
        </div>
      </section>
      <section className="rounded-card border border-border bg-card p-4 shadow-card">
        <h2 className="text-lg font-bold">Log wasted food</h2>
        <form action={logWaste} className="mt-3 grid gap-2 sm:grid-cols-6">
          <Input required name="item" placeholder="item" className="rounded border border-input bg-background px-2 py-2 sm:col-span-2" /><Input name="quantity" type="number" step="0.001" placeholder="qty" className="rounded border border-input bg-background px-2 py-2" /><Input name="unit" placeholder="unit" className="rounded border border-input bg-background px-2 py-2" /><NativeSelect name="reason" className="rounded border border-input bg-background px-2 py-2"><option>spoiled</option><option>overcooked</option><option>overordered</option><option>damaged</option><option>expired</option><option>other</option></NativeSelect><button className="rounded bg-primary px-3 py-2 text-primary-foreground">Log</button>
        </form>
        <ul className="mt-3 divide-y divide-border text-sm">{waste.map((row, index) => <li key={index} className="flex justify-between gap-3 py-2"><span>{String(row.item)} · {String(row.reason)}</span><span>{row.quantity ? `${row.quantity} ${row.unit ?? ""}` : ""}</span></li>)}</ul>
      </section>
    </div>
  </AppShell>;
}
