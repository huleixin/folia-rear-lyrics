import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  build: {
    lib: {
      entry: 'src/huayuEngineEntry.ts',
      formats: ['es'],
      fileName: () => 'huayu-engine.mjs',
    },
    outDir: '../dist-huayu',
    emptyOutDir: true,
    target: 'chrome120',
    minify: false,
    sourcemap: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
