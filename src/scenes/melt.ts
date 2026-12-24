import { dropTarget, Glow, makeTarget, openGL, Program, SCREEN, type Target } from '@/lib/gl.ts';
import { Clock, type Create, drawWord, load, many } from '@/lib/scene.ts';

export const create: Create = async (canvas, { small }) => {
  const gl = openGL(canvas);
  const engine = await load('melt');
  const glow = new Glow(gl);
  const max = small ? 12000 : 25000;
  const dots = new Program(
    gl,
    `layout(location=0) in vec4 p; uniform vec2 box; uniform float size, base; out vec4 color;
    vec3 tint(float t){ return .5+.5*cos(6.2832*(t+vec3(.0,.33,.67))); }
    void main(){ gl_Position = vec4(p.x/box.x*2.-1.,mix(base,1.,p.y/box.y)*2.-1.,0.,1.); gl_PointSize = size;
      float kind = floor(p.z), hue = fract(p.z);
      vec3 c = kind<.5 ? mix(vec3(.02,.20,.62),vec3(.35,.85,1.),clamp(p.w*.45,0.,1.)) : kind<1.5 ? pow(tint(hue*.8+.55),vec3(1.5))+.03 : mix(vec3(1.,.13,.01),vec3(1.,.62,.08),clamp(p.w*.6+hue*.4,0.,1.))*1.9;
      color = vec4(c, kind); }`,
    `in vec4 color; out vec4 o; void main(){ vec2 d = gl_PointCoord*2.-1.; float k = max(0.,1.-dot(d,d)); k*=k; o = vec4(color.rgb*k,k); }`,
  );
  const surface = new Program(
    gl,
    SCREEN,
    `in vec2 uv; out vec4 o; uniform sampler2D t; uniform vec2 px; uniform float time, ledge;
    float level(vec2 p){ return smoothstep(0.,3.6,texture(t,p).a); }
    void main(){ vec4 c = texture(t,uv);
      vec2 s = px*2.5; float h = level(uv);
      vec2 g = vec2(level(uv+vec2(s.x,0.))-level(uv-vec2(s.x,0.)), level(uv+vec2(0.,s.y))-level(uv-vec2(0.,s.y)));
      vec3 n = normalize(vec3(-g*1.9,.42));
      vec3 l = normalize(vec3(-.4,.75,.55)), base = c.rgb/max(c.a,1e-3);
      float in_ = smoothstep(.62,1.05,c.a);
      float light = .38+.75*max(dot(n,l),0.);
      float shine = pow(max(dot(reflect(-l,n),vec3(0.,0.,1.)),0.),38.);
      float rim = pow(1.-n.z,2.);
      float hot = smoothstep(1.2,1.8,base.r);
      vec3 body = base*mix(light,1.25,hot)+shine*.9*(1.-hot)+rim*base*.9;
      vec2 q = uv-vec2(.5,.35); vec3 back = mix(vec3(.030,.022,.075),vec3(.004,.004,.012),clamp(length(q)*1.5,0.,1.));
      back += vec3(.05,.03,.14)*smoothstep(0.,.6,c.a)*(1.-in_);
      back += vec3(.35,.25,1.)*exp(-abs(uv.y-ledge-.006)*420.)*.8*smoothstep(0.,.25,uv.x)*smoothstep(1.,.75,uv.x); if(uv.y<ledge) back*=smoothstep(-.1,1.,uv.y/ledge)*.8;
      o = vec4(mix(back,body,in_*step(ledge-.012,uv.y)),1.); }`,
  );
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, max * 16, gl.STREAM_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);

  /** The part of the screen under the floor, where the controls are. */
  const BASE = small ? 0.2 : 0.15;
  let W = 0;
  let H = 0;
  let film: Target | null = null;
  let hand = 'push';
  let word = 'WASM';
  let gravity = 'down';
  let show = 0;
  let next = 5;
  let now = 0;
  const clock = new Clock();

  const drop = () => {
    new Uint8Array(engine.memory.buffer, engine.mask(), 512 * 128).set(
      drawWord(word, 512, 128, true),
    );
    const wide = Math.min(W * 0.78, H * 2.6);
    engine.stamp(W / 2, H * 0.72, wide, 1);
    next = now + 6;
  };
  const start = () => {
    engine.clear();
    engine.block(3, 3, W - 4, H * 0.24, 0, 0.5);
    drop();
  };
  await document.fonts.load('900 100px "Inter Variable"');

  return {
    controls: [
      {
        kind: 'choice',
        id: 'hand',
        label: 'Your hand',
        value: hand,
        options: [
          { value: 'push', label: 'Pushes' },
          { value: '0', label: 'Pours water' },
          { value: '1', label: 'Throws jelly' },
          { value: '2', label: 'Spills lava' },
        ],
      },
      {
        kind: 'choice',
        id: 'gravity',
        label: 'Gravity',
        value: gravity,
        options: [
          { value: 'down', label: 'Down' },
          { value: 'none', label: 'Off' },
          { value: 'up', label: 'Up' },
          { value: 'spin', label: 'Spinning' },
        ],
      },
      { kind: 'text', id: 'word', label: 'Your word', value: word, max: 8 },
      { kind: 'action', id: 'again', label: 'Drop it again' },
    ],
    resize(w, h) {
      glow.resize(w, h);
      if (film) dropTarget(gl, film);
      film = makeTarget(gl, w, h);
      const tall = small ? 84 : 108;
      const wide = Math.round(Math.min(230, Math.max(48, (tall * w) / (h * (1 - BASE)))));
      if (tall === H && Math.abs(wide - W) < 6) return;
      W = wide;
      H = tall;
      engine.init(W, H, max, 5);
      start();
    },
    set(id, value) {
      if (id === 'hand') hand = String(value);
      if (id === 'gravity') gravity = String(value);
      if (id === 'word') {
        word = String(value).trim() || 'WASM';
        start();
      }
      if (id === 'again') start();
    },
    frame(time, dt, pointer) {
      now = time;
      const x = pointer.x * W;
      const y = ((1 - pointer.y - BASE) / (1 - BASE)) * H;
      const vx = (pointer.dx * W) / 0.45;
      const vy = (-pointer.dy * H) / (1 - BASE) / 0.45;
      const hue = (time * 0.13) % 1;
      if (pointer.idle && time > next) {
        // Alone in the room, it plays by itself.
        const side = show % 2 ? W * 0.85 : W * 0.15;
        const way = show % 2 ? -1 : 1;
        if (show % 4 === 3) drop();
        else engine.blob(side, H * 0.8, H * 0.1, way * 2.2, 0.8, show % 4 === 1 ? 2 : 1, hue);
        show++;
        next = time + 2.6;
      } else if (!pointer.idle) next = time + 5;
      if (hand === '1' && pointer.pressed) engine.blob(x, y, H * 0.085, vx * 0.3, vy * 0.3, 1, hue);
      if (hand !== 'push' && hand !== '1' && pointer.down)
        engine.blob(x, y, 2.4, vx * 0.2, vy * 0.2 - 0.6, Number(hand), Math.random());
      const angle =
        { down: -Math.PI / 2, up: Math.PI / 2, none: 0, spin: time * 0.9 }[gravity] ?? 0;
      const force = gravity === 'none' ? 0 : 0.3;
      const pushes = hand === 'push' && !pointer.idle;
      const limit = (v: number) => Math.max(-3, Math.min(3, v));
      const steps = dt > 0.024 ? 3 : 4;
      clock.run(() => {
        for (let k = 0; k < steps; k++)
          engine.step(
            0.11,
            Math.cos(angle) * force,
            Math.sin(angle) * force,
            pushes ? x : -999,
            y,
            limit(vx),
            limit(vy),
            H * (pointer.down ? 0.16 : 0.085),
          );
      });
      const count = engine.count();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferSubData(
        gl.ARRAY_BUFFER,
        0,
        new Float32Array(engine.memory.buffer, engine.out(), count * 4),
      );
      if (!film) return;
      gl.bindFramebuffer(gl.FRAMEBUFFER, film.frame);
      gl.viewport(0, 0, film.w, film.h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      dots.use({ box: [W, H], base: BASE, size: ((film.h * (1 - BASE)) / H) * 3.1 });
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.POINTS, 0, count);
      gl.disable(gl.BLEND);
      glow.begin();
      surface.use({ px: [1 / film.w, 1 / film.h], time, ledge: BASE }, { t: film.texture });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      glow.end({ bloom: 0.45, cut: 0.9 });
    },
    facts: () => [
      { label: 'pieces of matter', value: many(engine.count()) },
      { label: 'of physics per picture', value: String(clock) },
    ],
    dispose() {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
};
