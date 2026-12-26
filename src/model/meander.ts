import { seeded } from '../ui';
/** A river that bends. Each point moves sideways by its own bend and by the bends upstream of it (Howard and Knutson 1984). Lengths in metres. */
export class Meander {
  p: [number, number][] = []; lakes: { p: [number, number][]; year: number }[] = []; year = 0; move: Float32Array = new Float32Array(0); eaten = 0; cuts = 0; private r;
  constructor(public len: number, public wide = 300, seed = 1) { this.r = seeded(seed); const n = Math.round(len / (wide * 0.5)); let a = 0, b = 0; for (let i = 0; i <= n; i++) { a = a * 0.86 + (this.r() - 0.5) * wide * 0.13; b = b * 0.9 + a; this.p.push([(i / n) * len, b * Math.sin((i / n) * Math.PI)]); } this.even(); }
  /** Puts the points back at equal distances. */
  private even() { const s = this.wide * 0.5, q: [number, number][] = [this.p[0]]; let left = s; for (let i = 1; i < this.p.length; i++) { let [ax, ay] = this.p[i - 1]; const [bx, by] = this.p[i]; let d = Math.hypot(bx - ax, by - ay); while (d >= left) { ax += ((bx - ax) * left) / d; ay += ((by - ay) * left) / d; q.push([ax, ay]); d -= left; left = s; } left -= d; } const e = this.p[this.p.length - 1], l = q[q.length - 1]; if (Math.hypot(e[0] - l[0], e[1] - l[1]) > s * 0.4) q.push(e); else q[q.length - 1] = e; this.p = q; }
  /** `rate` is how easily the banks give way, in metres a year for a bend as tight as the river is wide. `memory` is how far a bend is felt downstream, in widths. */
  step(years: number, rate: number, memory = 1.6, hard?: (x: number, y: number) => number) {
    const { p, wide } = this, n = p.length, move = new Float32Array(n), ds = wide * 0.5, keep = Math.exp(-ds / (memory * wide)); let sum = 0, norm = 0, last = 0;
    for (let i = 1; i < n - 1; i++) { const [ax, ay] = p[i - 1], [bx, by] = p[i], [cx, cy] = p[i + 1], ux = bx - ax, uy = by - ay, vx = cx - bx, vy = cy - by, k = ((ux * vy - uy * vx) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) + 1e-9) / ds) * wide, r0 = Math.max(-1, Math.min(1, 0.5 * (k + last))); last = k; sum = sum * keep + r0; norm = norm * keep + 1; move[i] = rate * (-r0 + (2.5 * sum) / norm); }
    const o: [number, number][] = p.map(q => [...q]); for (let i = 1; i < n - 1; i++) { const tx = o[i + 1][0] - o[i - 1][0], ty = o[i + 1][1] - o[i - 1][1], l = Math.hypot(tx, ty) + 1e-9, edge = Math.min(1, i / 12, (n - 1 - i) / 12), m = move[i] * years * edge * (hard?.(o[i][0], o[i][1]) ?? 1); p[i][0] += (ty / l) * m; p[i][1] -= (tx / l) * m; this.eaten += Math.abs(m) * ds; } this.move = move; this.year += years;
    // Where two bends touch, the river takes the short way and leaves a lake
    for (let i = 0; i < this.p.length; i++) for (let j = i + 9; j < this.p.length; j++) { const d = Math.hypot(this.p[j][0] - this.p[i][0], this.p[j][1] - this.p[i][1]); if (d < wide * 1.05) { const cut = this.p.splice(i + 1, j - i - 1); if (cut.length > 8) { this.lakes.push({ p: cut.slice(1, -1), year: this.year }); this.cuts++; } break; } else j += Math.max(0, Math.floor((d - wide * 1.05) / ds) - 1); } this.even(); if (this.lakes.length > 40) this.lakes.shift();
  }
  get winding() { let l = 0; for (let i = 1; i < this.p.length; i++) l += Math.hypot(this.p[i][0] - this.p[i - 1][0], this.p[i][1] - this.p[i - 1][1]); return l / this.len; }
}
