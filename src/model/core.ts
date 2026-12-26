import data from './core.wasm?inline';
/** Loads the Rust core. Source is in /core, rebuilt with "npm run core". */
interface Core {
  memory: WebAssembly.Memory; open(w: number, h: number, dx: number): void; ptr(which: number): number; kinds(): number; time(): number; settle(): void; restart(): void; safe_step(): number;
  step(count: number, dt: number, sea: number, out: number, river: number, rain: number, wash: number): void; paint(): void; volume(): number; links(n: number): number; moved(): number; reserve(bytes: number): void;
  bay_open(w: number, h: number, d: number, lon0: number, lat0: number): void; bay_ptr(k: number): number; bay_calm(): void; bay_time(): number; bay_storm(lon: number, lat: number, drop: number, rm: number, b: number, vx: number, vy: number): void; bay_step(count: number, dt: number, tide: number, rough: number): void; bay_volume(): number;
  braid_open(w: number, h: number, slope: number, seed: number): void; braid_ptr(k: number): number; braid_step(count: number, flow: number, plants: number, inlet: number): void;
  fan_open(w: number, h: number, inlet: number, wall: number, h0: number, seed: number): void; fan_ptr(k: number): number; fan_step(sand: number, feed: number, rise: number, parcels: number): void; fan_level(): number;
}
const bytes = Uint8Array.from(atob(data.slice(data.indexOf(',') + 1)), c => c.charCodeAt(0));
export const core = (await WebAssembly.instantiate(bytes)).instance.exports as unknown as Core;
core.reserve(24 << 20); // growing later would cut off arrays shared with the page
export const floats = (at: number, n: number) => new Float32Array(core.memory.buffer, at, n);
