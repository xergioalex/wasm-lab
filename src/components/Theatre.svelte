<script lang="ts">
import { onMount } from 'svelte';
import { Button } from 'texuli/button';
import { Input } from 'texuli/input';
import { Slider } from 'texuli/slider';
import { ToggleGroup, ToggleGroupItem } from 'texuli/toggle';
import { Text } from 'texuli/typography';
import type { Control, Fact, Pointer, Scene } from '@/lib/scene.ts';
import { creators, type Slug } from '@/scenes/index.ts';

interface Props {
  slug: Slug;
  hint: string;
  /** On the home page the scene is the background of the title. */
  bare?: boolean;
  previous?: string;
  next?: string;
}
let { slug, hint, bare = false, previous, next }: Props = $props();

let canvas: HTMLCanvasElement;
let scene: Scene | null = null;
let controls = $state<Control[]>([]);
let facts = $state<Fact[]>([]);
let rate = $state(0);
let problem = $state('');
let ready = $state(false);
let paused = $state(false);
let hidden = $state(false);
let touched = $state(false);

const change = (control: Control, value: string | number) => {
  if ('value' in control) control.value = value as never;
  scene?.set(control.id, value);
};

onMount(() => {
  let alive = true;
  let handle = 0;
  let visible = true;
  let last = 0;
  let time = 0;
  let pictures = 0;
  let counted = 0;
  let touchedAt = -99;
  const pointer: Pointer = {
    x: 0.5,
    y: 0.5,
    dx: 0,
    dy: 0,
    down: false,
    pressed: false,
    idle: true,
    wheel: 0,
  };
  let old = { x: 0.5, y: 0.5 };
  const small = matchMedia('(pointer: coarse)').matches || innerWidth < 700;
  paused = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const place = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    pointer.x = (event.clientX - box.left) / box.width;
    pointer.y = (event.clientY - box.top) / box.height;
    touchedAt = time;
  };
  const move = (event: PointerEvent) => {
    // The first contact is a place, not a movement.
    const fresh = pointer.idle && !pointer.down;
    place(event);
    if (fresh) old = { x: pointer.x, y: pointer.y };
  };
  const down = (event: PointerEvent) => {
    if (event.button > 0) return;
    place(event);
    old = { x: pointer.x, y: pointer.y };
    pointer.down = true;
    pointer.pressed = true;
    touched = true;
    if (!bare) canvas.setPointerCapture(event.pointerId);
  };
  const up = () => {
    pointer.down = false;
  };
  const wheel = (event: WheelEvent) => {
    if (bare) return;
    event.preventDefault();
    pointer.wheel += event.deltaY;
    touchedAt = time;
  };
  const area: HTMLElement = bare ? (canvas.parentElement?.parentElement ?? canvas) : canvas;
  area.addEventListener('pointermove', move);
  area.addEventListener('pointerdown', down);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', wheel, { passive: false });

  const fit = () => {
    const ratio = Math.min(devicePixelRatio, small ? 1.5 : 1.25);
    const w = Math.max(2, Math.round(canvas.clientWidth * ratio));
    const h = Math.max(2, Math.round(canvas.clientHeight * ratio));
    if (canvas.width === w && canvas.height === h && ready) return;
    canvas.width = w;
    canvas.height = h;
    scene?.resize(w, h);
  };
  const draw = (stamp: number) => {
    handle = 0;
    if (!alive || !scene) return;
    const dt = Math.min(0.05, Math.max(0.001, (stamp - last) / 1000 || 0.016));
    last = stamp;
    if (!paused || !ready) {
      time += dt;
      pointer.idle = !pointer.down && time - touchedAt > 3;
      pointer.dx = pointer.x - old.x;
      pointer.dy = pointer.y - old.y;
      old = { x: pointer.x, y: pointer.y };
      try {
        scene.frame(time, dt, pointer);
      } catch (error) {
        problem = error instanceof Error ? error.message : String(error);
        return;
      }
      pointer.pressed = false;
      pointer.wheel = 0;
      pictures++;
      ready = true;
      if (stamp - counted > 500) {
        rate = Math.round((pictures * 1000) / (stamp - counted));
        pictures = 0;
        counted = stamp;
        facts = scene.facts();
        rate = Math.min(rate, scene.rate?.() ?? rate);
      }
    }
    ask();
  };
  const ask = () => {
    if (visible && !handle && alive) handle = requestAnimationFrame(draw);
  };
  const size = new ResizeObserver(fit);
  const sight = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? true;
    last = 0;
    if (visible) ask();
  });
  const key = (event: KeyboardEvent) => {
    if (bare || event.ctrlKey || event.metaKey || event.altKey) return;
    if ((event.target as HTMLElement).closest('input, button, a, [role="slider"], [role="radio"]'))
      return;
    if (event.key === ' ') {
      event.preventDefault();
      paused = !paused;
    } else if (event.key === 'h') hidden = !hidden;
    else if (event.key === 'ArrowRight' && next) location.href = next;
    else if (event.key === 'ArrowLeft' && previous) location.href = previous;
  };
  addEventListener('keydown', key);

  (async () => {
    try {
      const { create } = await creators[slug]();
      const made = await create(canvas, { small });
      if (!alive) return made.dispose();
      scene = made;
      controls = made.controls;
      fit();
      size.observe(canvas);
      sight.observe(canvas);
      ask();
    } catch (error) {
      problem = error instanceof Error ? error.message : String(error);
    }
  })();
  return () => {
    alive = false;
    cancelAnimationFrame(handle);
    size.disconnect();
    sight.disconnect();
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', up);
    removeEventListener('keydown', key);
    scene?.dispose();
  };
});
</script>

<div class="theatre" class:bare>
  <canvas bind:this={canvas} class:ready aria-label={`Interactive scene. ${hint}`} role="img"></canvas>
  {#if problem}
    <div class="problem"><Text weight="semibold">This scene could not start.</Text><Text size="sm" tone="muted">{problem}</Text></div>
  {/if}
  {#if !bare}
    {#if ready && !touched}<p class="hint" class:off={hidden}>{hint}</p>{/if}
    <div class="deck" class:off={hidden}>
      <div class="controls">
        {#each controls as control (control.id)}
          {#if control.kind === 'choice'}
            <div class="one">
              <span class="label" aria-hidden="true">{control.label}</span>
              <ToggleGroup aria-label={control.label} deselectable={false} wrap variant="outline" size="sm" value={control.value}
                onValueChange={(value) => { if (value) change(control, value as string); }}>
                {#each control.options as option (option.value)}
                  <ToggleGroupItem value={option.value}>{option.label}</ToggleGroupItem>
                {/each}
              </ToggleGroup>
            </div>
          {:else if control.kind === 'dial'}
            <div class="one dial">
              <Slider label={control.label} min={control.min} max={control.max} step={control.step} value={control.value} showValue
                onValueChange={(value) => change(control, Number(value))} />
            </div>
          {:else if control.kind === 'text'}
            <label class="one word">
              <span class="label">{control.label}</span>
              <Input size="sm" maxlength={control.max} value={control.value}
                oninput={(event: Event) => change(control, (event.currentTarget as HTMLInputElement).value)} />
            </label>
          {:else}
            <div class="one"><Button size="sm" variant="secondary" onclick={() => scene?.set(control.id, 1)}>{control.label}</Button></div>
          {/if}
        {/each}
      </div>
      <dl class="facts">
        {#each facts as fact (fact.label)}
          <div><dd>{fact.value}</dd><dt>{fact.label}</dt></div>
        {/each}
        {#if rate}<div><dd>{rate}</dd><dt>pictures per second</dt></div>{/if}
      </dl>
    </div>
    <div class="view">
      <Button size="sm" variant="ghost" aria-pressed={paused} onclick={() => { paused = !paused; }}>{paused ? 'Play' : 'Pause'}</Button>
      <Button size="sm" variant="ghost" aria-pressed={hidden} onclick={() => { hidden = !hidden; }}>{hidden ? 'Show controls' : 'Only the scene'}</Button>
    </div>
  {/if}
</div>

<style>
  .theatre { position: absolute; inset: 0; overflow: hidden; background: #05040b; }
  canvas { position: absolute; inset: 0; inline-size: 100%; block-size: 100%; opacity: 0; transition: opacity 0.6s; cursor: crosshair; touch-action: none; user-select: none; }
  .bare canvas { touch-action: pan-y; }
  canvas.ready { opacity: 1; }
  .hint {
    position: absolute; inset-inline: 0; inset-block-start: 4.75rem; margin: 0; text-align: center; pointer-events: none;
    font-weight: 600; color: #fff; text-shadow: 0 0 1rem #000, 0 0 0.25rem #000; padding-inline: 1rem;
  }
  .deck {
    position: absolute; inset-inline: 0; inset-block-end: 0; display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between;
    gap: 0.9rem 2rem; padding: 4rem 1.25rem 1.1rem; pointer-events: none;
    background: linear-gradient(transparent, rgb(5 4 11 / 0.82) 55%);
  }
  .theatre:not(.bare)::before {
    content: ''; position: absolute; z-index: 1; inset-inline: 0; inset-block-start: 0; block-size: 9rem; pointer-events: none;
    background: linear-gradient(rgb(5 4 11 / 0.75), transparent);
  }
  .hint, .view { z-index: 2; }
  .off { display: none; }
  .controls { display: flex; flex-wrap: wrap; align-items: end; gap: 0.75rem 1.5rem; }
  .one { pointer-events: auto; }
  .label { display: block; font-size: 0.8rem; font-weight: 600; margin-block-end: 0.3rem; color: var(--tx-foreground); }
  .dial { inline-size: 12rem; }
  .word { inline-size: 8.5rem; }
  .facts { display: flex; flex-wrap: wrap; gap: 0.5rem 1.6rem; margin: 0; font-variant-numeric: tabular-nums; }
  .facts div { display: grid; }
  dd { margin: 0; font-size: 1.3rem; font-weight: 700; line-height: 1.15; color: #fff; }
  dt { font-size: 0.78rem; color: #c9c4ea; }
  .view { position: absolute; inset-block-start: 0.7rem; inset-inline-end: 1rem; display: flex; gap: 0.25rem; }
  .problem { position: absolute; inset: 0; display: grid; place-content: center; text-align: center; padding: 2rem; }
  @media (max-width: 700px) {
    .deck { display: grid; grid-template-columns: minmax(0, 1fr); padding: 2.5rem 0 0.7rem; gap: 0.6rem; }
    .deck.off { display: none; }
    .controls { flex-wrap: nowrap; overflow-x: auto; padding-inline: 0.9rem; pointer-events: auto; scrollbar-width: none; }
    .one { flex: none; }
    .one :global([role='group']), .one :global([role='radiogroup']) { flex-wrap: nowrap; }
    .dial { inline-size: 9.5rem; }
    .facts { flex-wrap: nowrap; gap: 1.1rem; padding-inline: 0.9rem; }
    dd { font-size: 0.95rem; }
    dt { font-size: 0.68rem; line-height: 1.2; }
    .hint { inset-block-start: 4rem; }
    .view :global(button:last-child) { display: none; }
  }
</style>
