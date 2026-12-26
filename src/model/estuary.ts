/** A tidal river, 160 km from the sea to fresh water: tide, river flow and salt along its length. */
export const EN = 160, EDX = 1000;
export class Estuary {
  a0: Float32Array; b: Float32Array; h: Float32Array; eta = new Float32Array(EN); q = new Float32Array(EN + 1); salt = new Float32Array(EN); low = new Float32Array(EN); high = new Float32Array(EN); t = 0; days = 0; flow = 0;
  constructor(salty = 0.3) { this.b = Float32Array.from({ length: EN }, (_, i) => 260 + 4200 * Math.exp(-i / 24)); this.h = Float32Array.from({ length: EN }, (_, i) => 9 - 3.5 * (i / EN)); this.a0 = this.b.map((b, i) => b * this.h[i]); this.salt = Float32Array.from({ length: EN }, (_, i) => 28 * Math.exp(-((i / (EN * salty)) ** 2))); }
  /** Salt of the sea outside changes with the season too: the monsoon freshens the whole coast. */
  sea = 26;
  step(sec: number, o: { flow: number; range: number; rise: number }) { const dt = 60; for (let left = sec; left > 0; left -= dt) { this.t += dt; const w = this.t / 3600, spring = 1 + 0.35 * Math.cos((2 * Math.PI * w) / 354.4), sea = o.rise + 0.5 * o.range * spring * Math.sin((2 * Math.PI * w) / 12.42), { eta, q, b, h, salt } = this; this.flow = o.flow; q[EN] = -o.flow; // flow up the river counts as positive
      for (let i = 0; i < EN; i++) { const l = i ? eta[i - 1] : sea, r = eta[i], H = (i ? 0.5 * (h[i - 1] + h[i]) : h[0]) + 0.5 * (l + r), B = i ? 0.5 * (b[i - 1] + b[i]) : b[0], A = Math.max(1, B * H), u = q[i] / A; q[i] = (q[i] - 9.81 * A * dt * (r - l) / EDX) / (1 + (9.81 * 0.022 ** 2 * dt * Math.abs(u)) / H ** (4 / 3)); }
      for (let i = 0; i < EN; i++) { const was = b[i] * (h[i] + eta[i]) * EDX; eta[i] += ((q[i] - q[i + 1]) * dt) / (b[i] * EDX); const now = b[i] * (h[i] + eta[i]) * EDX; this.low[i] = salt[i] * was; this.high[i] = now; }
      // Salt goes with the flow, and is stirred by the tide running back and forth
      for (let i = 0; i <= EN; i++) { const Q = q[i], l = i ? salt[i - 1] : this.sea, r = i < EN ? salt[i] : 0, A = i < EN ? b[i] * h[i] : 0, u = i < EN ? Math.abs(Q) / A : 0, D = i < EN ? 60 + 130 * u * h[i] ** 0.5 : 0, f = ((Q > 0 ? Q * l : Q * r) + (D * A * (l - r)) / EDX) * dt; if (i) this.low[i - 1] -= f; if (i < EN) this.low[i] += f; }
      for (let i = 0; i < EN; i++) salt[i] = Math.max(0, this.low[i] / this.high[i]); } this.days = this.t / 86400; }
  /** How much saltier the bottom is than the top. A strong river over a weak tide keeps them apart. */
  layers(i: number) { const A = this.b[i] * this.h[i], u = this.flow / A, tide = 0.25 + Math.abs(this.q[i]) / A, g = 9.81 * 0.00076 * this.salt[i] * this.h[i]; return Math.min(1.6, (g * u * 9) / tide ** 3) * this.salt[i] * 0.5; }
  /** How far the water is saltier than `s`, in km. */
  reach(s: number) { let k = 0; while (k < EN && this.salt[k] > s) k++; return k; }
}
