//! Shallow flood flow for Delta, compiled to WebAssembly.
//! The local inertial form of the shallow water equations (Bates, Horritt and Fewtrell 2010, with the
//! smoothing of de Almeida and others 2012): gravity, bed slope, Manning friction and local acceleration.
#![allow(static_mut_refs)] // one landscape, one thread
use core::arch::wasm32::*;
mod bay;
mod cells;

const G: f32 = 9.81;
/// Share of each cell's own flow kept when smoothing with its neighbours.
const KEEP: f32 = 0.85;
const DRY: f32 = 0.003;

#[derive(Default)]
struct Land {
    w: usize, h: usize, dx: f32, time: f64,
    /// Natural ground, earthworks on top of it, their sum, water depth, flow east and flow south per metre of width.
    base: Vec<f32>, work: Vec<f32>, bed: Vec<f32>, depth: Vec<f32>, qx: Vec<f32>, qy: Vec<f32>, level: Vec<f32>,
    ox: Vec<f32>, share: Vec<f32>, peak: Vec<f32>, wet: Vec<f32>, view: Vec<f32>, rough: Vec<f32>,
    /// 0 land, 1 sea, 2 river coming in, 3 river going out
    kind: Vec<u8>, inflow: usize, special: Vec<u32>,
    /// Pumps and spillways, five numbers each: from cell, to cell, pump rate in m3/s, opening area in m2, sill height.
    links: Vec<f32>, moved: f64,
}
static mut LAND: Option<Land> = None;
fn land() -> &'static mut Land { unsafe { LAND.get_or_insert_with(Land::default) } }

#[no_mangle] pub extern "C" fn open(w: usize, h: usize, dx: f32) { // w must be a multiple of four
    let n = w * h; let z = || vec![0f32; n];
    *land() = Land { w, h, dx, time: 0.0, base: z(), work: z(), bed: z(), depth: z(), qx: z(), qy: z(), level: z(), ox: vec![0.0; n + 4], share: z(), peak: z(), wet: z(), view: vec![0.0; n * 4], rough: vec![0.03; n], kind: vec![0; n], inflow: 0, special: Vec::new(), links: Vec::new(), moved: 0.0 };
}
#[no_mangle] pub extern "C" fn ptr(which: u32) -> *mut f32 {
    let l = land(); match which { 0 => &mut l.base, 1 => &mut l.work, 2 => &mut l.depth, 3 => &mut l.peak, 4 => &mut l.view, 5 => &mut l.rough, 6 => &mut l.qx, 7 => &mut l.qy, _ => &mut l.wet }.as_mut_ptr()
}
#[no_mangle] pub extern "C" fn kinds() -> *mut u8 { land().kind.as_mut_ptr() }
#[no_mangle] pub extern "C" fn time() -> f64 { land().time }
/// Call after changing the ground, the earthworks or the cell kinds.
#[no_mangle] pub extern "C" fn settle() { let l = land(); for i in 0..l.bed.len() { l.bed[i] = l.base[i] + l.work[i]; } l.special = (0..l.kind.len() as u32).filter(|&i| l.kind[i as usize] != 0).collect(); l.inflow = l.kind.iter().filter(|&&k| k == 2).count(); }
#[no_mangle] pub extern "C" fn restart() { let l = land(); l.time = 0.0; l.moved = 0.0; for v in [&mut l.qx, &mut l.qy, &mut l.peak, &mut l.wet] { v.fill(0.0); } }
/// Makes room for pumps and spillways.
#[no_mangle] pub extern "C" fn links(n: usize) -> *mut f32 { let l = land(); l.links.clear(); l.links.resize(n * 5, 0.0); l.links.as_mut_ptr() }
/// Water moved by pumps and spillways so far, in m3.
#[no_mangle] pub extern "C" fn moved() -> f64 { land().moved }
#[no_mangle] pub extern "C" fn reserve(bytes: usize) { let v: Vec<u8> = Vec::with_capacity(bytes); core::hint::black_box(v.as_ptr()); }
/// Longest stable step for the deepest water. In two directions the limit is 0.7, and deep lakes need some room below it.
#[no_mangle] pub extern "C" fn safe_step() -> f32 { let l = land(); let m = l.depth.iter().fold(0.5f32, |a, &b| a.max(b)); 0.48 * l.dx / (G * m).sqrt() }

/// Cube root good to about 0.1%, four at once.
#[inline(always)] fn cbrt(x: v128) -> v128 {
    let (third, two) = (f32x4_splat(1.0 / 3.0), f32x4_splat(2.0 / 3.0));
    let y = i32x4_add(i32x4_trunc_sat_f32x4(f32x4_mul(f32x4_convert_i32x4(x), third)), i32x4_splat(709_921_077));
    let fix = |y: v128| f32x4_add(f32x4_mul(y, two), f32x4_div(f32x4_mul(x, third), f32x4_mul(y, y))); fix(y)
}
/// Flow across four cell edges. `a` is the cell before the edge and `b` the cell after it.
#[inline(always)] fn flux(q: v128, before: v128, after: v128, la: v128, lb: v128, za: v128, zb: v128, n: v128, dt: f32, dx: f32) -> v128 {
    let hf = f32x4_sub(f32x4_pmax(la, lb), f32x4_pmax(za, zb)); let on = f32x4_gt(hf, f32x4_splat(DRY)); if !v128_any_true(on) { return f32x4_splat(0.0); }
    let hs = v128_bitselect(hf, f32x4_splat(1.0), on); let gh = f32x4_mul(hs, f32x4_splat(G));
    let s = f32x4_add(f32x4_mul(q, f32x4_splat(KEEP)), f32x4_mul(f32x4_add(before, after), f32x4_splat((1.0 - KEEP) * 0.5)));
    let top = f32x4_sub(s, f32x4_mul(f32x4_mul(gh, f32x4_splat(dt / dx)), f32x4_sub(lb, la)));
    let h73 = f32x4_mul(f32x4_mul(hs, hs), cbrt(hs)); let drag = f32x4_mul(f32x4_mul(f32x4_splat(G * dt), f32x4_mul(n, n)), f32x4_abs(q)); // friction over depth to the 7/3
    let v = f32x4_div(f32x4_mul(top, h73), f32x4_add(h73, drag)); let cap = f32x4_mul(hs, f32x4_sqrt(gh)); // no faster than the wave speed
    v128_and(f32x4_pmin(cap, f32x4_pmax(f32x4_neg(cap), v)), on)
}
#[inline(always)] fn get(s: &[f32], i: usize) -> v128 { let p = &s[i..i + 4]; unsafe { v128_load(p.as_ptr() as *const v128) } }
#[inline(always)] fn put(s: &mut [f32], i: usize, v: v128) { let p = &mut s[i..i + 4]; unsafe { v128_store(p.as_mut_ptr() as *mut v128, v) } }

/// Advances `count` steps. `sea` and `out` are water levels, `river` a discharge in m3/s, `rain` in m/s.
/// `wash` above zero lets fast water wear earthworks away.
#[no_mangle] pub extern "C" fn step(count: u32, dt: f32, sea: f32, out: f32, river: f32, rain: f32, wash: f32) {
    let l = land(); let (w, h, dx) = (l.w, l.h, l.dx); let k = dt / dx;
    for _ in 0..count {
        for i in 0..l.level.len() { l.level[i] = l.bed[i] + l.depth[i]; }
        // Flow east between a cell and the next. The grid is a multiple of four wide; the last column stays closed.
        for y in 0..h {
            let a = y * w; l.ox[0] = l.qx[a]; l.ox[1..=w].copy_from_slice(&l.qx[a..a + w]); l.ox[w + 1] = 0.0; // shifted by one, ends repeated
            for x in (0..w).step_by(4) {
                let i = a + x; let end = x + 4 == w; let next = |s: &[f32]| if end { let v = get(s, i); i32x4_shuffle::<1, 2, 3, 3>(v, v) } else { get(s, i + 1) };
                let q = flux(get(&l.ox, x + 1), get(&l.ox, x), get(&l.ox, x + 2), get(&l.level, i), next(&l.level), get(&l.bed, i), next(&l.bed), get(&l.rough, i), dt, dx); put(&mut l.qx, i, q);
            }
            l.qx[a + w - 1] = 0.0;
        }
        // Flow south.
        l.ox[..w * h].copy_from_slice(&l.qy);
        for y in 0..h - 1 {
            let a = y * w; let (up, dn) = (if y > 0 { a - w } else { a }, if y + 2 < h { a + w } else { a });
            for x in (0..w).step_by(4) { let i = a + x; let q = flux(get(&l.ox, i), get(&l.ox, up + x), get(&l.ox, dn + x), get(&l.level, i), get(&l.level, i + w), get(&l.bed, i), get(&l.bed, i + w), get(&l.rough, i), dt, dx); put(&mut l.qy, i, q); }
        }
        // A cell cannot give away more water than it holds.
        let (zero, one, kk) = (f32x4_splat(0.0), f32x4_splat(1.0), f32x4_splat(k));
        for y in 0..h { for x in (0..w).step_by(4) {
            let i = y * w + x; let qx = get(&l.qx, i); let west = if x > 0 { get(&l.qx, i - 1) } else { i32x4_shuffle::<0, 4, 5, 6>(zero, qx) }; let north = if y > 0 { get(&l.qy, i - w) } else { zero };
            let give = f32x4_mul(kk, f32x4_sub(f32x4_add(f32x4_pmax(qx, zero), f32x4_pmax(get(&l.qy, i), zero)), f32x4_add(f32x4_pmin(west, zero), f32x4_pmin(north, zero)))); let dep = get(&l.depth, i);
            let short = f32x4_gt(give, dep); let v = if v128_any_true(short) { v128_bitselect(f32x4_div(dep, give), one, short) } else { one }; put(&mut l.share, i, v);
        } }
        for y in 0..h { for x in (0..w).step_by(4) {
            let i = y * w + x; let s = get(&l.share, i); let east = if x + 4 == w { i32x4_shuffle::<1, 2, 3, 3>(s, s) } else { get(&l.share, i + 1) };
            let q = get(&l.qx, i); put(&mut l.qx, i, f32x4_mul(q, v128_bitselect(s, east, f32x4_gt(q, zero))));
            if y + 1 < h { let q = get(&l.qy, i); put(&mut l.qy, i, f32x4_mul(q, v128_bitselect(s, get(&l.share, i + w), f32x4_gt(q, zero)))); }
        } }
        let feed = if l.inflow > 0 { river * dt / (l.inflow as f32 * dx * dx) } else { 0.0 }; let wetter = f32x4_splat(rain * dt);
        for y in 0..h { for x in (0..w).step_by(4) {
            let i = y * w + x; let qx = get(&l.qx, i); let west = if x > 0 { get(&l.qx, i - 1) } else { i32x4_shuffle::<0, 4, 5, 6>(zero, qx) }; let north = if y > 0 { get(&l.qy, i - w) } else { zero };
            let net = f32x4_sub(f32x4_add(west, north), f32x4_add(qx, get(&l.qy, i))); let d = f32x4_add(f32x4_add(get(&l.depth, i), f32x4_mul(kk, net)), wetter); put(&mut l.depth, i, f32x4_pmax(zero, d));
        } }
        for &i in &l.special { let (i, d) = (i as usize, l.depth[i as usize]); l.depth[i] = match l.kind[i] { 1 => (sea - l.bed[i]).max(0.0), 2 => d + feed, _ => d.min((out - l.bed[i]).max(0.0)) }; }
        let area = dx * dx; for q in 0..l.links.len() / 5 { // pumps run at a set rate, spillways at the speed the drop gives them
            let k = &l.links[q * 5..q * 5 + 5]; let (a, b) = (k[0] as usize, k[1] as usize); let (za, zb) = (l.bed[a] + l.depth[a], l.bed[b] + l.depth[b]); let head = za - zb.max(k[4]);
            let rate = if k[3] > 0.0 { if head > 0.0 { 0.65 * k[3] * (2.0 * G * head).sqrt() } else { 0.0 } } else if l.depth[a] > 0.05 { k[2] } else { 0.0 };
            let v = (rate * dt / area).min(l.depth[a] * 0.3); l.depth[a] -= v; l.depth[b] += v; l.moved += (v * area) as f64;
        }
        l.time += dt as f64;
    }
    let span = dt * count as f32;
    for i in 0..l.depth.len() {
        let d = l.depth[i]; if d > l.peak[i] { l.peak[i] = d; } if d > 0.3 { l.wet[i] += span; }
        if wash > 0.0 && l.work[i] > 0.05 && d > 0.05 { // water running over an earth bank
            let v = (l.qx[i] * l.qx[i] + l.qy[i] * l.qy[i]).sqrt() / d; if v > 1.0 { let cut = (wash * (v - 1.0) * span).min(l.work[i]); l.work[i] -= cut; l.bed[i] -= cut; }
        }
    }
}
/// Fills the picture buffer: water level, ground, and velocity east and south, four numbers a cell.
/// Dry cells borrow the level of wet neighbours so the shoreline draws smoothly.
#[no_mangle] pub extern "C" fn paint() {
    let l = land(); let (w, h) = (l.w, l.h);
    for y in 0..h { for x in 0..w {
        let i = y * w + x; let (z, d) = (l.bed[i], l.depth[i]); let v = &mut l.view[i * 4..i * 4 + 4]; v[1] = z;
        if d > 0.02 { let west = if x > 0 { l.qx[i - 1] } else { l.qx[i] }; let north = if y > 0 { l.qy[i - w] } else { l.qy[i] }; let s = 1.0 / d.max(0.15); v[0] = z + d; v[2] = 0.5 * (west + l.qx[i]) * s; v[3] = 0.5 * (north + l.qy[i]) * s; }
        else { let (mut s, mut n) = (0.0, 0.0); for (a, b) in [(-1i32, 0i32), (1, 0), (0, -1), (0, 1), (-1, -1), (1, 1), (-1, 1), (1, -1)] { let (p, q) = (x as i32 + a, y as i32 + b); if p < 0 || q < 0 || p >= w as i32 || q >= h as i32 { continue; } let j = q as usize * w + p as usize; if l.depth[j] > 0.02 { s += l.bed[j] + l.depth[j]; n += 1.0; } } v[0] = if n > 0.0 { (s / n).min(z - 0.01) } else { z - 0.6 }; v[2] = 0.0; v[3] = 0.0; }
    } }
}
#[no_mangle] pub extern "C" fn volume() -> f64 { let l = land(); l.depth.iter().map(|&d| d as f64).sum::<f64>() * (l.dx * l.dx) as f64 }
