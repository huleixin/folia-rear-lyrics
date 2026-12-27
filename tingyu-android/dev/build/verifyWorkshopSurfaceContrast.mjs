import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const out=resolve(process.argv[2]);await mkdir(out,{recursive:true});const rows=[];
const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader-webgl','--enable-webgl','--ignore-gpu-blocklist']});
try{
 for(const fallback of [false,true])for(const [target,width,height]of [['front',393,852],['lsp',306,185]])for(const colors of ['light','washedLight','hexDark']){
  const key=`cocteau-${fallback?'2d':'gl'}-${target}-${colors}`,page=await browser.newPage({viewport:{width,height}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
  if(fallback)await page.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(kind,...args){return kind==='webgl2'?null:original.call(this,kind,...args);};});
  try{
   await page.goto(`http://127.0.0.1:4183/test/fixtures/workshop-third-batch/render.html?stage=cocteau-dreams&host=${target}`);
   await page.waitForFunction(()=>document.body.dataset.ready==='true'||document.body.dataset.failed==='true',{},{timeout:10000});
   if(await page.evaluate(()=>document.body.dataset.failed==='true'))throw Error('surface-failed');
   await page.evaluate(c=>window.workshopFixture.colors(c),colors);await page.waitForTimeout(180);
   const png=await page.screenshot({path:resolve(out,key+'.png')});
   const pixels=await page.evaluate(async base64=>{
    const img=new Image();img.src='data:image/png;base64,'+base64;await img.decode();const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;const g=canvas.getContext('2d');g.drawImage(img,0,0);const d=g.getImageData(0,0,canvas.width,canvas.height).data;
    let dark=0,bright=0;for(let i=0;i<d.length;i+=4){const l=d[i]*.2126+d[i+1]*.7152+d[i+2]*.0722;if(l<100)dark++;if(l>100)bright++;}return{dark,bright};
   },png.toString('base64'));
   const minimum=Math.max(10,width*height*.00015);
   if(colors!=='hexDark'&&pixels.dark<minimum||colors==='hexDark'&&pixels.bright<minimum)throw Error('no readable foreground pixels '+JSON.stringify(pixels));
   if(errors.length)throw Error(errors.join(';'));
   rows.push({key,ok:true,pixels});
  }catch(error){rows.push({key,ok:false,error:String(error),errors});}
  finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
 // The default first plan is the crossed collage. The next plan is a different
 // treatment; both its camera-safe reading bounds and the front layout stay intact.
 for(const [target,width,height]of [['front',393,852],['lsp',306,185],['lsp',765,462]]){
  const key=`cinerama-ribbon-only-${target}-${width}`,page=await browser.newPage({viewport:{width,height}});
  try{
   await page.goto(`http://127.0.0.1:4183/test/fixtures/workshop-third-batch/render.html?stage=cinerama&host=${target}`);
   await page.waitForFunction(()=>document.body.dataset.ready==='true');
   const collage=await page.evaluate(()=>{const n=document.querySelector('[data-cinerama-full-ribbon]');return{children:n.children.length,box:n.getBoundingClientRect().toJSON()};});
   if(target==='lsp'&&(!collage.children||collage.box.left!==0||collage.box.top!==0||collage.box.width!==width||collage.box.height!==height))throw Error('crossed collage not full panel');
   if(target==='front'&&collage.children)throw Error('front ribbon was moved into rear full-panel host');
   await page.screenshot({path:resolve(out,key+'-collage.png')});
   await page.evaluate(()=>window.workshopFixture.seek(7));await page.waitForFunction(()=>document.querySelector('[data-workshop-stage]')?.getAttribute('data-workshop-line')==='1');
   const other=await page.evaluate(()=>{const full=document.querySelector('[data-cinerama-full-ribbon]'),reading=document.querySelector('[data-cinerama-content]')??document.querySelector('[data-workshop-reading]');return{fullChildren:full.children.length,readingChildren:reading.children.length,box:reading.getBoundingClientRect().toJSON()};});
   if(other.fullChildren||!other.readingChildren||target==='lsp'&&(other.box.width>=width||other.box.left<=0))throw Error('other treatment lost its reading viewport');
   await page.screenshot({path:resolve(out,key+'-other.png')});rows.push({key,ok:true,collage,other});
  }catch(error){rows.push({key,ok:false,error:String(error)});}
  finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{await browser.close();await writeFile(resolve(out,'report.json'),JSON.stringify(rows,null,2));}
if(rows.some(row=>!row.ok))process.exitCode=1;
