# Wasm Lab

Seven interactive scenes about what WebAssembly can do in a browser tab. Everything is computed on the visitor's own processor, live. Nothing is a video.

| Scene | What moves it |
| --- | --- |
| One million | 1,048,576 particles, four at a time with SIMD. The same step in JavaScript is one button away |
| Meltdown | Water, jelly and lava with a Material Point Method |
| Black hole | Light bent by gravity, painted by all the cores with one engine per worker |
| Breeding programs | The page writes WebAssembly bytes by hand, compiles them and lets you breed them |
| Liquid | Stable fluids (Navier-Stokes) with ink |
| Nobody taught them | 500 cars with small neural networks that evolve |
| Ten thousand years of rain | Erosion, drop by drop |

Live at [wasm.xergioalex.com](https://wasm.xergioalex.com). The article: [WebAssembly: The Quiet Guest in Your Browser](https://xergioalex.com/blog/why-webassembly-matters/) ([español](https://xergioalex.com/es/blog/why-webassembly-matters/)).

## Run it

```bash
pnpm install
pnpm run dev        # http://localhost:4480
pnpm run engines    # rebuild the Rust engines (needs Docker)
pnpm run test:e2e
node scripts/posters.mjs   # photograph the scenes for the home page
```

- `engines/`: the engines, in Rust with no dependencies. Their `.wasm` files are committed in `public/wasm/`.
- `src/scenes/`: one file per scene. It talks to the engine and draws the result with WebGL 2 or Canvas.
- `src/lib/assemble.ts`: the small WebAssembly assembler of "Breeding programs".
- `src/components/Theatre.svelte`: the frame around every scene, with [Texuli](https://texuli.com) controls.

- `experiments/wasm-border/`: how much it costs to cross between JavaScript and WebAssembly.

Every push to `main` publishes the site with GitHub Pages (`.github/workflows/deploy.yml`).

On a phone the scenes use fewer particles. Visitors who ask for less motion get a paused scene and a Play button.

MIT licensed.
