import { Glow, makeTexture, openGL, Program, SCREEN } from '@/lib/gl.ts';
import { Clock, type Create, load, many } from '@/lib/scene.ts';

type Color = [number, number, number];
const PALETTES: Record<string, Color[]> = {
  neon: [
    [0.45, 0.12, 1],
    [0.02, 0.6, 1],
    [1, 0.1, 0.45],
    [0.05, 0.9, 0.55],
  ],
  fire: [
    [1, 0.16, 0.02],
    [1, 0.42, 0.03],
    [0.9, 0.05, 0.08],
    [1, 0.7, 0.15],
  ],
  deep: [
    [0.02, 0.25, 0.9],
    [0.03, 0.8, 0.8],
    [0.12, 0.1, 0.7],
    [0.5, 0.95, 1],
  ],
  candy: [
    [1, 0.2, 0.6],
    [1, 0.75, 0.1],
    [0.2, 0.85, 1],
    [0.65, 0.25, 1],
  ],
};

export const create: Create = async (canvas, { small }) => {
  const gl = openGL(canvas);
  const engine = await load('ink');
  const glow = new Glow(gl);
  const paint = new Program(
    gl,
    SCREEN,
    `in vec2 uv; out vec4 o; uniform sampler2D t; uniform vec2 px;
    float l(vec2 p){ vec3 c = texture(t,p).rgb; return sqrt(max(c.r,max(c.g,c.b))+.0001); }
    void main(){ vec2 p = vec2(uv.x,1.-uv.y); vec3 c = texture(t,p).rgb;
      vec2 g = vec2(l(p+vec2(px.x,0.))-l(p-vec2(px.x,0.)), l(p-vec2(0.,px.y))-l(p+vec2(0.,px.y)));
      vec3 n = normalize(vec3(-g*1.6,.24));
      float light = .55+.6*max(dot(n,normalize(vec3(-.5,.6,.6))),0.);
      float shine = pow(max(dot(n,normalize(vec3(-.35,.5,1.))),0.),40.)*.22;
      c = c*light*1.15 + shine*clamp(l(p),0.,1.);
      o = vec4(c+vec3(.006,.005,.014),1.); }`,
  );
  let W = 0;
  let H = 0;
  let texture: WebGLTexture | null = null;
  let palette = 'neon';
  let swirl = 14;
  let turn = 0;
  const clock = new Clock();
  const color = (k: number): Color => {
    const list = PALETTES[palette] as Color[];
    return list[Math.floor(k) % list.length] as Color;
  };
  const boom = (x: number, y: number) => {
    turn++;
    const [r, g, b] = color(turn);
    engine.splat(x, y, 0, 0, H * 0.075, r * 2.6, g * 2.6, b * 2.6);
    engine.burst(x, y, H * 0.16, 260);
  };
  return {
    controls: [
      {
        kind: 'choice',
        id: 'palette',
        label: 'Ink',
        value: palette,
        options: [
          { value: 'neon', label: 'Neon' },
          { value: 'fire', label: 'Fire' },
          { value: 'deep', label: 'Deep sea' },
          { value: 'candy', label: 'Candy' },
        ],
      },
      { kind: 'dial', id: 'swirl', label: 'Whirls', value: swirl, min: 0, max: 40, step: 1 },
      { kind: 'action', id: 'boom', label: 'Fireworks' },
    ],
    resize(w, h) {
      glow.resize(w, h);
      const tall = small ? 96 : 132;
      const wide = Math.round(Math.min(280, Math.max(48, (tall * w) / h)));
      if (wide === W && tall === H) return;
      W = wide;
      H = tall;
      engine.init(W, H);
      if (texture) gl.deleteTexture(texture);
      texture = makeTexture(gl, W * 3, H * 3, gl.RGBA16F, gl.FLOAT, gl.LINEAR);
      for (let k = 0; k < 5; k++) boom(W * (0.15 + 0.175 * k), H * (0.35 + 0.3 * (k % 2)));
    },
    set(id, value) {
      if (id === 'palette') palette = String(value);
      if (id === 'swirl') swirl = Number(value);
      if (id === 'boom')
        for (let k = 0; k < 7; k++)
          boom(W * (0.1 + 0.8 * Math.random()), H * (0.15 + 0.7 * Math.random()));
    },
    frame(time, dt, pointer) {
      const step = Math.min(dt, 0.03);
      clock.run(() => {
        if (pointer.pressed) boom(pointer.x * W, pointer.y * H);
        const far = Math.hypot(pointer.dx * W, pointer.dy * H);
        if (!pointer.idle && far > 0.05) {
          const [r, g, b] = color(time * 0.8);
          const k = Math.min(0.55, far * 0.1);
          // A quick hand leaves a line and not a row of dots.
          const parts = Math.min(8, Math.ceil(far / 4));
          for (let n = 0; n < parts; n++) {
            const back = n / parts;
            engine.splat(
              (pointer.x - pointer.dx * back) * W,
              (pointer.y - pointer.dy * back) * H,
              (((pointer.dx * W) / dt) * 0.5) / parts,
              (((pointer.dy * H) / dt) * 0.5) / parts,
              H * 0.03,
              (r * k * 1.6) / parts,
              (g * k * 1.6) / parts,
              (b * k * 1.6) / parts,
            );
          }
        }
        if (pointer.idle) {
          for (let k = 0; k < 3; k++) {
            const a = time * (0.55 + k * 0.17) + k * 2.1;
            const x = W * (0.5 + 0.36 * Math.sin(a * 1.3 + k));
            const y = H * (0.5 + 0.33 * Math.sin(a * 1.9));
            const [r, g, b] = color(time * 0.25 + k);
            engine.splat(
              x,
              y,
              Math.cos(a * 1.3 + k) * H * 0.16,
              Math.cos(a * 1.9) * H * 0.16,
              H * 0.028,
              r * 0.24,
              g * 0.24,
              b * 0.24,
            );
          }
        }
        engine.step(step, swirl, 0.24);
      });
      if (!texture) return;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        0,
        0,
        W * 3,
        H * 3,
        gl.RGBA,
        gl.FLOAT,
        new Float32Array(engine.memory.buffer, engine.dye(), W * H * 36),
      );
      glow.begin();
      paint.use({ px: [1 / (W * 3), 1 / (H * 3)] }, { t: texture });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      glow.end({ bloom: 0.55, cut: 0.7 });
    },
    facts: () => [
      { label: 'cells of ink', value: many(W * H * 9) },
      { label: 'to move all the liquid', value: String(clock) },
    ],
    dispose() {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
};
