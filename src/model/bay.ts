import { chart, type Chart } from './coastline';
import { core, floats } from './core';
/** Cyclone tracks: hours, longitude, latitude, then the drop in pressure (hPa) and the radius of strongest wind (km). Rounded from published best tracks. */
export interface Storm { id: string; name: string; year: string; lost: string; track: [number, number, number, number, number][] }
export const STORMS: Storm[] = [
  { id: 'bhola', name: 'Bhola, 1970', year: '12 November 1970', lost: 'Between 300,000 and 500,000 people', track: [[0, 87.6, 14.8, 30, 55], [12, 88, 16.6, 38, 55], [24, 88.8, 18.5, 46, 50], [36, 89.8, 20.4, 50, 45], [44, 90.9, 22, 48, 45], [48, 91.5, 22.9, 38, 50], [56, 92.6, 24.6, 16, 60]] },
  { id: 'gorky', name: 'Chittagong, 1991', year: '29 April 1991', lost: 'About 140,000 people', track: [[0, 87.6, 14.4, 55, 45], [12, 88.2, 16.2, 72, 42], [24, 89.3, 18.6, 88, 38], [34, 90.7, 20.9, 90, 38], [40, 91.7, 22.3, 80, 40], [45, 92.7, 23.6, 40, 50], [54, 94, 25.4, 12, 60]] },
  { id: 'sidr', name: 'Sidr, 2007', year: '15 November 2007', lost: 'About 3,400 people', track: [[0, 89.4, 14.6, 56, 38], [12, 89.2, 16.4, 62, 36], [24, 89.1, 18.4, 68, 34], [34, 89.4, 20.5, 68, 34], [40, 89.9, 22, 60, 36], [45, 90.5, 23.4, 34, 45], [54, 91.8, 25.4, 10, 60]] },
  { id: 'aila', name: 'Aila, 2009', year: '25 May 2009', lost: 'About 300 people, and fields left salty for years', track: [[0, 88.4, 16.6, 16, 70], [12, 88.4, 18, 22, 65], [24, 88.2, 19.8, 28, 60], [33, 88, 21.6, 32, 55], [40, 88.2, 23, 26, 60], [52, 88.4, 25.4, 10, 70]] },
  { id: 'amphan', name: 'Amphan, 2020', year: '20 May 2020', lost: 'About 130 people, after 2.4 million were moved in Bangladesh alone', track: [[0, 86.4, 14.6, 76, 40], [12, 86.7, 16.5, 68, 42], [24, 87.3, 18.6, 58, 44], [36, 88, 20.8, 48, 45], [41, 88.4, 22, 44, 46], [47, 89, 23.4, 26, 55], [56, 89.8, 25.2, 10, 70]] },
];
export const at = (s: Storm['track'], t: number) => { let k = 0; while (k < s.length - 2 && s[k + 1][0] < t) k++; const a = s[k], b = s[k + 1], u = Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0]))), l = (i: number) => a[i] + (b[i] - a[i]) * u, hrs = (b[0] - a[0]) * 3600, still = t > s[s.length - 1][0] || t < 0; return { lon: l(1), lat: l(2), drop: l(3), rm: l(4), vx: still ? 0 : ((b[1] - a[1]) * 111195 * Math.cos((l(2) * Math.PI) / 180)) / hrs, vy: still ? 0 : ((b[2] - a[2]) * 111195) / hrs }; };
export const BAY = { w: 208, h: 200, d: 0.05, lon0: 84, lat0: 14 };
const made = new Map<number, Chart>();
/** The bay on the page's grid, or on one `k` times coarser. */
export const bayChart = (k = 1) => { let c = made.get(k); if (!c) made.set(k, (c = chart(BAY.w / k, BAY.h / k, BAY.d * k, BAY.lon0, BAY.lat0, 1500))); return c; };
export const TOWNS: [string, number, number][] = [['Bhola', 90.75, 22.2], ['Chittagong', 91.75, 22.3], ['Cox’s Bazar', 91.95, 21.45], ['Khulna coast', 89.6, 21.85], ['Sagar Island', 88.05, 21.65], ['Hatiya', 91.1, 22.45]];
/** Holds the sea and steps it. Only one can be open at a time. */
export class Sea {
  private owed = 0;
  n: number; dt: number; bed: Float32Array; eta: Float32Array; peak: Float32Array; first: Float32Array; u: Float32Array; v: Float32Array; qx: Float32Array; qy: Float32Array;
  constructor(public c: Chart, public rough = 0.02) { this.n = c.w * c.h; core.bay_open(c.w, c.h, c.d, c.lon0, c.lat0); const f = (k: number) => floats(core.bay_ptr(k), this.n); this.bed = f(0); this.eta = f(1); this.qx = f(2); this.qy = f(3); this.peak = f(4); this.first = f(5); this.u = f(6); this.v = f(7); this.bed.set(c.bed); core.bay_calm(); let m = 5; for (const z of c.bed) m = Math.max(m, -z); this.dt = (0.6 * c.d * 111195 * Math.cos(((c.lat0 + c.h * c.d) * Math.PI) / 180)) / Math.sqrt(2 * 9.81 * m); }
  cell(lon: number, lat: number) { const { c } = this, i = Math.max(0, Math.min(c.w - 1, Math.floor((lon - c.lon0) / c.d))), j = Math.max(0, Math.min(c.h - 1, Math.floor((lat - c.lat0) / c.d))); return j * c.w + i; }
  /** The nearest cell that is always under water, for a tide gauge. */
  gauge(lon: number, lat: number) { const { c } = this, o = this.cell(lon, lat), x = o % c.w, y = (o / c.w) | 0; let best = o, far = 1e9; for (let j = -8; j <= 8; j++) for (let i = -8; i <= 8; i++) { const a = x + i, b = y + j; if (a < 1 || b < 1 || a >= c.w - 1 || b >= c.h - 1) continue; const k = b * c.w + a; if (c.bed[k] < -2 && i * i + j * j < far) { far = i * i + j * j; best = k; } } return best; }
  /** Advances `hours`, with the storm where it should be. */
  run(hours: number, storm: Storm['track'] | null, tide: (h: number) => number, power = 1, hold = 0) { this.owed += hours * 3600; while (this.owed > this.dt / 2) { const n = Math.max(1, Math.round(Math.min(this.owed, this.dt * 12) / this.dt)), t = core.bay_time() / 3600; if (storm) { const q = at(storm, t - hold); core.bay_storm(q.lon, q.lat, q.drop * 100 * power, q.rm * 1000, 1.35, q.vx, q.vy); } core.bay_step(n, this.dt, tide(t), this.rough); this.owed -= n * this.dt; } }
  get hours() { return core.bay_time() / 3600; }
}
/** The Indian Ocean on 26 December 2004. */
export const OCEAN = { w: 272, h: 288, d: 0.125, lon0: 68, lat0: -11.5 };
let made2: Chart | null = null; export const oceanChart = () => (made2 ??= chart(OCEAN.w, OCEAN.h, OCEAN.d, OCEAN.lon0, OCEAN.lat0));
/** The sea bed's jump along the trench: up on the ocean side, down behind it. `size` scales the slip. */
export function rupture(s: Sea, size: number) { const line: [number, number][] = [[95.2, 2.4], [93.6, 4.2], [92.6, 6.6], [91.9, 9], [91.8, 11.4], [92.4, 13.4]], { c } = s; for (let j = 0; j < c.h; j++) for (let i = 0; i < c.w; i++) { const lon = c.lon0 + (i + 0.5) * c.d, lat = c.lat0 + (j + 0.5) * c.d; let far = 1e9, side = 0, slip = 1; line.forEach(([ax, ay], k) => { if (!k) return; const [px, py] = line[k - 1], ux = ax - px, uy = ay - py, t = Math.max(0, Math.min(1, ((lon - px) * ux + (lat - py) * uy) / (ux * ux + uy * uy))), dx = lon - px - ux * t, dy = lat - py - uy * t, r = Math.hypot(dx, dy); if (r < far) { far = r; side = Math.sign(dx * uy - dy * ux); slip = [1, 1.15, 1, 0.55, 0.2, 0.05][k - 1] * (1 - t) + [1, 1.15, 1, 0.55, 0.2, 0.05][k] * t; } }); const x = far * side * 111, up = 3.6 * Math.exp(-(((x - 50) / 40) ** 2)) - 1.6 * Math.exp(-(((x - 140) / 40) ** 2)); if (c.bed[j * c.w + i] < -1) s.eta[j * c.w + i] += up * slip * size; } }
/** When the first wave was seen or recorded, in minutes. */
export const HARBOURS: [string, number, number, number][] = [['Banda Aceh', 95.2, 5.6, 20], ['Phuket', 98.2, 7.9, 105], ['Sri Lanka', 81.9, 7.2, 110], ['Chennai', 80.4, 13.1, 155], ['Maldives', 73.5, 4.2, 205], ['Cox’s Bazar', 91.8, 21.3, 0]];
