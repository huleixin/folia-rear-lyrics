import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url),{buildSync}=require('esbuild');
// Bundle exactly the same local entry as wrangler. Its v4 route references reviewed
// shared validators one level outside protected-workshop, so the old flat manual
// module list is no longer representative.
export const protectedWorkerModules=buildSync({entryPoints:[fileURLToPath(new URL('./worker.mjs',import.meta.url))],bundle:true,write:false,platform:'browser',format:'esm',target:'es2022'}).outputFiles.map(o=>({type:'ESModule',path:'worker.mjs',contents:o.text}));
