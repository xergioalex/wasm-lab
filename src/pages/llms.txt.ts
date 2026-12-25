import type { APIRoute } from 'astro';
import { brand } from '@/brand.ts';
import { scenes } from '@/scenes/index.ts';

export const GET: APIRoute = () =>
  new Response(`# ${brand.name}

> ${brand.description}

A lab by ${brand.author.name} (${brand.author.url}). The article that goes with it, in English and Spanish: ${brand.article}

- The scenes need a browser with WebAssembly. Without one, each section below says what the scene does.
- The code is MIT: ${brand.repository}
- How much a trip between JavaScript and WebAssembly costs, measured: ${brand.repository}/tree/main/experiments/wasm-border

## Scenes

${scenes
  .map(
    (scene) => `### [${scene.title}](${brand.site}/${scene.slug}/)

${scene.line} ${scene.how} ${scene.why}`,
  )
  .join('\n\n')}
`);
