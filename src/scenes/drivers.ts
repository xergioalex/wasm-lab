import { Clock, type Create, load, many } from '@/lib/scene.ts';

const W = 480;
const H = 270;
const LAP = 256;

export const create: Create = async (canvas, { small }) => {
  const pen = canvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D;
  const engine = await load('drivers');
  const crowd = small ? 250 : 500;
  engine.init(crowd, Math.floor(Math.random() * 1e6) + 1);
  const road = new Path2D();
  let shape = road;
  let panel: [number, number] = [0, 0];
  let scale = 1;
  let left = 0;
  let top = 0;
  let speed = '5';
  let drawing: number[] | null = null;
  let running = crowd;
  let generation = 0;
  let history: number[] = [];
  let sorry = 0;
  const clock = new Clock();
  const WIDTH = 9;

  const build = (points: number[]) => {
    const list = points.slice(0, 4096);
    new Float32Array(engine.memory.buffer, engine.drawn(), list.length).set(list);
    if (!engine.road(list.length >> 1, WIDTH)) return false;
    const path = new Float32Array(engine.memory.buffer, engine.path(), LAP * 2);
    shape = new Path2D();
    for (let k = 0; k < LAP; k++) shape.lineTo(path[k * 2] as number, path[k * 2 + 1] as number);
    shape.closePath();
    // The brain goes where the road leaves more room.
    let most = -1;
    for (let y = 52; y < H - 62; y += 6)
      for (let x = 46; x < W - 46; x += 6) {
        let room = 999;
        for (let k = 0; k < LAP; k += 2)
          room = Math.min(
            room,
            Math.hypot(
              Math.max(0, Math.abs((path[k * 2] as number) - x) - 40),
              Math.max(0, Math.abs((path[k * 2 + 1] as number) - y) - 44),
            ),
          );
        if (room > most) [most, panel] = [room, [x, y]];
      }
    history = [];
    generation = engine.generation();
    return true;
  };
  const chance = () => {
    const [a, b, c, d] = Array.from({ length: 4 }, () => Math.random() * 6.28) as [
      number,
      number,
      number,
      number,
    ];
    const points: number[] = [];
    for (let k = 0; k < 240; k++) {
      const t = (k / 240) * Math.PI * 2;
      const r =
        1 +
        0.2 * Math.sin(2 * t + a) +
        0.21 * Math.sin(3 * t + b) +
        0.12 * Math.sin(5 * t + c) +
        0.05 * Math.sin(8 * t + d);
      points.push(W / 2 + 150 * r * Math.cos(t), H / 2 + 82 * r * Math.sin(t));
    }
    // Always inside of the screen.
    const fit = (from: number, size: number) => {
      const own = points.filter((_, k) => k % 2 === from);
      const [low, high] = [Math.min(...own), Math.max(...own)];
      const k = Math.min(1.25, (size - 36) / (high - low));
      points.forEach((v, at) => {
        if (at % 2 === from) points[at] = size / 2 + (v - (low + high) / 2) * k;
      });
    };
    fit(0, W);
    fit(1, H);
    build(points);
    engine.forget();
  };
  chance();

  const drawBrain = (x: number, y: number, w: number, h: number) => {
    const values = new Float32Array(engine.memory.buffer, engine.layer(), 18);
    const columns = [
      [0, 8],
      [8, 8],
      [16, 2],
    ] as const;
    const spot = (column: number, k: number): [number, number] => {
      const [, size] = columns[column] as readonly [number, number];
      return [x + (w * column) / 2, y + (h * (k + 0.5)) / size];
    };
    pen.lineWidth = 0.35;
    for (let c = 0; c < 2; c++) {
      const [from, size] = columns[c] as readonly [number, number];
      const [, nextSize] = columns[c + 1] as readonly [number, number];
      for (let a = 0; a < size; a++)
        for (let b = 0; b < nextSize; b++) {
          const v = values[from + a] as number;
          pen.strokeStyle =
            v > 0
              ? `rgba(34,211,238,${Math.min(0.6, v * 0.4)})`
              : `rgba(244,63,94,${Math.min(0.6, -v * 0.4)})`;
          pen.beginPath();
          pen.moveTo(...spot(c, a));
          pen.lineTo(...spot(c + 1, b));
          pen.stroke();
        }
    }
    columns.forEach(([from, size], c) => {
      for (let k = 0; k < size; k++) {
        const v = Math.max(-1, Math.min(1, values[from + k] as number));
        pen.fillStyle =
          v > 0
            ? `rgb(${30 + 60 * v},${90 + 140 * v},${120 + 130 * v})`
            : `rgb(${110 - 140 * v},60,${90 - 20 * v})`;
        pen.beginPath();
        pen.arc(...spot(c, k), 1.7, 0, 7);
        pen.fill();
      }
    });
  };

  return {
    controls: [
      {
        kind: 'choice',
        id: 'speed',
        label: 'Time',
        value: speed,
        options: [
          { value: '1', label: 'Normal' },
          { value: '5', label: 'x5' },
          { value: 'max', label: 'As fast as it can' },
        ],
      },
      {
        kind: 'dial',
        id: 'mutation',
        label: 'Mistakes in the children',
        value: 18,
        min: 0,
        max: 60,
        step: 1,
      },
      { kind: 'action', id: 'road', label: 'Another road' },
      { kind: 'action', id: 'forget', label: 'Forget everything' },
    ],
    resize(w, h) {
      scale = Math.min(w / W, h / H);
      left = (w - W * scale) / 2;
      top = (h - H * scale) / 2;
    },
    set(id, value) {
      if (id === 'speed') speed = String(value);
      if (id === 'mutation') engine.tune(Number(value) / 100);
      if (id === 'road') chance();
      if (id === 'forget') {
        engine.forget();
        history = [];
        generation = 1;
      }
    },
    frame(time, _dt, pointer) {
      const x = (pointer.x * canvas.width - left) / scale;
      const y = (pointer.y * canvas.height - top) / scale;
      const inside = [
        Math.max(14, Math.min(W - 14, x)),
        Math.max(14, Math.min(H - 14, y)),
      ] as const;
      if (pointer.pressed) drawing = [...inside];
      else if (drawing && pointer.down) {
        const [px, py] = drawing.slice(-2) as [number, number];
        if (Math.hypot(inside[0] - px, inside[1] - py) > 3) drawing.push(...inside);
      } else if (drawing) {
        if (drawing.length > 24 && !build(drawing)) sorry = time;
        drawing = null;
      }
      if (!drawing)
        clock.run(() => {
          if (speed !== 'max') running = engine.step(Number(speed));
          else {
            const end = performance.now() + 11;
            while (performance.now() < end) running = engine.step(20);
          }
        });
      if (engine.generation() !== generation) {
        generation = engine.generation();
        history.push(engine.best());
        if (history.length > 120) history.shift();
      }

      pen.setTransform(1, 0, 0, 1, 0, 0);
      pen.fillStyle = '#07060f';
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.setTransform(scale, 0, 0, scale, left, top);
      pen.lineCap = 'round';
      pen.lineJoin = 'round';
      if (drawing) {
        pen.strokeStyle = '#8b7bff';
        pen.lineWidth = WIDTH * 2;
        pen.beginPath();
        for (let k = 0; k < drawing.length; k += 2)
          pen.lineTo(drawing[k] as number, drawing[k + 1] as number);
        pen.stroke();
        return;
      }
      for (const [width, color] of [
        [WIDTH * 2 + 12, 'rgba(101,79,240,.10)'],
        [WIDTH * 2 + 6, 'rgba(101,79,240,.20)'],
        [WIDTH * 2 + 1.6, '#8b7bff'],
        [WIDTH * 2, '#12101f'],
      ] as const) {
        pen.strokeStyle = color;
        pen.lineWidth = width;
        pen.stroke(shape);
      }
      pen.setLineDash([3, 5]);
      pen.lineWidth = 0.4;
      pen.strokeStyle = 'rgba(255,255,255,.16)';
      pen.stroke(shape);
      pen.setLineDash([]);

      const cars = new Float32Array(engine.memory.buffer, engine.cars(), crowd * 5);
      let leader = -1;
      for (let k = 0; k < crowd; k++) {
        const o = k * 5;
        const alive = cars[o + 3] === 1;
        const rank = cars[o + 4] as number;
        if (alive && (leader < 0 || rank > (cars[leader * 5 + 4] as number))) leader = k;
        const [cx, cy, a] = [cars[o] as number, cars[o + 1] as number, cars[o + 2] as number];
        const [c, s] = [Math.cos(a), Math.sin(a)];
        pen.setTransform(
          scale * c,
          scale * s,
          -scale * s,
          scale * c,
          left + cx * scale,
          top + cy * scale,
        );
        pen.fillStyle = alive
          ? `hsla(${340 - rank * 160},95%,${58 + rank * 10}%,.8)`
          : 'rgba(150,145,180,.13)';
        pen.fillRect(-2.5, -1.2, 5, 2.4);
      }
      pen.setTransform(scale, 0, 0, scale, left, top);
      if (leader >= 0) {
        const [cx, cy, a] = [
          cars[leader * 5] as number,
          cars[leader * 5 + 1] as number,
          cars[leader * 5 + 2] as number,
        ];
        const eyes = new Float32Array(engine.memory.buffer, engine.eyes(), 7);
        pen.strokeStyle = 'rgba(34,211,238,.6)';
        pen.lineWidth = 0.45;
        eyes.forEach((far, k) => {
          const b = a + (k / 6 - 0.5) * Math.PI * 0.95;
          pen.beginPath();
          pen.moveTo(cx, cy);
          pen.lineTo(cx + Math.cos(b) * far, cy + Math.sin(b) * far);
          pen.stroke();
          pen.fillStyle = '#22d3ee';
          pen.fillRect(cx + Math.cos(b) * far - 0.7, cy + Math.sin(b) * far - 0.7, 1.4, 1.4);
        });
        pen.fillStyle = '#fff';
        pen.beginPath();
        pen.arc(cx, cy, 2.2, 0, 7);
        pen.fill();
      }
      // The brain of the leader, in the quiet corner of the screen.
      if (!small && canvas.width > canvas.height) {
        pen.setTransform(
          scale,
          0,
          0,
          scale,
          left + (panel[0] - 35) * scale,
          top + (panel[1] - 35) * scale,
        );
        pen.fillStyle = 'rgba(7,6,15,.55)';
        pen.fillRect(-6, -9, 84, 90);
        pen.fillStyle = '#c9c4ea';
        pen.font = '500 5px "Inter Variable", sans-serif';
        pen.fillText('What the leader thinks', 0, -2);
        drawBrain(4, 2, 62, 74);
      }
      if (time - sorry < 3 && sorry) {
        pen.setTransform(scale, 0, 0, scale, left, top);
        pen.fillStyle = '#fff';
        pen.font = '600 10px "Inter Variable", sans-serif';
        pen.textAlign = 'center';
        pen.fillText('That road is too short. Draw a bigger loop.', W / 2, H / 2);
        pen.textAlign = 'start';
      }
    },
    facts: () => [
      { label: 'generation', value: many(generation) },
      { label: 'still on the road', value: `${running} of ${crowd}` },
      { label: 'best so far', value: `${(engine.best() / 100).toFixed(1)} laps` },
    ],
    dispose() {},
  };
};
