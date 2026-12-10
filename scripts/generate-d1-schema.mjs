import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { compile } from "pg-to-sqlite";

const root = process.cwd();
const outDir = path.join(root, "d1-migrations");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "north-pole-ddl-"));
execFileSync(path.join(root, "node_modules", ".bin", "drizzle-kit"), [
  "generate",
  "--schema",
  "lib/db/schema.ts",
  "--dialect",
  "postgresql",
  "--out",
  tmp,
], { cwd: root, stdio: "pipe" });
const migration = fs.readdirSync(tmp).find((name) => name.endsWith(".sql"));
if (!migration) throw new Error("drizzle-kit did not generate a schema migration");
const source = fs.readFileSync(path.join(tmp, migration), "utf8");
const statements = source.split("--> statement-breakpoint").map((part) => part.trim()).filter(Boolean);

const fkPattern = /^ALTER TABLE "([^"]+)" ADD CONSTRAINT "([^"]+)" FOREIGN KEY \("([^"]+)"\) REFERENCES "public"\."([^"]+)"\("([^"]+)"\) ON DELETE ([a-z ]+?) ON UPDATE [a-z ]+;?$/is;
const foreignKeys = new Map();
const kept = [];
for (const statement of statements) {
  const fk = statement.match(fkPattern);
  if (fk) {
    const [, table, name, column, refTable, refColumn, action] = fk;
    if (!foreignKeys.has(table)) foreignKeys.set(table, []);
    foreignKeys.get(table).push(`CONSTRAINT "${name}" FOREIGN KEY ("${column}") REFERENCES "${refTable}"("${refColumn}") ON DELETE ${action.toUpperCase()}`);
  } else {
    kept.push(statement);
  }
}

function injectForeignKeys(statement) {
  const match = statement.match(/^CREATE TABLE "([^"]+)"/i);
  if (!match || !foreignKeys.has(match[1])) return statement;
  const constraints = foreignKeys.get(match[1]);
  const close = statement.lastIndexOf(");");
  if (close < 0) throw new Error(`cannot inject foreign keys into ${match[1]}`);
  const body = statement.slice(0, close).trimEnd();
  const separator = body.endsWith(",") ? "" : ",";
  return `${body}${separator}\n\t${constraints.join(",\n\t")}\n);`;
}

function stripCasts(sql) {
  let out = "";
  let i = 0;
  let quote = null;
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
      while (/\s/.test(sql[i] ?? "")) i++;
      if (sql[i] === "(") {
        let depth = 0;
        do {
          if (sql[i] === "(") depth++;
          if (sql[i] === ")") depth--;
          i++;
        } while (i < sql.length && depth > 0);
      }
      while (/\s/.test(sql[i] ?? "")) i++;
      if (sql[i] === "[" && sql[i + 1] === "]") i += 2;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

function sqliteDdl(pgSql) {
  const compiled = compile(pgSql, { strict: true }).sql;
  let sql = stripCasts(compiled);
  sql = sql.replace(/\bchar_length\s*\(/gi, "length(");
  sql = sql.replace(/\bjsonb_typeof\s*\(/gi, "json_type(");
  sql = sql.replace(/^(\s*[A-Za-z_][\w]*\s+)numeric\b/gim, "$1text");
  sql = sql.replace(/DEFAULT\s+CURRENT_TIMESTAMP\b/g, "DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))");
  return sql;
}

const ddl = [];
for (const original of kept) {
  const withKeys = injectForeignKeys(original);
  const sqlite = sqliteDdl(withKeys);
  if (/^ALTER TABLE/i.test(sqlite)) throw new Error(`unsupported DDL survived translation: ${sqlite.slice(0, 160)}`);
  ddl.push(sqlite);
}

const ledgerColumns = [
  "entry_id", "member_id", "entry_date", "type", "amount", "cycle_id", "note", "created_by", "created_at", "updated_at", "updated_by",
  "payment_id", "method", "external_ref", "refund_id", "reverses", "replaces", "counterpart",
];
const unchanged = ledgerColumns.map((column) => `OLD.${column} IS NEW.${column}`).join("\n    AND ");
ddl.push(`CREATE TRIGGER ledger_entries_append_only_update
BEFORE UPDATE ON ledger_entries
FOR EACH ROW
WHEN NOT (OLD.reversed_by IS NULL AND NEW.reversed_by IS NOT NULL AND ${unchanged})
BEGIN
  SELECT RAISE(ABORT, 'ledger_entries is append-only');
END`);
ddl.push(`CREATE TRIGGER ledger_entries_append_only_delete
BEFORE DELETE ON ledger_entries
FOR EACH ROW
BEGIN
  SELECT RAISE(ABORT, 'ledger_entries is append-only');
END`);
ddl.push(`CREATE TRIGGER order_cycles_fee_frozen
BEFORE UPDATE OF handling_fee_type, handling_fee_value ON order_cycles
FOR EACH ROW
WHEN OLD.status NOT IN ('open', 'planned')
  AND (NEW.handling_fee_type IS NOT OLD.handling_fee_type OR NEW.handling_fee_value IS NOT OLD.handling_fee_value)
BEGIN
  SELECT RAISE(ABORT, 'the handling fee cannot change once the cycle is closed');
END`);

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "0000_north_pole.sql"), `${ddl.join(";\n--> statement-breakpoint\n")};\n`);
fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify({ generatedAt: new Date().toISOString(), statements: ddl.length, source: migration }, null, 2));
console.log(`generated ${ddl.length} SQLite statements in ${outDir}`);
