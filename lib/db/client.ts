import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { createD1Client, type D1DatabaseLike } from "./d1/client";

let dbInstance: ReturnType<typeof drizzle> | null = null;

function cloudflareD1(): D1DatabaseLike | null {
  const context = (globalThis as Record<PropertyKey, unknown>)[Symbol.for("__cloudflare-context__")] as
    | { env?: Record<string, unknown> }
    | undefined;
  return (context?.env?.DB as D1DatabaseLike | undefined) ?? null;
}

export function getDb() {
  if (!dbInstance) {
    const d1 = cloudflareD1();
    if (d1) {
      dbInstance = drizzle({ client: createD1Client(d1) as never });
      return dbInstance;
    }

    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      throw new Error("DATABASE_URL is required when the Cloudflare DB binding is unavailable");
    }
    const sql = neon(databaseUrl);
    dbInstance = drizzle({ client: sql });
  }

  return dbInstance;
}
