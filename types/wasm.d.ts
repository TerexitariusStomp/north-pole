declare module "*.wasm" {
  const wasm: WebAssembly.Module | Uint8Array;
  export default wasm;
}
