//! Light around a black hole that does not turn (Schwarzschild).
//!
//! Every ray stays in a plane, and in that plane its path depends only on the angle
//! at which it leaves the eye. So the paths are solved once for a list of angles,
//! and every pixel only looks for its own.
use common::Global;
use std::f32::consts::{PI, TAU};

const RAYS: usize = 1400;
const STEPS: usize = 560;
const TURN: f32 = 3.6 * PI;
const DPHI: f32 = TURN / STEPS as f32;

struct Hole {
    pixels: Vec<[f32; 4]>,
    /// Distance along every path, and 0 after it falls or leaves.
    paths: Vec<f32>,
    /// The angle at which a ray leaves for good, or a negative number if it falls.
    exits: Vec<f32>,
    from: f32,
    bend: f32,
    noise: Vec<f32>,
}

static HOLE: Global<Hole> = Global::new();
const NOISE: usize = 256;

#[unsafe(no_mangle)]
pub extern "C" fn init(pixels: usize) {
    let mut rng = common::Rng::new(7);
    HOLE.set(Hole {
        pixels: vec![[0.0; 4]; pixels],
        paths: vec![0.0; RAYS * STEPS],
        exits: vec![0.0; RAYS],
        from: 0.0,
        bend: -1.0,
        noise: (0..NOISE * NOISE).map(|_| rng.unit()).collect(),
    });
}
#[unsafe(no_mangle)]
pub extern "C" fn pixels() -> *const [f32; 4] {
    HOLE.get().pixels.as_ptr()
}

/// More rays near the hole, where they matter. `angle` goes from 0 (at the hole) to pi.
fn angle_of(ray: f32) -> f32 {
    let t = ray / (RAYS - 1) as f32;
    PI * t * t
}
fn ray_of(angle: f32) -> f32 {
    (angle / PI).sqrt() * (RAYS - 1) as f32
}

/// Follows every path. The unit of distance is the radius of the hole.
fn solve(hole: &mut Hole, from: f32, bend: f32) {
    hole.from = from;
    hole.bend = bend;
    let field = |u: f32| -u + 1.5 * bend * u * u;
    for ray in 0..RAYS {
        let angle = angle_of(ray as f32).max(1e-4);
        let path = &mut hole.paths[ray * STEPS..(ray + 1) * STEPS];
        path.fill(0.0);
        let mut u = 1.0 / from;
        let lapse = (1.0 - bend / from).max(0.0).sqrt();
        let mut du = u * angle.cos() / angle.sin().max(1e-4) * lapse;
        let mut exit = -1.0;
        // Close to the hole a ray moves almost without turning: small steps.
        const FINE: usize = 6;
        let d = DPHI / FINE as f32;
        'path: for (step, slot) in path.iter_mut().enumerate() {
            *slot = 1.0 / u;
            for part in 0..FINE {
                let k1 = field(u);
                let mid = u + 0.5 * d * du;
                let k2 = field(mid);
                let end = u + d * du + 0.5 * d * d * k1;
                let k3 = field(end);
                let (before, slope) = (u, du);
                u += d * du + d * d * (k1 + 2.0 * k2) / 6.0;
                du += d * (k1 + 4.0 * k2 + k3) / 6.0;
                if u >= 1.0 {
                    break 'path;
                }
                if u <= 0.002 {
                    let t = (before / slope.abs().max(1e-6)).min(d);
                    exit = (step as f32 + part as f32 / FINE as f32) * DPHI + t;
                    break 'path;
                }
            }
        }
        hole.exits[ray] = exit;
    }
}

fn smooth(noise: &[f32], x: f32, y: f32) -> f32 {
    let (xf, yf) = (x.floor(), y.floor());
    let (i, j) = (xf as i32 as usize & (NOISE - 1), yf as i32 as usize & (NOISE - 1));
    let (fx, fy) = (x - xf, y - yf);
    let (fx, fy) = (fx * fx * (3.0 - 2.0 * fx), fy * fy * (3.0 - 2.0 * fy));
    let (i2, j2) = ((i + 1) & (NOISE - 1), (j + 1) & (NOISE - 1));
    let top = noise[j * NOISE + i] * (1.0 - fx) + noise[j * NOISE + i2] * fx;
    let low = noise[j2 * NOISE + i] * (1.0 - fx) + noise[j2 * NOISE + i2] * fx;
    top + (low - top) * fy
}

/// Stars, and a pale band of them, in the direction (x, y, z).
fn sky(noise: &[f32], d: [f32; 3]) -> [f32; 3] {
    let a = d.map(f32::abs);
    let (u, v, face) = if a[0] > a[1] && a[0] > a[2] {
        (d[1] / a[0], d[2] / a[0], if d[0] > 0.0 { 0.0 } else { 40.0 })
    } else if a[1] > a[2] {
        (d[0] / a[1], d[2] / a[1], if d[1] > 0.0 { 80.0 } else { 120.0 })
    } else {
        (d[0] / a[2], d[1] / a[2], if d[2] > 0.0 { 160.0 } else { 200.0 })
    };
    let mut color = [0.0; 3];
    for (scale, chance, light) in [(70.0, 0.955, 3.0), (170.0, 0.95, 1.1)] {
        let (x, y) = ((u + 1.0) * scale, (v + 1.0) * scale);
        let (cx, cy) = (x as usize, y as usize);
        let at = |k: usize| noise[((cy + k + face as usize) & 255) * NOISE + ((cx + k * 3) & 255)];
        let pick = at(face as usize);
        if pick > chance {
            let (ox, oy) = (0.25 + 0.5 * at(11), 0.25 + 0.5 * at(23));
            let (ex, ey) = (x - cx as f32 - ox, y - cy as f32 - oy);
            let glow = (1.0 - (ex * ex + ey * ey) * 34.0).max(0.0);
            let power = light * glow * glow * (0.3 + 1.6 * at(31) * at(31));
            let warm = at(47);
            color[0] += power * (0.7 + 0.5 * warm);
            color[1] += power * 0.85;
            color[2] += power * (1.25 - 0.5 * warm);
        }
    }
    let band = d[1] * 0.8 + d[0] * 0.45 - d[2] * 0.2;
    let dust = smooth(noise, u * 5.0 + face, v * 5.0) * 0.6 + smooth(noise, u * 13.0, v * 13.0 + face) * 0.4;
    let milk = (-band * band * 14.0).exp() * dust * dust * 0.16;
    color[0] += milk * 0.85;
    color[1] += milk * 0.7;
    color[2] += milk * 1.2;
    color
}

/// Paints the rows from `first` to `last` of a picture of `w` by `h`.
#[unsafe(no_mangle)]
#[allow(clippy::too_many_arguments)]
pub extern "C" fn render(
    w: usize, h: usize, first: usize, last: usize, from: f32, tilt: f32, spin: f32, bend: f32, disk: f32, time: f32,
) {
    let hole = HOLE.get();
    if (hole.from - from).abs() > 1e-4 || (hole.bend - bend).abs() > 1e-4 {
        solve(hole, from, bend);
    }
    let e1 = [tilt.cos() * spin.cos(), tilt.sin(), tilt.cos() * spin.sin()];
    let ahead = e1.map(|v| -v);
    let right = [-spin.sin(), 0.0, spin.cos()];
    let up = [
        right[1] * ahead[2] - right[2] * ahead[1],
        right[2] * ahead[0] - right[0] * ahead[2],
        right[0] * ahead[1] - right[1] * ahead[0],
    ];
    let up = if up[1] < 0.0 { up.map(|v| -v) } else { up };
    let zoom = 1.25 / h as f32;
    let (inner, outer) = (2.6f32, 11.0f32);
    for y in first..last {
        for x in 0..w {
            let sx = (x as f32 + 0.5 - w as f32 / 2.0) * zoom;
            let sy = (h as f32 / 2.0 - y as f32 - 0.5) * zoom;
            let long = 1.0 / (1.0 + sx * sx + sy * sy).sqrt();
            let side = (sx * sx + sy * sy).sqrt().max(1e-6);
            let angle = (side * long).clamp(0.0, 1.0).asin();
            let e2 = [0, 1, 2].map(|k| (right[k] * sx + up[k] * sy) / side);
            let ray = ray_of(angle).min(RAYS as f32 - 1.001);
            let (r0, rt) = (ray as usize, ray - ray.floor());
            let (exit0, exit1) = (hole.exits[r0], hole.exits[r0 + 1]);
            let mut color = [0.0f32; 3];
            let mut clear = 1.0f32;
            if disk > 0.0 {
                // Where the plane of this ray cuts the plane of the disk: every half turn.
                let mut phi = (-e1[1]).atan2(e2[1]);
                if phi < 0.0 {
                    phi += PI;
                }
                while phi < TURN - DPHI * 2.0 && clear > 0.03 {
                    let at = phi / DPHI;
                    let (s, t) = (at as usize, at - at.floor());
                    let (a, b) = (r0 * STEPS + s, (r0 + 1) * STEPS + s);
                    let (a0, a1, b0, b1) = (hole.paths[a], hole.paths[a + 1], hole.paths[b], hole.paths[b + 1]);
                    let inside = a0 > 0.0 && a1 > 0.0;
                    let r = if inside && b0 > 0.0 && b1 > 0.0 {
                        (a0 + (a1 - a0) * t) * (1.0 - rt) + (b0 + (b1 - b0) * t) * rt
                    } else if inside {
                        a0 + (a1 - a0) * t
                    } else {
                        0.0
                    };
                    if r > inner && r < outer {
                        let (c, sn) = (phi.cos(), phi.sin());
                        let (px, pz) = (e1[0] * c + e2[0] * sn, e1[2] * c + e2[2] * sn);
                        let around = pz.atan2(px);
                        let speed = (0.5 / (r - 1.0)).sqrt();
                        let turn = around / TAU * 32.0;
                        // The gas near the hole overtakes the gas behind: two layers that fade
                        // into each other hide the moment when the streaks start again.
                        let layer = |shift: f32| {
                            let age = (time * 0.05 + shift).fract();
                            let twist = turn - age * 20.0 * 32.0 * speed / (r * TAU) - shift * 9.0;
                            let streaks = smooth(&hole.noise, r * 9.0 + shift * 77.0, twist.rem_euclid(32.0))
                                * 0.55
                                + smooth(&hole.noise, r * 24.0, (twist * 2.0).rem_euclid(64.0)) * 0.45;
                            (streaks, 1.0 - (2.0 * age - 1.0).abs())
                        };
                        let ((s0, w0), (s1, w1)) = (layer(0.0), layer(0.5));
                        let gas = (s0 * w0 + s1 * w1) / (w0 + w1).max(1e-3);
                        let edge = ((r - inner) * 1.6).min(1.0) * ((outer - r) / 5.0).min(1.0);
                        let toward = (pz * ahead[0] - px * ahead[2]) * speed;
                        let toward = toward / (1.0 + 0.4 * toward.abs());
                        let shift = (1.0 - speed * speed).sqrt() / (1.0 - toward) * (1.0 - 1.0 / r).sqrt();
                        let heat = (inner / r).powf(0.75) * (0.55 + 0.75 * shift);
                        let glow = edge * (0.08 + 2.6 * gas * gas) * shift * shift * shift * 1.7 * (inner / r).powf(1.3);
                        let solid = (edge * (0.25 + 1.1 * gas)).min(0.95) * disk;
                        let light = glow * clear * disk;
                        color[0] += light * (1.5 * heat + 0.35);
                        color[1] += light * (1.25 * heat * heat + 0.05);
                        color[2] += light * (1.35 * heat * heat * heat * heat);
                        clear *= 1.0 - solid;
                    }
                    phi += PI;
                }
            }
            if exit0 >= 0.0 && clear > 0.02 {
                let exit = if exit1 >= 0.0 { exit0 + (exit1 - exit0) * rt } else { exit0 };
                let (c, s) = (exit.cos(), exit.sin());
                let d = [0, 1, 2].map(|k| e1[k] * c + e2[k] * s);
                let stars = sky(&hole.noise, d);
                for k in 0..3 {
                    color[k] += stars[k] * clear;
                }
            }
            hole.pixels[(y - first) * w + x] = [color[0], color[1], color[2], 1.0];
        }
    }
}
