// @mode: js
// @verdict: not-yet
// @code: STA1214

const bytes = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
export async function compileWasm() {
  return WebAssembly.compile(bytes);
}