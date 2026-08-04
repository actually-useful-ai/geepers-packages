import { defineConfig } from 'tsup';

const shared = {
  target: 'es2020' as const,
  splitting: false,
  sourcemap: true,
  minify: false,
};

export default defineConfig([
  {
    ...shared,
    entry: { index: 'src/index.ts' },
    format: ['esm', 'cjs'],
    dts: true,
    clean: true,
  },
  {
    ...shared,
    entry: { 'index.iife': 'src/index.ts' },
    format: ['iife'],
    globalName: 'GChat',
    clean: false,
  },
  {
    ...shared,
    entry: { cli: 'src/server/cli.ts' },
    format: ['esm'],
    clean: false,
  },
]);
