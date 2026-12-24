import { fileURLToPath } from 'node:url';
import sitemap from '@astrojs/sitemap';
import svelte from '@astrojs/svelte';
import { defineConfig } from 'astro/config';
import { brand } from './src/brand.ts';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  site: brand.site,
  trailingSlash: 'always',
  server: { port: 4480 },
  integrations: [svelte(), sitemap()],
  vite: {
    build: { assetsInlineLimit: 0 },
    resolve: { alias: { '@': at('./src'), '@kit': at('./kit') } },
    ssr: { noExternal: ['texuli', /^@texuli\//] },
  },
});
