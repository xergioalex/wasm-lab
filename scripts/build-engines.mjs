/** Compiles every engine in the pinned container and copies it to the site. */
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, statSync } from 'node:fs';

process.chdir(new URL('..', import.meta.url).pathname);
execFileSync('./toolchain/run', ['cargo', 'build', '--release', '--offline'], { stdio: 'inherit' });
mkdirSync('public/wasm', { recursive: true });
for (const name of ['million', 'melt', 'ink', 'blackhole', 'mountains', 'drivers']) {
  const from = `.cache/target/wasm32-unknown-unknown/release/${name}.wasm`;
  copyFileSync(from, `public/wasm/${name}.wasm`);
  console.log(name, statSync(from).size, 'bytes');
}
