//! Storm surges and tsunamis on a patch of the globe: depth-averaged flow with the Earth's spin, wind, air pressure,
//! friction and shores that flood and dry. Rows run from south to north.
use super::G;
const REST: f32 = 0.02; // thinnest water that flows, m
const OMEGA: f32 = 7.292e-5;
const M_PER_DEG: f32 = 111_195.0;
#[derive(Default)]
struct Bay { w: usize, h: usize, d: f32, lon0: f32, lat0: f32, time: f64,
    /// Ground above mean sea level (negative under the sea), water surface, flow east and north per metre of width.
    bed: Vec<f32>, eta: Vec<f32>, qx: Vec<f32>, qy: Vec<f32>, ox: Vec<f32>, peak: Vec<f32>, first: Vec<f32>, wu: Vec<f32>, wv: Vec<f32>, air: Vec<f32>, tu: Vec<f32>, tv: Vec<f32>, share: Vec<f32> }
static mut BAY: Option<Bay> = None;
#[inline(always)] fn big(a: f32, b: f32) -> f32 { if a > b { a } else { b } }
/// Depth to the 7/3 power, which only matters in shallow water.
#[inline(always)] fn thick(h: f32) -> f32 { let mut y = f32::from_bits(h.to_bits() / 3 + 709_921_077); y = y * (2.0 / 3.0) + h / (3.0 * y * y); h * h * y }
/// Drops flows too small to matter. Numbers near the bottom of the range are very slow to add up.
#[inline(always)] fn calm(q: f32) -> f32 { if q.abs() < 1e-7 { 0.0 } else { q } }
fn bay() -> &'static mut Bay { unsafe { BAY.get_or_insert_with(Bay::default) } }

#[no_mangle] pub extern "C" fn bay_open(w: usize, h: usize, d: f32, lon0: f32, lat0: f32) { let z = || vec![0f32; w * h]; *bay() = Bay { w, h, d, lon0, lat0, time: 0.0, bed: z(), eta: z(), qx: z(), qy: z(), ox: z(), peak: z(), first: vec![-1.0; w * h], wu: z(), wv: z(), air: z(), tu: z(), tv: z(), share: z() }; }
#[no_mangle] pub extern "C" fn bay_ptr(k: u32) -> *mut f32 { let b = bay(); match k { 0 => &mut b.bed, 1 => &mut b.eta, 2 => &mut b.qx, 3 => &mut b.qy, 4 => &mut b.peak, 5 => &mut b.first, 6 => &mut b.wu, 7 => &mut b.wv, _ => &mut b.air }.as_mut_ptr() }
/// Call once the ground is in: still water at sea level, dry land above it.
#[no_mangle] pub extern "C" fn bay_calm() { let b = bay(); b.time = 0.0; for i in 0..b.bed.len() { b.eta[i] = b.bed[i].max(0.0); b.qx[i] = 0.0; b.qy[i] = 0.0; b.peak[i] = 0.0; b.first[i] = -1.0; } }
#[no_mangle] pub extern "C" fn bay_time() -> f64 { bay().time }
/// Wind and air pressure of a cyclone (Holland 1980). `drop` is in pascals, `rm` the radius of strongest wind in metres, `vx` and `vy` its own motion.
#[no_mangle] pub extern "C" fn bay_storm(lon: f32, lat: f32, drop: f32, rm: f32, b_shape: f32, vx: f32, vy: f32) {
    let b = bay(); let turn = 0.4f32; let (st, ct) = turn.sin_cos(); let f = 2.0 * OMEGA * lat.to_radians().sin();
    for j in 0..b.h { let la = b.lat0 + (j as f32 + 0.5) * b.d; let kx = M_PER_DEG * la.to_radians().cos();
        for i in 0..b.w { let c = j * b.w + i; let x = (b.lon0 + (i as f32 + 0.5) * b.d - lon) * kx; let y = (la - lat) * M_PER_DEG; let r = (x * x + y * y).sqrt().max(500.0);
            let s = (rm / r).powf(b_shape); let e = (-s).exp(); let v = 0.8 * ((b_shape / 1.15 * s * drop * e + 0.25 * r * r * f * f).sqrt() - 0.5 * r * f).max(0.0);
            // Winds circle anticlockwise in the north and lean inwards
            let (tx, ty) = (-y / r, x / r); let (ix, iy) = (-x / r, -y / r); let far = v / (v + 8.0);
            b.wu[c] = v * (tx * ct + ix * st) + 0.5 * vx * far; b.wv[c] = v * (ty * ct + iy * st) + 0.5 * vy * far; b.air[c] = -drop * (1.0 - e); }
        // Drag of wind on water, no longer rising in the strongest winds
        for i in 0..b.w { let c = j * b.w + i; let (u, v) = (b.wu[c], b.wv[c]); let sp = (u * u + v * v).sqrt(); let t = 1.15 / 1025.0 * (0.75e-3 + 6.7e-5 * sp).min(2.8e-3) * sp; b.tu[c] = t * u; b.tv[c] = t * v; } }
}
/// `tide` is the level the open sea is pushed towards at the edges.
#[no_mangle] pub extern "C" fn bay_step(count: u32, dt: f32, tide: f32, rough: f32) {
    let b = bay(); let (w, h) = (b.w, b.h); let dy = b.d * M_PER_DEG; let idy = 1.0 / dy; let drag = dt * G * rough * rough;
    let (tu, tv) = (b.tu.as_ptr(), b.tv.as_ptr());
    let (bed, eta, qx, qy, ox, peak, first, air, share) = (b.bed.as_ptr(), b.eta.as_mut_ptr(), b.qx.as_mut_ptr(), b.qy.as_mut_ptr(), b.ox.as_mut_ptr(), b.peak.as_mut_ptr(), b.first.as_mut_ptr(), b.air.as_ptr(), b.share.as_mut_ptr());
    // Every index below stays inside w * h, so the bounds checks are skipped for speed.
    unsafe {
    for _ in 0..count {
        core::ptr::copy_nonoverlapping(qx, ox, w * h);
        for j in 0..h { let la = (b.lat0 + (j as f32 + 0.5) * b.d).to_radians(); let idx = 1.0 / (dy * la.cos()); let f = 2.0 * OMEGA * la.sin();
            for i in 0..w - 1 { let c = j * w + i; let e = c + 1; let hf = big(*eta.add(c), *eta.add(e)) - big(*bed.add(c), *bed.add(e)); if hf < REST { *qx.add(c) = 0.0; continue; }
                let s = if j > 0 { 0.25 * (*qy.add(c) + *qy.add(e) + *qy.add(c - w) + *qy.add(e - w)) } else { 0.5 * (*qy.add(c) + *qy.add(e)) };
                let push = f * s - G * hf * (*eta.add(e) - *eta.add(c)) * idx - hf * (*air.add(e) - *air.add(c)) * idx * (1.0 / 1025.0) + 0.5 * (*tu.add(c) + *tu.add(e));
                let q = *qx.add(c); let mut v = q + dt * push; if hf < 400.0 { v /= 1.0 + drag * (q * q + s * s).sqrt() / thick(hf); let top = G * hf * hf * hf; if v * v > top { v = top.sqrt().copysign(v); } } *qx.add(c) = calm(v); } }
        for j in 0..h - 1 { let la = (b.lat0 + (j as f32 + 1.0) * b.d).to_radians(); let f = 2.0 * OMEGA * la.sin();
            for i in 0..w { let c = j * w + i; let n = c + w; let hf = big(*eta.add(c), *eta.add(n)) - big(*bed.add(c), *bed.add(n)); if hf < REST { *qy.add(c) = 0.0; continue; }
                let s = if i > 0 { 0.25 * (*ox.add(c) + *ox.add(n) + *ox.add(c - 1) + *ox.add(n - 1)) } else { 0.5 * (*ox.add(c) + *ox.add(n)) };
                let push = -f * s - G * hf * (*eta.add(n) - *eta.add(c)) * idy - hf * (*air.add(n) - *air.add(c)) * idy * (1.0 / 1025.0) + 0.5 * (*tv.add(c) + *tv.add(n));
                let q = *qy.add(c); let mut v = q + dt * push; if hf < 400.0 { v /= 1.0 + drag * (q * q + s * s).sqrt() / thick(hf); let top = G * hf * hf * hf; if v * v > top { v = top.sqrt().copysign(v); } } *qy.add(c) = calm(v); } }
        // No cell may give away more than it holds
        for j in 0..h { let la = b.lat0 + (j as f32 + 0.5) * b.d; let kx = dt / (dy * la.to_radians().cos()); let ky = dt / dy;
            for i in 0..w { let c = j * w + i; let west = if i > 0 { *qx.add(c - 1) } else { 0.0 }; let south = if j > 0 { *qy.add(c - w) } else { 0.0 }; let dep = *eta.add(c) - *bed.add(c); if dep > 60.0 { *share.add(c) = 1.0; continue; } let give = kx * (big(*qx.add(c), 0.0) - west.min(0.0)) + ky * (big(*qy.add(c), 0.0) - south.min(0.0)); *share.add(c) = if give > dep { (dep / give).max(0.0) } else { 1.0 }; } }
        for j in 0..h { for i in 0..w { let c = j * w + i; if i + 1 < w { *qx.add(c) *= if *qx.add(c) > 0.0 { *share.add(c) } else { *share.add(c + 1) }; } if j + 1 < h { *qy.add(c) *= if *qy.add(c) > 0.0 { *share.add(c) } else { *share.add(c + w) }; } } }
        b.time += dt as f64; let now = b.time as f32;
        for j in 0..h { let la = b.lat0 + (j as f32 + 0.5) * b.d; let kx = dt / (dy * la.to_radians().cos()); let ky = dt / dy; let ka = la.to_radians().cos(); let half = (b.d * 0.5).to_radians(); let (kn, ks) = ((la.to_radians() + half).cos() / ka, (la.to_radians() - half).cos() / ka); // rows narrow towards the pole
            for i in 0..w { let c = j * w + i; let west = if i > 0 { *qx.add(c - 1) } else { 0.0 }; let south = if j > 0 { *qy.add(c - w) } else { 0.0 };
                let (east, north) = (if i + 1 < w { *qx.add(c) } else { 0.0 }, if j + 1 < h { *qy.add(c) } else { 0.0 }); let mut e = *eta.add(c) + kx * (west - east) + ky * (south * ks - north * kn);
                if (i == 0 || j == 0 || i + 1 == w || j + 1 == h) && *bed.add(c) < -5.0 { // the open sea lets waves out and the tide in
                    let k = if i == 0 || i + 1 == w { kx } else { ky }; let s = (G * -*bed.add(c)).sqrt() * k; let rest = tide - *air.add(c) / (1025.0 * G); e = (e + s * rest) / (1.0 + s); }
                *eta.add(c) = big(e, *bed.add(c)); let up = if *bed.add(c) > 0.0 { if e - *bed.add(c) > 0.05 { e } else { 0.0 } } else { e }; if up > *peak.add(c) { *peak.add(c) = up; } if *first.add(c) < 0.0 && up.abs() > 0.1 { *first.add(c) = now; } } }
    }
}
}
#[no_mangle] pub extern "C" fn bay_volume() -> f64 { let b = bay(); let mut s = 0.0; for j in 0..b.h { let a = ((b.lat0 + (j as f32 + 0.5) * b.d).to_radians().cos()) as f64; for i in 0..b.w { let c = j * b.w + i; s += (b.eta[c] - b.bed[c]) as f64 * a; } } s }
