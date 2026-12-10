#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import {} from "node:path";

const mode = process.argv[2];
const BASE = "b59b005f6609312eeaabea6e65b7f00e494e36fb";
const EXTS = new Set([".ts",".tsx",".js",".jsx",".mjs",".cjs",".mts",".cts",".css",".sql",".html",".sh",".json",".yml",".yaml",".toml"]);
const SKIP = /(^|\/)(node_modules|\.next|\.open-next|dist|build|coverage|\.wrangler)(\/|$)|package-lock\.json$|pnpm-lock\.yaml$|yarn\.lock$/;
const ext = (p) => p.slice(p.lastIndexOf(".")).toLowerCase();
const source = (p) => EXTS.has(ext(p)) && !SKIP.test(p);
const git = (args) => execFileSync("git", args, { encoding: "utf8" });
const nonblank = (p) => {
  try { return readFileSync(p, "utf8").split(/\r?\n/).filter((l) => l.trim()).length; }
  catch { return 0; }
};

function budget() {
  let added = 0;
  for (const line of git(["diff", "--numstat", "-M", BASE, "--"]).split("\n")) {
    const [a, , file] = line.trim().split(/\s+/, 3);
    if (file && /^\d+$/.test(a) && source(file)) added += Number(a);
  }
  const tracked = git(["ls-files"]).trim().split("\n").filter(Boolean);
  const untracked = git(["ls-files", "--others", "--exclude-standard"]).trim().split("\n").filter(Boolean);
  let total = 0;
  for (const p of new Set([...tracked, ...untracked])) if (source(p)) total += nonblank(p);
  for (const p of untracked) if (source(p) && !tracked.includes(p)) added += nonblank(p);
  const pct = total ? (added / total) * 100 : 0;
  console.log(`custom-code: ${added} authored lines / ${total} source lines = ${pct.toFixed(2)}%`);
  if (pct >= 5) { console.error("custom-code budget exceeded"); process.exit(1); }
  if (pct > 4.3) console.error("warning: custom-code budget buffer is below 0.7 percentage points");
}

function licenseText(value) {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(licenseText).join(" AND ");
  return value.type || value.license || "";
}
function allowedOne(raw) {
  const s = raw.trim().replace(/[()+*]/g, "").replace(/^License\s+/i, "").replace(/-/g, " ").replace(/\s+/g, " ").toLowerCase();
  if (!s || /unknown|unlicensed|proprietary|non.?commercial|\bnc\b/.test(s)) return false;
  if (/\b(agpl|gpl|lgpl)\s+[0-9]/.test(s)) return true;
  return ["mit","mit x11","apache 2.0","isc","bsd","bsd 2 clause","bsd 3 clause","mpl 2.0","mplv2","cc0 1.0","cc by 4.0","unlicense","0bsd","zlib","python 2.0","unicode dfs 2016","blueoak 1.0.0"].some((x) => s === x || s.startsWith(x + " "));
}
function allowed(expr) {
  return expr.split(/\s+OR\s+/i).some((branch) => branch.split(/\s+AND\s+/i).every((part) => allowedOne(part)));
}
const repositoryOverrides = new Map([
  ["@dotenvx/providers@0.3.13", "https://github.com/dotenvx/dotenvx"],
  ["@isaacs/nonrecursive-glob-match@1.1.0", "https://github.com/isaacs/nonrecursive-glob-match"],
  ["client-only@0.0.1", "https://github.com/vercel/next.js/tree/canary/packages/next/src/compiled/client-only"],
]);
function license(printInventory = false) {
  if (!existsSync("node_modules")) { console.error("license-check: run npm ci first"); process.exit(1); }
  const bad = [], seen = new Map();
  const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
  for (const path of Object.keys(lock.packages ?? {})) {
    if (!path.startsWith("node_modules/")) continue;
    const file = `${path}/package.json`;
    if (!existsSync(file)) continue;
    try {
      const pkg = JSON.parse(readFileSync(file, "utf8"));
      if (!pkg.name || !pkg.version) continue;
      const key = `${pkg.name}@${pkg.version}`, lic = licenseText(pkg.license ?? pkg.licenses);
      const repository = (typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url ?? "")
        || repositoryOverrides.get(key) || "";
      if (!seen.has(key)) seen.set(key, { license: lic || "UNKNOWN", repository });
      if (!allowed(lic)) bad.push(`${key}: ${lic || "UNKNOWN"}`);
    } catch {}
  }
  const root = JSON.parse(readFileSync("package.json", "utf8"));
  if (!existsSync("LICENSE")) bad.push("root package: missing LICENSE");
  const copyleft = [...seen.entries()].filter(([, meta]) => /\b(AGPL|GPL|LGPL|MPL)/i.test(meta.license));
  const conditional = [...seen.entries()].filter(([, meta]) => /\b(FSL|BUSL|SSPL)/i.test(meta.license));
  console.log(`license-check: audited ${seen.size} installed packages (${root.name})`);
  console.log(`license-check: copyleft packages ${copyleft.length}; conditional-use packages ${conditional.length}`);
  if (conditional.length) console.warn(`license-check: review conditional-use terms: ${conditional.map(([name]) => name).join(", ")}`);
  if (printInventory) {
    console.log("package\tlicense\trepository");
    for (const [name, meta] of [...seen.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      console.log(`${name}\t${meta.license}\t${meta.repository || "REPOSITORY_NOT_DECLARED"}`);
    }
  }
  const directNames = new Set([...Object.keys(root.dependencies ?? {}), ...Object.keys(root.devDependencies ?? {})]);
  for (const name of directNames) {
    const file = `node_modules/${name}/package.json`;
    if (!existsSync(file)) {
      bad.push(`${name}: direct dependency is not installed`);
      continue;
    }
    try {
      const pkg = JSON.parse(readFileSync(file, "utf8"));
      if (!(typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url)) {
        bad.push(`${name}: direct dependency has no repository metadata`);
      }
    } catch {
      bad.push(`${name}: direct dependency manifest is unreadable`);
    }
  }
  if (bad.length) { console.error([...new Set(bad)].sort().join("\n")); process.exit(1); }
  console.log("license-check: OK");
}

if (mode === "budget") budget();
else if (mode === "license") license();
else if (mode === "license-inventory") license(true);
else { console.error("usage: node scripts/oss-gates.mjs <budget|license>"); process.exit(2); }
