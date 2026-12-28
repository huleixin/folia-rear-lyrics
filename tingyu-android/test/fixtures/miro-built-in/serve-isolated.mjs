
import {build} from 'vite';
import path from 'node:path';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import http from 'node:http';
const here=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(here,'../../..');
const output=path.resolve(process.env.TEMP??'.','miro-isolated-output');
await fs.mkdir(output,{recursive:true});
await build({
 configFile:false,root,logLevel:'warn',plugins:[{name:'miro-explicit-test-boundaries',enforce:'pre',resolveId(source,importer){
   if(source.endsWith('/VisualizerShell')&&importer?.includes('/miro/'))return path.join(here,'isolated-Host.tsx');
   if(source.endsWith('/useStageRenderQuality')&&importer?.includes('/miro/'))return path.join(here,'isolated-quality.ts');
   if(source.endsWith('/useVisualizerSettingsStore'))return path.join(here,'isolated-store.ts');
 }}],
 resolve:{alias:{'@':path.join(root,'src'),'@tingyu':path.join(root,'src')}},
 build:{outDir:output,emptyOutDir:false,minify:false,rollupOptions:{input:path.join(here,'isolated.html')}}
});
const mime={'.js':'text/javascript','.html':'text/html','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp'};
const server=http.createServer(async(req,res)=>{
 try{const p=path.resolve(output,'.'+new URL(req.url,'http://127.0.0.1').pathname);if(!p.startsWith(output+path.sep))throw Error('outside');
 const b=await fs.readFile(p);res.writeHead(200,{'Content-Type':mime[path.extname(p)]??'application/octet-stream'});res.end(b);
 }catch(e){res.writeHead(404);res.end('not found');}
});
server.listen(4393,'127.0.0.1',()=>console.log('ISOLATED-READY'));
