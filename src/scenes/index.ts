import type { Create } from '@/lib/scene.ts';

/** The order of the visit. Every line is written to be read in two seconds. */
export const scenes = [
  {
    slug: 'million',
    title: 'One million',
    line: 'A million particles look for their place. Get in their way.',
    hint: 'Move to push them. Hold to pull them in.',
    how: 'Every particle has a place to go, a spring that pulls it there and your pointer in the middle. Rust, compiled to WebAssembly with SIMD, moves them four at a time: a million positions, a million speeds, every picture. Change “Who moves them” to run the same step in JavaScript, on the same memory, and look at the milliseconds.',
    why: 'The processor computes and the graphics card only draws the points.',
  },
  {
    slug: 'melt',
    title: 'Meltdown',
    line: 'Letters of jelly fall into the water. Then comes the lava.',
    hint: 'Stir it. Or choose a material and pour.',
    how: 'There is no animation here, only matter. Thousands of pieces give their speed and weight to a grid, the grid decides who pushes whom, and the pieces take the answer back. It is the Material Point Method, the same family of techniques used for the snow in animated films.',
    why: 'Several complete rounds of physics happen before each picture.',
  },
  {
    slug: 'blackhole',
    title: 'Black hole',
    line: 'Light tries to go straight. Gravity does not let it.',
    hint: 'Drag to turn around it. Scroll to get closer.',
    how: 'The engine follows light backwards, from your eye to where it was born, along the paths that relativity gives around a hole that does not turn. The arch above is not above: it is the gas that is behind, and its light came to you over the top. Lower the gravity to zero and the trick disappears.',
    why: 'The picture is cut into bands, and every core of your computer paints some of them with its own copy of the program.',
  },
  {
    slug: 'breed',
    title: 'Breeding programs',
    line: 'Every picture is a program that did not exist a second ago.',
    hint: 'Choose the one you like. The others will be its children.',
    how: 'The page invents a formula, writes the bytes of a WebAssembly program by hand and asks the browser to run it. No server and no compiler: some hundreds of bytes that go from nothing to painting. When you choose one, it has children with small errors, and you do the work of evolution.',
    why: 'Try to break a byte. The browser checks every program before it starts, and the sandbox is the reason to run code that nobody has read.',
  },
  {
    slug: 'ink',
    title: 'Liquid',
    line: 'Your screen was full of water all this time.',
    hint: 'Move your hand through it. Click to make it explode.',
    how: 'These are the equations of a real liquid, Navier-Stokes, solved in a simplified and stable form for the whole screen. The liquid carries the ink, and also carries itself: that is where the whirls come from.',
    why: 'Each point of ink is four numbers, and one SIMD instruction moves the four.',
  },
  {
    slug: 'drivers',
    title: 'Nobody taught them',
    line: 'Five hundred cars with empty heads. Give them a minute.',
    hint: 'Draw a road with your finger. They will learn it.',
    how: 'Each car sees seven distances and has a brain with ten neurons, filled by chance. Almost all of them crash. The ones that got further have children that are nearly the same, and the race starts again. Nobody wrote how to take a curve.',
    why: 'Put the time at “As fast as it can”: whole generations live and crash between two pictures.',
  },
  {
    slug: 'mountains',
    title: 'Ten thousand years of rain',
    line: 'Raise a mountain. The rain will take it away.',
    hint: 'Press on the island to raise the ground.',
    how: 'Every drop falls, runs downhill, takes some earth when it is fast and leaves it when it gets tired. That is the whole rule. Nobody drew the valleys or the rivers: they are what a lot of drops leave behind.',
    why: 'Hundreds of drops fall before each picture, one after the other, because each one changes the ground for the next.',
  },
] as const;

export type Slug = (typeof scenes)[number]['slug'];

export const creators: Record<Slug, () => Promise<{ create: Create }>> = {
  million: () => import('./million.ts'),
  melt: () => import('./melt.ts'),
  blackhole: () => import('./blackhole.ts'),
  breed: () => import('./breed.ts'),
  ink: () => import('./ink.ts'),
  drivers: () => import('./drivers.ts'),
  mountains: () => import('./mountains.ts'),
};
