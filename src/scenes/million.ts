import { Glow, openGL, Program, perspective } from '@/lib/gl.ts';
import { Clock, type Create, drawWord, load, many } from '@/lib/scene.ts';

const SHAPES = [
  ['word', 'Word'],
  ['1', 'Galaxy'],
  ['3', 'Knot'],
  ['2', 'Planet'],
  ['4', 'DNA'],
  ['5', 'Sea'],
] as const;
/** How much every form leans toward the eye. */
const LEAN: Record<string, number> = { word: 0, 1: 0.62, 2: 0.3, 3: 0, 4: 0.15, 5: 0.5 };

export const create: Create = async (canvas, { small }) => {
  const gl = openGL(canvas);
  const engine = await load('million');
  const count = small ? 1 << 18 : 1 << 20;
  engine.init(count, 11);
  const glow = new Glow(gl);
  const program = new Program(
    gl,
    `layout(location=0) in vec4 p; uniform mat4 view; uniform vec4 turn; uniform float size, hue; out vec3 color;
    vec3 tint(float t){ return .5+.5*cos(6.2832*(t+vec3(.0,.33,.60))); }
    void main(){ vec3 q = p.xyz*4.; float speed = p.w*4.;
      q = vec3(q.x*turn.x+q.z*turn.y, q.y, q.z*turn.x-q.x*turn.y);
      q = vec3(q.x, q.y*turn.z-q.z*turn.w, q.z*turn.z+q.y*turn.w);
      gl_Position = view*vec4(q-vec3(0.,0.,3.2),1.);
      gl_PointSize = clamp(size/gl_Position.w,1.,6.);
      float r = length(p.xyz)*4.;
      vec3 calm = mix(vec3(.42,.28,1.), vec3(.05,.75,1.), smoothstep(.1,1.5,r));
      calm = mix(calm, tint(hue+r*.35+p.x*.7), .45);
      color = mix(calm, vec3(1.,.45,.16), clamp(speed*.42,0.,1.)) * (1.+speed*.8) * clamp(3.2/gl_Position.w,.4,1.8); }`,
    `in vec3 color; out vec4 o; uniform float power; void main(){ vec2 d = gl_PointCoord-.5; o = vec4(color*power*smoothstep(.5,.1,length(d)),1.); }`,
  );
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, count * 8, gl.STREAM_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.SHORT, true, 0, 0);

  let shape = 'word';
  let word = 'WASM';
  let language = 'wasm';
  let tour = true;
  let changed = 0;
  let lean = 0;
  let spin = 0;
  let aspect = 1;
  let boom = 0;
  const clock = new Clock();

  const go = () => {
    if (shape === 'word')
      new Uint8Array(engine.memory.buffer, engine.mask(), 1024 * 256).set(
        drawWord(word, 1024, 256),
      );
    engine.shape(shape === 'word' ? 0 : Number(shape));
  };
  await document.fonts.load('900 100px "Inter Variable"');
  go();

  /** The same step, line by line, on the same memory. It is here to be fair, and to be beaten. */
  const lists = () =>
    Array.from(
      { length: 9 },
      (_, k) => new Float32Array(engine.memory.buffer, engine.list(k), count),
    );
  let shared: Float32Array[] = [];
  let packed = new Int16Array(0);
  const refresh = () => {
    if (packed.buffer === engine.memory.buffer) return;
    shared = lists();
    packed = new Int16Array(engine.memory.buffer, engine.packed(), count * 4);
  };
  function stepInJavaScript(
    dt: number,
    time: number,
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    push: number,
    radius: number,
  ) {
    const [px, py, pz, vx, vy, vz, gx, gy, gz] = shared as [
      Float32Array,
      Float32Array,
      Float32Array,
      Float32Array,
      Float32Array,
      Float32Array,
      Float32Array,
      Float32Array,
      Float32Array,
    ];
    const drag = Math.exp(-2.6 * dt);
    const spring = 7 * dt;
    const inverse = 1 / (radius * radius);
    const force = push * dt;
    const swirl = 0.35 * dt * Math.sin(time * 0.7);
    const scale = 32767 / 4;
    const cut = (v: number) => Math.max(-32768, Math.min(32767, v));
    for (let i = 0; i < count; i++) {
      let x = px[i] as number;
      let y = py[i] as number;
      let z = pz[i] as number;
      let rx = x - ox;
      let ry = y - oy;
      let rz = z - oz;
      const along = rx * dx + ry * dy + rz * dz;
      rx -= along * dx;
      ry -= along * dy;
      rz -= along * dz;
      const near = Math.max(0, 1 - (rx * rx + ry * ry + rz * rz) * inverse);
      const f = force * near * near;
      const nx = drag * ((vx[i] as number) + ((gx[i] as number) - x) * spring + rx * f + z * swirl);
      const ny = drag * ((vy[i] as number) + ((gy[i] as number) - y) * spring + ry * f);
      const nz = drag * ((vz[i] as number) + ((gz[i] as number) - z) * spring + rz * f - x * swirl);
      x += nx * dt;
      y += ny * dt;
      z += nz * dt;
      vx[i] = nx;
      vy[i] = ny;
      vz[i] = nz;
      px[i] = x;
      py[i] = y;
      pz[i] = z;
      const o = i * 4;
      packed[o] = cut(x * scale);
      packed[o + 1] = cut(y * scale);
      packed[o + 2] = cut(z * scale);
      packed[o + 3] = cut(Math.sqrt(nx * nx + ny * ny + nz * nz) * scale);
    }
  }

  return {
    controls: [
      {
        kind: 'choice',
        id: 'shape',
        label: 'Shape',
        value: shape,
        options: SHAPES.map(([value, label]) => ({ value, label })),
      },
      { kind: 'text', id: 'word', label: 'Your word', value: word, max: 12 },
      {
        kind: 'choice',
        id: 'language',
        label: 'Who moves them',
        value: 'wasm',
        options: [
          { value: 'wasm', label: 'WebAssembly' },
          { value: 'js', label: 'JavaScript' },
        ],
      },
    ],
    resize(w, h) {
      aspect = w / h;
      glow.resize(w, h);
    },
    set(id, value) {
      if (id === 'language') {
        language = String(value);
        clock.clear();
        return;
      }
      tour = false;
      if (id === 'word') {
        word = String(value).trim() || 'WASM';
        shape = 'word';
      } else shape = String(value);
      go();
    },
    frame(time, dt, pointer) {
      if (tour && time - changed > 7) {
        if (changed > 0) {
          const at = SHAPES.findIndex(([value]) => value === shape);
          shape = (SHAPES[(at + 1) % SHAPES.length] as (typeof SHAPES)[number])[0];
          go();
        }
        changed = time;
      }
      lean += ((LEAN[shape] ?? 0) - lean) * Math.min(1, dt * 2);
      if (shape === 'word') {
        spin = Math.atan2(Math.sin(spin), Math.cos(spin));
        spin += (Math.sin(time * 0.5) * 0.32 - spin) * Math.min(1, dt * 3);
      } else spin += dt * 0.32;
      const fov = 2 * Math.atan(Math.tan(0.45) * Math.max(1, 1.55 / aspect));
      const view = perspective(fov, aspect, 0.05, 30);
      // The ray of the pointer, turned into the space of the particles.
      let mx = pointer.x;
      let my = pointer.y;
      if (pointer.idle) {
        mx = 0.5 + 0.34 * Math.sin(time * 0.8);
        my = 0.5 + 0.16 * Math.sin(time * 1.7);
      }
      const tall = Math.tan(fov / 2);
      const back = (x: number, y: number, z: number): [number, number, number] => {
        const [cl, sl, cs, ss] = [Math.cos(lean), Math.sin(lean), Math.cos(spin), Math.sin(spin)];
        const y1 = y * cl + z * sl;
        const z1 = z * cl - y * sl;
        return [x * cs - z1 * ss, y1, x * ss + z1 * cs];
      };
      let [dx, dy, dz] = back((mx * 2 - 1) * tall * aspect, (1 - my * 2) * tall, -1);
      const length = Math.hypot(dx, dy, dz);
      dx /= length;
      dy /= length;
      dz /= length;
      const [ox, oy, oz] = back(0, 0, 3.2);
      if (pointer.pressed) boom = 1;
      boom = Math.max(0, boom - dt * 5);
      const push = pointer.down ? -60 : 70 + boom * 900;
      const radius = boom > 0 ? 1.3 : pointer.down ? 0.9 : 0.36;
      refresh();
      const args = [
        Math.min(dt, 0.033),
        time,
        ox,
        oy,
        oz,
        dx,
        dy,
        dz,
        boom > 0.6 ? 900 : push,
        radius,
      ] as const;
      clock.run(() => (language === 'wasm' ? engine.step(...args) : stepInJavaScript(...args)));
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, packed);
      glow.begin();
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      const scale = Math.sqrt(
        ((gl.drawingBufferWidth * gl.drawingBufferHeight) / 2e6) * (1048576 / count),
      );
      program.use({
        view,
        turn: [Math.cos(spin), Math.sin(spin), Math.cos(lean), Math.sin(lean)],
        size: 4.6 * scale,
        hue: time * 0.02,
        power: 0.085,
      });
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.POINTS, 0, count);
      glow.end({ bloom: 0.7, light: 1.15 });
    },
    facts: () => [
      { label: 'particles', value: many(count) },
      {
        label: `each step, in ${language === 'wasm' ? 'WebAssembly' : 'JavaScript'}`,
        value: String(clock),
      },
    ],
    dispose() {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
};
