import { core, floats } from './core';
import { DX, H, W, type Place, type Village } from './land';
/** Drives the solver through one event and counts what it does to people and fields. */
export const N = W * H, PTR = { base: 0, work: 1, depth: 2, peak: 3, view: 4, rough: 5, qx: 6, qy: 7, wet: 8 };
export const grid = (k: keyof typeof PTR) => floats(core.ptr(PTR[k]), k === 'view' ? N * 4 : N);
export interface Works { work: Float32Array; dig: Float32Array } // earth added above the ground, and ground removed
export const noWorks = (p: Place): Works => ({ work: p.work.slice(), dig: new Float32Array(N) });
export class Flood {
  hour = 0; /** Pumps, each from one cell to another in m3/s. */ pumps: { from: number; to: number; rate: number }[] = []; /** How far the dam's gates are open, 0 to 1. */ gates = 0.1;
  constructor(public place: Place) { core.open(W, H, DX); this.reset(noWorks(place)); }
  reset(k: Works) { const p = this.place; grid('base').set(p.base.map((v, i) => v - k.dig[i])); grid('work').set(k.work); grid('rough').set(p.rough); new Uint8Array(core.memory.buffer, core.kinds(), N).set(p.kind); const d = grid('depth'); d.set(p.depth); for (let i = 0; i < N; i++) if (d[i] > 0) d[i] = Math.max(0, d[i] + k.dig[i] - Math.max(0, k.work[i] - p.work[i])); core.settle(); core.restart(); this.hour = 0; this.calm(); }
  /** Lets the starting water find its level before the clock starts. */
  private calm() { core.links(0); const v = this.place.drive(0); core.step(700, Math.min(2.2, core.safe_step()), v.sea, v.out, this.place.spill ? 0 : v.river, 0, 0); core.restart(); this.link(); }
  /** Changes the ground while water is on it. */
  edit(k: Works) { grid('base').set(this.place.base.map((v, i) => v - k.dig[i])); grid('work').set(k.work); core.settle(); }
  /** Hands the pumps and the dam's gates to the solver. */
  link() { const s = this.place.spill, a: number[] = this.pumps.flatMap(p => [p.from, p.to, p.rate, 0, 0]); if (s && this.gates > 0) s.from.forEach((c, i) => a.push(c, s.to[i], 0, (s.area * this.gates) / s.from.length, s.sill)); floats(core.links(a.length / 5), a.length).set(a); }
  /** Water level just behind the dam. */
  get lake() { const s = this.place.spill; if (!s) return 0; const c = s.from[7]; return grid('depth')[c] + grid('base')[c] + grid('work')[c]; }
  /** Runs for a number of simulated seconds. */
  run(seconds: number) { let left = seconds; while (left > 0.01) { const dt = Math.min(3, core.safe_step(), left), n = Math.max(1, Math.min(12, Math.floor(left / dt))), v = this.place.drive(this.hour); core.step(n, dt, v.sea, v.out, v.river, v.rain / 3.6e6, this.place.wash); left -= n * dt; this.hour += (n * dt) / 3600; } }
  paint() { core.paint(); }
  settle() { core.settle(); }
  get over() { return this.hour >= this.place.hours; }
}
export interface VillageResult { name: string; people: number; depth: number; hit: number }
/** Peak depth among the houses, and how many people had more than knee-deep water at home. */
export function villageResult(v: Village, peak: Float32Array, knee = 0.5, start?: Float32Array): VillageResult { let wet = 0, n = 0, sum = 0; for (let y = Math.ceil(v.y - v.r); y <= v.y + v.r; y++) for (let x = Math.ceil(v.x - v.r); x <= v.x + v.r; x++) { if ((x - v.x) ** 2 + (y - v.y) ** 2 > v.r * v.r || x < 0 || y < 0 || x >= W || y >= H) continue; if (start && start[y * W + x] > 0.02) continue; n++; const d = peak[y * W + x]; sum += d; if (d > knee) wet++; } return { name: v.name, people: v.people, depth: sum / n, hit: Math.round((v.people * wet) / n) }; }
export interface Tally { villages: VillageResult[]; hit: number; fields: number }
export function tally(p: Place, peak: Float32Array): Tally { const villages = p.villages.map(v => villageResult(v, peak, p.knee, p.depth)); let c = 0; for (let i = 0; i < N; i++) if (p.depth[i] < 0.05 && p.base[i] > 0.7 && p.base[i] < 9 && peak[i] > 0.5) c++; return { villages, hit: villages.reduce((a, v) => a + v.hit, 0), fields: (c * DX * DX) / 1e4 }; }
/** Cost in crore taka: an earth bank with a 4 m top and 1 in 2.5 sides at about 450 taka a cubic metre, and digging at 220. */
export function cost(p: Place, k: Works) { let v = 0; for (let i = 0; i < N; i++) { const up = k.work[i] - p.work[i]; if (up > 0.02) { const a = k.work[i], b = Math.max(0, p.work[i]); v += ((4 * (a - b) + 2.5 * (a * a - b * b)) * DX * 450) / 1.8; } if (k.dig[i] > 0.02) v += (k.dig[i] * DX * 12 * 220); } return v / 1e7; }
