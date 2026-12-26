/** A slice through the ground, 600 m long and 160 m deep. Water seeps by Darcy's law and carries arsenic with it. */
export const GX = 120, GZ = 64, DXG = 5, DZG = 2.5;
export interface Well { x: number; depth: number; rate: number; /** m3 a day for each metre of the slice */ as: number }
const SCREEN = 5;
export const LIMIT = 50, WHO = 10; // micrograms a litre
export class Ground {
  head = new Float32Array(GX * GZ); k = new Float32Array(GX * GZ); as = new Float32Array(GX * GZ); src = new Float32Array(GX * GZ); qx = new Float32Array(GX * GZ); qz = new Float32Array(GX * GZ); clay = new Uint8Array(GX * GZ); years = 0; dt = 1;
  constructor(public wells: Well[], leaky: number, public flush = 1) {
    for (let j = 0; j < GZ; j++) for (let i = 0; i < GX; i++) { const c = j * GX + i, z = (j + 0.5) * DZG, x = (i + 0.5) * DXG, top = 6 + 3 * Math.sin(x / 70), deep = 88 + 5 * Math.sin(x / 95 + 1), thick = 14, window = leaky > 0 && Math.abs(x - 330) < 12 + 90 * leaky; const cl = z < top || (z > deep && z < deep + thick && !window); this.clay[c] = cl ? 1 : 0; this.k[c] = cl ? (z < top ? 0.03 : 0.0002) : z > deep ? 25 : 18; const band = Math.exp(-(((z - 30) / 16) ** 2)); this.as[c] = this.src[c] = cl ? 0 : z < deep ? 320 * band * (0.75 + 0.35 * Math.sin(x / 48) * Math.cos(z / 9)) : 2; }
    this.solve();
  }
  /** Upright flow is ten times harder than level flow, because the sand lies in layers. */
  /** How freely water comes in from beyond the slice: less in the deep sand, which is refilled slowly. */
  private side = (c: number) => (c >= 36 * GX ? this.k[c] * 0.03 : this.k[c]);
  private solve() { const { k, head } = this, S = new Float32Array(GX * GZ); for (const w of this.wells) for (const c of this.screen(w)) S[c] += w.rate / SCREEN; head.fill(0); const kh = (a: number, b: number) => (2 * k[a] * k[b]) / (k[a] + k[b]), cx = DZG / DXG, cz = (0.1 * DXG) / DZG; for (let it = 0; it < 900; it++) { let worst = 0; for (let j = 0; j < GZ; j++) for (let i = (j + it) & 1; i < GX; i += 2) { const c = j * GX + i; let a = 0, b = -S[c]; if (i > 0) { const t = kh(c, c - 1) * cx; a += t; b += t * head[c - 1]; } else { const t = this.side(c) * cx * 2; a += t; b += t * 0.35; } if (i < GX - 1) { const t = kh(c, c + 1) * cx; a += t; b += t * head[c + 1]; } else { const t = this.side(c) * cx * 2; a += t; } if (j > 0) { const t = kh(c, c - GX) * cz; a += t; b += t * head[c - GX]; } else { const t = k[c] * cz * 2; a += t; } if (j < GZ - 1) { const t = kh(c, c + GX) * cz; a += t; b += t * head[c + GX]; } const v = head[c] + 1.75 * (b / a - head[c]); worst = Math.max(worst, Math.abs(v - head[c])); head[c] = v; } if (worst < 1e-6) break; }
    let fast = 1e-9; for (let j = 0; j < GZ; j++) for (let i = 0; i < GX; i++) { const c = j * GX + i; this.qx[c] = i < GX - 1 ? (kh(c, c + 1) * (head[c] - head[c + 1])) / DXG : (this.side(c) * head[c] * 2) / DXG; this.qz[c] = j < GZ - 1 ? (0.1 * kh(c, c + GX) * (head[c] - head[c + GX])) / DZG : 0; fast = Math.max(fast, Math.abs(this.qx[c]) / DXG + Math.abs(this.qz[c]) / DZG); } this.dt = Math.min(60, 0.4 / fast); }
  /** Cells the pipe draws from: the last 12 metres have slots. */
  screen(w: Well) { const c = this.at(w); return Array.from({ length: SCREEN }, (_, i) => Math.max(c % GX, c - i * GX)); }
  at(w: Well) { return Math.min(GZ - 1, Math.floor(w.depth / DZG)) * GX + Math.min(GX - 1, Math.floor(w.x / DXG)); }
  /** Moves the arsenic for so many days. A quarter of the ground is water. */
  step(days: number) { const { as, qx, qz, clay, src } = this, n = Math.max(1, Math.ceil(days / this.dt)), dt = days / n, d = new Float32Array(GX * GZ), hold = 4; for (let s = 0; s < n; s++) { d.fill(0); for (let j = 0; j < GZ; j++) for (let i = 0; i < GX; i++) { const c = j * GX + i, fx = qx[c] * dt / DXG, fz = qz[c] * dt / DZG; if (i < GX - 1) { const m = fx * (fx > 0 ? as[c] : as[c + 1]); d[c] -= m; d[c + 1] += m; } if (j < GZ - 1) { const m = fz * (fz > 0 ? as[c] : as[c + GX]); d[c] -= m; d[c + GX] += m; } } for (const w of this.wells) { let sum = 0; for (const c of this.screen(w)) { d[c] -= ((w.rate / SCREEN) * dt / (DXG * DZG)) * as[c]; sum += as[c]; } w.as = sum / SCREEN; }
      for (let j = 0; j < GZ; j++) for (let i = 0; i < GX; i++) { const c = j * GX + i; if (i === 0) d[c] += ((k0(this.side(c), this.head[c]) * dt) / DXG) * src[c]; if (i === GX - 1 && qx[c] > 0) d[c] -= ((qx[c] * dt) / DXG) * as[c]; as[c] = Math.max(0, as[c] + d[c] / (0.25 * hold)); if (!clay[c] && src[c] > 40) as[c] += (src[c] - as[c]) * Math.min(1, dt * 0.0015); } } this.years += days / 365.25; }
}
const k0 = (k: number, h: number) => Math.max(0, (k * (0.35 - h) * 2) / DXG);
