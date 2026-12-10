import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const outDir = path.join(root, ".open-next");
const workerPath = path.join(outDir, "worker.js");
if (!fs.existsSync(workerPath)) throw new Error(".open-next/worker.js not found; run the OpenNext build first");

// workerd forbids WebAssembly.compile(bytes), so the parser WASM cannot be
// embedded as data in the Next handler. Copy it beside the Worker entrypoint:
// Wrangler then uploads it as a compiled WebAssembly module.
fs.copyFileSync(path.join(root, "node_modules/libpg-query/wasm/libpg-query.wasm"), path.join(outDir, "libpg-query.wasm"));
const prelude = `import libpgQueryWasm from "./libpg-query.wasm";\nglobalThis.__NP_LIBPG_QUERY_WASM__ = libpgQueryWasm;\n`;
const worker = fs.readFileSync(workerPath, "utf8");
if (!worker.includes("__NP_LIBPG_QUERY_WASM__")) fs.writeFileSync(workerPath, `${prelude}${worker}`);
console.log("prepared OpenNext WASM modules");
