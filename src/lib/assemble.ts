/**
 * A tiny compiler: it turns a formula into the bytes of a WebAssembly program, by hand.
 * The program paints four pixels at once with SIMD.
 */
export type Node =
  | { op: 'x' | 'y' | 't' | 'r' }
  | { op: 'k'; value: number }
  | { op: 'sin' | 'abs' | 'sqrt' | 'fract'; a: Node }
  | { op: 'add' | 'sub' | 'mul' | 'min' | 'max'; a: Node; b: Node };

export interface Genome {
  tree: Node;
  /** How often the colors repeat, and for red, green and blue: the middle, the reach and the start. */
  color: { often: number; rgb: [number, number, number][] };
}

const leb = (n: number): number[] => {
  const out: number[] = [];
  do {
    const low = n & 127;
    n >>>= 7;
    out.push(n ? low | 128 : low);
  } while (n);
  return out;
};
const sleb = (n: number): number[] => {
  const out: number[] = [];
  for (;;) {
    const low = n & 127;
    n >>= 7;
    if ((n === 0 && !(low & 64)) || (n === -1 && low & 64)) return [...out, low];
    out.push(low | 128);
  }
};
const f32 = (v: number) => [...new Uint8Array(new Float32Array([v]).buffer)];
const simd = (op: number) => [0xfd, ...leb(op)];
const splat = (v: number) => [0x43, ...f32(v), ...simd(0x13)];
const get = (n: number) => [0x20, n];
const set = (n: number) => [0x21, n];
const tee = (n: number) => [0x22, n];
const i32 = (n: number) => [0x41, ...sleb(n)];
const MUL = simd(0xe6);
const ADD = simd(0xe4);
const SUB = simd(0xe5);
const BINARY = { add: ADD, sub: SUB, mul: MUL, min: simd(0xe8), max: simd(0xe9) };
const V128 = 0x7b;

// Locals of `paint`: w h t | x y at | X Y T R V
const [w, h, t, x, y, at, X, Y, T, R, V] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

function emit(node: Node): number[] {
  switch (node.op) {
    case 'x':
      return get(X);
    case 'y':
      return get(Y);
    case 't':
      return get(T);
    case 'r':
      return get(R);
    case 'k':
      return splat(node.value);
    case 'sin':
      return [...emit(node.a), 0x10, 0];
    case 'abs':
      return [...emit(node.a), ...simd(0xe0)];
    case 'sqrt':
      return [...emit(node.a), ...simd(0xe0), ...simd(0xe3)];
    case 'fract':
      return [...emit(node.a), 0x10, 1];
    default:
      return [...emit(node.a), ...emit(node.b), ...BINARY[node.op]];
  }
}

export function assemble({ tree, color }: Genome): Uint8Array<ArrayBuffer> {
  const vector = (list: number[][]) => [...leb(list.length), ...list.flat()];
  const section = (id: number, body: number[]) => [id, ...leb(body.length), ...body];
  const code = (locals: number[][], body: number[]) => {
    const all = [...vector(locals), ...body, 0x0b];
    return [...leb(all.length), ...all];
  };
  // A wave from -1 to 1 that repeats every 1, made of a parabola.
  const wave = code(
    [],
    [
      ...get(0),
      ...get(0),
      ...simd(0x6a),
      ...SUB,
      0x22,
      0,
      ...splat(8),
      ...splat(16),
      ...get(0),
      ...simd(0xe0),
      ...MUL,
      ...SUB,
      ...MUL,
    ],
  );
  const fract = code([], [...get(0), ...get(0), ...simd(0x67), ...SUB]);
  const channel = (k: number, bits: number) => {
    const [middle, reach, start] = color.rgb[k] as [number, number, number];
    return [
      ...get(V),
      ...splat(color.often),
      ...MUL,
      ...splat(start),
      ...ADD,
      0x10,
      0,
      ...splat(reach * 255),
      ...MUL,
      ...splat(middle * 255),
      ...ADD,
      ...splat(0),
      ...simd(0xe9),
      ...simd(0xf8),
      ...(bits ? [...i32(bits), ...simd(0xab), ...simd(0x50)] : []),
    ];
  };
  const paint = code(
    [
      [3, 0x7f],
      [5, V128],
    ],
    [
      ...get(t),
      ...simd(0x13),
      ...set(T),
      0x03,
      0x40, // for every row
      ...i32(0),
      ...set(x),
      ...get(y),
      0xb2,
      ...get(h),
      0xb2,
      0x95,
      0x43,
      ...f32(2),
      0x94,
      0x43,
      ...f32(1),
      0x93,
      ...simd(0x13),
      ...set(Y),
      0x03,
      0x40, // for every four pixels
      ...get(x),
      0xb2,
      ...simd(0x13),
      ...simd(0x0c),
      ...f32(0),
      ...f32(1),
      ...f32(2),
      ...f32(3),
      ...ADD,
      ...splat(2),
      ...MUL,
      ...get(w),
      0xb2,
      ...simd(0x13),
      ...SUB,
      ...get(h),
      0xb2,
      ...simd(0x13),
      ...simd(0xe7),
      ...tee(X),
      ...get(X),
      ...MUL,
      ...get(Y),
      ...get(Y),
      ...MUL,
      ...ADD,
      ...simd(0xe3),
      ...set(R),
      ...emit(tree),
      ...set(V),
      ...get(at),
      ...channel(0, 0),
      ...channel(1, 8),
      ...channel(2, 16),
      ...i32(-16777216),
      ...simd(0x11),
      ...simd(0x50),
      ...simd(0x0b),
      4,
      0,
      ...get(at),
      ...i32(16),
      0x6a,
      ...set(at),
      ...get(x),
      ...i32(4),
      0x6a,
      ...tee(x),
      ...get(w),
      0x49,
      0x0d,
      0,
      0x0b,
      ...get(y),
      ...i32(1),
      0x6a,
      ...tee(y),
      ...get(h),
      0x49,
      0x0d,
      0,
      0x0b,
    ],
  );
  const name = (text: string) => [text.length, ...[...text].map((c) => c.charCodeAt(0))];
  return new Uint8Array([
    0x00,
    0x61,
    0x73,
    0x6d,
    1,
    0,
    0,
    0,
    ...section(
      1,
      vector([
        [0x60, 1, V128, 1, V128],
        [0x60, 3, 0x7f, 0x7f, 0x7d, 0],
      ]),
    ),
    ...section(3, vector([[0], [0], [1]])),
    ...section(5, vector([[0, 6]])),
    ...section(
      7,
      vector([
        [...name('m'), 2, 0],
        [...name('p'), 0, 2],
      ]),
    ),
    ...section(10, vector([wave, fract, paint])),
  ]);
}

/** Three numbers for each color, chosen by eye: night, ember, sea, orchid, gold, ice. */
const TASTE: Genome['color']['rgb'][] = [
  [
    [0.42, 0.4, 0.0],
    [0.24, 0.22, 0.12],
    [0.62, 0.36, 0.28],
  ],
  [
    [0.56, 0.42, 0.0],
    [0.28, 0.27, 0.07],
    [0.18, 0.17, 0.16],
  ],
  [
    [0.13, 0.13, 0.4],
    [0.42, 0.36, 0.1],
    [0.52, 0.38, 0.0],
  ],
  [
    [0.54, 0.42, 0.05],
    [0.2, 0.2, 0.3],
    [0.5, 0.36, 0.14],
  ],
  [
    [0.52, 0.46, 0.0],
    [0.4, 0.38, 0.05],
    [0.3, 0.28, 0.2],
  ],
  [
    [0.38, 0.38, 0.1],
    [0.5, 0.4, 0.06],
    [0.62, 0.34, 0.0],
  ],
];
const pick = <A>(list: readonly A[]) => list[Math.floor(Math.random() * list.length)] as A;
const range = (a: number, b: number) => a + (b - a) * Math.random();

export function grow(depth: number): Node {
  if (depth <= 0 || Math.random() < 0.08) {
    return Math.random() < 0.72
      ? { op: pick(['x', 'y', 'r', 'x', 'y', 't'] as const) }
      : { op: 'k', value: range(-2, 2) };
  }
  if (Math.random() < 0.46)
    return { op: pick(['sin', 'sin', 'sin', 'abs', 'sqrt', 'fract'] as const), a: grow(depth - 1) };
  return {
    op: pick(['add', 'sub', 'mul', 'mul', 'min', 'max'] as const),
    a: grow(depth - 1),
    b: grow(depth - 1),
  };
}
const moves = (n: Node): boolean =>
  n.op === 't' || ('a' in n && moves(n.a)) || ('b' in n && moves(n.b));
const has = (n: Node, op: string): boolean =>
  n.op === op || ('a' in n && has(n.a, op)) || ('b' in n && has(n.b, op));
export const size = (n: Node): number =>
  1 + ('a' in n ? size(n.a) : 0) + ('b' in n ? size(n.b) : 0);

/** A formula that uses the space and the time: a still, flat picture has no children. */
export function newborn(): Genome {
  for (;;) {
    let tree = grow(6);
    if (!has(tree, 'x') && !has(tree, 'r')) continue;
    if (!has(tree, 'y') && !has(tree, 'r')) continue;
    if (size(tree) < 14 || size(tree) > 55) continue;
    if (!moves(tree))
      tree = {
        op: 'add',
        a: tree,
        b: { op: 'mul', a: { op: 't' }, b: { op: 'k', value: range(0.2, 0.7) } },
      };
    return { tree, color: { often: range(0.22, 0.6), rgb: pick(TASTE) } };
  }
}
function change(n: Node, rate: number): Node {
  if (Math.random() < rate) {
    if (n.op === 'k') return { op: 'k', value: n.value + range(-0.8, 0.8) };
    if (Math.random() < 0.4) return grow(2);
    if ('b' in n) return { ...n, op: pick(['add', 'sub', 'mul', 'min', 'max'] as const) };
    return { op: 'sin', a: n };
  }
  if ('b' in n) return { ...n, a: change(n.a, rate), b: change(n.b, rate) };
  if ('a' in n) return { ...n, a: change(n.a, rate) };
  return n;
}
export function child({ tree, color }: Genome): Genome {
  let next = tree;
  for (let k = 0; k < 20 && (next === tree || size(next) > 60 || !moves(next)); k++)
    next = change(tree, 0.1);
  return {
    tree: size(next) > 60 ? tree : next,
    color: {
      often: color.often * range(0.85, 1.18),
      rgb:
        Math.random() < 0.15
          ? pick(TASTE)
          : color.rgb.map(([m, r, s]) => [m, r, s + range(-0.06, 0.06)]),
    },
  };
}
export function write(n: Node): string {
  if (n.op === 'k') return n.value.toFixed(1);
  if ('b' in n) {
    const sign = { add: '+', sub: '-', mul: '*' }[n.op as 'add'];
    return sign ? `(${write(n.a)} ${sign} ${write(n.b)})` : `${n.op}(${write(n.a)}, ${write(n.b)})`;
  }
  return 'a' in n ? `${n.op}(${write(n.a)})` : n.op;
}
