import { Glow, makeTexture, openGL, Program, SCREEN } from '@/lib/gl.ts';
import { Clock, type Create, many } from '@/lib/scene.ts';
import type { Job } from './blackhole.worker.ts';
import Painter from './blackhole.worker.ts?worker';

export const create: Create = async (canvas, { small }) => {
  const gl = openGL(canvas);
  const glow = new Glow(gl);
  const show = new Program(
    gl,
    SCREEN,
    `in vec2 uv; out vec4 o; uniform sampler2D t; void main(){ o = vec4(texture(t,vec2(uv.x,1.-uv.y)).rgb,1.); }`,
  );
  const cores = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1));
  const painters = Array.from({ length: cores }, () => new Painter());
  let W = 0;
  let H = 0;
  let texture: WebGLTexture | null = null;
  let tilt = 0.14;
  let spin = 0;
  let from = 24;
  let goal = 17;
  let bend = 1;
  let bendGoal = 1;
  let disk = 1;
  let picture = 0;
  let missing = 0;
  let started = 0;
  let time = 0;
  let pull: [number, number] = [0, 0];
  let bands: { first: number; last: number }[] = [];
  let ready: (Job & { took: number })[] = [];
  let rooms: ArrayBuffer[] = [];
  const clock = new Clock();
  const work = new Clock();

  const paint = () => {
    if (!W || missing) return;
    picture++;
    missing = bands.length;
    ready = [];
    started = performance.now();
    const view: Job['view'] = [from, tilt, spin, bend, disk, time];
    bands.forEach((band, k) => {
      const room = rooms.pop() ?? new ArrayBuffer(0);
      (painters[k % cores] as Worker).postMessage(
        { id: picture, w: W, h: H, ...band, view, room },
        [room],
      );
    });
  };
  for (const painter of painters)
    painter.onmessage = ({ data }: MessageEvent<Job & { took: number }>) => {
      if (data.id !== picture) return;
      ready.push(data);
      missing--;
      if (missing) return;
      clock.add(performance.now() - started);
      work.add(ready.reduce((sum, band) => sum + band.took, 0));
    };

  return {
    controls: [
      { kind: 'dial', id: 'bend', label: 'Gravity', value: 100, min: 0, max: 100, step: 1 },
      { kind: 'dial', id: 'from', label: 'Distance', value: goal, min: 5, max: 40, step: 0.5 },
      {
        kind: 'choice',
        id: 'disk',
        label: 'Around it',
        value: 'on',
        options: [
          { value: 'on', label: 'Burning gas' },
          { value: 'off', label: 'Nothing' },
        ],
      },
    ],
    resize(w, h) {
      glow.resize(w, h);
      if (!W && h > w) goal = 30;
      const pixels = small ? 200_000 : cores >= 7 ? 400_000 : 260_000;
      const scale = Math.min(1, Math.sqrt(pixels / (w * h)));
      W = Math.round(w * scale);
      H = Math.round(h * scale);
      picture++;
      missing = 0;
      ready = [];
      rooms = [];
      // More bands than painters: the ones that cross the hole take longer.
      const parts = cores * 3;
      bands = Array.from({ length: parts }, (_, k) => ({
        first: Math.round((H * k) / parts),
        last: Math.round((H * (k + 1)) / parts),
      }));
      if (texture) gl.deleteTexture(texture);
      texture = makeTexture(gl, W, H, gl.RGBA16F, gl.FLOAT, gl.LINEAR);
    },
    set(id, value) {
      if (id === 'bend') bendGoal = Number(value) / 100;
      if (id === 'from') goal = Number(value);
      if (id === 'disk') disk = value === 'on' ? 1 : 0;
      if (id === 'disk') work.clear();
    },
    frame(now, dt, pointer) {
      time = now;
      if (pointer.down) pull = [pointer.dx * 4, pointer.dy * 2.4];
      else pull = [pull[0] * 0.93, pull[1] * 0.93];
      spin -= pull[0];
      tilt = Math.max(-1.45, Math.min(1.45, tilt + pull[1]));
      if (pointer.idle) {
        spin += dt * 0.09;
        tilt += (0.13 + 0.17 * Math.sin(now * 0.21) - tilt) * Math.min(1, dt * 0.6);
      }
      goal = Math.max(5, Math.min(40, goal * Math.exp(pointer.wheel * 0.001)));
      const ease = (a: number, b: number, rate: number) =>
        Math.abs(b - a) < 0.002 ? b : a + (b - a) * Math.min(1, dt * rate);
      from = ease(from, goal, 1.6);
      bend = ease(bend, bendGoal, 5);
      if (texture && ready.length === bands.length && !missing) {
        gl.bindTexture(gl.TEXTURE_2D, texture);
        for (const band of ready) {
          gl.texSubImage2D(
            gl.TEXTURE_2D,
            0,
            0,
            band.first,
            W,
            band.last - band.first,
            gl.RGBA,
            gl.FLOAT,
            new Float32Array(band.room),
          );
          rooms.push(band.room);
        }
        ready = [];
      }
      paint();
      if (!texture) return;
      glow.begin();
      show.use({}, { t: texture });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      glow.end({ bloom: 0.65, cut: 0.8, light: 1.1 });
    },
    rate: () => Math.round(1000 / Math.max(1, clock.ms)),
    facts: () => [
      { label: 'rays of light per picture', value: many(W * H) },
      { label: `on ${cores} ${cores === 1 ? 'core' : 'cores'}`, value: String(clock) },
      { label: 'the same work on one', value: String(work) },
    ],
    dispose() {
      for (const painter of painters) painter.terminate();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
};
