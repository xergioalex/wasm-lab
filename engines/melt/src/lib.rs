//! Water, jelly and lava in the same box: a Material Point Method (MLS-MPM).
//! Particles carry the material; a grid that is rebuilt every step lets them talk.
use common::{Global, Rng};

// Kind 0 is water.
const JELLY: u8 = 1;
const LAVA: u8 = 2;

#[derive(Clone, Copy, Default)]
struct Particle {
    x: [f32; 2],
    v: [f32; 2],
    /// How the velocity changes around the particle.
    c: [f32; 4],
    /// How the jelly is deformed.
    f: [f32; 4],
    kind: u8,
    hue: f32,
}

struct Box2 {
    w: usize,
    h: usize,
    max: usize,
    particles: Vec<Particle>,
    next: usize,
    grid: Vec<[f32; 3]>,
    out: Vec<f32>,
    mask: Vec<u8>,
    rng: Rng,
}

static WORLD: Global<Box2> = Global::new();
const MASK_W: usize = 512;
const MASK_H: usize = 128;
const REST: f32 = 4.0;

#[unsafe(no_mangle)]
pub extern "C" fn init(w: usize, h: usize, max: usize, seed: u32) {
    WORLD.set(Box2 {
        w,
        h,
        max,
        particles: Vec::with_capacity(max),
        next: 0,
        grid: vec![[0.0; 3]; w * h],
        out: vec![0.0; max * 4],
        mask: vec![0; MASK_W * MASK_H],
        rng: Rng::new(seed),
    });
}
#[unsafe(no_mangle)]
pub extern "C" fn out() -> *const f32 {
    WORLD.get().out.as_ptr()
}
#[unsafe(no_mangle)]
pub extern "C" fn mask() -> *mut u8 {
    WORLD.get().mask.as_mut_ptr()
}
#[unsafe(no_mangle)]
pub extern "C" fn count() -> usize {
    WORLD.get().particles.len()
}
#[unsafe(no_mangle)]
pub extern "C" fn clear() {
    let w = WORLD.get();
    w.particles.clear();
    w.next = 0;
}

impl Box2 {
    fn add(&mut self, x: f32, y: f32, vx: f32, vy: f32, kind: u8, hue: f32) {
        if x < 2.0 || y < 2.0 || x > self.w as f32 - 3.0 || y > self.h as f32 - 3.0 {
            return;
        }
        let p = Particle { x: [x, y], v: [vx, vy], c: [0.0; 4], f: [1.0, 0.0, 0.0, 1.0], kind, hue };
        if self.particles.len() < self.max {
            self.particles.push(p);
        } else {
            // Full: the oldest one goes away.
            self.particles[self.next] = p;
            self.next = (self.next + 1) % self.max;
        }
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn block(x0: f32, y0: f32, x1: f32, y1: f32, kind: u8, hue: f32) {
    let w = WORLD.get();
    let gap = 1.0 / REST.sqrt();
    let mut y = y0;
    while y < y1 {
        let mut x = x0;
        while x < x1 {
            let (jx, jy) = (w.rng.range(-0.1, 0.1), w.rng.range(-0.1, 0.1));
            w.add(x + jx, y + jy, 0.0, 0.0, kind, hue);
            x += gap;
        }
        y += gap;
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn blob(x: f32, y: f32, r: f32, vx: f32, vy: f32, kind: u8, hue: f32) {
    let w = WORLD.get();
    let many = (r * r * std::f32::consts::PI * REST) as usize;
    for _ in 0..many {
        let (a, d) = (w.rng.unit() * std::f32::consts::TAU, w.rng.unit().sqrt() * r);
        w.add(x + a.cos() * d, y + a.sin() * d, vx, vy, kind, hue);
    }
}

/// Turns the drawing in the mask into jelly. From 128 up, the mask says the color too.
#[unsafe(no_mangle)]
pub extern "C" fn stamp(cx: f32, cy: f32, width: f32, kind: u8) {
    let w = WORLD.get();
    let scale = width / MASK_W as f32;
    let gap = 1.0 / REST.sqrt();
    let height = MASK_H as f32 * scale;
    let mut y = 0.0;
    while y < height {
        let mut x = 0.0;
        while x < width {
            let (mx, my) = ((x / scale) as usize, (y / scale) as usize);
            if mx < MASK_W && my < MASK_H && w.mask[my * MASK_W + mx] > 127 {
                let hue = (w.mask[my * MASK_W + mx] - 128) as f32 / 128.0;
                w.add(cx - width / 2.0 + x, cy + height / 2.0 - y, 0.0, 0.0, kind, hue);
            }
            x += gap;
        }
        y += gap;
    }
}

#[inline(always)]
fn weights(fx: f32) -> [f32; 3] {
    [0.5 * (1.5 - fx) * (1.5 - fx), 0.75 - (fx - 1.0) * (fx - 1.0), 0.5 * (fx - 0.5) * (fx - 0.5)]
}

#[unsafe(no_mangle)]
#[allow(clippy::too_many_arguments)]
pub extern "C" fn step(dt: f32, gx: f32, gy: f32, px: f32, py: f32, pvx: f32, pvy: f32, reach: f32) {
    let world = WORLD.get();
    let (w, h) = (world.w, world.h);
    world.grid.fill([0.0; 3]);
    let grid = &mut world.grid[..];

    // 1. Every particle gives its mass and its push to the nine cells around it.
    for p in &world.particles {
        let (bx, by) = ((p.x[0] - 0.5) as usize, (p.x[1] - 0.5) as usize);
        let (fx, fy) = (p.x[0] - bx as f32, p.x[1] - by as f32);
        let (wx, wy) = (weights(fx), weights(fy));
        let base = by * w + bx;
        for (j, &y) in wy.iter().enumerate() {
            for (i, &x) in wx.iter().enumerate() {
                let k = x * y;
                let (dx, dy) = (i as f32 - fx, j as f32 - fy);
                let cell = &mut grid[base + j * w + i];
                cell[0] += k * (p.v[0] + p.c[0] * dx + p.c[1] * dy);
                cell[1] += k * (p.v[1] + p.c[2] * dx + p.c[3] * dy);
                cell[2] += k;
            }
        }
    }
    // 2. Now that the density is known, every particle pushes back.
    for p in &world.particles {
        let (bx, by) = ((p.x[0] - 0.5) as usize, (p.x[1] - 0.5) as usize);
        let (fx, fy) = (p.x[0] - bx as f32, p.x[1] - by as f32);
        let (wx, wy) = (weights(fx), weights(fy));
        let base = by * w + bx;
        // The stress of the material, already multiplied by its volume.
        let s = if p.kind == JELLY {
            let [a, b, c, d] = p.f;
            let j = (a * d - b * c).max(0.1);
            let (mu, lambda) = (26.0, 16.0);
            let log = lambda * j.ln();
            [
                (mu * (a * a + b * b - 1.0) + log) / REST,
                mu * (a * c + b * d) / REST,
                (mu * (c * c + d * d - 1.0) + log) / REST,
            ]
        } else {
            let mut density = 0.0;
            for (j, &y) in wy.iter().enumerate() {
                for (i, &x) in wx.iter().enumerate() {
                    density += x * y * grid[base + j * w + i][2];
                }
            }
            let volume = 1.0 / density.max(0.5);
            let ratio = density / REST;
            let r2 = ratio * ratio;
            let pressure = (10.0 * (r2 * r2 * ratio - 1.0)).clamp(-0.15, 60.0);
            let mu = if p.kind == LAVA { 1.6 } else { 0.06 };
            [
                volume * (-pressure + 2.0 * mu * p.c[0]),
                volume * mu * (p.c[1] + p.c[2]),
                volume * (-pressure + 2.0 * mu * p.c[3]),
            ]
        };
        let k = -4.0 * dt;
        for (j, &y) in wy.iter().enumerate() {
            for (i, &x) in wx.iter().enumerate() {
                let (dx, dy) = ((i as f32 - fx) * x * y * k, (j as f32 - fy) * x * y * k);
                let cell = &mut grid[base + j * w + i];
                cell[0] += s[0] * dx + s[1] * dy;
                cell[1] += s[1] * dx + s[2] * dy;
            }
        }
    }
    // 3. Gravity, walls and your hand, cell by cell.
    let r2 = reach * reach;
    for y in 0..h {
        for x in 0..w {
            let cell = &mut grid[y * w + x];
            if cell[2] <= 0.0 {
                continue;
            }
            let mut vx = cell[0] / cell[2] + gx * dt;
            let mut vy = cell[1] / cell[2] + gy * dt;
            let (dx, dy) = (x as f32 - px, y as f32 - py);
            let d2 = dx * dx + dy * dy;
            if d2 < r2 {
                let k = 1.0 - d2 / r2;
                vx += (pvx - vx) * k + dx * 0.02 * k;
                vy += (pvy - vy) * k + dy * 0.02 * k;
            }
            if x < 3 { vx = vx.max(0.0) }
            if x > w - 4 { vx = vx.min(0.0) }
            if y < 3 { vy = vy.max(0.0) }
            if y > h - 4 { vy = vy.min(0.0) }
            cell[0] = vx;
            cell[1] = vy;
        }
    }
    // 4. The particles read the result and move.
    let (right, top) = (w as f32 - 2.5, h as f32 - 2.5);
    let limit = 0.5 / dt;
    for (n, p) in world.particles.iter_mut().enumerate() {
        let (bx, by) = ((p.x[0] - 0.5) as usize, (p.x[1] - 0.5) as usize);
        let (fx, fy) = (p.x[0] - bx as f32, p.x[1] - by as f32);
        let (wx, wy) = (weights(fx), weights(fy));
        let base = by * w + bx;
        let (mut v, mut c) = ([0.0f32; 2], [0.0f32; 4]);
        for (j, &y) in wy.iter().enumerate() {
            for (i, &x) in wx.iter().enumerate() {
                let k = x * y;
                let cell = &grid[base + j * w + i];
                let (vx, vy) = (cell[0] * k, cell[1] * k);
                let (dx, dy) = (i as f32 - fx, j as f32 - fy);
                v[0] += vx;
                v[1] += vy;
                c[0] += 4.0 * vx * dx;
                c[1] += 4.0 * vx * dy;
                c[2] += 4.0 * vy * dx;
                c[3] += 4.0 * vy * dy;
            }
        }
        p.v = v.map(|v| v.clamp(-limit, limit));
        let c = c.map(|c| c.clamp(-limit, limit));
        p.c = c;
        p.x[0] = (p.x[0] + p.v[0] * dt).clamp(1.6, right);
        p.x[1] = (p.x[1] + p.v[1] * dt).clamp(1.6, top);
        if p.kind == JELLY {
            let [a, b, cc, d] = p.f;
            let (m0, m1, m2, m3) = (1.0 + dt * c[0], dt * c[1], dt * c[2], 1.0 + dt * c[3]);
            p.f = [m0 * a + m1 * cc, m0 * b + m1 * d, m2 * a + m3 * cc, m2 * b + m3 * d];
            // Torn too far: it forgets its old form instead of exploding.
            let j = p.f[0] * p.f[3] - p.f[1] * p.f[2];
            if !(0.08..8.0).contains(&j) || p.f.iter().any(|f| f.abs() > 6.0) {
                p.f = [1.0, 0.0, 0.0, 1.0];
            }
        }
        let o = n * 4;
        world.out[o] = p.x[0];
        world.out[o + 1] = p.x[1];
        world.out[o + 2] = p.kind as f32 + p.hue.clamp(0.0, 0.99);
        world.out[o + 3] = (p.v[0] * p.v[0] + p.v[1] * p.v[1]).sqrt();
    }
}
