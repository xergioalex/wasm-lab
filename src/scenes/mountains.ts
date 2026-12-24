import { Glow, makeTexture, openGL, Program, perspective, SCREEN } from '@/lib/gl.ts';
import { Clock, type Create, load, many } from '@/lib/scene.ts';

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

const SKY = `vec3 sky(vec3 d){ float h = max(d.y,0.); vec3 sun = normalize(vec3(-1.,.42,-.6));
  float s = max(dot(d,sun),0.);
  return mix(vec3(.95,.52,.34),vec3(.10,.16,.42),pow(min(h*2.6,1.),.55))*.62 + vec3(1.,.62,.3)*(pow(s,8.)*.35+pow(s,900.)*14.); }`;

export const create: Create = async (canvas, { small }) => {
  const gl = openGL(canvas);
  const engine = await load('mountains');
  const n = small ? 320 : 512;
  let seed = 21;
  engine.init(n, seed);
  const glow = new Glow(gl, true);
  const ground = new Program(
    gl,
    `layout(location=0) in vec2 p; uniform mat4 view; uniform sampler2D t; uniform float n; out vec3 at; out vec2 where;
    void main(){ where = p; float h = texelFetch(t,ivec2(p*n),0).r; at = vec3(p.x-.5,h,p.y-.5); gl_Position = view*vec4(at,1.); }`,
    `in vec3 at; in vec2 where; out vec4 o; uniform sampler2D t; uniform float n, time, reach; uniform vec3 eye; uniform vec2 hand; ${SKY}
    vec4 get(vec2 p){ vec2 q = clamp(p*n,vec2(0.),vec2(n-1.001)); ivec2 i = ivec2(q); vec2 f = fract(q);
      return mix(mix(texelFetch(t,i,0),texelFetch(t,i+ivec2(1,0),0),f.x),mix(texelFetch(t,i+ivec2(0,1),0),texelFetch(t,i+ivec2(1,1),0),f.x),f.y); }
    float hash(vec2 p){ return fract(sin(dot(p,vec2(12.98,78.23)))*43758.54); }
    void main(){ float e = 1./n; vec4 c = get(where);
      vec3 m = normalize(vec3(get(where-vec2(e,0.)).r-get(where+vec2(e,0.)).r, 2.*e, get(where-vec2(0.,e)).r-get(where+vec2(0.,e)).r));
      float steep = 1.-m.y, h = c.r;
      vec3 rock = mix(vec3(.20,.17,.17),vec3(.36,.30,.27),hash(floor(where*n*.5)));
      vec3 grass = mix(vec3(.08,.17,.05),vec3(.17,.23,.07),hash(floor(where*n)));
      vec3 col = mix(vec3(.55,.45,.30),grass,smoothstep(.022,.04,h));
      col = mix(col,rock,smoothstep(.20,.36,steep)); col = mix(col,rock*.9,smoothstep(.13,.2,h));
      col = mix(col,vec3(.92,.95,1.),smoothstep(.185,.225,h+m.y*.03-.03)*smoothstep(.42,.25,steep));
      col = mix(col,vec3(.46,.36,.24),clamp(c.b*.35,0.,.45));
      vec3 sun = normalize(vec3(-1.,.42,-.6)), v = normalize(eye-at);
      float light = max(dot(m,sun),0.)*c.a;
      vec3 lit = col*(vec3(2.7,1.95,1.35)*light+vec3(.20,.27,.46)*(.45+.55*m.y));
      float wet = smoothstep(.55,2.4,c.g);
      vec3 water = mix(vec3(.02,.13,.20),sky(reflect(-v,normalize(m+vec3(0.,2.,0.)))),.42)+vec3(.05,.22,.30)*wet;
      lit = mix(lit,water,wet*.85);
      if(h<.0015) discard;
      float d = length(where-hand); lit += vec3(.45,.35,1.)*(smoothstep(.006,0.,abs(d-reach))*.8+smoothstep(reach,0.,d)*.10);
      float far = length(eye-at); lit = mix(lit,sky(normalize(at-eye+vec3(0.,.1,0.)))*.8,1.-exp(-far*far*.10));
      o = vec4(lit,1.); }`,
  );
  const back = new Program(
    gl,
    SCREEN,
    `in vec2 uv; out vec4 o; uniform vec3 eye, right, up, ahead; uniform vec2 lens; uniform float time; ${SKY}
    float w(vec2 p){ return sin(p.x*60.+p.y*23.+time*1.3)*.4+sin(p.y*83.-time*1.7+p.x*37.)*.35+sin(p.x*141.-p.y*97.+time*2.3)*.25; }
    void main(){ vec3 d = normalize(ahead+right*(uv.x*2.-1.)*lens.x+up*(uv.y*2.-1.)*lens.y); vec3 c = sky(d);
      if(d.y<-.002){ float t = -eye.y/d.y; vec2 p = eye.xz+d.xz*t; float e=.002; float calm = exp(-t*1.1);
        vec3 m = normalize(vec3((w(p)-w(p+vec2(e,0.)))*.045*calm,.05,(w(p)-w(p+vec2(0.,e)))*.045*calm));
        float f = .04+.96*pow(1.-max(dot(-d,m),0.),5.);
        vec3 r = reflect(d,m); r.y = abs(r.y); vec3 sea = mix(vec3(.012,.06,.10),sky(r),clamp(f*1.1,0.,1.));
        c = mix(sea,sky(vec3(d.x,.02,d.z)),1.-exp(-t*t*.03)); }
      o = vec4(c,1.); }`,
  );
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const points = new Float32Array(n * n * 2);
  for (let k = 0; k < n * n; k++) {
    points[k * 2] = ((k % n) + 0.01) / n;
    points[k * 2 + 1] = (Math.floor(k / n) + 0.01) / n;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const faces = new Uint32Array((n - 1) * (n - 1) * 6);
  let at = 0;
  for (let y = 0; y < n - 1; y++)
    for (let x = 0; x < n - 1; x++) {
      const k = y * n + x;
      faces.set([k, k + n, k + 1, k + 1, k + n, k + n + 1], at);
      at += 6;
    }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, faces, gl.STATIC_DRAW);
  const texture = makeTexture(gl, n, n, gl.RGBA32F, gl.FLOAT, gl.NEAREST);

  let hand = 'raise';
  let storm = 35;
  let angle = 0.6;
  let aspect = 1;
  let fallen = 0;
  const clock = new Clock();
  let where: [number, number] | null = null;
  /** While the hand is down it works on one level, or it would climb its own mountain. */
  let level: number | null = null;

  return {
    controls: [
      {
        kind: 'choice',
        id: 'hand',
        label: 'Your hand',
        value: hand,
        options: [
          { value: 'raise', label: 'Raises mountains' },
          { value: 'dig', label: 'Digs' },
          { value: 'rain', label: 'Brings a storm' },
        ],
      },
      {
        kind: 'dial',
        id: 'storm',
        label: 'Rain everywhere',
        value: storm,
        min: 0,
        max: 100,
        step: 1,
      },
      { kind: 'action', id: 'new', label: 'New island' },
    ],
    resize(w, h) {
      aspect = w / h;
      glow.resize(w, h);
    },
    set(id, value) {
      if (id === 'hand') hand = String(value);
      if (id === 'storm') storm = Number(value);
      if (id === 'new') {
        seed += 13;
        fallen = 0;
        engine.init(n, seed);
      }
    },
    frame(time, dt, pointer) {
      if (!pointer.down) angle += dt * 0.07;
      const away = 1.02 * Math.max(1, 1.35 / aspect);
      const eye: V3 = [
        Math.cos(angle) * away,
        0.42 * Math.max(1, 1.2 / aspect),
        Math.sin(angle) * away,
      ];
      const ahead = unit(sub([0, 0.05, 0], eye));
      const right = unit(cross(ahead, [0, 1, 0]));
      const up = cross(right, ahead);
      const fov = 0.72;
      const tall = Math.tan(fov / 2);
      const lens: [number, number] = [tall * aspect, tall];
      const p = perspective(fov, aspect, 0.02, 12);
      const m = [
        right[0],
        up[0],
        -ahead[0],
        0,
        right[1],
        up[1],
        -ahead[1],
        0,
        right[2],
        up[2],
        -ahead[2],
        0,
        -dot(right, eye),
        -dot(up, eye),
        dot(ahead, eye),
        1,
      ];
      const view = Array.from({ length: 16 }, (_, k) => {
        let sum = 0;
        for (let i = 0; i < 4; i++)
          sum += (p[(k % 4) + i * 4] as number) * (m[(k >> 2) * 4 + i] as number);
        return sum;
      });
      // Where the pointer touches the ground: walk along its ray.
      where = null;
      if (!pointer.down) level = null;
      if (!pointer.idle) {
        const [sx, sy] = [(pointer.x * 2 - 1) * lens[0], (1 - pointer.y * 2) * lens[1]];
        const d = unit(
          [0, 1, 2].map(
            (k) => (ahead[k] as number) + (right[k] as number) * sx + (up[k] as number) * sy,
          ) as V3,
        );
        for (let t = 0.3; t < 3; t += 0.008) {
          const x = eye[0] + d[0] * t + 0.5;
          const z = eye[2] + d[2] * t + 0.5;
          if (x < 0 || z < 0 || x > 1 || z > 1) continue;
          if (eye[1] + d[1] * t < (level ?? engine.height(x, z))) {
            where = [x, z];
            if (pointer.down) level ??= engine.height(x, z);
            break;
          }
        }
      }
      const drops = Math.round(storm * (small ? 8 : 18));
      clock.run(() => {
        engine.rain(drops, 0, 0, 2);
        fallen += drops;
        if (where && pointer.down) {
          if (hand === 'rain') {
            engine.rain(1600, where[0], where[1], 0.08);
            fallen += 1600;
          } else
            engine.raise(
              where[0],
              where[1],
              0.14,
              (hand === 'raise' ? 1 : -1) * Math.min(dt, 0.04) * 0.13,
            );
        }
        engine.shade(0.6, 0.36);
      });
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        0,
        0,
        n,
        n,
        gl.RGBA,
        gl.FLOAT,
        new Float32Array(engine.memory.buffer, engine.cells(), n * n * 4),
      );
      glow.begin();
      back.use({ eye, right, up, ahead, lens, time });
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST);
      ground.use(
        { view, n, time, eye, hand: where ?? [-9, -9], reach: hand === 'rain' ? 0.08 : 0.14 },
        { t: texture },
      );
      gl.bindVertexArray(vao);
      gl.drawElements(gl.TRIANGLES, faces.length, gl.UNSIGNED_INT, 0);
      glow.end({ bloom: 0.35, cut: 1, light: 1.05 });
    },
    facts: () => [
      { label: 'drops so far', value: many(fallen) },
      { label: 'of rain per picture', value: String(clock) },
    ],
    dispose() {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
};
