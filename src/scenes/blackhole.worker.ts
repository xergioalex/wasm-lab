/** One of the painters. Each has its own copy of the engine and paints the rows it is given. */
import { type Engine, load } from '@/lib/scene.ts';

export interface Job {
  id: number;
  w: number;
  h: number;
  first: number;
  last: number;
  view: [number, number, number, number, number, number];
  room: ArrayBuffer;
}
let engine: Promise<Engine> | undefined;
let room = 0;

self.onmessage = async ({ data }: MessageEvent<Job>) => {
  engine ??= load('blackhole');
  const e = await engine;
  const need = data.w * (data.last - data.first);
  if (need > room) {
    room = need;
    e.init(need);
  }
  const start = performance.now();
  e.render(data.w, data.h, data.first, data.last, ...data.view);
  const took = performance.now() - start;
  const out = data.room.byteLength === need * 16 ? data.room : new ArrayBuffer(need * 16);
  new Float32Array(out).set(new Float32Array(e.memory.buffer, e.pixels(), need * 4));
  self.postMessage({ ...data, room: out, took }, { transfer: [out] });
};
