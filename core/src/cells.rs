//! Two rivers that shape their own land, by simple rules known to give the right patterns.
struct Rng(u32);
impl Rng { fn next(&mut self) -> f32 { self.0 ^= self.0 << 13; self.0 ^= self.0 >> 17; self.0 ^= self.0 << 5; (self.0 >> 8) as f32 / 16_777_216.0 } }

/// Braided river (Murray and Paola 1994): water in each cell is shared among the three cells below it by slope, and carries sand by a power of flow times slope.
struct Braid { w: usize, h: usize, slope: f32, over: f32, load: f32, slip: f32, z: Vec<f32>, q: Vec<f32>, mean: Vec<f32>, green: Vec<f32>, sand: Vec<f32>, next: Vec<f32>, gone: Vec<f32>, rng: Rng }
static mut BRAID: Option<Braid> = None;
fn braid() -> &'static mut Braid { unsafe { BRAID.as_mut().unwrap() } }
#[no_mangle] pub extern "C" fn braid_open(w: usize, h: usize, slope: f32, seed: u32) {
    let mut rng = Rng(seed.wrapping_mul(2_654_435_761) | 1); let n = w * h; let mut z = vec![0f32; n];
    for y in 0..h { for x in 0..w { let edge = (x.min(w - 1 - x) as f32 / 5.0).min(1.0); z[y * w + x] = (h - y) as f32 * slope + (rng.next() - 0.5) * slope * 1.5 + (1.0 - edge) * slope * 14.0; } }
    unsafe { BRAID = Some(Braid { w, h, slope, over: 1.8, load: 0.02, slip: 0.01, z, q: vec![0.0; n], mean: vec![0.0; n], green: vec![0.0; n], sand: vec![0.0; w], next: vec![0.0; w], gone: vec![1.0 / w as f32; w], rng }); }
}
/// 0 ground, 1 water flow now, 2 flow averaged over recent steps, 3 plants
#[no_mangle] pub extern "C" fn braid_ptr(k: u32) -> *mut f32 { let b = braid(); match k { 0 => &mut b.z, 1 => &mut b.q, 2 => &mut b.mean, _ => &mut b.green }.as_mut_ptr() }
/// `flow` is the water per cell of width, `inlet` the share of the width it enters by.
#[no_mangle] pub extern "C" fn braid_step(count: u32, flow: f32, plants: f32, inlet: f32) {
    let b = braid(); let (w, h, s0) = (b.w, b.h, b.slope); let c = b.over * s0; let kk = b.load * s0 / (s0 + c).powf(2.5);
    for _ in 0..count {
        let half = ((w as f32 * inlet * 0.5) as usize).max(2); let mid = w / 2; for x in 0..w { b.q[x] = if x + half >= mid && x < mid + half { flow * w as f32 / (2 * half) as f32 * (0.8 + 0.4 * b.rng.next()) } else { 0.0 }; }
        let fed: f32 = b.gone.iter().sum(); let total: f32 = b.q[..w].iter().sum(); for x in 0..w { b.sand[x] = fed * b.q[x] / total.max(1e-6); } // what left the bottom comes back at the top
        for y in 0..h - 1 {
            let a = y * w; b.q[a + w..a + 2 * w].fill(0.0); b.next.fill(0.0);
            for x in 0..w { let i = a + x; let q = b.q[i]; if q < 1e-4 { b.z[i] += b.sand[x]; continue; }
                let z = b.z[i]; let mut s = [0f32; 3]; let mut on = [false; 3]; let mut any = false;
                for k in 0..3 { let nx = x as i32 + k as i32 - 1; if nx < 0 || nx >= w as i32 { continue; } on[k] = true; s[k] = (z - b.z[a + w + nx as usize]) * if k == 1 { 1.0 } else { 0.7071 }; if s[k] > 0.0 { any = true; } }
                let mut p = [0f32; 3]; let mut sum = 0.0; for k in 0..3 { if !on[k] { continue; } p[k] = if any { if s[k] > 0.0 { s[k].sqrt() } else { 0.0 } } else { 1.0 / (-s[k]).max(s0 * 0.01).sqrt() }; sum += p[k]; }
                let hold = 1.0 - 0.85 * b.green[i]; let mut out = 0.0;
                for k in 0..3 { if p[k] <= 0.0 { continue; } let qk = q * p[k] / sum; let j = x + k - 1; b.q[a + w + j] += qk; let push = qk * (s[k] + c); if push > 0.0 { let g = (kk * push * push * push.sqrt()).min(s0) * hold; b.next[j] += g; out += g; } }
                b.z[i] += b.sand[x] - out;
                // Banks slide in towards the flow
                for (ok, j) in [(x > 0, i.wrapping_sub(1)), (x + 1 < w, i + 1)] { if ok { let d = b.z[j] - b.z[i]; if d > 0.0 { let g = (out * b.slip * d / s0).min(d * 0.25) * (1.0 - 0.8 * b.green[j]); b.z[j] -= g; b.z[i] += g; } } }
            }
            b.sand.copy_from_slice(&b.next);
        }
        b.gone.copy_from_slice(&b.sand);
        // The last row keeps the general slope
        for x in 0..w { b.z[(h - 1) * w + x] = b.z[(h - 2) * w + x] - s0; }
        for i in 0..w * h { let q = b.q[i]; b.mean[i] += (q - b.mean[i]) * 0.04; if b.mean[i] > 0.25 * flow { b.green[i] *= 0.93; } else { b.green[i] = (b.green[i] + plants * 0.004).min(1.0); } }
    }
}

/// Growing delta (after DeltaRCM, Liang and others 2015): parcels of water walk towards the sea, sharing themselves by depth and direction, then parcels of sand and mud follow the flow and settle or dig.
struct Fan { w: usize, h: usize, inlet: usize, wall: usize, h0: f32, sea: f32, bed: Vec<f32>, eta: Vec<f32>, qx: Vec<f32>, qy: Vec<f32>, sand: Vec<f32>, tx: Vec<f32>, ty: Vec<f32>, sum: Vec<f32>, cnt: Vec<f32>, seen: Vec<u32>, mark: u32, path: Vec<u32>, rng: Rng }
static mut FAN: Option<Fan> = None;
fn fan() -> &'static mut Fan { unsafe { FAN.as_mut().unwrap() } }
const S0: f32 = 0.0006; // slope of the water surface, in inlet depths a cell
const STEP: [(i32, i32, f32); 8] = [(1, 0, 1.0), (1, 1, 1.4142), (0, 1, 1.0), (-1, 1, 1.4142), (-1, 0, 1.0), (-1, -1, 1.4142), (0, -1, 1.0), (1, -1, 1.4142)];
#[no_mangle] pub extern "C" fn fan_open(w: usize, h: usize, inlet: usize, wall: usize, h0: f32, seed: u32) {
    let n = w * h; let mut rng = Rng(seed.wrapping_mul(2_654_435_761) | 1); let mut bed = vec![-h0; n]; let mid = w / 2; let half = inlet / 2;
    for y in 0..h { for x in 0..w { let i = y * w + x; if y < wall && !(x + half >= mid && x < mid + inlet - half) { bed[i] = 1.0; } else if y >= wall { bed[i] += (rng.next() - 0.5) * 0.05 * h0; } } }
    unsafe { FAN = Some(Fan { w, h, inlet, wall, h0, sea: 0.0, bed, eta: vec![0.0; n], qx: vec![0.0; n], qy: vec![0.0; n], sand: vec![0.0; n], tx: vec![0.0; n], ty: vec![0.0; n], sum: vec![0.0; n], cnt: vec![0.0; n], seen: vec![0; n], mark: 0, path: Vec::new(), rng }); }
}
/// 0 ground, 1 water surface, 2 and 3 flow across and down, 4 share of sand in the bed
#[no_mangle] pub extern "C" fn fan_ptr(k: u32) -> *mut f32 { let f = fan(); match k { 0 => &mut f.bed, 1 => &mut f.eta, 2 => &mut f.qx, 3 => &mut f.qy, _ => &mut f.sand }.as_mut_ptr() }
#[no_mangle] pub extern "C" fn fan_level() -> f32 { fan().sea }
impl Fan {
    fn depth(&self, i: usize) -> f32 { self.eta[i] - self.bed[i] }
    /// Picks the next cell for a parcel. Deeper water and the way the flow already goes are both favoured.
    fn walk(&mut self, x: usize, y: usize, theta: f32, surf: f32) -> Option<(usize, usize, f32, f32, f32)> {
        let i = y * self.w + x; let (mut ix, mut iy) = (self.qx[i], self.qy[i]); let l = (ix * ix + iy * iy).sqrt(); if l > 1e-6 { ix /= l; iy /= l; } else { ix = 0.0; iy = 1.0; }
        let (mut gx, mut gy) = (0.0, 0.0); let e = self.eta[i]; let mut wt = [0f32; 8]; let mut sum = 0.0;
        if surf > 0.0 { for (dx, dy, d) in STEP { let (a, b) = (x as i32 + dx, y as i32 + dy); if a < 0 || b < 0 || a >= self.w as i32 || b >= self.h as i32 { continue; } let j = b as usize * self.w + a as usize; if self.bed[j] >= 0.9 { continue; } let s = (e - self.eta[j]) / d; gx += s * dx as f32 / d; gy += s * dy as f32 / d; } let g = (gx * gx + gy * gy).sqrt(); if g > 1e-9 { gx /= g; gy /= g; } }
        let (fx, fy) = (ix * (1.0 - surf) + gx * surf, iy * (1.0 - surf) + gy * surf); let dry = 0.02 * self.h0;
        for pass in 0..2 { for (k, (dx, dy, d)) in STEP.iter().enumerate() { let (a, b) = (x as i32 + dx, y as i32 + dy); if a < 0 || b < 0 || a >= self.w as i32 || b >= self.h as i32 { continue; } let j = b as usize * self.w + a as usize; let dep = self.depth(j); if dep < dry || self.bed[j] >= 0.9 { continue; } let along = (fx * *dx as f32 + fy * *dy as f32) / d; let v = if pass == 0 { along.max(0.0) } else { 0.2 + along.max(0.0) }; wt[k] = v * if theta == 1.0 { dep } else { dep * dep } / d; sum += wt[k]; } if sum > 0.0 { break; } }
        if sum <= 0.0 { return None; } let mut r = self.rng.next() * sum; for (k, (dx, dy, d)) in STEP.iter().enumerate() { r -= wt[k]; if r <= 0.0 && wt[k] > 0.0 { return Some(((x as i32 + dx) as usize, (y as i32 + dy) as usize, *dx as f32 / d, *dy as f32 / d, *d)); } } None
    }
    fn start(&mut self) -> (usize, usize) { (self.w / 2 - self.inlet / 2 + (self.rng.next() * self.inlet as f32) as usize, 0) }
    fn edge(&self, x: usize, y: usize) -> bool { y + 1 >= self.h || (y >= self.wall && (x == 0 || x + 1 == self.w)) }
}
/// `sand` is the share of sand in the load, `feed` how much arrives, `rise` how fast the sea climbs, in inlet depths a step.
#[no_mangle] pub extern "C" fn fan_step(sand: f32, feed: f32, rise: f32, parcels: u32) {
    let f = fan(); let (w, h, n, h0) = (f.w, f.h, f.w * f.h, f.h0); f.sea += rise * h0; let sea = f.sea; let per = f.inlet as f32 / parcels as f32; // flow, in inlet speed times inlet depth
    for i in 0..n { f.eta[i] = f.eta[i].max(sea); f.tx[i] = 0.0; f.ty[i] = 0.0; f.sum[i] = 0.0; f.cnt[i] = 0.0; }
    for y in 0..f.wall { for x in 0..w { let i = y * w + x; if f.bed[i] < 0.9 && y < 2 { f.bed[i] = sea - h0 + S0 * h0 * f.wall as f32; } } }
    for _ in 0..parcels { let (mut x, mut y) = f.start(); f.path.clear(); f.path.push((y * w + x) as u32); f.mark += 1; let mark = f.mark; f.seen[y * w + x] = mark; let mut done = false; let mut loops = 0;
        for _ in 0..4 * h { let Some((a, b, dx, dy, _)) = f.walk(x, y, 1.0, 0.3) else { break }; let i = y * w + x; let j = b * w + a; f.tx[i] += dx * per; f.ty[i] += dy * per; f.tx[j] += dx * per; f.ty[j] += dy * per; if f.seen[j] == mark { loops += 1; if loops > 12 { break; } } f.seen[j] = mark; x = a; y = b; f.path.push(j as u32); if f.edge(x, y) { done = true; break; } }
        // Work back from the sea, raising the water surface a little with every cell that is a river
        if done { let mut e = sea; for k in (0..f.path.len()).rev() { let i = f.path[k] as usize; if k + 1 < f.path.len() { let j = f.path[k + 1] as usize; let (dx, dy) = ((j % w) as f32 - (i % w) as f32, (j / w) as f32 - (i / w) as f32); let q = (f.qx[i] * f.qx[i] + f.qy[i] * f.qy[i]).sqrt(); let dep = f.depth(i).max(0.05 * h0); let river = q / dep * h0 > 0.35 || f.bed[i] > sea - 0.1 * h0; if river { let al = if q > 1e-6 { ((f.qx[i] * dx + f.qy[i] * dy) / q).max(0.0) } else { 0.5 }; e += S0 * h0 * al * 8.0; } } f.sum[i] += e; f.cnt[i] += 1.0; } }
    }
    for i in 0..n { // half of each crossing counts for the cell left and half for the cell entered
        f.qx[i] = 0.9 * f.qx[i] + 0.1 * f.tx[i] * 0.5; f.qy[i] = 0.9 * f.qy[i] + 0.1 * f.ty[i] * 0.5; if f.cnt[i] > 0.0 { f.eta[i] += 0.1 * (f.sum[i] / f.cnt[i] - f.eta[i]); } }
    for y in 1..h - 1 { for x in 1..w - 1 { let i = y * w + x; if f.bed[i] >= 0.9 { continue; } let mut s = 0.0; let mut c = 0.0; for (dx, dy, _) in STEP { let j = ((y as i32 + dy) as usize) * w + (x as i32 + dx) as usize; if f.bed[j] < 0.9 { s += f.eta[j]; c += 1.0; } } f.eta[i] = f.eta[i] * 0.8 + 0.2 * s / c; f.eta[i] = f.eta[i].max(sea); } }
    // Sand and mud. Speeds are in inlet speeds, amounts in cells filled to the inlet depth.
    let vol = 0.1 * (f.inlet * f.inlet) as f32 * feed / parcels as f32 * h0;
    for p in 0..parcels { let coarse = (p as f32) < sand * parcels as f32; let (mut x, mut y) = f.start(); let mut left = vol;
        for _ in 0..4 * h { let Some((a, b, _, _, _)) = f.walk(x, y, if coarse { 2.0 } else { 1.0 }, 0.2) else { break }; x = a; y = b; let i = y * w + x; let dep = f.depth(i).max(0.02 * h0); let u = ((f.qx[i] * f.qx[i] + f.qy[i] * f.qy[i]).sqrt() * h0 / dep).min(2.0); let most = 0.25 * dep; let mut d = 0.0;
            if coarse { let cap = u * u * u; let have = left / vol; if cap < 0.85 * have.min(1.2) { d = (left * 0.35 * (1.0 - cap)).max(0.0).min(most); } } else if u < 0.3 { d = (left * 0.12 * (1.0 - (u / 0.3).powi(3))).min(most); }
            if d == 0.0 && u > if coarse { 1.05 } else { 1.5 } { let t = if coarse { 1.05 } else { 1.5 }; d = -(vol * 0.35 * ((u / t).powi(3) - 1.0)).min(most * 0.5); if f.bed[i] + d < sea - 2.2 * h0 { d = 0.0; } }
            if d != 0.0 && y >= 2 { f.bed[i] += d; left -= d; if d > 0.0 { let k = (d / (0.2 * h0)).min(1.0); f.sand[i] += k * (if coarse { 1.0 } else { 0.0 } - f.sand[i]); }
                let s = f.h0 * h0 / h0; let _ = s; let dep2 = f.depth(i).max(0.02 * h0); let _ = dep2; }
            if f.edge(x, y) || left < 0.01 * vol { break; } }
    }
    // Loose sides slide down
    for y in 2..h - 1 { for x in 1..w - 1 { let i = y * w + x; if f.bed[i] >= 0.9 { continue; } for j in [i + 1, i + w] { if f.bed[j] >= 0.9 { continue; } let q = 0.5 * ((f.qx[i] * f.qx[i] + f.qy[i] * f.qy[i]).sqrt() + (f.qx[j] * f.qx[j] + f.qy[j] * f.qy[j]).sqrt()); let g = 0.02 * (0.1 + q) * (f.bed[i] - f.bed[j]) * (0.2 + 0.8 * sand); f.bed[i] -= g; f.bed[j] += g; } } }
}
