//! Cars that nobody taught to drive. Each has a tiny brain; the ones that get
//! further have children, and the children are a little wrong. That is all.
use common::{Global, Rng};
use std::f32::consts::PI;

const W: usize = 480;
const H: usize = 270;
pub const EYES: usize = 7;
const IN: usize = EYES + 1;
const MID: usize = 8;
const GENES: usize = (IN + 1) * MID + (MID + 1) * 2;
const LAP: usize = 256;

#[derive(Clone)]
struct Car {
    x: f32,
    y: f32,
    a: f32,
    v: f32,
    alive: bool,
    /// Pieces of the road behind it. It counts laps too.
    far: i32,
    idle: u32,
    brain: [f32; GENES],
}

struct Track {
    /// Distance to the edge of the road: positive on the road.
    field: Vec<f32>,
    /// The middle of the road, cut in equal pieces.
    path: Vec<[f32; 2]>,
    drawn: Vec<f32>,
    cars: Vec<Car>,
    out: Vec<f32>,
    eyes: [f32; EYES],
    layer: [f32; IN + MID + 2],
    width: f32,
    generation: u32,
    tick: u32,
    best: i32,
    champion: Option<([f32; GENES], i32)>,
    mutation: f32,
    rng: Rng,
}

static TRACK: Global<Track> = Global::new();

#[unsafe(no_mangle)]
pub extern "C" fn init(cars: usize, seed: u32) {
    let mut rng = Rng::new(seed);
    let cars = (0..cars)
        .map(|_| Car {
            x: 0.0, y: 0.0, a: 0.0, v: 0.0, alive: true, far: 0, idle: 0,
            brain: std::array::from_fn(|_| rng.normal() * 0.9),
        })
        .collect::<Vec<_>>();
    TRACK.set(Track {
        field: vec![0.0; W * H],
        path: Vec::new(),
        drawn: vec![0.0; 4096],
        out: vec![0.0; cars.len() * 5],
        cars,
        eyes: [0.0; EYES],
        layer: [0.0; IN + MID + 2],
        width: 13.0,
        generation: 1,
        tick: 0,
        best: 0,
        champion: None,
        mutation: 0.18,
        rng,
    });
}
#[unsafe(no_mangle)]
pub extern "C" fn drawn() -> *mut f32 { TRACK.get().drawn.as_mut_ptr() }
#[unsafe(no_mangle)]
pub extern "C" fn cars() -> *const f32 { TRACK.get().out.as_ptr() }
#[unsafe(no_mangle)]
pub extern "C" fn eyes() -> *const f32 { TRACK.get().eyes.as_ptr() }
#[unsafe(no_mangle)]
pub extern "C" fn layer() -> *const f32 { TRACK.get().layer.as_ptr() }
#[unsafe(no_mangle)]
pub extern "C" fn path() -> *const [f32; 2] { TRACK.get().path.as_ptr() }
#[unsafe(no_mangle)]
pub extern "C" fn generation() -> u32 { TRACK.get().generation }
/// The best of all, in hundredths of a lap.
#[unsafe(no_mangle)]
pub extern "C" fn best() -> i32 { TRACK.get().best * 100 / LAP as i32 }
#[unsafe(no_mangle)]
pub extern "C" fn tune(mutation: f32) { TRACK.get().mutation = mutation }

/// Builds the road from `points` points that the page wrote in `drawn`. Returns 1 if it can be used.
#[unsafe(no_mangle)]
pub extern "C" fn road(points: usize, width: f32) -> u32 {
    let t = TRACK.get();
    let raw: Vec<[f32; 2]> = t.drawn[..points * 2].as_chunks::<2>().0.to_vec();
    if raw.len() < 3 {
        return 0;
    }
    let gap = |a: [f32; 2], b: [f32; 2]| ((a[0] - b[0]).powi(2) + (a[1] - b[1]).powi(2)).sqrt();
    let total: f32 = (0..raw.len()).map(|i| gap(raw[i], raw[(i + 1) % raw.len()])).sum();
    if total < 200.0 {
        return 0;
    }
    let (mut path, mut at, mut walked) = (Vec::with_capacity(LAP), 0, 0.0);
    for k in 0..LAP {
        let want = total * k as f32 / LAP as f32;
        while walked + gap(raw[at], raw[(at + 1) % raw.len()]) < want && at + 1 < raw.len() {
            walked += gap(raw[at], raw[(at + 1) % raw.len()]);
            at += 1;
        }
        let (a, b) = (raw[at], raw[(at + 1) % raw.len()]);
        let f = ((want - walked) / gap(a, b).max(1e-3)).clamp(0.0, 1.0);
        path.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
    }
    // A hand trembles; a road does not.
    for _ in 0..6 {
        let old = path.clone();
        for k in 0..LAP {
            let (a, b) = (old[(k + LAP - 1) % LAP], old[(k + 1) % LAP]);
            path[k] = [0, 1].map(|c| old[k][c] * 0.5 + (a[c] + b[c]) * 0.25);
        }
    }
    t.width = width;
    for y in 0..H {
        for x in 0..W {
            let mut near = f32::MAX;
            for k in 0..LAP {
                let (a, b) = (path[k], path[(k + 1) % LAP]);
                let (ex, ey) = (b[0] - a[0], b[1] - a[1]);
                let (px, py) = (x as f32 - a[0], y as f32 - a[1]);
                let f = ((px * ex + py * ey) / (ex * ex + ey * ey).max(1e-6)).clamp(0.0, 1.0);
                near = near.min((px - ex * f).powi(2) + (py - ey * f).powi(2));
            }
            t.field[y * W + x] = width - near.sqrt();
        }
    }
    t.path = path;
    t.champion = None;
    t.best = 0;
    line_up(t);
    1
}

/// Forgets everything: new brains, chosen by chance.
#[unsafe(no_mangle)]
pub extern "C" fn forget() {
    let t = TRACK.get();
    for car in &mut t.cars {
        car.brain = std::array::from_fn(|_| t.rng.normal() * 0.9);
    }
    t.generation = 1;
    t.best = 0;
    t.champion = None;
    line_up(t);
}

fn line_up(t: &mut Track) {
    let (a, b) = (t.path[0], t.path[1]);
    let angle = (b[1] - a[1]).atan2(b[0] - a[0]);
    for car in &mut t.cars {
        (car.x, car.y, car.a, car.v) = (a[0], a[1], angle, 0.0);
        (car.alive, car.far, car.idle) = (true, 0, 0);
    }
    t.tick = 0;
}

fn edge(field: &[f32], x: f32, y: f32) -> f32 {
    if x < 0.0 || y < 0.0 || x >= (W - 1) as f32 || y >= (H - 1) as f32 {
        return -1.0;
    }
    let (i, j) = (x as usize, y as usize);
    let (fx, fy) = (x - i as f32, y - j as f32);
    let k = j * W + i;
    let top = field[k] + (field[k + 1] - field[k]) * fx;
    let low = field[k + W] + (field[k + W + 1] - field[k + W]) * fx;
    top + (low - top) * fy
}

/// Gives each ray the biggest jump that cannot cross the edge of the road.
fn look(field: &[f32], x: f32, y: f32, a: f32) -> f32 {
    let (c, s) = (a.cos(), a.sin());
    let mut d = 0.0;
    for _ in 0..24 {
        let room = edge(field, x + c * d, y + s * d);
        if room < 0.4 || d > 120.0 {
            break;
        }
        d += room;
    }
    d.min(120.0)
}

/// Moves everybody. Returns how many are still on the road.
#[unsafe(no_mangle)]
pub extern "C" fn step(times: u32) -> u32 {
    let t = TRACK.get();
    if t.path.is_empty() {
        return 0;
    }
    let mut running = 0;
    for _ in 0..times {
        running = 0;
        let mut leader = 0;
        for k in 0..t.cars.len() {
            if t.cars[k].alive && (!t.cars[leader].alive || t.cars[k].far > t.cars[leader].far) {
                leader = k;
            }
        }
        for (n, car) in t.cars.iter_mut().enumerate() {
            if !car.alive {
                continue;
            }
            let mut see = [0.0f32; IN];
            for (k, eye) in see[..EYES].iter_mut().enumerate() {
                let a = car.a + (k as f32 / (EYES - 1) as f32 - 0.5) * PI * 0.95;
                *eye = look(&t.field, car.x, car.y, a) / 60.0;
            }
            see[EYES] = car.v / 3.0;
            let mut mid = [0.0f32; MID];
            for (m, out) in mid.iter_mut().enumerate() {
                let g = &car.brain[m * (IN + 1)..(m + 1) * (IN + 1)];
                *out = (g[IN] + (0..IN).map(|i| g[i] * see[i]).sum::<f32>()).tanh();
            }
            let mut act = [0.0f32; 2];
            for (o, out) in act.iter_mut().enumerate() {
                let g = &car.brain[(IN + 1) * MID + o * (MID + 1)..][..MID + 1];
                *out = (g[MID] + (0..MID).map(|i| g[i] * mid[i]).sum::<f32>()).tanh();
            }
            if n == leader {
                t.eyes = std::array::from_fn(|k| see[k] * 60.0);
                t.layer[..IN].copy_from_slice(&see);
                t.layer[IN..IN + MID].copy_from_slice(&mid);
                t.layer[IN + MID..].copy_from_slice(&act);
            }
            car.a += act[0] * 0.09 * (car.v / 1.2).min(1.0);
            car.v = (car.v + (act[1] + 0.25) * 0.06 - car.v * 0.012).clamp(0.0, 3.2);
            car.x += car.a.cos() * car.v;
            car.y += car.a.sin() * car.v;
            if edge(&t.field, car.x, car.y) < 1.2 {
                car.alive = false;
                continue;
            }
            // Which piece of the road is this? Only the next ones count, so nobody can cheat.
            car.idle += 1;
            let mut ahead = 0;
            let mut near = f32::MAX;
            for d in 0..7 {
                let p = t.path[(car.far + d).rem_euclid(LAP as i32) as usize];
                let e = (p[0] - car.x).powi(2) + (p[1] - car.y).powi(2);
                if e < near {
                    (near, ahead) = (e, d);
                }
            }
            if ahead > 0 {
                car.far += ahead;
                car.idle = 0;
            }
            if car.idle > 70 {
                car.alive = false;
                continue;
            }
            running += 1;
        }
        t.tick += 1;
        if running == 0 || t.tick > 1500 {
            evolve(t);
        }
    }
    let top = t.cars.iter().map(|c| c.far).max().unwrap_or(0).max(1);
    for (car, o) in t.cars.iter().zip(t.out.as_chunks_mut::<5>().0) {
        *o = [car.x, car.y, car.a, if car.alive { 1.0 } else { 0.0 }, car.far as f32 / top as f32];
    }
    running
}

fn evolve(t: &mut Track) {
    t.cars.sort_by_key(|car| -car.far);
    let first = t.cars[0].far;
    t.best = t.best.max(first);
    if t.champion.as_ref().is_none_or(|(_, far)| first >= *far) {
        t.champion = Some((t.cars[0].brain, first));
    }
    let n = t.cars.len();
    let parents: Vec<[f32; GENES]> = t.cars[..(n / 12).max(2)].iter().map(|c| c.brain).collect();
    for k in 0..n {
        let brain = if k == 0 {
            t.champion.as_ref().map_or(parents[0], |(brain, _)| *brain)
        } else if k < 5 {
            parents[k % parents.len()]
        } else {
            // The first ones have more children.
            let pick = |rng: &mut Rng| {
                let u = rng.unit();
                parents[((u * u) * parents.len() as f32) as usize % parents.len()]
            };
            let (a, b) = (pick(&mut t.rng), pick(&mut t.rng));
            let cross = t.rng.unit() < 0.5;
            std::array::from_fn(|g| {
                let gene = if cross && t.rng.unit() < 0.5 { b[g] } else { a[g] };
                if t.rng.unit() < 0.14 { gene + t.rng.normal() * t.mutation * 2.0 } else { gene }
            })
        };
        t.cars[k].brain = brain;
    }
    t.generation += 1;
    line_up(t);
}
