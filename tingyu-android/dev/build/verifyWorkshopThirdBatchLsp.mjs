import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {THIRD_BATCH_METADATA} from '../../shared/workshopThirdBatch.mjs';
// Silent, offline regression through FixedThirdBatch: actual LSP clock/bottom rules,
// independent full paint geometry, bounded Canvas chat UI, pause and seek.
const out=resolve(process.argv[2]);await mkdir(out,{recursive:true});
const report=[],browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader-webgl','--enable-webgl','--ignore-gpu-blocklist']});
try{
 for(const {slug} of Object.values(THIRD_BATCH_METADATA)){
  if(process.argv[3]&&slug!==process.argv[3])continue;
  for(const mode of ['normal','long','empty','textOff']){
   const page=await browser.newPage({viewport:{width:765,height:462}}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
   try{
    await page.goto(`http://127.0.0.1:4183/test/fixtures/workshop-third-batch/render.html?host=lsp&stage=${slug}&${mode}=1`);
    await page.waitForFunction(()=>document.body.dataset.ready==='true'||document.body.dataset.failed==='true',{},{timeout:10000});
    if(await page.evaluate(()=>document.body.dataset.failed==='true'))throw Error('surface-failed');
    await page.waitForTimeout(150);
    const geometry=await page.evaluate(slug=>{
     const surface=document.querySelector('[data-workshop-third]'),paint=surface.firstElementChild,r=paint.getBoundingClientRect();
     const reading={left:246.33,top:94.941,width:471.24,height:263.34};
     const full=Math.abs(r.left)<.02&&Math.abs(r.top)<.02&&Math.abs(r.width-765)<.02&&Math.abs(r.height-462)<.02;
     const layers=[...surface.querySelectorAll('[data-workshop-reading]')].map(n=>n.getBoundingClientRect().toJSON());
     const layersCorrect=layers.every(b=>Math.abs(b.left-reading.left)<.03&&Math.abs(b.top-reading.top)<.03&&Math.abs(b.width-reading.width)<.03&&Math.abs(b.height-reading.height)<.03);
     const canvas=surface.querySelector('canvas'),box=canvas?.getBoundingClientRect();
     let outsideChatPixels=0;
     if(slug==='huayu'&&canvas){const ctx=canvas.getContext('2d'),d=ctx.getImageData(0,0,canvas.width,canvas.height).data;
      for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){
       const cx=x*765/canvas.width,cy=y*462/canvas.height;
       if(cx<reading.left-2||cx>reading.left+reading.width+2||cy<reading.top-2||cy>reading.top+reading.height+2){if(d[(y*canvas.width+x)*4+3]>0)outsideChatPixels++;}
      }
     }
     let waveTextFits=true;
     if(slug==='wave-light'){
      const column=surface.querySelector('[data-workshop-reading]').children[1],line=column.firstElementChild,b=line.getBoundingClientRect();
      waveTextFits=!b.width||b.left>=reading.left-.1&&b.top>=reading.top-.1&&b.right<=reading.left+reading.width+.1&&b.bottom<=reading.top+reading.height+.1;
     }
     return {full,layersCorrect,layers,reading,canvasBox:box?.toJSON(),outsideChatPixels,waveTextFits,fixed:surface.querySelector('[data-fixed-stage]')?.getAttribute('data-fixed-stage')};
    },slug);
    if(!geometry.full||!geometry.layersCorrect||geometry.outsideChatPixels||!geometry.waveTextFits||geometry.fixed!==`workshop-${slug}-fixed`)throw Error('geometry '+JSON.stringify(geometry));
    if(geometry.canvasBox&&(geometry.canvasBox.width!==765||geometry.canvasBox.height!==462))throw Error('canvas shrunk into reading box');
    const first=await page.screenshot({path:resolve(out,`${slug}-${mode}.png`)});
    await page.waitForTimeout(180);if(!first.equals(await page.screenshot()))throw Error('paused-pixels-changing');
    if(mode==='normal'||mode==='long'){
     for(const [time,line] of [[7,'1'],[2.25,'0']]){await page.evaluate(t=>window.workshopFixture.seek(t),time);await page.waitForFunction(l=>document.querySelector('[data-fixed-stage]')?.getAttribute('data-fixed-line')===l,line);}
    }
    if(errors.length)throw Error(errors.join(';'));
    report.push({slug,mode,ok:true,geometry});
   }catch(e){report.push({slug,mode,ok:false,error:String(e),errors});await page.screenshot({path:resolve(out,`${slug}-${mode}-failed.png`)});}
   finally{await page.close();}
   console.log(JSON.stringify(report.at(-1)));
  }
 }
}finally{await browser.close();await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2));}
if(report.some(r=>!r.ok))process.exitCode=1;
