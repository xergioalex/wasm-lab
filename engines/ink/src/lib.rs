//! A liquid for the whole screen (Navier-Stokes, Jos Stam's stable fluids), and ink in it.
use common::Global;
use core::arch::wasm32::*;

/// Every cell of the liquid holds this many cells of ink per side.
const FINE: usize = 3;

struct Fluid {
    w: usize,
    h: usize,
    u: Vec<f32>,
    v: Vec<f32>,
    u2: Vec<f32>,
    v2: Vec<f32>,
    p: Vec<f32>,
    div: Vec<f32>,
    curl: Vec<f32>,
    dye: Vec<v128>,
    dye2: Vec<v128>,
}

static FLUID: Global<Fluid> = Global::new();

#[unsafe(no_mangle)]
pub extern "C" fn init(w: usize, h: usize) {
    let z = || vec![0.0f32; w * h];
    let ink = || vec![f32x4_splat(0.0); w * h * FINE * FINE];
    FLUID.set(Fluid {
        w, h, u: z(), v: z(), u2: z(), v2: z(), p: z(), div: z(), curl: z(), dye: ink(), dye2: ink(),
    });
}
#[unsafe(no_mangle)]
pub extern "C" fn dye() -> *const v128 {
    FLUID.get().dye.as_ptr()
}

/// A push with ink. The position is in cells of the liquid.
#[unsafe(no_mangle)]
#[allow(clippy::too_many_arguments)]
pub extern "C" fn splat(x: f32, y: f32, dx: f32, dy: f32, radius: f32, r: f32, g: f32, b: f32) {
    let f = FLUID.get();
    let around = |c: f32, reach: f32, max: usize| {
        ((c - reach).max(1.0) as usize, ((c + reach).max(1.0) as usize).min(max - 2))
    };
    let reach = radius * 3.0;
    let ((x0, x1), (y0, y1)) = (around(x, reach, f.w), around(y, reach, f.h));
    for j in y0..=y1 {
        for i in x0..=x1 {
            let (ex, ey) = (i as f32 - x, j as f32 - y);
            let k = (-(ex * ex + ey * ey) / (radius * radius)).exp();
            f.u[j * f.w + i] += dx * k;
            f.v[j * f.w + i] += dy * k;
        }
    }
    let n = FINE as f32;
    let (x, y, radius) = (x * n, y * n, radius * n * 0.8);
    let (w, h) = (f.w * FINE, f.h * FINE);
    let ((x0, x1), (y0, y1)) = (around(x, radius * 3.0, w), around(y, radius * 3.0, h));
    let color = f32x4(r, g, b, 0.0);
    for j in y0..=y1 {
        for i in x0..=x1 {
            let (ex, ey) = (i as f32 - x, j as f32 - y);
            let k = (-(ex * ex + ey * ey) / (radius * radius)).exp();
            let cell = &mut f.dye[j * w + i];
            *cell = f32x4_add(*cell, f32x4_mul(color, f32x4_splat(k)));
        }
    }
}

/// An explosion: everything around runs away from the point.
#[unsafe(no_mangle)]
pub extern "C" fn burst(x: f32, y: f32, radius: f32, power: f32) {
    let f = FLUID.get();
    for j in 1..f.h - 1 {
        for i in 1..f.w - 1 {
            let (ex, ey) = (i as f32 - x, j as f32 - y);
            let d2 = ex * ex + ey * ey;
            let k = power * (-d2 / (radius * radius)).exp() / (d2.sqrt() + 1.0);
            f.u[j * f.w + i] += ex * k;
            f.v[j * f.w + i] += ey * k;
        }
    }
}

#[inline(always)]
fn sample(a: &[f32], w: usize, h: usize, x: f32, y: f32) -> f32 {
    let x = x.clamp(0.0, w as f32 - 1.001);
    let y = y.clamp(0.0, h as f32 - 1.001);
    let (i, j) = (x as usize, y as usize);
    let (fx, fy) = (x - i as f32, y - j as f32);
    let k = j * w + i;
    let top = a[k] + (a[k + 1] - a[k]) * fx;
    let low = a[k + w] + (a[k + w + 1] - a[k + w]) * fx;
    top + (low - top) * fy
}

#[unsafe(no_mangle)]
pub extern "C" fn step(dt: f32, swirl: f32, fade: f32) {
    let f = FLUID.get();
    let (w, h) = (f.w, f.h);

    // Small whirls that the grid loses, given back (vorticity confinement).
    for j in 1..h - 1 {
        for i in 1..w - 1 {
            let k = j * w + i;
            f.curl[k] = 0.5 * (f.v[k + 1] - f.v[k - 1] - f.u[k + w] + f.u[k - w]);
        }
    }
    for j in 2..h - 2 {
        for i in 2..w - 2 {
            let k = j * w + i;
            let gx = f.curl[k + 1].abs() - f.curl[k - 1].abs();
            let gy = f.curl[k + w].abs() - f.curl[k - w].abs();
            let n = swirl * dt * f.curl[k] / (gx * gx + gy * gy + 1e-4).sqrt();
            f.u[k] += gy * n;
            f.v[k] -= gx * n;
        }
    }
    // The liquid carries itself.
    let calm = (-0.12 * dt).exp();
    for j in 1..h - 1 {
        for i in 1..w - 1 {
            let k = j * w + i;
            let (x, y) = (i as f32 - dt * f.u[k], j as f32 - dt * f.v[k]);
            f.u2[k] = sample(&f.u, w, h, x, y) * calm;
            f.v2[k] = sample(&f.v, w, h, x, y) * calm;
        }
    }
    std::mem::swap(&mut f.u, &mut f.u2);
    std::mem::swap(&mut f.v, &mut f.v2);
    // What goes in has to go out: find the pressure that makes it true.
    for j in 1..h - 1 {
        for i in 1..w - 1 {
            let k = j * w + i;
            f.div[k] = 0.5 * (f.u[k + 1] - f.u[k - 1] + f.v[k + w] - f.v[k - w]);
            f.p[k] *= 0.8;
        }
    }
    for round in 0..28 {
        for j in 1..h - 1 {
            let mut k = j * w + 1 + ((j + round) & 1);
            while k < j * w + w - 1 {
                let next = 0.25 * (f.p[k - 1] + f.p[k + 1] + f.p[k - w] + f.p[k + w] - f.div[k]);
                f.p[k] += 1.7 * (next - f.p[k]);
                k += 2;
            }
        }
    }
    for j in 1..h - 1 {
        for i in 1..w - 1 {
            let k = j * w + i;
            f.u[k] -= 0.5 * (f.p[k + 1] - f.p[k - 1]);
            f.v[k] -= 0.5 * (f.p[k + w] - f.p[k - w]);
        }
    }
    // The ink goes with it. One pixel has four numbers, and SIMD moves the four at once.
    let (fw, fh) = (w * FINE, h * FINE);
    let n = FINE as f32;
    let keep = f32x4_splat((-fade * dt).exp());
    for j in 1..fh - 1 {
        let y = (j as f32 + 0.5) / n - 0.5;
        for i in 1..fw - 1 {
            let x = (i as f32 + 0.5) / n - 0.5;
            let sx = (i as f32 - dt * n * sample(&f.u, w, h, x, y)).clamp(0.0, fw as f32 - 1.001);
            let sy = (j as f32 - dt * n * sample(&f.v, w, h, x, y)).clamp(0.0, fh as f32 - 1.001);
            let (a, b) = (sx as usize, sy as usize);
            let (tx, ty) = (f32x4_splat(sx - a as f32), f32x4_splat(sy - b as f32));
            let k = b * fw + a;
            let mix = |p, q, t| f32x4_add(p, f32x4_mul(f32x4_sub(q, p), t));
            let top = mix(f.dye[k], f.dye[k + 1], tx);
            let low = mix(f.dye[k + fw], f.dye[k + fw + 1], tx);
            f.dye2[j * fw + i] = f32x4_mul(mix(top, low, ty), keep);
        }
    }
    std::mem::swap(&mut f.dye, &mut f.dye2);
}
