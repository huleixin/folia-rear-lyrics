import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {THIRD_BATCH_METADATA} from '../../shared/workshopThirdBatch.mjs';
// Actual silent browser render of all fixed engines. This script never contacts production.
const out=resolve(process.argv[2]??'test-results/workshop-third-batch');await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader-webgl','--enable-webgl','--ignore-gpu-blocklist']});
const report=[];
try{
 for(const [id,meta] of Object.entries(THIRD_BATCH_METADATA)){
  if(process.argv[3]&&meta.slug!==process.argv[3])continue;
  for(const target of ['front','rear','thumbnail']){
   const page=await browser.newPage({viewport:target==='front'?{width:393,height:852}:target==='rear'?{width:765,height:462}:{width:320,height:200},deviceScaleFactor:1});
   console.log('rendering',meta.slug,target);const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',route=>['127.0.0.1','localhost'].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());
   try{
    await page.goto(`http://127.0.0.1:4183/test/fixtures/workshop-third-batch/render.html?stage=${meta.slug}&target=${target}`,{waitUntil:'domcontentloaded',timeout:60000});
    await page.waitForFunction(()=>document.body.dataset.ready==='true'||document.body.dataset.failed==='true',{},{timeout:30000});
    const failed=await page.evaluate(()=>document.body.dataset.failed==='true');if(failed)throw Error('surface-failed');
    await page.waitForTimeout(200);
    const first=await page.screenshot({path:resolve(out,meta.slug+'-'+target+'.png')});
    await page.waitForTimeout(180);const paused=await page.screenshot();
    if(!first.equals(paused))throw Error('paused-pixels-continue-changing');
    if(target==='thumbnail'){
     const encoded=await page.evaluate(async png=>{
      const img=new Image();img.src='data:image/png;base64,'+png;await img.decode();
      const canvas=document.createElement('canvas');canvas.width=320;canvas.height=200;const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
      return canvas.toDataURL('image/webp',.72).split(',')[1];
     },first.toString('base64'));
     await mkdir(resolve(out,'previews'),{recursive:true});await writeFile(resolve(out,'previews',meta.slug+'.webp'),Buffer.from(encoded,'base64'));
    }
    const evidence=await page.locator('[data-workshop-stage="'+id+'"]').first().evaluate(el=>({tag:el.tagName,width:el.clientWidth,height:el.clientHeight,line:el.dataset.workshopLine,word:el.dataset.workshopWord,time:el.dataset.workshopLyricTime,text:el.innerText?.slice(0,100)}));
    if(evidence.width<=0||evidence.height<=0||evidence.line!=='0')throw Error('invalid-surface-evidence');
    await page.evaluate(()=>window.workshopFixture.seek(7));
    await page.waitForFunction(()=>document.querySelector('[data-workshop-stage]')?.getAttribute('data-workshop-line')==='1');
    await page.evaluate(()=>window.workshopFixture.seek(2.25));
    await page.waitForFunction(()=>document.querySelector('[data-workshop-stage]')?.getAttribute('data-workshop-line')==='0');
    await page.evaluate(()=>window.workshopFixture.enable(false));
    await page.evaluate(()=>window.workshopFixture.seek(7));await page.waitForTimeout(120);
    const hiddenTime=await page.locator('[data-workshop-stage]').first().getAttribute('data-workshop-lyric-time');
    if(hiddenTime!=='2.250')throw Error('disabled-renderer-updated');
    await page.evaluate(()=>window.workshopFixture.enable(true));await page.waitForFunction(()=>document.querySelector('[data-workshop-stage]')?.getAttribute('data-workshop-line')==='1');
    if(errors.length)throw Error(errors.join('; '));
    const row={id,target,ok:true,pausePixelHash:createHash('sha256').update(paused).digest('hex'),hiddenStopped:true,evidence};report.push(row);console.log(JSON.stringify(row));
   }catch(e){const row={id,target,ok:false,error:String(e),errors};report.push(row);await page.screenshot({path:resolve(out,meta.slug+'-'+target+'-failed.png')}).catch(()=>{});console.log(JSON.stringify(row));}
   finally{await page.close();}
  }
 }
}finally{await browser.close();await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2));}
if(report.some(r=>!r.ok))process.exitCode=1;
