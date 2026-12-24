import { assemble, child, type Genome, newborn, write } from '@/lib/assemble.ts';
import { Clock, type Create, many } from '@/lib/scene.ts';

interface Tile {
  genome: Genome;
  bytes: Uint8Array<ArrayBuffer>;
  paint: (w: number, h: number, t: number) => void;
  picture: ImageData;
  canvas: HTMLCanvasElement;
  pen: CanvasRenderingContext2D;
  born: number;
}

export const create: Create = async (canvas, { small }) => {
  const pen = canvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D;
  const [PW, PH] = small ? [160, 120] : [320, 240];
  const [columns, rows] = innerWidth < innerHeight ? [2, 4] : [4, 3];
  let tiles: Tile[] = [];
  let alone: Tile | null = null;
  let compiled = 0;
  let last = 0;
  let mode = 'breed';
  let news = '';
  let newsAt = -9;
  let now = 0;
  let auto = 9;
  let hit = -1;
  const clock = new Clock();

  /** From bytes to something that runs. It is the whole of the magic, in two lines. */
  const wake = (genome: Genome, bytes: Uint8Array<ArrayBuffer>): Tile => {
    const start = performance.now();
    const { exports } = new WebAssembly.Instance(new WebAssembly.Module(bytes));
    last = performance.now() - start;
    compiled++;
    const { m, p } = exports as unknown as { m: WebAssembly.Memory; p: Tile['paint'] };
    const own = document.createElement('canvas');
    own.width = PW;
    own.height = PH;
    return {
      genome,
      bytes,
      paint: p,
      picture: new ImageData(new Uint8ClampedArray(m.buffer, 0, PW * PH * 4), PW, PH),
      canvas: own,
      pen: own.getContext('2d') as CanvasRenderingContext2D,
      born: now,
    };
  };
  const alive = (tile: Tile) => {
    // A flat picture is boring. It has to change from one place to another.
    tile.paint(PW, PH, 1.3);
    const { data } = tile.picture;
    const at = (x: number, y: number) => {
      const o = (Math.floor(y * PH) * PW + Math.floor(x * PW)) * 4;
      return (data[o] as number) + (data[o + 1] as number) + (data[o + 2] as number);
    };
    // How much it changes to the side, downwards, and from a point to its neighbor.
    let [side, below, noise] = [0, 0, 0];
    for (let k = 0; k < 160; k++) {
      const [x, y] = [((k * 0.618) % 1) * 0.86, (k / 160) * 0.86];
      const here = at(x, y);
      side += Math.abs(here - at(x + 0.13, y));
      below += Math.abs(here - at(x, y + 0.13));
      noise += Math.abs(here - at(x + 1.01 / PW, y));
    }
    return side > 5000 && below > 5000 && noise < 7000;
  };
  const make = (parent?: Genome) => {
    let tile: Tile;
    let tries = 0;
    do {
      const genome = parent ? child(parent) : newborn();
      tile = wake(genome, assemble(genome));
    } while (!alive(tile) && ++tries < 60);
    return tile;
  };
  const fresh = () => {
    tiles = Array.from({ length: columns * rows }, () => make());
    alone = null;
  };
  const breed = (at: number) => {
    const parent = tiles[at] as Tile;
    tiles = tiles.map((tile, k) => (k === at ? tile : make(parent.genome)));
    tiles.forEach((tile, k) => {
      if (k !== at)
        tile.born =
          now +
          Math.hypot(
            (k % columns) - (at % columns),
            Math.floor(k / columns) - Math.floor(at / columns),
          ) *
            0.08;
    });
  };
  const say = (text: string) => {
    news = text;
    newsAt = now;
  };
  /** Changes one byte by chance. Most of the time the browser finds out before it runs. */
  const poke = () => {
    if (!alone) return;
    const bytes = alone.bytes.slice();
    const at = 8 + Math.floor(Math.random() * (bytes.length - 8));
    const before = bytes[at] as number;
    bytes[at] = Math.floor(Math.random() * 256);
    hit = at;
    const what = `byte ${at}: ${before.toString(16).padStart(2, '0')} became ${(bytes[at] as number).toString(16).padStart(2, '0')}.`;
    if (!WebAssembly.validate(bytes)) return say(`${what} The browser refused to run it.`);
    // Only what is inside of a number is safe to run here: a loop without an end would stop the page.
    const numbers = new Set<number>();
    for (let k = 0; k < bytes.length - 6; k++)
      if (alone.bytes[k] === 0x43 && alone.bytes[k + 5] === 0xfd)
        for (let n = 1; n < 5; n++) numbers.add(k + n);
    if (!numbers.has(at))
      return say(
        `${what} It is still a valid program, but it could loop forever, so we do not run it.`,
      );
    alone = wake(alone.genome, bytes);
    say(`${what} Still a valid program, and now it paints something else.`);
  };
  fresh();

  return {
    controls: [
      {
        kind: 'choice',
        id: 'mode',
        label: 'When you touch one',
        value: mode,
        options: [
          { value: 'breed', label: 'It has children' },
          { value: 'open', label: 'Show me its bytes' },
        ],
      },
      { kind: 'action', id: 'poke', label: 'Break one byte' },
      { kind: 'action', id: 'fresh', label: 'Twelve new ones' },
    ],
    resize() {},
    set(id, value) {
      auto = now + 12;
      if (id === 'mode') {
        mode = String(value);
        alone = mode === 'open' ? (alone ?? tiles[0] ?? null) : null;
      }
      if (id === 'fresh') fresh();
      if (id === 'poke') {
        alone ??= tiles[0] ?? null;
        poke();
      }
    },
    frame(time, _dt, pointer) {
      now = time;
      const { width, height } = canvas;
      const [tw, th] = [width / columns, height / rows];
      const over =
        Math.min(columns - 1, Math.floor(pointer.x * columns)) +
        Math.min(rows - 1, Math.floor(pointer.y * rows)) * columns;
      if (!pointer.idle) auto = time + 7;
      if (pointer.pressed) {
        if (alone) alone = null;
        else if (mode === 'open') alone = tiles[over] as Tile;
        else breed(over);
      } else if (time > auto && !alone) {
        breed(Math.floor(Math.random() * tiles.length));
        auto = time + 5;
      }
      pen.imageSmoothingQuality = 'high';
      clock.run(() => {
        for (const tile of alone ? [alone] : tiles) tile.paint(PW, PH, time * 0.35);
      });
      const place = (tile: Tile, x: number, y: number, w: number, h: number) => {
        tile.pen.putImageData(tile.picture, 0, 0);
        const slice = Math.min(1, w / h / (PW / PH));
        const [sw, sh] = slice < 1 ? [PW * slice, PH] : [PW, (PW * h) / w];
        pen.drawImage(tile.canvas, (PW - sw) / 2, (PH - sh) / 2, sw, sh, x, y, w, h);
      };
      if (alone) {
        place(alone, 0, 0, width, height);
        const unit = Math.max(9, Math.min(17, width / 100));
        const per = width > height ? 24 : 16;
        const wide = per * unit * 1.75 + unit * 3;
        const x = (width - wide) / 2;
        const lines = Math.ceil(alone.bytes.length / per);
        const step = Math.min(unit * 1.6, (height * 0.56) / lines);
        const y = height * 0.13;
        pen.fillStyle = 'rgba(7,6,15,.80)';
        pen.fillRect(x, y, wide, lines * step + unit * 5.4);
        pen.font = `600 ${unit * 1.15}px "Inter Variable", sans-serif`;
        pen.fillStyle = '#fff';
        pen.fillText(
          `This whole picture is ${alone.bytes.length} bytes. Here they are.`,
          x + unit * 1.5,
          y + unit * 2.1,
        );
        pen.font = `500 ${Math.min(unit, step * 0.8)}px "JetBrains Mono Variable", monospace`;
        alone.bytes.forEach((byte, k) => {
          pen.fillStyle =
            k === hit && time - newsAt < 4
              ? '#ffd166'
              : k < 8
                ? '#22d3ee'
                : `hsl(${250 + byte * 0.35},75%,${byte ? 78 : 45}%)`;
          pen.fillText(
            byte.toString(16).padStart(2, '0'),
            x + unit * 1.5 + (k % per) * unit * 1.75,
            y + unit * 4 + Math.floor(k / per) * step,
          );
        });
        const below = time - newsAt < 6 ? news : `v = ${write(alone.genome.tree)}`;
        pen.fillStyle = time - newsAt < 6 ? '#ffd166' : '#c9c4ea';
        pen.font = `500 ${unit * 0.95}px "JetBrains Mono Variable", monospace`;
        const room = Math.floor((wide - unit * 3) / (unit * 0.58));
        pen.fillText(
          below.length > room ? `${below.slice(0, room - 1)}…` : below,
          x + unit * 1.5,
          y + lines * step + unit * 4.6,
        );
        return;
      }
      tiles.forEach((tile, k) => {
        const x = (k % columns) * tw;
        const y = Math.floor(k / columns) * th;
        const age = Math.max(0, Math.min(1, (time - tile.born) * 3));
        const inset = (1 - age) * tw * 0.12;
        pen.fillStyle = '#07060f';
        pen.fillRect(x, y, tw, th);
        pen.globalAlpha = age;
        place(tile, x + inset, y + inset, tw - inset * 2, th - inset * 2);
        pen.globalAlpha = 1;
        if (k === over && !pointer.idle) {
          pen.strokeStyle = '#fff';
          pen.lineWidth = Math.max(3, width / 500);
          pen.strokeRect(x + 2, y + 2, tw - 4, th - 4);
          const label = `${tile.bytes.length} bytes`;
          pen.font = `600 ${Math.max(12, width / 110)}px "Inter Variable", sans-serif`;
          const wide = pen.measureText(label).width + 20;
          pen.fillStyle = 'rgba(7,6,15,.82)';
          pen.fillRect(x + tw - wide - 10, y + 10, wide, Math.max(24, width / 60));
          pen.fillStyle = '#fff';
          pen.fillText(label, x + tw - wide, y + 10 + Math.max(17, width / 84));
        }
      });
    },
    facts: () => [
      { label: 'programs written and compiled', value: many(compiled) },
      { label: 'to compile the last one', value: `${last.toFixed(2)} ms` },
      { label: 'to paint them all', value: String(clock) },
    ],
    dispose() {},
  };
};
