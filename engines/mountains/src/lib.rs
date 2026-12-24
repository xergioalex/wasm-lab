//! Rain, one drop at a time. Each drop takes earth where it runs and leaves it where it rests.
use common::{Global, Rng};

struct Land {
    n: usize,
    /// Height, water, loose earth and shadow of every point.
    cells: Vec<[f32; 4]>,
    first: Vec<f32>,
    brush: Vec<(i32, i32, f32)>,
    rng: Rng,
}

static LAND: Global<Land> = Global::new();

fn hash(x: i32, y: i32, seed: u32) -> f32 {
    let mut h = (x as u32).wrapping_mul(374_761_393) ^ (y as u32).wrapping_mul(668_265_263) ^ seed;
    h = (h ^ (h >> 13)).wrapping_mul(1_274_126_177);
    ((h ^ (h >> 16)) & 0xFF_FFFF) as f32 / 16_777_216.0
}
fn noise(x: f32, y: f32, seed: u32) -> f32 {
    let (i, j) = (x.floor(), y.floor());
    let (fx, fy) = (x - i, y - j);
    let ease = |t: f32| t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
    let (sx, sy, i, j) = (ease(fx), ease(fy), i as i32, j as i32);
    let mix = |a: f32, b: f32, t: f32| a + (b - a) * t;
    mix(
        mix(hash(i, j, seed), hash(i + 1, j, seed), sx),
        mix(hash(i, j + 1, seed), hash(i + 1, j + 1, seed), sx),
        sy,
    )
}

#[unsafe(no_mangle)]
pub extern "C" fn init(n: usize, seed: u32) {
    let mut cells = vec![[0.0f32; 4]; n * n];
    for y in 0..n {
        for x in 0..n {
            let (u, v) = (x as f32 / n as f32, y as f32 / n as f32);
            let warp = noise(u * 3.0, v * 3.0, seed ^ 99) * 0.5;
            let (mut h, mut amp, mut freq, mut last) = (0.0, 0.5, 3.0, 1.0);
            for octave in 0..8 {
                let k = noise((u + warp * 0.35) * freq, (v + warp * 0.3) * freq, seed + octave);
                let ridge = 1.0 - (2.0 * k - 1.0).abs();
                let ridge = if octave < 4 { ridge * ridge } else { k } * last;
                h += ridge * amp;
                last = (ridge * 1.6).min(1.0);
                amp *= 0.43;
                freq *= 2.03;
            }
            let (cx, cy) = (u * 2.0 - 1.0, v * 2.0 - 1.0);
            let island = (1.0 - (cx * cx + cy * cy).powf(1.6)).clamp(0.0, 1.0);
            cells[y * n + x] = [h * island * 0.42, 0.0, 0.0, 1.0];
        }
    }
    let first = cells.iter().map(|c| c[0]).collect();
    let mut brush = Vec::new();
    let mut total = 0.0;
    for y in -3..=3i32 {
        for x in -3..=3i32 {
            let k = 3.4 - ((x * x + y * y) as f32).sqrt();
            if k > 0.0 {
                brush.push((x, y, k));
                total += k;
            }
        }
    }
    brush.iter_mut().for_each(|b| b.2 /= total);
    LAND.set(Land { n, cells, first, brush, rng: Rng::new(seed) });
    shade(0.6, 0.5);
}
#[unsafe(no_mangle)]
pub extern "C" fn cells() -> *const [f32; 4] {
    LAND.get().cells.as_ptr()
}
#[unsafe(no_mangle)]
pub extern "C" fn restore() {
    let l = LAND.get();
    for (c, h) in l.cells.iter_mut().zip(&l.first) {
        *c = [*h, 0.0, 0.0, c[3]];
    }
}

/// Lets `drops` fall. With `radius` below 1 they fall around (cx, cy), or else everywhere.
#[unsafe(no_mangle)]
pub extern "C" fn rain(drops: u32, cx: f32, cy: f32, radius: f32) {
    let l = LAND.get();
    let n = l.n;
    let edge = n as f32 - 4.0;
    // Heights are fractions of the width; the rules below think in cells.
    let tall = n as f32;
    for _ in 0..drops {
        let (mut x, mut y) = if radius < 1.0 {
            let (a, d) = (l.rng.unit() * std::f32::consts::TAU, l.rng.unit().sqrt() * radius);
            ((cx + a.cos() * d) * n as f32, (cy + a.sin() * d) * n as f32)
        } else {
            (l.rng.range(4.0, edge), l.rng.range(4.0, edge))
        };
        if !(4.0..edge).contains(&x) || !(4.0..edge).contains(&y) {
            continue;
        }
        let (mut dx, mut dy) = (0.0f32, 0.0f32);
        let (mut speed, mut water, mut earth) = (1.0f32, 1.0f32, 0.0f32);
        for _ in 0..64 {
            let (i, j) = (x as usize, y as usize);
            let (fx, fy) = (x - i as f32, y - j as f32);
            let k = j * n + i;
            let (a, b, c, d) =
                (l.cells[k][0], l.cells[k + 1][0], l.cells[k + n][0], l.cells[k + n + 1][0]);
            let gx = ((b - a) * (1.0 - fy) + (d - c) * fy) * tall;
            let gy = ((c - a) * (1.0 - fx) + (d - b) * fx) * tall;
            let here = a * (1.0 - fx) * (1.0 - fy) + b * fx * (1.0 - fy) + c * (1.0 - fx) * fy + d * fx * fy;
            dx = dx * 0.12 - gx * 0.88;
            dy = dy * 0.12 - gy * 0.88;
            let len = (dx * dx + dy * dy).sqrt();
            if len < 1e-6 {
                break;
            }
            dx /= len;
            dy /= len;
            x += dx;
            y += dy;
            l.cells[k][1] += water * 0.06;
            if !(4.0..edge).contains(&x) || !(4.0..edge).contains(&y) {
                break;
            }
            let (i2, j2) = (x as usize, y as usize);
            let (gx2, gy2) = (x - i2 as f32, y - j2 as f32);
            let m = j2 * n + i2;
            let there = l.cells[m][0] * (1.0 - gx2) * (1.0 - gy2)
                + l.cells[m + 1][0] * gx2 * (1.0 - gy2)
                + l.cells[m + n][0] * (1.0 - gx2) * gy2
                + l.cells[m + n + 1][0] * gx2 * gy2;
            let rise = (there - here) * tall;
            let carries = (-rise).max(0.01) * speed * water * 3.0;
            if earth > carries || rise > 0.0 {
                let leaves = if rise > 0.0 { rise.min(earth) } else { (earth - carries) * 0.3 };
                earth -= leaves;
                let put = leaves / tall;
                for (at, w) in [
                    (k, (1.0 - fx) * (1.0 - fy)),
                    (k + 1, fx * (1.0 - fy)),
                    (k + n, (1.0 - fx) * fy),
                    (k + n + 1, fx * fy),
                ] {
                    l.cells[at][0] += put * w;
                    l.cells[at][2] += leaves * w * 0.5;
                }
            } else {
                let takes = ((carries - earth) * 0.3).min(-rise);
                for &(bx, by, w) in &l.brush {
                    let at = ((j as i32 + by) as usize) * n + (i as i32 + bx) as usize;
                    l.cells[at][0] -= takes * w / tall;
                }
                earth += takes;
            }
            speed = (speed * speed - rise * 0.12).max(0.0).sqrt().min(2.5);
            water *= 0.985;
        }
    }
    // The ground keeps rising, very slowly: without that, the rain always wins.
    for (c, h) in l.cells.iter_mut().zip(&l.first) {
        c[0] += (h - c[0]) * 0.0006;
        c[1] *= 0.965;
        c[2] *= 0.985;
    }
}

/// Pulls the ground up, or pushes it down.
#[unsafe(no_mangle)]
pub extern "C" fn raise(cx: f32, cy: f32, radius: f32, amount: f32) {
    let l = LAND.get();
    let n = l.n;
    let (x, y, r) = (cx * n as f32, cy * n as f32, radius * n as f32);
    let span = |c: f32| ((c - r).max(2.0) as usize)..((c + r).max(2.0) as usize).min(n - 3);
    for j in span(y) {
        for i in span(x) {
            let d2 = ((i as f32 - x).powi(2) + (j as f32 - y).powi(2)) / (r * r);
            if d2 < 1.0 {
                let k = (1.0 - d2) * (1.0 - d2);
                let rough = 0.6 + 0.8 * noise(i as f32 * 0.06, j as f32 * 0.06, 5);
                let cell = &mut l.cells[j * n + i][0];
                *cell = (*cell + amount * k * rough * (1.0 - cell.max(0.0) / 0.36).max(0.0)).max(-0.05);
                l.first[j * n + i] = *cell;
            }
        }
    }
}

/// Height under a point, for the hand to know where the ground is.
#[unsafe(no_mangle)]
pub extern "C" fn height(x: f32, y: f32) -> f32 {
    let l = LAND.get();
    let max = l.n as f32 - 1.0;
    let (i, j) = ((x * max).clamp(0.0, max) as usize, (y * max).clamp(0.0, max) as usize);
    l.cells[j * l.n + i][0]
}

/// The shadow of every mountain, for a sun at (`dirx`, height `slope`).
#[unsafe(no_mangle)]
pub extern "C" fn shade(skew: f32, slope: f32) {
    let l = LAND.get();
    let n = l.n;
    let fall = slope * (1.0 + skew * skew).sqrt() / n as f32;
    let mut line = vec![-1.0f32; n];
    let mut next = vec![-1.0f32; n];
    for x in 0..n {
        for y in 0..n {
            let from = (y as f32 - skew).clamp(0.0, n as f32 - 1.001);
            let (k, t) = (from as usize, from.fract());
            let top = line[k] * (1.0 - t) + line[k + 1] * t - fall;
            let cell = &mut l.cells[y * n + x];
            let hidden = ((top - cell[0]) * 90.0).clamp(0.0, 1.0);
            cell[3] = 1.0 - hidden;
            next[y] = top.max(cell[0]);
        }
        std::mem::swap(&mut line, &mut next);
    }
}
