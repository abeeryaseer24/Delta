import data from './core.wasm?inline';
/** Loads the Rust core. Source is in /core, rebuilt with "npm run core". */
interface Core {
  memory: WebAssembly.Memory; open(w: number, h: number, dx: number): void; ptr(which: number): number; kinds(): number; time(): number; settle(): void; restart(): void; safe_step(): number;
  step(count: number, dt: number, sea: number, out: number, river: number, rain: number, wash: number): void; paint(): void; volume(): number; links(n: number): number; moved(): number; reserve(bytes: number): void;
}
const bytes = Uint8Array.from(atob(data.slice(data.indexOf(',') + 1)), c => c.charCodeAt(0));
export const core = (await WebAssembly.instantiate(bytes)).instance.exports as unknown as Core;
core.reserve(16 << 20); // growing later would cut off arrays shared with the page
export const floats = (at: number, n: number) => new Float32Array(core.memory.buffer, at, n);
