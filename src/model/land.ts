import { clamp, seeded } from '../ui';
/** Invented landscapes in the style of Bangladesh's flood country. Heights in metres above mean sea level. */
export const W = 256, H = 192, DX = 40; // cells and metres per cell: about 10 km by 7.7 km
export interface Village { name: string; x: number; y: number; people: number; r: number }
export interface Place {
  id: string; name: string; about: string; base: Float32Array; work: Float32Array; kind: Uint8Array; rough: Float32Array; depth: Float32Array; villages: Village[]; hours: number; budget: number; wash: number;
  /** People and hectares flooded if nothing is built, and the usual level of the fields. */
  before: { hit: number; fields: number }; plain: Float32Array;
  /** Water arriving at each hour: sea level, level downstream, river discharge in m3/s, rain in mm an hour. */
  drive: (hour: number) => { sea: number; out: number; river: number; rain: number }; driver: { label: string; unit: string; of: (hour: number) => number };
}
export function noise(seed: number) {
  const r = seeded(seed), g = Float32Array.from({ length: 4096 }, r), at = (x: number, y: number) => g[((x & 63) + (y & 63) * 64) & 4095], s = (t: number) => t * t * (3 - 2 * t);
  const one = (x: number, y: number) => { const a = Math.floor(x), b = Math.floor(y), u = s(x - a), v = s(y - b); return (at(a, b) * (1 - u) + at(a + 1, b) * u) * (1 - v) + (at(a, b + 1) * (1 - u) + at(a + 1, b + 1) * u) * v; };
  return (x: number, y: number, k = 4) => { let v = 0, a = 0.5, n = 0; for (let i = 0; i < k; i++) { v += a * one(x, y); n += a; a *= 0.5; x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; } return v / n; };
}
/** Average field level around each cell, used to set how high a bank is built. */
function fields(base: Float32Array, floor: (y: number) => number) { const R = 6, a = new Float32Array(W * H), b = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let k = -R; k <= R; k++) s += Math.max(floor(y), base[y * W + clamp(x + k, 0, W - 1)]); a[y * W + x] = s / (2 * R + 1); } for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let k = -R; k <= R; k++) s += a[clamp(y + k, 0, H - 1) * W + x]; b[y * W + x] = s / (2 * R + 1); } return b; }
const NAMES = ['Char Alipur', 'Boro Bazar', 'Kazirhat', 'Shantipur', 'Madhupur', 'Nayagram', 'Dakshinpara', 'Uttarkhali', 'Mirzanagar', 'Betagi', 'Jhaudanga', 'Ramchandrapur', 'Sonatala', 'Paikgacha'];
const blank = () => ({ base: new Float32Array(W * H), work: new Float32Array(W * H), kind: new Uint8Array(W * H), rough: new Float32Array(W * H).fill(0.045), depth: new Float32Array(W * H) });
const bump = (x: number, c: number, w: number) => Math.exp(-(((x - c) / w) ** 2));
/** Raises each village on its own mound, as delta villages are. */
function mounds(p: { base: Float32Array }, vs: Village[], up: number) { for (const v of vs) for (let y = Math.floor(v.y - v.r * 2); y < v.y + v.r * 2; y++) for (let x = Math.floor(v.x - v.r * 2); x < v.x + v.r * 2; x++) { if (x < 0 || y < 0 || x >= W || y >= H) continue; const d = Math.hypot(x - v.x, y - v.y) / v.r; p.base[y * W + x] += up * clamp(1.6 - d, 0, 1); } }
/** Lays an earth bank along a line, up to a crest height in metres above sea level. */
export function bank(p: { base: Float32Array; work: Float32Array }, pts: [number, number][], crest: number | ((x: number, y: number) => number), half = 0.9) {
  let added = 0; for (let i = 0; i + 1 < pts.length || (pts.length === 1 && i === 0); i++) { const [ax, ay] = pts[i], [bx, by] = pts[Math.min(pts.length - 1, i + 1)], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 2)); for (let k = 0; k <= n; k++) { const cx = ax + ((bx - ax) * k) / n, cy = ay + ((by - ay) * k) / n; for (let y = Math.max(1, Math.ceil(cy - half)); y <= Math.min(H - 2, cy + half); y++) for (let x = Math.max(1, Math.ceil(cx - half)); x <= Math.min(W - 2, cx + half); x++) { const j = y * W + x, want = (typeof crest === 'number' ? crest : crest(x, y)) - p.base[j]; if (want > p.work[j]) { added += want - Math.max(0, p.work[j]); p.work[j] = want; } } } } return added;
}
const fillTo = (p: ReturnType<typeof blank>, level: (x: number, y: number) => number, where: (x: number, y: number) => boolean) => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (where(x, y)) p.depth[y * W + x] = Math.max(0, level(x, y) - p.base[y * W + x] - p.work[y * W + x]); };
/** Smooth rise and fall of a flood, from 0 to 1 and back. */
const rise = (h: number, up: number, top: number, down: number) => (h < up ? 0 : h < top ? 0.5 - 0.5 * Math.cos((Math.PI * (h - up)) / (top - up)) : h < down ? 0.5 + 0.5 * Math.cos((Math.PI * (h - top)) / (down - top)) : 0);

function river(): Place {
  const p = blank(), f = noise(21), g = noise(5), cx = (y: number) => 118 + 26 * Math.sin(y / 31) + 10 * Math.sin(y / 13 + 1), slope = (y: number) => 0.9 * (1 - y / H); // falls 0.9 m over the map
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, d = Math.abs(x - cx(y)), w = 9.5 + 3 * g(y / 40, 3), low = 1.5 * (f(x / 38, y / 38) - 0.5) + 0.3 * (g(x / 9, y / 9) - 0.5), levee = 0.75 * bump(d, w + 4, 5) - 0.6 * bump(d, w + 34, 20);
    const land = 5 + slope(y) + low + levee, cut = clamp(1.25 - d / w, 0, 1), bed = -3.6 + slope(y) + 1.8 * f(x / 12, y / 24); p.base[i] = land + (bed - land) * (cut * cut * (3 - 2 * cut)); if (d < w) p.rough[i] = 0.026;
    const kh = Math.abs(y - (118 + 14 * Math.sin(x / 17))), side = x > cx(y) + w * 0.5; if (side && x < 236 && kh < 2.2) { p.base[i] = Math.min(p.base[i], 1.6 + 0.6 * (kh / 2.2) + (x - cx(y)) * 0.012); p.rough[i] = 0.03; } // a khal, open to the river
  }
  const vs: Village[] = [[52, 44, 2600], [70, 96, 1900], [40, 146, 2200], [84, 170, 1300], [182, 34, 3100], [168, 84, 1700], [214, 100, 2400], [190, 146, 2900], [232, 166, 1500], [22, 90, 1200]].map(([x, y, people], i) => ({ name: NAMES[i], x, y, people, r: 4 + people / 900 })); mounds(p, vs, 0.7);
  for (let x = 0; x < W; x++) { if (Math.abs(x - cx(1)) < 9) p.kind[W + x] = 2; if (Math.abs(x - cx(H - 1)) < 13) for (const y of [H - 1, H - 2]) p.kind[y * W + x] = 3; } fillTo(p, (_, y) => 3.1 + slope(y), (x, y) => Math.abs(x - cx(y)) < 15 || p.base[y * W + x] < 2.6);
  const q = (h: number) => 4200 + 9800 * rise(h, 3, 20, 44); return { id: 'river', name: 'Monsoon river', about: 'A big river rises over two days. Fields behind the banks are lower than the banks themselves, so once water gets over it stays.', ...p, villages: vs, hours: 44, budget: 24, before: { hit: 20746, fields: 7187 }, plain: fields(p.base, y => 4.6 + slope(y)), wash: 0.0004, drive: h => ({ sea: 0, out: 3.1 + 2.3 * rise(h - 1.5, 3, 20, 44), river: q(h), rain: 0 }), driver: { label: 'River flow', unit: 'm³/s', of: q } };
}
function coast(): Place {
  const p = blank(), f = noise(8), g = noise(14), shore = (x: number) => 150 + 9 * Math.sin(x / 26) + 5 * Math.sin(x / 9), chan = [(y: number) => 74 + 13 * Math.sin(y / 24), (y: number) => 184 + 11 * Math.sin(y / 19 + 2)];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, s = y - shore(x); let z = 1.5 + 0.9 * (f(x / 34, y / 34) - 0.5) + 0.2 * (g(x / 8, y / 8) - 0.5) + 0.35 * bump(s, -5, 5); if (s > -3) { const t = clamp((s + 3) / 38, 0, 1); z = z * (1 - Math.min(1, t * 6)) + Math.min(1, t * 6) * (0.4 - 6.4 * t); }
    chan.forEach((c, k) => { const w = (k ? 7 : 9) * (0.55 + (0.6 * y) / H), d = Math.abs(x - c(y)); if (d < w * 1.3) { const t = clamp(1.3 - d / w, 0, 1); z += (-3.6 - z) * t * t * (3 - 2 * t) * (z > -3.6 ? 1 : 0); } }); p.base[i] = z; p.rough[i] = s > 0 || z < -0.5 ? 0.024 : 0.05; if (y >= H - 6) p.kind[i] = 1;
  }
  const vs: Village[] = [[34, 60, 2100], [28, 116, 2800], [52, 142, 1500], [112, 40, 2300], [128, 86, 3600], [108, 126, 2500], [152, 124, 1900], [222, 52, 2000], [228, 108, 3300], [212, 142, 1400]].map(([x, y, people], i) => ({ name: NAMES[(i + 3) % 14], x, y, people, r: 4 + people / 1000 })); mounds(p, vs, 0.9);
  // Old polder banks, tired and uneven
  const old = noise(33), crest = (x: number, y: number) => 3.3 + 0.9 * (old(x / 10, y / 10) - 0.5), run = (a: number, b: number, c: (t: number) => [number, number]) => { const o: [number, number][] = []; for (let t = a; t <= b; t += 2) o.push(c(t)); bank(p, o, crest); };
  const lft = (y: number): [number, number] => [chan[0](y) - 14, y], mid0 = (y: number): [number, number] => [chan[0](y) + 14, y], mid1 = (y: number): [number, number] => [chan[1](y) - 12, y], rgt = (y: number): [number, number] => [chan[1](y) + 12, y];
  run(2, 142, lft); run(2, 142, mid0); run(2, 144, mid1); run(2, 142, rgt); const sea = (a: number, b: number) => run(a, b, x => [x, shore(x) - 8]); sea(2, chan[0](142) - 12); sea(chan[0](142) + 12, chan[1](144) - 10); sea(chan[1](142) + 10, W - 3);
  fillTo(p, () => 0.6, (x, y) => p.base[y * W + x] < 0.6 && p.work[y * W + x] < 0.1); const surge = (h: number) => 3.4 * rise(h, 9, 15, 19), tide = (h: number) => 0.6 + 1.05 * Math.sin(((h - 0.2) / 12.42) * 2 * Math.PI), sea2 = (h: number) => tide(h) * 1 + surge(h);
  return { id: 'coast', name: 'Cyclone coast', about: 'Low land ringed by old earth banks, called polders. A cyclone arrives after nine hours and pushes the sea up at high tide.', ...p, villages: vs, hours: 30, budget: 55, before: { hit: 23400, fields: 5598 }, plain: fields(p.base, () => 1.3), wash: 0.0009, drive: h => ({ sea: sea2(h), out: 0, river: 0, rain: 26 * rise(h, 6, 14, 21) }), driver: { label: 'Sea level', unit: 'm', of: sea2 } };
}
function haor(): Place {
  const p = blank(), f = noise(44), g = noise(9), cx = (y: number) => 96 + 20 * Math.sin(y / 27) + 0.18 * y;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, hill = clamp((46 - y + 12 * (f(x / 30, 2) - 0.5)) / 46, 0, 1), basin = Math.exp(-(((x - 136) / 92) ** 2) - ((y - 122) / 52) ** 2), d = Math.abs(x - cx(y)); let z = 6.6 - 3.6 * basin + 0.9 * (f(x / 26, y / 26) - 0.5) + 0.2 * (g(x / 7, y / 7) - 0.5) + hill ** 1.5 * (14 + 34 * f(x / 17, y / 17));
    const w = 5.2; if (d < w * 1.5) { const t = clamp(1.5 - d / w, 0, 1), bed = 1.4 + 3.6 * clamp((60 - y) / 60, 0, 1); z += (bed - z) * t * t * (3 - 2 * t) * (z > bed ? 1 : 0); } z += 0.7 * bump(d, 9, 3) * (1 - hill); p.base[i] = z; p.rough[i] = d < w ? 0.028 : hill > 0.1 ? 0.07 : 0.04;
  }
  const vs: Village[] = [[60, 84, 1500], [150, 74, 1900], [196, 96, 2300], [208, 146, 1700], [158, 164, 2100], [84, 158, 1600], [40, 128, 1300], [232, 70, 1200], [136, 112, 900]].map(([x, y, people], i) => ({ name: NAMES[(i + 6) % 14], x, y, people, r: 3.6 + people / 900 })); mounds(p, vs, 1.5);
  for (let x = 0; x < W; x++) { if (Math.abs(x - cx(1)) < 5) p.kind[W + x] = 2; if (Math.abs(x - cx(H - 1)) < 8) for (const y of [H - 1, H - 2]) p.kind[y * W + x] = 3; } fillTo(p, (_, y) => 3.1 + 2.6 * clamp((60 - y) / 60, 0, 1), (x, y) => Math.abs(x - cx(y)) < 6);
  const q = (h: number) => 260 + 5200 * rise(h, 2, 9, 26); return { id: 'haor', name: 'Haor flash flood', about: 'Rain on the northern hills reaches the basin in hours, days before the boro rice is cut. Low banks only need to hold until the harvest is in.', ...p, villages: vs, hours: 30, budget: 25, before: { hit: 6567, fields: 5022 }, plain: fields(p.base, () => 3.3), wash: 0.0005, drive: h => ({ sea: 0, out: 3.2 + 2.6 * rise(h - 3, 2, 12, 30), river: q(h), rain: 9 * rise(h, 0, 5, 12) }), driver: { label: 'River flow', unit: 'm³/s', of: q } };
}
const cache = new Map<string, Place>(); export const PLACES = { river, coast, haor }; export type PlaceId = keyof typeof PLACES;
export const place = (id: PlaceId) => { let p = cache.get(id); if (!p) cache.set(id, (p = PLACES[id]())); return p; };
