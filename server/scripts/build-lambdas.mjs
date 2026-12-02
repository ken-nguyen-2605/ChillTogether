import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __dirname = dirname(fileURLToPath(import.meta.url));
const serverRoot = resolve(__dirname, '..');

const LAMBDA_HANDLERS = [
  { name: 'auth', entry: 'src/frameworks-and-drivers/lambda/auth.handler.ts' },
  { name: 'media', entry: 'src/frameworks-and-drivers/lambda/media.handler.ts' },
  { name: 'rooms', entry: 'src/frameworks-and-drivers/lambda/rooms.handler.ts' },
  { name: 'realtime', entry: 'src/frameworks-and-drivers/lambda/realtime.handler.ts' },
];

for (const fn of LAMBDA_HANDLERS) {
  const outdir = resolve(serverRoot, 'dist', 'lambdas', fn.name);
  mkdirSync(outdir, { recursive: true });

  await build({
    entryPoints: [resolve(serverRoot, fn.entry)],
    outfile: resolve(outdir, 'index.mjs'),
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'esm',
    minify: true,
    sourcemap: true,
    banner: {
      js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
    },
  });

  console.log(`Bundled Lambda: dist/lambdas/${fn.name}/index.mjs`);
}
