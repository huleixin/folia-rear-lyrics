import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {THIRD_BATCH_METADATA} from '../../shared/workshopThirdBatch.mjs';
// Verify that real background surfaces and no-lyric text can complete paused handoffs.
const out=resolve(process.argv[2]);await mkdir(out,{recursive:true});
const selected=process.argv[3];const report=[];
const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader-webgl','--enable-webgl','--ignore-gpu-blocklist']});
try {
 for(const meta of Object.values(THIRD_BATCH_METADATA)){
  if(selected&&selected!==meta.slug)continue;
  for(const mode of ['empty','textOff']){
   const page=await browser.newPage({viewport:{width:765,height:462},deviceScaleFactor:1});const errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
   try {
    await page.goto(`http://127.0.0.1:4183/test/fixtures/workshop-third-batch/render.html?stage=${meta.slug}&target=rear&${mode}=1`);
    await page.waitForFunction(()=>document.body.dataset.ready==='true'||document.body.dataset.failed==='true',{}, {timeout:6000});
    if(await page.evaluate(()=>document.body.dataset.failed==='true'))throw Error('surface-failed');
    await page.waitForTimeout(250);const before=await page.screenshot({path:resolve(out,meta.slug+'-'+mode+'.png')});
    await page.waitForTimeout(200);if(!before.equals(await page.screenshot()))throw Error('paused-surface-changing');
    if(errors.length)throw Error(errors.join('; '));
    const fallback=await page.locator('[data-workshop-empty]').evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect();return {text:node.innerText,left:r.left,top:r.top,width:r.width,height:r.height};}));
    if(mode==='empty'&&(!fallback.length||fallback[0].left<765*.24||!fallback[0].text.includes('静默歌曲信息')))throw Error('fallback-missing-or-outside-safe-area');
    report.push({slug:meta.slug,mode,ok:true,fallback});
   } catch(error) {report.push({slug:meta.slug,mode,ok:false,error:String(error),errors});await page.screenshot({path:resolve(out,meta.slug+'-'+mode+'-failed.png')});}
   finally {await page.close();}
  }
 }
} finally {await browser.close();await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2));}
console.log(JSON.stringify(report));if(report.some(row=>!row.ok))process.exitCode=1;
