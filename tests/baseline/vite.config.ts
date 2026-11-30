// Behaviour-baseline harness build (P1 · B0).
// Same pipeline as vite.web.config.ts (same vite, same asset handling), different entry:
// root = tests/baseline/harness, output = dist-baseline/.
import { defineConfig } from 'vite';
import path from 'node:path';

export default defineConfig({
  root: path.resolve(__dirname, 'harness'),
  base: './',
  publicDir: false,
  logLevel: 'warn',
  build: {
    outDir: path.resolve(__dirname, '../../dist-baseline'),
    emptyOutDir: true,
    assetsInlineLimit: 4096,
    // keep the harness readable when debugging a mismatch
    minify: false,
    sourcemap: true,
    // single chunk: guarantees boot.ts evaluates before every engine module
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
