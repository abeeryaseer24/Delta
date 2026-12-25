import { clamp, seeded } from '../ui';
/** Invented landscapes in the style of Bangladesh's flood country. Heights in metres above mean sea level. */
export const W = 256, H = 192, DX = 40; // cells and metres per cell: about 10 km by 7.7 km
export interface Village { name: string; x: number; y: number; people: number; r: number }
export interface Place {
  id: string; name: string; about: string; base: Float32Array; work: Float32Array; kind: Uint8Array; rough: Float32Array; depth: Float32Array; villages: Village[]; hours: number; budget: number; wash: number;
  /** People and hectares flooded if nothing is built, and the usual level of the fields. */
  before: { hit: number; fields: number }; plain: Float32Array;
  /** Depth of water at home that counts as flooded. */ knee: number; look: 'fields' | 'city' | 'hills';
  /** Things that can be set or worked during the flood. */ knobs?: { id: string; label: string; min: number; max: number; step: number; value: number; unit: string; live?: boolean }[];
  /** The dam's gates: cells above it, cells below it, opening in m2 when fully open, sill height. */ spill?: { from: number[]; to: number[]; area: number; sill: number; lake: number; crest: number };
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
  const q = (h: number) => 4200 + 9800 * rise(h, 3, 20, 44); return { id: 'river', knee: 0.5, look: 'fields', name: 'Monsoon river', about: 'A big river rises over two days. Fields behind the banks are lower than the banks themselves, so once water gets over it stays.', ...p, villages: vs, hours: 44, budget: 24, before: { hit: 19563, fields: 7176 }, plain: fields(p.base, y => 4.6 + slope(y)), wash: 0.0004, drive: h => ({ sea: 0, out: 3.1 + 2.3 * rise(h - 1.5, 3, 20, 44), river: q(h), rain: 0 }), driver: { label: 'River flow', unit: 'm³/s', of: q } };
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
  return { id: 'coast', knee: 0.5, look: 'fields', name: 'Cyclone coast', about: 'Low land ringed by old earth banks, called polders. A cyclone arrives after nine hours and pushes the sea up at high tide.', ...p, villages: vs, hours: 30, budget: 55, before: { hit: 23400, fields: 5598 }, plain: fields(p.base, () => 1.3), wash: 0.0009, drive: h => ({ sea: sea2(h), out: 0, river: 0, rain: 26 * rise(h, 6, 14, 21) }), driver: { label: 'Sea level', unit: 'm', of: sea2 } };
}
function haor(): Place {
  const p = blank(), f = noise(44), g = noise(9), cx = (y: number) => 96 + 20 * Math.sin(y / 27) + 0.18 * y;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, hill = clamp((46 - y + 12 * (f(x / 30, 2) - 0.5)) / 46, 0, 1), basin = Math.exp(-(((x - 136) / 92) ** 2) - ((y - 122) / 52) ** 2), d = Math.abs(x - cx(y)); let z = 6.6 - 3.6 * basin + 0.9 * (f(x / 26, y / 26) - 0.5) + 0.2 * (g(x / 7, y / 7) - 0.5) + hill ** 1.5 * (14 + 34 * f(x / 17, y / 17));
    const w = 5.2; if (d < w * 1.5) { const t = clamp(1.5 - d / w, 0, 1), bed = 1.4 + 3.6 * clamp((60 - y) / 60, 0, 1); z += (bed - z) * t * t * (3 - 2 * t) * (z > bed ? 1 : 0); } z += 0.7 * bump(d, 9, 3) * (1 - hill); p.base[i] = z; p.rough[i] = d < w ? 0.028 : hill > 0.1 ? 0.07 : 0.04;
  }
  const vs: Village[] = [[60, 84, 1500], [150, 74, 1900], [196, 96, 2300], [208, 146, 1700], [158, 164, 2100], [84, 158, 1600], [40, 128, 1300], [232, 70, 1200], [136, 112, 900]].map(([x, y, people], i) => ({ name: NAMES[(i + 6) % 14], x, y, people, r: 3.6 + people / 900 })); mounds(p, vs, 1.5);
  for (let x = 0; x < W; x++) { if (Math.abs(x - cx(1)) < 5) p.kind[W + x] = 2; if (Math.abs(x - cx(H - 1)) < 8) for (const y of [H - 1, H - 2]) p.kind[y * W + x] = 3; } fillTo(p, (_, y) => 3.1 + 2.6 * clamp((60 - y) / 60, 0, 1), (x, y) => Math.abs(x - cx(y)) < 6);
  const q = (h: number) => 260 + 5200 * rise(h, 2, 9, 26); return { id: 'haor', knee: 0.5, look: 'hills', name: 'Haor flash flood', about: 'Rain on the northern hills reaches the basin in hours, days before the boro rice is cut. Low banks only need to hold until the harvest is in.', ...p, villages: vs, hours: 30, budget: 25, before: { hit: 7016, fields: 5146 }, plain: fields(p.base, () => 3.3), wash: 0.0005, drive: h => ({ sea: 0, out: 3.2 + 2.6 * rise(h - 3, 2, 12, 30), river: q(h), rain: 9 * rise(h, 0, 5, 12) }), driver: { label: 'River flow', unit: 'm³/s', of: q } };
}
/** A reservoir in the hills with an earth dam, and a town below it. */
function dam(): Place {
  const p = blank(), f = noise(61), g = noise(17), cx = (y: number) => 128 + 16 * Math.sin(y / 30) + 7 * Math.sin(y / 11), DY = 74;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, d = x - cx(y), a = Math.abs(d), hills = clamp((96 - y + 14 * (f(x / 28, y / 28) - 0.5)) / 26, 0, 1), wide = y < DY ? 26 + 26 * Math.exp(-(((y - 40) / 22) ** 2)) - 12 * clamp((y - 60) / 14, 0, 1) : 18 + Math.max(0, y - DY) * 1.6, floor = 6 + 7 * clamp((DY + 14 - y) / 70, 0, 1) - 2.6 * clamp((y - 90) / 100, 0, 1), rise2 = clamp((a - wide) / 30, 0, 1); let z = floor + 0.7 * (f(x / 24, y / 24) - 0.5) + 0.2 * (g(x / 7, y / 7) - 0.5) + hills * rise2 ** 1.2 * (24 + 30 * f(x / 19, y / 19)) + (1 - hills) * rise2 * 1.4;
    const w = 5; if (a < w * 1.5) { const t = clamp(1.5 - a / w, 0, 1); z -= 3.4 * t * t * (3 - 2 * t); p.rough[i] = 0.032; } if (hills > 0.3 && rise2 > 0.1) p.rough[i] = 0.08; p.base[i] = z;
  }
  // The dam: a firm core, with earth on top that washes away if water runs over it
  const crest = 25, core = 19.5; for (let x = 0; x < W; x++) for (let y = DY - 2; y <= DY + 2; y++) { const i = y * W + x, k = Math.abs(y - DY); if (p.base[i] < crest + 0.5 && Math.abs(x - cx(DY)) < 62) { p.base[i] = Math.max(p.base[i], core - k * 2.4); if (k < 2) p.work[i] = Math.max(0, crest - k * 1.2 - p.base[i]); } }
  const lake = 20.5; fillTo(p, () => lake, (x, y) => y < DY - 1 && Math.abs(x - cx(y)) < 80); fillTo(p, (_, y) => 4.6 - 2.6 * clamp((y - 90) / 100, 0, 1), (x, y) => y > DY + 2 && Math.abs(x - cx(y)) < 5);
  for (let y = 0; y < DY - 1; y++) for (let x = 0; x < W; x++) if (p.depth[y * W + x] > 0 && Math.abs(x - cx(y)) > 78) p.depth[y * W + x] = 0;
  const vs: Village[] = [[112, 104, 2600], [156, 112, 3400], [92, 132, 1900], [148, 146, 4200], [196, 138, 1700], [110, 164, 2800], [60, 152, 1300], [176, 172, 2100]].map(([x, y, people], i) => ({ name: NAMES[(i + 9) % 14], x, y, people, r: 4 + people / 900 })); mounds(p, vs, 0.6);
  for (let x = 0; x < W; x++) { if (Math.abs(x - cx(1)) < 6) p.kind[W + x] = 2; if (Math.abs(x - cx(H - 1)) < 9) for (const y of [H - 1, H - 2]) p.kind[y * W + x] = 3; }
  const q = (h: number) => 300 + 4000 * rise(h, 2, 13, 27), from: number[] = [], to: number[] = []; for (let k = -7; k < 7; k++) { const x = Math.round(cx(DY)) + k; from.push((DY - 4) * W + x); to.push((DY + 6) * W + x); }
  return { id: 'dam', name: 'Hill dam', about: 'You run the gates. Hold too much back and the lake runs over the earth dam and tears it open. Let too much go and you flood the town yourself.', knee: 0.5, look: 'hills', ...p, villages: vs, hours: 34, budget: 12, before: { hit: 20000, fields: 3567 }, plain: fields(p.base, () => 3), wash: 0.0016, spill: { from, to, area: 680, sill: 15, lake, crest },
    knobs: [{ id: 'gates', label: 'Spillway gates', min: 0, max: 100, step: 1, value: 10, unit: '% open', live: true }], drive: h => ({ sea: 0, out: 2.6 + 1.4 * rise(h - 5, 2, 16, 34), river: q(h), rain: 7 * rise(h, 0, 8, 18) }), driver: { label: 'Flow into the lake', unit: 'm³/s', of: q } };
}
/** A crowded city in a bowl of banks, with half its canals filled in. */
function city(): Place {
  const p = blank(), f = noise(71), g = noise(23), edge = (x: number, y: number) => { const e = Math.hypot((x - 126) / 112, (y - 96) / 80); return e + 0.06 * (f(x / 20, y / 20) - 0.5); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, e = edge(x, y), bowl = Math.exp(-(((x - 92) / 30) ** 2) - ((y - 78) / 24) ** 2) + 0.9 * Math.exp(-(((x - 176) / 26) ** 2) - ((y - 118) / 24) ** 2) + 0.7 * Math.exp(-(((x - 134) / 20) ** 2) - ((y - 138) / 15) ** 2); let z = 6.6 - 2.1 * bowl + 0.8 * (f(x / 30, y / 30) - 0.5) + 0.12 * (g(x / 6, y / 6) - 0.5); const r = clamp(1 - Math.abs(e - 1.06) / 0.075, 0, 1); z += (-1.5 - z) * Math.min(1, r * 1.7); if (e > 1.14) z = 5.4 + 0.7 * (f(x / 24, y / 24) - 0.5); p.base[i] = z; p.rough[i] = e < 1 ? 0.06 : 0.035; }
  const cut = (pts: [number, number][], z: number) => { for (let k = 0; k + 1 < pts.length; k++) { const [ax, ay] = pts[k], [bx, by] = pts[k + 1], n = Math.ceil(Math.hypot(bx - ax, by - ay) * 2); for (let j = 0; j <= n; j++) { const cxx = ax + ((bx - ax) * j) / n, cyy = ay + ((by - ay) * j) / n; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const i = Math.round(cyy + v) * W + Math.round(cxx + u); if (u * u + v * v < 2) { p.base[i] = Math.min(p.base[i], z); p.rough[i] = 0.03; } } } } };
  cut([[92, 78], [84, 62], [70, 50], [62, 44]], 3.2); cut([[92, 78], [104, 92], [112, 104]], 3.3); cut([[176, 118], [190, 132], [198, 142]], 3.2); cut([[134, 138], [132, 150], [128, 158]], 3.4); // each stops short of the river
  const ring: [number, number][] = []; for (let a = 0; a <= 120; a++) { const t = (a / 120) * 2 * Math.PI; let r = 0.9; for (let k = 0; k < 40; k++) { const x = 126 + 112 * r * Math.cos(t), y = 96 + 80 * r * Math.sin(t); if (edge(x, y) >= 0.965) break; r += 0.005; } ring.push([126 + 112 * r * Math.cos(t), 96 + 80 * r * Math.sin(t)]); } bank(p, ring, 8);
  fillTo(p, () => 5.7, (x, y) => { const e = edge(x, y); return e > 0.985 && p.base[y * W + x] < 5.7 && e < 1.14; }); fillTo(p, () => 3.5, (x, y) => edge(x, y) < 0.95); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if ((x < 2 || y < 2 || x > W - 3 || y > H - 3) && p.depth[y * W + x] > 0.5) p.kind[y * W + x] = 3;
  const vs: Village[] = [[92, 72, 42000], [72, 88, 31000], [112, 60, 27000], [120, 88, 36000], [176, 110, 45000], [160, 130, 29000], [198, 112, 24000], [134, 134, 33000], [146, 64, 21000], [100, 122, 26000]].map(([x, y, people], i) => ({ name: ['Purba Bazar', 'Khalpar', 'Station Road', 'Moddho Para', 'Notun Bazar', 'Lake View', 'Tannery Mor', 'Dakshin Khal', 'College Gate', 'Bottola'][i], x, y, people, r: 7 }));
  const rain = (h: number) => 58 * rise(h, 0.5, 2.5, 6); return { id: 'city', name: 'Waterlogged city', about: 'Four hours of cloudburst on streets lower than the river outside. The canals that used to drain them have been filled in part way. Dig them open, or pump.', knee: 0.25, look: 'city', ...p, villages: vs, hours: 14, budget: 40, before: { hit: 178081, fields: 356 }, plain: fields(p.base, () => 4), wash: 0.0003, drive: h => ({ sea: 0, out: 5.7, river: 0, rain: rain(h) }), driver: { label: 'Rain', unit: 'mm/h', of: rain } };
}
/** A plain valley to shape by hand. */
export const OWN = { peak: 6000, rain: 10 };
function own(): Place {
  const p = blank(), f = noise(83), g = noise(29), cx = (y: number) => 120 + 18 * Math.sin(y / 36); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, a = Math.abs(x - cx(y)), t = clamp(1.4 - a / 7, 0, 1); let z = 5.4 + 1.2 * (1 - y / H) + 1.3 * (f(x / 40, y / 40) - 0.5) + 0.25 * (g(x / 8, y / 8) - 0.5); z += (-1.5 + 1.2 * (1 - y / H) - z) * t * t * (3 - 2 * t); p.base[i] = z; if (a < 7) p.rough[i] = 0.028; }
  const vs: Village[] = [[60, 60, 1800], [170, 50, 2200], [190, 110, 1600], [70, 130, 2000], [160, 155, 1900]].map(([x, y, people], i) => ({ name: NAMES[(i + 2) % 14], x, y, people, r: 4 + people / 900 })); mounds(p, vs, 0.5); for (let x = 0; x < W; x++) { if (Math.abs(x - cx(1)) < 7) p.kind[W + x] = 2; if (Math.abs(x - cx(H - 1)) < 10) for (const y of [H - 1, H - 2]) p.kind[y * W + x] = 3; } fillTo(p, (_, y) => 2.6 + 1.2 * (1 - y / H), (x, y) => Math.abs(x - cx(y)) < 10);
  const q = (h: number) => 1500 + Math.max(0, OWN.peak - 1500) * rise(h, 2, 12, 26); return { id: 'own', name: 'Your own land', about: 'No budget and no score. Raise hills, dig lakes, set the river and the rain, and see where the water goes.', knee: 0.5, look: 'fields', ...p, villages: vs, hours: 30, budget: Infinity, before: { hit: 0, fields: 0 }, plain: fields(p.base, () => 4.8), wash: 0.0005, knobs: [{ id: 'peak', label: 'River at its highest', min: 1500, max: 16000, step: 250, value: 6000, unit: ' m³/s' }, { id: 'rain', label: 'Heaviest rain', min: 0, max: 80, step: 2, value: 10, unit: ' mm an hour' }], drive: h => ({ sea: 0, out: 2.6 + 2.4 * rise(h - 1.5, 2, 12, 26) * Math.min(1.6, OWN.peak / 9000), river: q(h), rain: OWN.rain * rise(h, 0, 9, 20) }), driver: { label: 'River flow', unit: 'm³/s', of: q } };
}
const cache = new Map<string, Place>(); export const PLACES = { river, coast, haor, dam, city, own }; export type PlaceId = keyof typeof PLACES;
export const place = (id: PlaceId) => { let p = cache.get(id); if (!p) cache.set(id, (p = PLACES[id]())); return p; };
