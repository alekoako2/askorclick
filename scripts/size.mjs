/** Fails when an entry is bigger than docs/design.md says, minified and gzipped. */
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

const limits = [
  { name: 'askorclick', entry: 'dist/core/index.js', limit: 6 * 1024, external: [] },
  {
    name: 'askorclick/react',
    entry: 'dist/react/index.js',
    limit: 2 * 1024,
    external: ['react', 'react/jsx-runtime', '../core/*'],
  },
];

let tooBig = false;
for (const { name, entry, limit, external } of limits) {
  const { outputFiles } = await build({
    entryPoints: [entry],
    bundle: true,
    minify: true,
    write: false,
    format: 'esm',
    external,
    logLevel: 'error',
  });
  const size = gzipSync(outputFiles[0].contents).length;
  tooBig ||= size > limit;
  console.log(`${name}: ${size} bytes of ${limit}${size > limit ? ', too big!' : ''}`);
}
process.exit(tooBig ? 1 : 0);
