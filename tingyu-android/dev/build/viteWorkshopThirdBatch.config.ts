import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
// Isolated renderer verification: avoids initializing application services or scanning other probes.
export default defineConfig({
 root:path.resolve(import.meta.dirname,'../..'),plugins:[react()],
 resolve:{alias:{'@':path.resolve(import.meta.dirname,'../../src')}},
 server:{host:'127.0.0.1',port:4182,strictPort:true},
 optimizeDeps:{noDiscovery:true,include:['react','react-dom/client','framer-motion']},
 build:{outDir:'D:/tingyu/tmp/workshop-third-batch/browser-dist',emptyOutDir:false,rollupOptions:{input:path.resolve(import.meta.dirname,'../../test/fixtures/workshop-third-batch/render.html')}},
});
