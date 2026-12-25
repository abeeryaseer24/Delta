import { expect, it } from 'vitest';
import { core } from './core';
import { place, type PlaceId } from './land';
import { cost, Flood, grid, noWorks, tally } from './flood';
/** Shared by the three place tests, which sit in their own files so they run side by side. */
export const checkPlace = (id: PlaceId) => it(`${id} starts dry in the villages and floods if nothing is built`, () => {
  const p = place(id), f = new Flood(p), first = tally(p, grid('depth').slice()), t0 = performance.now(); f.run(p.hours * 3600); const end = tally(p, grid('peak'));
  console.log(id, 'hit', end.hit, 'of', p.villages.reduce((a, v) => a + v.people, 0), 'fields', Math.round(end.fields), 'ha, ms', Math.round(performance.now() - t0), '|', end.villages.map(v => v.depth.toFixed(2)).join(' '), '| step', core.safe_step().toFixed(2));
  if (id === 'dam') console.log('lake', f.lake.toFixed(1)); expect(first.hit).toBe(0); expect(end.hit).toBeGreaterThan(1500); expect(Math.abs(end.hit - p.before.hit)).toBeLessThan(0.02 * p.before.hit); expect(grid('depth').every(Number.isFinite)).toBe(true); expect(cost(p, noWorks(p))).toBe(0);
}, 60000);
