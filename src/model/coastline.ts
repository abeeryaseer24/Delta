import { feature } from 'topojson-client';
import type { Topology } from 'topojson-specification';
import raw from 'world-atlas/countries-50m.json';
/** Real shores from Natural Earth on a grid of latitude and longitude, and a sea floor made to fit them. */
const atlas = raw as unknown as Topology, land = feature(atlas, atlas.objects.land) as unknown as GeoJSON.FeatureCollection | GeoJSON.Feature;
const rings = (g: GeoJSON.Geometry): GeoJSON.Position[][] => (g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : g.type === 'GeometryCollection' ? g.geometries.flatMap(rings) : []);
const coast = ('features' in land ? land.features : [land]).flatMap(f => rings(f.geometry));
/** Where shores cross the date line. A row below an odd number of them has land there. */
const seam = coast.flatMap(r => r.slice(1).flatMap(([bx, by], i) => { const [ax, ay] = r[i]; if (Math.abs(ax - bx) <= 180) return []; const a = (ax + 360) % 360, b = (bx + 360) % 360; return [a === b ? ay : ay + ((180 - a) / (b - a)) * (by - ay)]; }));
export interface Chart { w: number; h: number; d: number; lon0: number; lat0: number; bed: Float32Array; land: Uint8Array }
/** 1 on land. Rows run from south to north. */
export function shores(w: number, h: number, d: number, lon0: number, lat0: number) {
  const out = new Uint8Array(w * h); for (let j = 0; j < h; j++) { const y = lat0 + (j + 0.5) * d, xs: number[] = seam.filter(v => v > y).length % 2 ? [-180, 180] : []; for (const r of coast) for (let i = 0; i + 1 < r.length; i++) { const [ax, ay] = r[i], [bx, by] = r[i + 1]; if (ay <= y !== by <= y) { const to = Math.abs(bx - ax) > 180 ? bx + 360 * Math.sign(ax - bx) : bx, x = ax + ((y - ay) / (by - ay)) * (to - ax); xs.push(x > 180 ? x - 360 : x < -180 ? x + 360 : x); } } xs.sort((a, b) => a - b); for (let k = 0; k + 1 < xs.length; k += 2) for (let i = Math.max(0, Math.ceil((xs[k] - lon0) / d - 0.5)); i < w && lon0 + (i + 0.5) * d < xs[k + 1]; i++) out[j * w + i] = 1; } return out;
}
/** Kilometres to the nearest cell where `to` is true. */
export function away(m: Uint8Array, to: number, w: number, h: number, d: number, lat0: number) { const D = new Float32Array(w * h).fill(1e6), ky = d * 111.2; for (let i = 0; i < w * h; i++) if (m[i] === to) D[i] = 0; const pass = (js: number[], is: number[], sj: number, si: number) => { for (const j of js) { const kx = ky * Math.cos(((lat0 + (j + 0.5) * d) * Math.PI) / 180), kd = Math.hypot(kx, ky); for (const i of is) { const c = j * w + i; let v = D[c]; const ok = j + sj >= 0 && j + sj < h; if (i + si >= 0 && i + si < w) v = Math.min(v, D[c + si] + kx); if (ok) { v = Math.min(v, D[c + sj * w] + ky); if (i > 0) v = Math.min(v, D[c + sj * w - 1] + kd); if (i < w - 1) v = Math.min(v, D[c + sj * w + 1] + kd); } D[c] = v; } } }, up = (n: number) => Array.from({ length: n }, (_, i) => i), dn = (n: number) => up(n).reverse(); for (let k = 0; k < 2; k++) { pass(up(h), up(w), -1, -1); pass(up(h), dn(w), -1, 1); pass(dn(h), dn(w), 1, 1); pass(dn(h), up(w), 1, -1); } return D; }
const mix = (a: number, b: number, t: number) => a + (b - a) * Math.max(0, Math.min(1, t));
/** How far out the shallow shelf reaches, in km: wide off the Ganges and Brahmaputra mouths, narrow off Andhra, Sri Lanka and Sumatra. */
export const shelf = (lon: number, lat: number) => { const head = Math.exp(-(((lon - 90.4) / 2.6) ** 2)) * mix(0, 1, (lat - 17) / 3.5), burma = Math.exp(-(((lon - 97.4) / 2.2) ** 2)) * mix(0.22, 1, (lat - 11) / 3) * mix(0, 1, (lat - 5.2) / 2); return 34 + 130 * head + 170 * burma; };
export function chart(w: number, h: number, d: number, lon0: number, lat0: number, deepest = 4300): Chart {
  const land = shores(w, h, d, lon0, lat0), sea = away(land, 1, w, h, d, lat0), dry = away(land, 0, w, h, d, lat0), bed = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const c = j * w + i, lon = lon0 + (i + 0.5) * d, lat = lat0 + (j + 0.5) * d;
    if (land[c]) { const low = Math.exp(-(((lon - 89.8) / 1.5) ** 2)) * mix(0, 1, (lat - 21) / 0.8); bed[c] = mix(2.5 + dry[c] * 1.1, 1.1 + dry[c] * 0.024, low * 1.6); continue; }
    const W = shelf(lon, lat), s = sea[c], deep = Math.min(deepest, mix(4300, 2200, (lat - 2) / 17), lon > 93.6 && lat > 6 ? 2500 : 9999); let z = s < W ? 3.5 + 90 * (s / W) ** (1 + 0.7 * Math.exp(-(((lon - 90.4) / 4) ** 2)) * mix(0, 1, (lat - 15) / 3)) : 93.5 + (deep - 93.5) * Math.min(1, (s - W) / mix(90, 420, (lat - 14) / 6)) ** 1.3;
    const canyon = Math.exp(-(((lon - 89.35) / 0.12) ** 2)) * mix(0, 1, (21.45 - lat) / 0.35) * mix(0, 1, (lat - 19.4) / 0.6); if (s > 12) z = mix(z, Math.max(z, 700), canyon); bed[c] = -Math.min(z, deep); }
  return { w, h, d, lon0, lat0, bed, land };
}
