/** A hundred years behind a bank: the land sinks, the river outside silts up, and the sea climbs. Levels in metres above mean sea level in 1960. */
export interface PolderPlan { rise: number; bank: number; open: 'never' | 'cycle' | 'always'; mud: number; tide: number }
export class Polder {
  year = 1960; land = 0.75; bed = -5; sea = 0; crest = 0; rice = 1; open = false; breaches = 0; ground: Float32Array; log: { year: number; land: number; sea: number; high: number; crest: number; wet: number }[] = []; private hold = 0;
  constructor(public o: PolderPlan) { this.crest = o.bank; this.ground = Float32Array.from({ length: 40 }, (_, i) => 0.75 + 0.45 * Math.sin(i * 1.7) * Math.cos(i * 0.6)); if (o.open === 'always') this.crest = 0.9; }
  high = () => this.sea + this.o.tide / 2;
  /** Share of the fields that cannot drain at low tide. */
  wet() { const drain = Math.max(this.sea - this.o.tide / 2 + 0.55, this.bed + 0.4 + 0.15 * this.o.tide) + 0.35, base = this.o.open === 'always' || this.open ? this.sea + this.o.tide * 0.18 : drain; return this.ground.filter(g => g < base).length / this.ground.length; }
  step(dt: number) { const o = this.o; this.year += dt; const t = this.year - 1960; this.sea = ((o.rise / 1000) * t * (0.35 + 0.65 * Math.min(1, t / 60))); const high = this.high(), let_in = o.open === 'always' || this.open;
    if (o.open === 'cycle') { this.hold -= dt; if (!this.open && this.wet() > 0.3 && this.hold <= 0) { this.open = true; this.hold = 4; } else if (this.open && this.hold <= 0) { this.open = false; this.hold = 9; } }
    for (let i = 0; i < this.ground.length; i++) { const sink = 0.003 + (let_in ? 0.001 : 0.0045 * Math.exp(-t / 45)), under = Math.max(0, high - this.ground[i]), near = Math.exp(-i / 26), silt = let_in ? o.mud * 0.42 * under * near * (o.open === 'always' ? 0.4 : 1.35) : 0; this.ground[i] += (Math.min(silt, under * 0.7) - sink) * dt; } this.land = this.ground.reduce((a, b) => a + b, 0) / this.ground.length;
    // With no tide spilling over the land, less water runs in the river, and it fills with mud. Opening the land scours it again
    const want = let_in ? -5.5 : -1.2 + this.sea; this.bed += (want - this.bed) * dt * (let_in ? 0.35 : 0.022 * o.mud); this.rice = let_in ? 0.35 : 1 - this.wet();
    if (o.open !== 'always') { this.crest -= 0.012 * dt; const danger = Math.max(0, high + 1.3 - this.crest); if (Math.random() < danger * 0.12 * dt) { this.breaches++; this.crest = o.bank * 0.96 + this.sea * 0.3; } } const l = this.log[this.log.length - 1]; if (!l || this.year - l.year >= 0.5) this.log.push({ year: this.year, land: this.land, sea: this.sea, high, crest: this.crest, wet: this.wet() }); }
}
