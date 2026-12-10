type Compile = (typeof import("pg-to-sqlite"))["compile"];

async function parserWasm(): Promise<WebAssembly.Module | Uint8Array> {
  if (globalThis.navigator?.userAgent === "Cloudflare-Workers") {
    const wasm = (globalThis as { __NP_LIBPG_QUERY_WASM__?: WebAssembly.Module }).__NP_LIBPG_QUERY_WASM__;
    if (!wasm) throw new Error("libpg-query WASM module missing from the OpenNext worker");
    return wasm;
  }
  const [{ readFileSync }, { createRequire }, { dirname, join }] = await Promise.all([
    import("node:fs"),
    import("node:module"),
    import("node:path"),
  ]);
  const require = createRequire(import.meta.url);
  const packageJson = require.resolve("libpg-query/package.json");
  return readFileSync(join(dirname(packageJson), "wasm/libpg-query.wasm"));
}

async function loadCompiler(): Promise<Compile> {
  const [{ loadModule }, wasm] = await Promise.all([import("libpg-query"), parserWasm()]);
  await loadModule({ wasm });
  return (await import("pg-to-sqlite")).compile;
}

const compile = await loadCompiler();

export type TranslatedSql = {
  sql: string;
  arrayParamNumbers: number[];
};

const UUID_SQL =
  "(lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || " +
  "substr(lower(hex(randomblob(2))), 2) || '-' || printf('%x', 8 + (abs(random()) % 4)) || " +
  "substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))))";

const UTC_TIMESTAMP = "(strftime('%Y-%m-%dT%H:%M:%fZ','now'))";

function removePgCasts(sql: string): string {
  let out = "";
  let i = 0;
  let quote: string | null = null;
  while (i < sql.length) {
    const ch = sql[i];
    if (quote) {
      out += ch;
      if (ch === quote) {
        if (sql[i + 1] === quote) {
          out += sql[i + 1];
          i += 2;
          continue;
        }
        quote = null;
      }
      i++;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      out += ch;
      i++;
      continue;
    }
    if (ch === ":" && sql[i + 1] === ":") {
      i += 2;
      while (/\s/.test(sql[i] ?? "")) i++;
      if (sql.slice(i, i + 11).toLowerCase() === "pg_catalog.") i += 11;
      while (/[a-zA-Z0-9_]/.test(sql[i] ?? "")) i++;
      if (sql[i] === "(") {
        let depth = 0;
        do {
          if (sql[i] === "(") depth++;
          if (sql[i] === ")") depth--;
          i++;
        } while (i < sql.length && depth > 0);
      }
      if (sql[i] === "[" && sql[i + 1] === "]") i += 2;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

function replaceLockingClauses(sql: string): string {
  return sql.replace(
    /\s+FOR\s+(?:UPDATE|SHARE)(?:\s+OF\s+[A-Za-z_][\w]*(?:\s*,\s*[A-Za-z_][\w]*)*)?(?:\s+SKIP\s+LOCKED|\s+NOWAIT)?/gi,
    "",
  );
}

function replaceDistinctFrom(sql: string): string {
  const operand = /[A-Za-z_][\w.]*|\$\d+|\([^()\n]*\)/.source;
  return sql
    .replace(new RegExp(`(${operand})\\s+IS\\s+NOT\\s+DISTINCT\\s+FROM\\s+(${operand})`, "gi"), "$1 IS $2")
    .replace(new RegExp(`(${operand})\\s+IS\\s+DISTINCT\\s+FROM\\s+(${operand})`, "gi"), "$1 IS NOT $2");
}

function intervalModifier(unit: string, value: string, sign: "-" | "+"): string {
  const name = unit === "mins" ? "minutes" : unit === "day" || unit === "days" ? "days" : unit === "hours" ? "hours" : "minutes";
  if (/^-?\d+(?:\.\d+)?$/.test(value.trim())) {
    const n = Number(value);
    return `'${sign === "-" ? "-" : "+"}${Math.abs(n)} ${name}'`;
  }
  return `('${sign === "-" ? "-" : "+"}' || (${value}) || ' ${name}')`;
}

function rewriteMakeIntervals(sql: string): string {
  const simple = /(?:[A-Za-z_][\w.]*|\$\d+|CURRENT_TIMESTAMP|CAST\(\$\d+ AS text\))/.source;
  let out = sql;
  for (const unit of ["mins", "days", "hours"] as const) {
    for (const sign of ["-", "+"] as const) {
      const re = new RegExp(`(${simple})\\s*\\${sign}\\s*make_interval\\(${unit}\\s*=>\\s*([^)]+)\\)`, "gi");
      out = out.replace(re, (_match, left: string, value: string) => {
        const input = left.replace(/^CAST\((\$\d+) AS text\)$/i, "$1");
        const body = input === "CURRENT_TIMESTAMP" ? "'now'" : input;
        return `(strftime('%Y-%m-%dT%H:%M:%fZ',${body},${intervalModifier(unit, value, sign)}))`;
      });
    }
  }
  return out;
}

function rewriteLiteralIntervals(sql: string): string {
  const simple = /(?:[A-Za-z_][\w.]*|\$\d+|CURRENT_TIMESTAMP|CAST\(\$\d+ AS text\))/.source;
  let out = sql;
  const re = new RegExp(`(${simple})\\s*([+-])\\s*'(\\d+(?:\\.\\d+)?)\\s+(days?|hours?|minutes?)'`, "gi");
  out = out.replace(re, (_match, left: string, sign: string, amount: string, unit: string) => {
    const input = left.replace(/^CAST\((\$\d+) AS text\)$/i, "$1");
    const body = input === "CURRENT_TIMESTAMP" ? "'now'" : input;
    const name = unit.startsWith("day") ? "days" : unit.startsWith("hour") ? "hours" : "minutes";
    return `(strftime('%Y-%m-%dT%H:%M:%fZ',${body},'${sign}${amount} ${name}'))`;
  });
  return out;
}

function rewriteGuardedDivision(sql: string): string {
  // PostgreSQL raises on 1/0; SQLite returns NULL. The guard shape is a CASE
  // whose false branch must therefore raise through invalid JSON instead.
  return sql.replace(/1\s*\/\s*\(CASE\s+WHEN([\s\S]*?)THEN\s*1\s*ELSE\s*0\s*END\)/gi, (_match, condition: string) => {
    return `(CASE WHEN${condition}THEN 1 ELSE json('north-pole integrity guard failed') END)`;
  }).replace(/1\s*\/\s*\(SELECT\s+count\(\*\)([\s\S]*?)\)/gi, (_match, condition: string) => {
    return `(CASE WHEN (SELECT count(*)${condition}) > 0 THEN 1 ELSE json('north-pole integrity guard failed') END)`;
  });
}


function splitTopLevel(input: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) {
        if (input[i + 1] === quote) i++;
        else quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"') quote = ch;
    else if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (ch === "," && depth === 0) {
      parts.push(input.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(input.slice(start).trim());
  return parts;
}

function matchingParen(input: string, open: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = open; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) {
        if (input[i + 1] === quote) i++;
        else quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"') quote = ch;
    else if (ch === "(") depth++;
    else if (ch === ")") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

// PostgreSQL allows DEFAULT inside a VALUES row; SQLite only allows it for
// an entire INSERT. Drizzle emits the per-column form for omitted optional
// fields, so remove columns that are DEFAULT in every row instead.
function rewriteInsertDefaults(sql: string): string {
  if (!/^\s*INSERT\s+INTO/i.test(sql)) return sql;
  const columnsOpen = sql.indexOf("(");
  if (columnsOpen < 0) return sql;
  const columnsClose = matchingParen(sql, columnsOpen);
  if (columnsClose < 0) return sql;
  const valuesKeyword = sql.slice(columnsClose + 1).match(/^\s*VALUES\b/i);
  if (!valuesKeyword) return sql;
  let cursor = columnsClose + 1 + valuesKeyword[0].length;
  const rows: string[][] = [];
  let rowsEnd = cursor;
  while (true) {
    while (/\s/.test(sql[cursor] ?? "")) cursor++;
    if (sql[cursor] !== "(") break;
    const close = matchingParen(sql, cursor);
    if (close < 0) return sql;
    rows.push(splitTopLevel(sql.slice(cursor + 1, close)));
    rowsEnd = close + 1;
    let next = rowsEnd;
    while (/\s/.test(sql[next] ?? "")) next++;
    if (sql[next] !== ",") {
      rowsEnd = next;
      break;
    }
    cursor = next + 1;
  }
  if (!rows.length || rows.some((values) => values.length !== rows[0].length)) return sql;
  const columns = splitTopLevel(sql.slice(columnsOpen + 1, columnsClose));
  if (columns.length !== rows[0].length || !rows.some((values) => values.some((value) => /^DEFAULT$/i.test(value)))) return sql;
  const defaultIndexes = new Set<number>();
  for (let index = 0; index < columns.length; index++) {
    if (rows.every((values) => /^DEFAULT$/i.test(values[index]))) defaultIndexes.add(index);
    else if (rows.some((values) => /^DEFAULT$/i.test(values[index]))) {
      throw new Error("SQLite translation cannot rewrite mixed DEFAULT values in a multi-row INSERT");
    }
  }
  if (!defaultIndexes.size) return sql;
  const restAfterValues = sql.slice(rowsEnd).trimStart();
  const table = sql.slice(sql.match(/^\s*INSERT\s+INTO/i)?.[0].length ?? 0, columnsOpen).trim();
  const keptColumns = columns.filter((_column, index) => !defaultIndexes.has(index));
  if (!keptColumns.length) {
    if (rows.length !== 1) throw new Error("SQLite translation cannot rewrite an all-DEFAULT multi-row INSERT");
    return `INSERT INTO ${table} DEFAULT VALUES ${restAfterValues}`.trim();
  }
  const keptRows = rows.map((values) => `(${values.filter((_value, index) => !defaultIndexes.has(index)).join(", ")})`);
  return `INSERT INTO ${table} (${keptColumns.join(", ")}) VALUES ${keptRows.join(", ")} ${restAfterValues}`.trim();
}

function rewriteParameterNumbers(sql: string): string {
  let out = "";
  let quote: string | null = null;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (quote) {
      out += ch;
      if (ch === quote) {
        if (sql[i + 1] === quote) {
          out += sql[i + 1];
          i++;
        } else quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      out += ch;
      continue;
    }
    if (ch === "$" && /[0-9]/.test(sql[i + 1] ?? "")) {
      let end = i + 1;
      while (/[0-9]/.test(sql[end] ?? "")) end++;
      out += `?${sql.slice(i + 1, end)}`;
      i = end - 1;
      continue;
    }
    out += ch;
  }
  return out;
}

function postprocess(sql: string): string {
  let out = removePgCasts(sql);
  out = rewriteInsertDefaults(out);
  out = out.replace(/\bnp_uuid\s*\(\s*\)/gi, UUID_SQL);
  out = out.replace(/\bnp_greatest\s*\(/gi, "max(");
  out = out.replace(/\bnp_least\s*\(/gi, "min(");
  out = rewriteMakeIntervals(out);
  out = rewriteLiteralIntervals(out);
  out = out.replace(/\bCURRENT_TIMESTAMP\b/g, UTC_TIMESTAMP);
  out = out.replace(/\bnp_utc_timestamp\s*\(\s*\)/gi, UTC_TIMESTAMP);
  out = replaceDistinctFrom(out);
  out = replaceLockingClauses(out);
  out = rewriteGuardedDivision(out);
  return rewriteParameterNumbers(out);
}


// PostgreSQL expands a JSON array into rows with jsonb_to_recordset. SQLite's
// json_each exposes one `value` column instead, so rewrite the table function
// before parsing and remember which alias columns must become json_extract
// expressions after the rewrite.
function rewriteJsonbToRecordset(sql: string): { sql: string; refs: Array<{ alias: string; column: string }> } {
  const refs: Array<{ alias: string; column: string }> = [];
  const re = /jsonb_to_recordset\s*\(\s*([^()]+?)\s*\)\s+AS\s+([A-Za-z_][\w]*)\s*\(([^)]*)\)/gi;
  const rewritten = sql.replace(re, (_match, rawArg: string, alias: string, rawColumns: string) => {
    const arg = rawArg.trim().replace(/::\s*jsonb\s*$/i, "").trim();
    const pathMatch = arg.match(/^\(?\s*([A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*)?)\s*->>?\s*'([^']+)'\s*\)?$/i);
    const source = pathMatch
      ? `json_each(${pathMatch[1]}, '$.${pathMatch[2]}')`
      : `json_each(${arg})`;
    for (const part of splitTopLevel(rawColumns)) {
      const column = part.trim().match(/^"?([A-Za-z_][\w]*)"?/i)?.[1];
      if (column) refs.push({ alias, column });
    }
    return `${source} AS ${alias}`;
  });
  return { sql: rewritten, refs };
}

function replaceJsonExtractRefs(sql: string, refs: readonly { alias: string; column: string }[]): string {
  let out = sql;
  for (const { alias, column } of refs) {
    const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`\\b${escape(alias)}\\s*\\.\\s*(?:"${escape(column)}"|${escape(column)})(?!\\w)`, "gi");
    out = out.replace(re, `json_extract(${alias}.value,'$.${column}')`);
  }
  return out;
}

export function translatePgSql(pgSql: string): TranslatedSql {
  let input = pgSql;
  input = input.replace(/\bgen_random_uuid\s*\(\s*\)/gi, "np_uuid()");
  input = input.replace(/\b(greatest|least)\s*\(/gi, (_m, name: string) => `np_${name.toLowerCase()}(`);
  input = input.replace(/\(?\s*now\s*\(\s*\)\s+at\s+time\s+zone\s+(['"])UTC\1\s*\)?/gi, "np_utc_timestamp()");
  const recordset = rewriteJsonbToRecordset(input);
  input = replaceJsonExtractRefs(recordset.sql, recordset.refs);
  const compiled = compile(input, { strict: true });
  return { sql: postprocess(compiled.sql), arrayParamNumbers: compiled.arrayParamNumbers };
}

export function serializeD1Params(params: readonly unknown[], arrayParamNumbers: readonly number[] = []): unknown[] {
  const arrayParams = new Set(arrayParamNumbers);
  return params.map((value, index) => {
    if (arrayParams.has(index + 1)) return JSON.stringify(value ?? []);
    if (value === undefined) return null;
    if (value instanceof Date) return value.toISOString();
    if (typeof value === "boolean") return value ? 1 : 0;
    if (typeof value === "bigint") {
      if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) return value.toString();
      return Number(value);
    }
    if (Array.isArray(value)) return JSON.stringify(value);
    if (value instanceof Uint8Array) return value;
    if (value !== null && typeof value === "object") return JSON.stringify(value);
    return value;
  });
}
