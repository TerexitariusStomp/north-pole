import { AppShell } from "@/components/app-shell";
import { CyclePicker, NorthPoleLinks, chooseCycle } from "@/components/north-pole/cycle-picker";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { adminAccess } from "@/lib/auth/access";
import { requireUserSession } from "@/lib/auth/session";
import { updateShoppingState, uploadReceipt } from "@/lib/actions/north-pole";
import { listCycles, masterShopping, receipts } from "@/lib/north-pole/data";

export default async function ShoppingPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await requireUserSession();
  const access = adminAccess(session.user);
  const cycles = await listCycles();
  const cycle = chooseCycle(cycles, (await searchParams).cycle);
  if (!cycle) return <main className="p-6">No ordering cycle exists yet.</main>;
  const [items, files] = await Promise.all([masterShopping(cycle.cycleId), receipts(cycle.cycleId)]);
  const stores = [...new Set(items.map((item) => item.store))];
  const total = items.reduce((sum, item) => sum + (item.estimated ?? 0), 0);
  return <AppShell email={session.user.email} name={session.user.fullName} admin={access} memberId={session.user.memberId!} personId={session.user.personId} layout="wide">
    <div className="space-y-5">
      <header><h1 className="text-title font-black">Master shopping list</h1><p className="text-sm text-secondary-foreground">Cold items are last. Priced estimate subtotal ${total.toFixed(2)}; unpriced lines are excluded and provider prices must be rechecked.</p></header>
      <NorthPoleLinks /><CyclePicker cycles={cycles} current={cycle.cycleId} path="/spesa" />
      {stores.map((store) => <section key={store} className="rounded-card border border-border bg-card p-4 shadow-card">
        <h2 className="text-lg font-bold capitalize">{store}</h2>
        <div className="mt-3 space-y-2">
          {items.filter((item) => item.store === store).map((item) => <article key={`${item.store}-${item.key}`} className={`rounded-xl border p-3 ${item.state === "purchased" ? "border-accent bg-accent-bg" : item.state === "unavailable" ? "border-destructive/40 bg-danger-bg" : "border-border"}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div><strong className="text-base">{item.name}</strong>{item.custom ? <span className="ml-2 rounded bg-accent px-2 py-0.5 text-xs">custom</span> : null}<p className="text-sm text-secondary-foreground">{item.camps}</p></div>
              <div className="text-right"><strong>{item.needed} {item.unit}</strong>{item.packages ? <p className="text-sm">buy {item.packages} × {item.packageQuantity} {item.packageUnit}</p> : null}{item.estimated != null ? <p className="text-sm">Estimate ${item.estimated.toFixed(2)}</p> : null}</div>
            </div>
            <p className="mt-2 text-xs text-secondary-foreground">
              {item.priceSource && item.priceVerifiedAt
                ? `Price source: ${item.priceSource} · checked ${item.priceVerifiedAt}`
                : "No verified price source recorded for this estimate."} Recheck at the provider before purchase.
            </p>
            {item.actualPrice != null ? <p className="mt-1 text-xs text-secondary-foreground">
              Actual line cost: ${item.actualPrice.toFixed(2)} · {item.receiptId
                ? <a className="underline" href={`/receipts/${item.receiptId}`}>receipt linked</a>
                : "no receipt linked"}
            </p> : null}
            {access ? <details className="mt-2"><summary className="cursor-pointer text-sm font-semibold">Update purchase · {item.state ?? "pending"}</summary>
              <form action={updateShoppingState} className="mt-2 grid gap-2 sm:grid-cols-6">
                <Input type="hidden" name="cycleId" value={cycle.cycleId} /><Input type="hidden" name="itemKey" value={item.key} /><Input type="hidden" name="name" value={item.name} /><Input type="hidden" name="unit" value={item.unit} /><Input type="hidden" name="store" value={item.store} /><Input type="hidden" name="needed" value={item.needed} />
                <NativeSelect name="status" defaultValue={item.state ?? "pending"} className="rounded border border-input bg-background px-2 py-1"><option>pending</option><option>purchased</option><option>substituted</option><option>unavailable</option></NativeSelect>
                <Input name="purchasedQuantity" type="number" step="0.001" placeholder="actual qty" defaultValue={item.purchasedQuantity ?? ""} className="rounded border border-input bg-background px-2 py-1" />
                <Input name="actualPrice" type="number" step="0.01" aria-label={`Actual line cost for ${item.name}`} placeholder="actual line cost $" defaultValue={item.actualPrice ?? ""} className="rounded border border-input bg-background px-2 py-1" />
                <NativeSelect name="receiptId" aria-label={`Receipt for ${item.name}`} defaultValue={item.receiptId ?? ""} className="rounded border border-input bg-background px-2 py-1 sm:col-span-2">
                  <option value="">No receipt linked</option>
                  {files.filter((file) => file.store === item.store).map((file) => <option key={file.id} value={file.id}>{file.uploadedAt.slice(0, 10)} · {file.totalCents == null ? "Receipt" : `$${(file.totalCents / 100).toFixed(2)}`}</option>)}
                </NativeSelect>
                <Input name="substitutionNote" placeholder="substitution/note" defaultValue={item.substitutionNote ?? ""} className="rounded border border-input bg-background px-2 py-1 sm:col-span-2" />
                <button className="rounded bg-primary px-3 py-1 text-primary-foreground">Save</button>
              </form>
            </details> : <p className="mt-1 text-sm capitalize">{item.state ?? "pending"}</p>}
          </article>)}
        </div>
      </section>)}
      <section className="rounded-card border border-border bg-card p-4 shadow-card">
        <h2 className="text-lg font-bold">Receipts</h2>
        {access ? <form action={uploadReceipt} className="mt-3 grid gap-2 sm:grid-cols-5" encType="multipart/form-data">
          <Input type="hidden" name="cycleId" value={cycle.cycleId} />
          <NativeSelect name="store" className="rounded border border-input bg-background px-2 py-2"><option>costco</option><option>winco</option><option>tempakh</option><option>other</option></NativeSelect>
          <Input name="total" type="number" step="0.01" placeholder="receipt total $" className="rounded border border-input bg-background px-2 py-2" />
          <Input required name="receipt" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="rounded border border-input bg-background px-2 py-1 sm:col-span-2" />
          <button className="rounded bg-primary px-4 py-2 font-semibold text-primary-foreground">Upload</button>
        </form> : null}
        <ul className="mt-3 text-sm">{files.map((file) => <li key={file.id} className="flex justify-between border-b border-border py-2"><span className="capitalize">{file.store}</span><a href={`/receipts/${file.id}`} className="underline">{file.totalCents ? `$${(file.totalCents / 100).toFixed(2)} · ` : ""}{(file.byteSize / 1024).toFixed(0)} KB</a></li>)}</ul>
      </section>
    </div>
  </AppShell>;
}
