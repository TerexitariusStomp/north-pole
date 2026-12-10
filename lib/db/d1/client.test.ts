import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-http";
import { describe, expect, it } from "vitest";
import { authUsers, orders } from "@/lib/db/schema";
import { createD1Client, type D1DatabaseLike, type D1PreparedLike } from "./client";
import { serializeD1Params, translatePgSql } from "./sql";

function nodeSqliteD1(sqlite: DatabaseSync): D1DatabaseLike {
  function wrap(statement: ReturnType<DatabaseSync["prepare"]>, sql: string): D1PreparedLike {
    const bound: unknown[] = [];
    return {
      bind(...values: unknown[]) {
        bound.push(...values);
        return this as D1PreparedLike;
      },
      async all() {
        const read = /^\s*(SELECT|WITH)/i.test(sql) || /\bRETURNING\b/i.test(sql);
        const result = read ? statement.all(...bound as never[]) : statement.run(...bound as never[]);
        return { results: Array.isArray(result) ? (result as Record<string, unknown>[]) : [], meta: { changes: Array.isArray(result) ? 0 : result.changes } };
      },
      async raw() {
        return (statement.all(...bound as never[]) as Record<string, unknown>[]).map((row) => Object.values(row));
      },
    };
  }
  return {
    prepare: (sql) => wrap(sqlite.prepare(sql), sql),
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.all());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

describe("D1 SQL translation", () => {
  it("translates casts, UUID generation, locking, guards, and min/max functions", () => {
    const result = translatePgSql(
      "SELECT gen_random_uuid()::text, greatest(1, 2), least(1, 2), count(*)::int FROM members WHERE member_id = $1 FOR UPDATE",
    );
    expect(result.sql).not.toContain("::");
    expect(result.sql).not.toContain("gen_random_uuid");
    expect(result.sql).toContain("max(1, 2)");
    expect(result.sql).toContain("min(1, 2)");
    expect(result.sql).not.toMatch(/FOR UPDATE/i);

    const guard = translatePgSql("SELECT 1 / (CASE WHEN status = 'open' THEN 1 ELSE 0 END) FROM order_cycles");
    expect(guard.sql).toContain("json('north-pole integrity guard failed')");
  });

  it("rewrites DEFAULT columns in single and multi-row inserts", () => {
    const result = translatePgSql(
      `INSERT INTO orders (order_line_id, cycle_id, quantity, updated_at) VALUES ('l1', 'c1', 1, DEFAULT), ('l2', 'c1', 2, DEFAULT)`,
    );
    expect(result.sql).toContain("VALUES (");
    expect(result.sql).not.toContain("DEFAULT)");
    expect(result.sql).not.toContain(", DEFAULT");
  });

  it("rewrites jsonb_to_recordset as json_each with extracted columns", () => {
    const result = translatePgSql(
      `SELECT l."productId", l.quantity FROM jsonb_to_recordset($1::jsonb) AS l("productId" text, quantity integer, "unitPrice" text)`,
    );
    expect(result.sql).toContain("json_each(?1)");
    expect(result.sql).toContain("json_extract(l.value, '$.productId')");
    expect(result.sql).toContain("json_extract(l.value, '$.quantity')");
    expect(result.sql).not.toContain("jsonb_to_recordset");

    const columnRows = translatePgSql(
      `SELECT x."productId", x.quantity FROM payments p0, jsonb_to_recordset(p0.order_snapshot -> 'lines') AS x("productId" text, quantity integer)`,
    );
    expect(columnRows.sql).toContain("json_each(p0.order_snapshot, '$.lines')");
  });

  it("parses aggregate and JSON object forms used by order guards", () => {
    for (const query of [
      "SELECT jsonb_object_agg(order_line_id, jsonb_build_array(quantity, line_total::text)) FROM orders",
      "SELECT concat_ws('|', member_id, lower(email)) FROM members",
      "SELECT sum(CASE WHEN cents < 0 THEN 1 ELSE 0 END) FROM ledger_entries",
    ]) {
      expect(() => translatePgSql(query)).not.toThrow();
    }
  });

  it("serializes booleans, dates, arrays, and JSON parameters for SQLite", () => {
    const date = new Date("2026-01-02T03:04:05.000Z");
    expect(serializeD1Params([true, false, date, ["a", "b"], { x: 1 }], [4])).toEqual([
      1,
      0,
      date.toISOString(),
      '["a","b"]',
      '{"x":1}',
    ]);
  });


  it("executes the guarded order-write batch shape", async () => {
    const sqlite = new DatabaseSync(":memory:");
    sqlite.exec(fs.readFileSync("d1-migrations/0000_north_pole.sql", "utf8"));
    sqlite.prepare("INSERT INTO members (member_id, full_name, email, role, orders_referent, active, pays_offline, camp_headcount, costco_membership, created_at, updated_at) VALUES ('m1','Member','m@example.com','utenti',0,1,0,1,0,'2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z')").run();
    sqlite.prepare("INSERT INTO order_cycles (cycle_id,title,shipping_mode,status,access_level,created_at,payment_mode,dates_tentative,pickup_tentative,product_order) VALUES ('c1','Cycle','fixed_per_member','open','utenti','2026-01-01T00:00:00.000Z','wallet',0,0,'alpha')").run();
    sqlite.prepare("INSERT INTO products (product_id,cycle_id,name,unit_price,sort_order,active,allergen_tags,dietary_tags) VALUES ('p1','c1','Rice','12.50',1,1,'[]','[]')").run();
    const db = drizzle({ client: createD1Client(nodeSqliteD1(sqlite)) as never });
    const now = new Date("2026-01-02T03:04:05.000Z");
    await db.batch([
      db.execute(sql`SELECT 1 / (CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS open_guard FROM order_cycles WHERE cycle_id = ${"c1"} FOR UPDATE`),
      db.delete(orders).where(eq(orders.cycleId, "c1")),
      db.insert(orders).values({ orderLineId: "l1", cycleId: "c1", memberId: "m1", productId: "p1", quantity: 2, unitPriceSnapshot: "12.50", lineTotal: "25.00", updatedAt: now }),
    ]);
    expect((await db.select().from(orders)).map((row) => row.lineTotal)).toEqual(["25.00"]);
    await expect(
      db.batch([db.execute(sql`SELECT 1 / (CASE WHEN status = 'closed' THEN 1 ELSE 0 END) AS closed_guard FROM order_cycles WHERE cycle_id = ${"c1"} FOR UPDATE`)]),
    ).rejects.toThrow();
  });

});

describe("D1 client", () => {
  it("executes Drizzle reads and writes against SQLite", async () => {
    const sqlite = new DatabaseSync(":memory:");
    sqlite.exec(fs.readFileSync("d1-migrations/0000_north_pole.sql", "utf8"));
    const client = createD1Client(nodeSqliteD1(sqlite));
    const db = drizzle({ client: client as never });
    const now = new Date("2026-01-02T03:04:05.000Z");
    await db.insert(authUsers).values({ id: "u1", email: "Test@Example.com", name: "Test", emailVerified: true, createdAt: now, updatedAt: now });
    const rows = await db.select().from(authUsers).where(eq(authUsers.id, "u1"));
    expect(rows).toHaveLength(1);
    expect(rows[0].emailVerified).toBe(true);
    expect(rows[0].createdAt).toEqual(now);
    await db.batch([
      db.insert(authUsers).values({ id: "u2", email: "two@example.com", name: "Two", emailVerified: false, createdAt: now, updatedAt: now }),
      db.delete(authUsers).where(eq(authUsers.id, "u1")),
    ]);
    expect((await db.select().from(authUsers)).map((row) => row.id)).toEqual(["u2"]);
  });


  it("executes the guarded order-write batch shape", async () => {
    const sqlite = new DatabaseSync(":memory:");
    sqlite.exec(fs.readFileSync("d1-migrations/0000_north_pole.sql", "utf8"));
    sqlite.prepare("INSERT INTO members (member_id, full_name, email, role, orders_referent, active, pays_offline, camp_headcount, costco_membership, created_at, updated_at) VALUES ('m1','Member','m@example.com','utenti',0,1,0,1,0,'2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z')").run();
    sqlite.prepare("INSERT INTO order_cycles (cycle_id,title,shipping_mode,status,access_level,created_at,payment_mode,dates_tentative,pickup_tentative,product_order) VALUES ('c1','Cycle','fixed_per_member','open','utenti','2026-01-01T00:00:00.000Z','wallet',0,0,'alpha')").run();
    sqlite.prepare("INSERT INTO products (product_id,cycle_id,name,unit_price,sort_order,active,allergen_tags,dietary_tags) VALUES ('p1','c1','Rice','12.50',1,1,'[]','[]')").run();
    const db = drizzle({ client: createD1Client(nodeSqliteD1(sqlite)) as never });
    const now = new Date("2026-01-02T03:04:05.000Z");
    await db.batch([
      db.execute(sql`SELECT 1 / (CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS open_guard FROM order_cycles WHERE cycle_id = ${"c1"} FOR UPDATE`),
      db.delete(orders).where(eq(orders.cycleId, "c1")),
      db.insert(orders).values({ orderLineId: "l1", cycleId: "c1", memberId: "m1", productId: "p1", quantity: 2, unitPriceSnapshot: "12.50", lineTotal: "25.00", updatedAt: now }),
    ]);
    expect((await db.select().from(orders)).map((row) => row.lineTotal)).toEqual(["25.00"]);
    await expect(
      db.batch([db.execute(sql`SELECT 1 / (CASE WHEN status = 'closed' THEN 1 ELSE 0 END) AS closed_guard FROM order_cycles WHERE cycle_id = ${"c1"} FOR UPDATE`)]),
    ).rejects.toThrow();
  });

});
