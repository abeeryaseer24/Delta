import { expect, it } from 'vitest';
import { core, floats } from './core';
const runs = (row: boolean[]) => row.filter((v, i) => v && !row[i - 1]).length;
it('a river with loose banks splits into several channels and keeps moving', () => {
  const w = 80, h = 200; core.braid_open(w, h, 0.01, 3); core.braid_step(700, 1, 0.5, 0.4); const q = floats(core.braid_ptr(1), w * h), was = Float32Array.from(q); let split = 0;
  for (let y = 80; y < h - 1; y++) split += runs(Array.from({ length: w }, (_, x) => q[y * w + x] > 1)) / (h - 81); expect(split).toBeGreaterThan(1.5);
  for (const y of [100, 150, 190]) { let s = 0; for (let x = 0; x < w; x++) s += q[y * w + x]; expect(Math.abs(s / w - 1)).toBeLessThan(0.25); }
  core.braid_step(300, 1, 0.5, 0.4); let moved = 0; for (let i = 0; i < w * h; i++) moved += Math.abs(q[i] - was[i]); expect(moved / (w * h)).toBeGreaterThan(0.2);
}, 40000);
it('a delta builds land and splits, and stops growing without sand', () => {
  const w = 160, h = 92, n = w * h, grow = (feed: number) => { core.fan_open(w, h, 6, 5, 1, 3); for (let i = 0; i < 500; i++) core.fan_step(0.4, feed, 0, 200); const b = floats(core.fan_ptr(0), n); let a = 0; for (let i = 5 * w; i < n; i++) { expect(Number.isFinite(b[i])).toBe(true); if (b[i] > -0.03) a++; } return a; };
  expect(grow(0)).toBeLessThan(20); expect(grow(1)).toBeGreaterThan(300); const b = floats(core.fan_ptr(0), n), e = floats(core.fan_ptr(1), n), qx = floats(core.fan_ptr(2), n), qy = floats(core.fan_ptr(3), n); let most = 0; for (let y = 10; y < 40; y++) most = Math.max(most, runs(Array.from({ length: w }, (_, x) => { const i = y * w + x; return Math.hypot(qx[i], qy[i]) / Math.max(0.1, e[i] - b[i]) > 0.45; }))); expect(most).toBeGreaterThan(2);
}, 60000);
