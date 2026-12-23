import { defineConfig } from 'vite';

// Moonfall 是纯 Canvas2D 舞台，无 Three/WebGL 依赖；只内联 moonfall* 与字体替身。
export default defineConfig({
  publicDir: false,
  build: {
    lib: {
      entry: 'src/moonfallEngineEntry.ts',
      formats: ['es'],
      fileName: () => 'moonfall-engine.mjs',
    },
    outDir: 'dist-moonfall',
    emptyOutDir: true,
    target: 'chrome120',
    minify: false,
    sourcemap: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
