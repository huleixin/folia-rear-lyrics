import {rolldown} from 'rolldown';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
// visual-check.mjs - dedicated offline process, no production auth, data or network.
const root=process.cwd();
const bundle=await rolldown({input:resolve(root,'test/fixtures/workshop-scenes/render.tsx'),platform:'browser',resolve:{alias:{'@':resolve(root,'src'),'@tingyu':resolve(root,'src')}},transform:{jsx:'react-jsx',define:{'import.meta.env.DEV':'false','import.meta.env.PROD':'true','process.env.NODE_ENV':'"production"'}}});
const script=await bundle.generate({format:'esm',inlineDynamicImports:true});
const html=readFileSync(resolve(root,'test/fixtures/workshop-scenes/render.html'),'utf8').replace('./render.tsx','/render.js');
const server=createServer((req,res)=>{if(req.url==='/render.js'){res.setHeader('Content-Type','application/javascript');res.end(script.output[0].code);}else if(req.url?.startsWith('/test/fixtures/workshop-scenes/render.html')){res.setHeader('Content-Type','text/html');res.end(html);}else {res.statusCode=404;res.end();}});
let browser;
try{
 await new Promise((ok,fail)=>{server.once("error",fail);server.listen(4188,"127.0.0.1",ok)});
 browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,headless:true,args:['--no-sandbox']});
 const page=await browser.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')console.error(m.text())});
 await page.route('**/*',route=>{const host=new URL(route.request().url()).hostname;return host==='127.0.0.1'||host==='localhost'?route.continue():route.abort()});
 await mkdir('test-results/workshop-scene-previews',{recursive:true});
 for(const scene of ['aurora','sunset'])for(const target of ['front','rear','thumbnail']){
  const size=target==='front'?{width:393,height:852}:target==='rear'?{width:526,height:462}:{width:320,height:200};
  await page.setViewportSize(size);
  await page.goto('http://127.0.0.1:4188/test/fixtures/workshop-scenes/render.html?scene='+scene+'&target='+target);
  await page.locator('body[data-ready=true]').waitFor({timeout:90000});
  const canvas=page.locator('canvas[data-workshop-stage="ext:qa.'+scene+'"]');
  assert.equal(await canvas.getAttribute('data-workshop-word'),'1');
  const result=await canvas.evaluate(c=>{const x=c.getContext('2d');return {alpha:[x.getImageData(2,2,1,1).data[3],x.getImageData(c.width-3,c.height-3,1,1).data[3]],pixel:[...x.getImageData(2,2,1,1).data],dim:[c.width,c.height]};});
  assert.deepEqual(result.alpha,[255,255]);console.log(scene,target,result);
  await page.screenshot({path:'test-results/workshop-scene-previews/'+scene+'-'+target+'.png'});
  if(target==='thumbnail'){
   const image=await canvas.evaluate(c=>{const p=document.createElement('canvas');p.width=320;p.height=200;p.getContext('2d').drawImage(c,0,0,320,200);return p.toDataURL('image/webp',.76)});
   await writeFile('test-results/workshop-scene-previews/'+scene+'.webp',Buffer.from(image.split(',')[1],'base64'));
  }
 }
 assert.deepEqual(errors,[]);console.log('6 actual renderer views passed');
}finally{await browser?.close();await new Promise(ok=>server.close(ok))}
