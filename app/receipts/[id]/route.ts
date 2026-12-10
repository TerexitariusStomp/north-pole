import { getCloudflareContext } from "@opennextjs/cloudflare";
import { eq } from "drizzle-orm";
import { requireOrderManager } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { receiptFiles } from "@/lib/db/schema";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireOrderManager();
  } catch {
    return new Response(null, { status: 404 });
  }
  const { id } = await params;
  const [receipt] = await getDb().select().from(receiptFiles).where(eq(receiptFiles.receiptId, id)).limit(1);
  if (!receipt) return new Response(null, { status: 404 });
  const ctx = await getCloudflareContext({ async: true });
  const bucket = (ctx.env as { RECEIPTS_BUCKET?: { get: (key: string) => Promise<{ body: ReadableStream; contentType?: string } | null> } }).RECEIPTS_BUCKET;
  const object = await bucket?.get(receipt.objectKey);
  if (!object) return new Response(null, { status: 404 });
  return new Response(object.body, { headers: { "content-type": receipt.contentType, "content-disposition": "inline", "cache-control": "private, no-store" } });
}
