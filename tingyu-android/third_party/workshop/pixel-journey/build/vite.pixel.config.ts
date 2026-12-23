import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  build: {
    lib: {
      entry: 'src/pixelEngineEntry.ts',
      formats: ['es'],
      fileName: () => 'pixel-engine.mjs',
    },
    outDir: 'dist-pixel',
    emptyOutDir: true,
    target: 'chrome120',
    minify: false,
    sourcemap: false,
  },
});
