import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
// Silent geometry/transition check: physical edge furniture, camera-safe subtitle.
const out=resolve(process.argv[2]);await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true}),rows=[];
try{
 for(const [target,width,height]of [['front',393,852],['rear',306,185],['rear',765,462]])for(const marquee of ['bands','frame']){
  const key=`${target}-${width}-${marquee}`,page=await browser.newPage({viewport:{width,height}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='warning'&&m.text().includes('[cinerama]'))errors.push(m.text());});
  await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
  const step=async t=>{await page.evaluate(t=>window.workshopFixture.step(t),t);await page.evaluate(()=>new Promise(r=>requestAnimationFrame(r)));};
  const geometry=()=>page.evaluate(()=>{
   const root=document.querySelector('[data-cinerama-layer]'),bands=root?.querySelector('[data-cinerama-bands]');
   const body=root?.querySelector('[data-cinerama-content]');
   const reading=document.querySelector('[data-workshop-reading]');
   return {root:root?.getBoundingClientRect().toJSON(),bands:bands?.getBoundingClientRect().toJSON(),
    content:body?.getBoundingClientRect().toJSON(),reading:reading?.getBoundingClientRect().toJSON(),
    kind:bands?.getAttribute('data-cinerama-bands'),fullRibbonChildren:document.querySelector('[data-cinerama-full-ribbon]')?.children.length};
  });
  const assertGeometry=(g,w,h)=>{
   if(!g.bands||!g.root)throw Error('missing live outer bands');
   const near=(a,b)=>Math.abs(a-b)<.6;
   if(!near(g.bands.left,0)||!near(g.bands.top,0)||!near(g.bands.width,w)||!near(g.bands.height,h))throw Error('furniture does not fill physical viewport');
   if(target==='rear'){
    if(!g.content||g.content.left<=w*.25||g.content.right>w||g.content.top<=0||g.content.bottom>=h)throw Error('main subtitle lost camera/clock/bottom avoidance');
    for(const field of ['left','top','width','height'])if(!near(g.content[field],g.reading[field]))throw Error('main subtitle no longer uses host reading rectangle');
   }else if(g.content)throw Error('rear-only reading wrapper appeared on front');
   if(g.fullRibbonChildren)throw Error('marquee was incorrectly mounted in crossed-ribbon host');
  };
  try{
   await page.goto(`http://127.0.0.1:4183/test/fixtures/workshop-third-batch/render.html?stage=cinerama&target=${target}&manual=1&marquee=${marquee}`);
   await page.waitForFunction(()=>window.workshopFixture);await page.waitForTimeout(120);await step(2.25);await step(2.25);
   await page.waitForFunction(()=>document.body.dataset.ready==='true');
   const before=await geometry();assertGeometry(before,width,height);
   await page.screenshot({path:resolve(out,key+'.png')});
   await page.evaluate(()=>{window.workshopFixture.pause(false);window.held=document.querySelector('[data-cinerama-layer]');});
   for(let n=0;n<45;n++){
    if(n===10)await page.evaluate(()=>window.workshopFixture.refresh());
    await step(3+n/30);
    // Hero chunks legitimately change as words advance; the line root must survive.
    if(!await page.evaluate(()=>window.held.isConnected&&window.held===document.querySelector('[data-cinerama-layer]')))throw Error('equivalent playback snapshots rebuilt the layer');
   }
   // Both outgoing and incoming furniture must stay full-panel throughout handoff.
   for(let n=0;n<25;n++){
    await step(4.8+n/30);
    const boxes=await page.locator('[data-cinerama-bands]').evaluateAll(ns=>ns.map(n=>({box:n.getBoundingClientRect().toJSON(),opacity:Number(getComputedStyle(n).opacity)})));
    if(!boxes.length||boxes.some(({box})=>Math.abs(box.width-width)>.6||Math.abs(box.height-height)>.6||Math.abs(box.left)>.6||Math.abs(box.top)>.6))throw Error('outer frame scaled/moved during transition');
    if(boxes.filter(b=>b.opacity>.01).length>1)throw Error('two marquee text rings overlapped during handoff');
   }
   await page.evaluate(()=>window.workshopFixture.pause(true));await step(7);await step(7);
   const a=await page.screenshot();await page.waitForTimeout(180);const b=await page.screenshot();
   if(!a.equals(b))throw Error('paused frame kept moving');
   await page.setViewportSize({width:width+31,height:height+19});await page.waitForTimeout(120);await step(7);await step(7);
   const resized=await geometry();assertGeometry(resized,width+31,height+19);
   await step(2.25);await step(2.25);assertGeometry(await geometry(),width+31,height+19);
   if(errors.length)throw Error(errors.join(';'));
   rows.push({key,ok:true,before,resized,steadyFrames:45,transitionFrames:25,pauseStable:true,seekAndResize:true});
  }catch(error){rows.push({key,ok:false,error:String(error),errors});await page.screenshot({path:resolve(out,key+'-failed.png')});}
  finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{await browser.close();await writeFile(resolve(out,'report.json'),JSON.stringify(rows,null,2));}
if(rows.some(row=>!row.ok))process.exitCode=1;
