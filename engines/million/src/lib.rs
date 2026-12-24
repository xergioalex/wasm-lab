//! A million particles that remember a shape. Four at a time, with SIMD.
use common::{Global, Rng};
use core::arch::wasm32::*;
use std::f32::consts::{PI, TAU};

/// Positions are packed into 16 bits: this is how far a particle can go.
const REACH: f32 = 4.0;

struct Swarm {
    count: usize,
    pos: [Vec<f32>; 3],
    vel: [Vec<f32>; 3],
    goal: [Vec<f32>; 3],
    packed: Vec<i16>,
    mask: Vec<u8>,
    rng: Rng,
}

static SWARM: Global<Swarm> = Global::new();
const MASK_W: usize = 1024;
const MASK_H: usize = 256;

#[unsafe(no_mangle)]
pub extern "C" fn init(count: usize, seed: u32) {
    let count = count & !3;
    let mut rng = Rng::new(seed);
    let zero = || vec![0.0f32; count];
    let mut scatter = || (0..count).map(|_| rng.normal() * 1.4).collect::<Vec<_>>();
    let pos = [scatter(), scatter(), scatter()];
    SWARM.set(Swarm {
        count,
        pos,
        vel: [zero(), zero(), zero()],
        goal: [zero(), zero(), zero()],
        packed: vec![0; count * 4],
        mask: vec![0; MASK_W * MASK_H],
        rng,
    });
}

#[unsafe(no_mangle)]
pub extern "C" fn packed() -> *const i16 {
    SWARM.get().packed.as_ptr()
}
#[unsafe(no_mangle)]
pub extern "C" fn mask() -> *mut u8 {
    SWARM.get().mask.as_mut_ptr()
}

/// Where the nine lists of numbers are, so the same step can be written in JavaScript.
#[unsafe(no_mangle)]
pub extern "C" fn list(k: usize) -> *const f32 {
    let s = SWARM.get();
    [&s.pos, &s.vel, &s.goal][k / 3][k % 3].as_ptr()
}

fn knot(t: f32) -> [f32; 3] {
    let r = 0.62 + 0.26 * (3.0 * t).cos();
    [r * (2.0 * t).cos(), r * (2.0 * t).sin(), 0.32 * (3.0 * t).sin()]
}

/// Gives every particle a new place to go. 0 is the drawing in the mask.
#[unsafe(no_mangle)]
pub extern "C" fn shape(kind: u32) {
    let s = SWARM.get();
    let ink: Vec<u32> = if kind == 0 {
        (0..s.mask.len() as u32).filter(|&i| s.mask[i as usize] > 100).collect()
    } else {
        Vec::new()
    };
    if kind == 0 && ink.is_empty() {
        return;
    }
    let rng = &mut s.rng;
    for i in 0..s.count {
        let (u, v) = (rng.unit(), rng.unit());
        let p = match kind {
            0 => {
                let at = ink[(rng.next() as usize) % ink.len()] as usize;
                let (x, y) = ((at % MASK_W) as f32 + u, (at / MASK_W) as f32 + v);
                let scale = 3.4 / MASK_W as f32;
                [
                    (x - MASK_W as f32 / 2.0) * scale,
                    (MASK_H as f32 / 2.0 - y) * scale,
                    rng.range(-0.09, 0.09),
                ]
            }
            // A galaxy with four arms and a bright center.
            1 => {
                if u < 0.22 {
                    [rng.normal() * 0.15, rng.normal() * 0.09, rng.normal() * 0.15]
                } else {
                    let r = 0.12 + 1.35 * v.powf(0.75);
                    let arm = (rng.next() % 4) as f32 * TAU / 4.0;
                    let a = arm + 3.6 * r + rng.normal() * (0.32 - 0.12 * r);
                    [r * a.cos(), rng.normal() * 0.03, r * a.sin()]
                }
            }
            // A planet with rings.
            2 => {
                if u < 0.6 {
                    let y = 1.0 - 2.0 * v;
                    let a = rng.unit() * TAU;
                    let r = (1.0 - y * y).sqrt();
                    let bands = 0.68 + 0.012 * (y * 26.0).sin();
                    [bands * r * a.cos(), bands * y, bands * r * a.sin()]
                } else {
                    let mut r = 0.92 + 0.62 * v;
                    if (1.19..1.26).contains(&r) {
                        r += 0.09;
                    }
                    let a = rng.unit() * TAU;
                    let (x, z) = (r * a.cos(), r * a.sin());
                    [x, x * 0.34 + rng.normal() * 0.004, z]
                }
            }
            // A tube tied into a trefoil knot.
            3 => {
                let t = u * TAU;
                let (p, q) = (knot(t), knot(t + 0.01));
                let d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
                let n = (d[0] * d[0] + d[1] * d[1]).sqrt().max(1e-6);
                let side = [-d[1] / n, d[0] / n, 0.0];
                let len = (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]).sqrt();
                let up = [-side[1] * d[2] / len, side[0] * d[2] / len, n / len];
                let (c, s) = ((v * TAU).cos() * 0.17, (v * TAU).sin() * 0.17);
                [0, 1, 2].map(|k| (p[k] + side[k] * c + up[k] * s) * 1.25)
            }
            // The double helix.
            4 => {
                let x = (u - 0.5) * 3.6;
                let turn = x * 3.4;
                if v < 0.72 {
                    let a = turn + if rng.next() & 1 == 0 { 0.0 } else { PI };
                    let fat = 0.045;
                    [
                        x + rng.normal() * fat * 0.5,
                        0.5 * a.sin() + rng.normal() * fat * 0.6,
                        0.5 * a.cos() + rng.normal() * fat * 0.6,
                    ]
                } else {
                    let x = (x * 7.0).round() / 7.0;
                    let r = rng.range(-0.5, 0.5);
                    let a = x * 3.4;
                    [x + rng.normal() * 0.008, r * a.sin(), r * a.cos()]
                }
            }
            // A sea with waves.
            _ => {
                let (x, z) = ((u - 0.5) * 4.6, (v - 0.5) * 3.6);
                let r = (x * x + z * z).sqrt();
                [x, 0.24 * (r * 7.0).cos() / (1.0 + r) + 0.05 * (x * 5.0).sin() - 0.1, z]
            }
        };
        for k in 0..3 {
            s.goal[k][i] = p[k];
        }
    }
}

/// One step. The pointer is a ray: (ox, oy, oz) and the unit direction (dx, dy, dz).
#[unsafe(no_mangle)]
#[allow(clippy::too_many_arguments)]
pub extern "C" fn step(
    dt: f32, time: f32, ox: f32, oy: f32, oz: f32, dx: f32, dy: f32, dz: f32, push: f32, radius: f32,
) {
    let s = SWARM.get();
    let f = f32x4_splat;
    let (vdt, drag) = (f(dt), f((-2.6 * dt).exp()));
    let spring = f(7.0 * dt);
    let (vox, voy, voz) = (f(ox), f(oy), f(oz));
    let (vdx, vdy, vdz) = (f(dx), f(dy), f(dz));
    let inverse = f(1.0 / (radius * radius));
    let push = f(push * dt);
    let (one, zero) = (f(1.0), f(0.0));
    let swirl = f(0.35 * dt * (time * 0.7).sin());
    let scale = f(32767.0 / REACH);
    let [px, py, pz] = &mut s.pos;
    let [vx, vy, vz] = &mut s.vel;
    let [gx, gy, gz] = &s.goal;
    let mut i = 0;
    while i < s.count {
        // Every array has `count` elements, and `count` is a multiple of four.
        unsafe {
            let at = |a: &Vec<f32>| v128_load(a.as_ptr().add(i).cast());
            let (x, y, z) = (at(px), at(py), at(pz));
            let (rx, ry, rz) = (f32x4_sub(x, vox), f32x4_sub(y, voy), f32x4_sub(z, voz));
            let along = f32x4_add(
                f32x4_add(f32x4_mul(rx, vdx), f32x4_mul(ry, vdy)),
                f32x4_mul(rz, vdz),
            );
            let rx = f32x4_sub(rx, f32x4_mul(along, vdx));
            let ry = f32x4_sub(ry, f32x4_mul(along, vdy));
            let rz = f32x4_sub(rz, f32x4_mul(along, vdz));
            let d2 = f32x4_add(f32x4_add(f32x4_mul(rx, rx), f32x4_mul(ry, ry)), f32x4_mul(rz, rz));
            let near = f32x4_max(zero, f32x4_sub(one, f32x4_mul(d2, inverse)));
            let force = f32x4_mul(push, f32x4_mul(near, near));
            let pull = |g, p| f32x4_mul(f32x4_sub(g, p), spring);
            let nx = f32x4_mul(drag, f32x4_add(at(vx), f32x4_add(pull(at(gx), x), f32x4_add(f32x4_mul(rx, force), f32x4_mul(z, swirl)))));
            let ny = f32x4_mul(drag, f32x4_add(at(vy), f32x4_add(pull(at(gy), y), f32x4_mul(ry, force))));
            let nz = f32x4_mul(drag, f32x4_add(at(vz), f32x4_add(pull(at(gz), z), f32x4_sub(f32x4_mul(rz, force), f32x4_mul(x, swirl)))));
            let x = f32x4_add(x, f32x4_mul(nx, vdt));
            let y = f32x4_add(y, f32x4_mul(ny, vdt));
            let z = f32x4_add(z, f32x4_mul(nz, vdt));
            v128_store(vx.as_mut_ptr().add(i).cast(), nx);
            v128_store(vy.as_mut_ptr().add(i).cast(), ny);
            v128_store(vz.as_mut_ptr().add(i).cast(), nz);
            v128_store(px.as_mut_ptr().add(i).cast(), x);
            v128_store(py.as_mut_ptr().add(i).cast(), y);
            v128_store(pz.as_mut_ptr().add(i).cast(), z);
            // Four particles become x y z speed, x y z speed... for the graphics card.
            let speed = f32x4_sqrt(f32x4_add(f32x4_add(f32x4_mul(nx, nx), f32x4_mul(ny, ny)), f32x4_mul(nz, nz)));
            let whole = |v| i32x4_trunc_sat_f32x4(f32x4_mul(v, scale));
            let a = i16x8_narrow_i32x4(whole(x), whole(y));
            let b = i16x8_narrow_i32x4(whole(z), whole(speed));
            let out = s.packed.as_mut_ptr().add(i * 4);
            v128_store(out.cast(), i16x8_shuffle::<0, 4, 8, 12, 1, 5, 9, 13>(a, b));
            v128_store(out.add(8).cast(), i16x8_shuffle::<2, 6, 10, 14, 3, 7, 11, 15>(a, b));
        }
        i += 4;
    }
}
