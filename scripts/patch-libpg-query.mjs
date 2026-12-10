import fs from "node:fs";

const file = "node_modules/libpg-query/wasm/index.js";
if (!fs.existsSync(file)) process.exit(0);
const source = fs.readFileSync(file, "utf8");
const eager = "instantiate();\n// An exception out of a WASM call";
const lazy = "// Instantiation is lazy: Cloudflare Workers cannot read the WASM file at\n// this module's bundled /ROOT path. loadModule({ wasm }) or the first parse\n// call still initializes it explicitly.\n// An exception out of a WASM call";
if (source.includes(lazy)) process.exit(0);
if (!source.includes(eager)) throw new Error("libpg-query eager instantiation anchor not found");
fs.writeFileSync(file, source.replace(eager, lazy));
console.log("patched libpg-query lazy WASM initialization");
