import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  build: {
    lib: {
      entry: 'src/zhaixingEngineEntry.ts',
      formats: ['es'],
      fileName: () => 'zhaixing-engine.mjs',
    },
    outDir: 'dist-zhaixing',
    emptyOutDir: true,
    target: 'chrome120',
    minify: false,
    sourcemap: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
