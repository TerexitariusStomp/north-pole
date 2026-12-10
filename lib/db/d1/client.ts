import { PgBoolean } from "drizzle-orm/pg-core";
import { serializeD1Params, translatePgSql } from "./sql";

// SQLite stores booleans as 0/1. Neon returns real booleans and PgBoolean has
// no decoder of its own, so teach the pg column decoder the two SQLite values.
const booleanDecoder = PgBoolean.prototype.mapFromDriverValue;
PgBoolean.prototype.mapFromDriverValue = function mapBooleanFromDriverValue(value: unknown) {
  if (typeof value === "number") return value !== 0;
  if (value === "true" || value === "t") return true;
  if (value === "false" || value === "f") return false;
  return booleanDecoder.call(this, value);
};

export type D1ResultLike = {
  results?: Record<string, unknown>[];
  meta?: Record<string, unknown>;
};

export type D1PreparedLike = {
  bind: (...values: unknown[]) => D1PreparedLike;
  all: () => Promise<D1ResultLike>;
  run?: () => Promise<D1ResultLike>;
  raw?: () => Promise<unknown[][]>;
};

export type D1DatabaseLike = {
  prepare: (sql: string) => D1PreparedLike;
  batch: (statements: D1PreparedLike[]) => Promise<D1ResultLike[]>;
};

type QueryOptions = {
  arrayMode?: boolean;
  fullResults?: boolean;
  authToken?: unknown;
};

type QueryResult = {
  rows: unknown[];
  fields: unknown[];
  rowCount: number;
  command: string;
};

const translationCache = new Map<string, ReturnType<typeof translatePgSql>>();

function translated(sql: string): ReturnType<typeof translatePgSql> {
  const cached = translationCache.get(sql);
  if (cached) return cached;
  const result = translatePgSql(sql);
  translationCache.set(sql, result);
  return result;
}

function commandOf(sql: string): string {
  return (sql.trim().match(/^\w+/)?.[0] ?? "").toUpperCase();
}

function rowCount(result: D1ResultLike, rows: unknown[]): number {
  const meta = result.meta ?? {};
  const changes = meta.changes ?? meta.rows_written;
  if (typeof changes === "number") return changes;
  return rows.length;
}

function objectRowsToArrays(rows: Record<string, unknown>[]): unknown[][] {
  if (!rows.length) return [];
  const keys = Object.keys(rows[0]);
  return rows.map((row) => keys.map((key) => row[key]));
}

export function createD1Client(database: D1DatabaseLike) {
  async function execute(sql: string, params: readonly unknown[] = [], options: QueryOptions = {}): Promise<QueryResult> {
    const query = translated(sql);
    const values = serializeD1Params(params, query.arrayParamNumbers);
    const statement = database.prepare(query.sql).bind(...values);
    const arrayMode = options.arrayMode === true;
    let rows: unknown[];
    let meta: D1ResultLike["meta"] = {};
    if (arrayMode && statement.raw) {
      rows = await statement.raw();
    } else {
      const result = await statement.all();
      const objects = result.results ?? [];
      rows = arrayMode ? objectRowsToArrays(objects) : objects;
      meta = result.meta ?? {};
    }
    return { rows, fields: [], rowCount: rowCount({ meta }, rows), command: commandOf(query.sql) };
  }

  class LazyQuery implements PromiseLike<QueryResult> {
    private promise: Promise<QueryResult> | null = null;
    constructor(private readonly sql: string, private readonly params: readonly unknown[], private readonly options: QueryOptions) {}
    private run(): Promise<QueryResult> {
      this.promise ??= execute(this.sql, this.params, this.options);
      return this.promise;
    }
    then<TResult1 = QueryResult, TResult2 = never>(
      onfulfilled?: ((value: QueryResult) => TResult1 | PromiseLike<TResult1>) | null,
      onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
    ): Promise<TResult1 | TResult2> {
      return this.run().then(onfulfilled, onrejected);
    }
    catch<TResult = never>(onrejected?: ((reason: unknown) => TResult | PromiseLike<TResult>) | null): Promise<QueryResult | TResult> {
      return this.run().catch(onrejected);
    }
    finally(onfinally?: (() => void) | null): Promise<QueryResult> {
      return this.run().finally(onfinally ?? undefined);
    }
  }

  function query(sql: string, params: readonly unknown[] = [], options: QueryOptions = {}) {
    return new LazyQuery(sql, params, options);
  }

  async function transaction(queries: readonly LazyQuery[]): Promise<QueryResult[]> {
    const prepared = queries.map((item) => {
      const queryText = translated(item["sql"]);
      return database.prepare(queryText.sql).bind(...serializeD1Params(item["params"], queryText.arrayParamNumbers));
    });
    const results = await database.batch(prepared);
    return results.map((result, index) => {
      const objects = result.results ?? [];
      const rows = queries[index]["options"].arrayMode ? objectRowsToArrays(objects) : objects;
      return { rows, fields: [], rowCount: rowCount(result, rows), command: commandOf(translated(queries[index]["sql"]).sql) };
    });
  }

  return { query, transaction };
}
