import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
// Exercise the original painters at every 1/30-second step, including their actual
// line transition. Silent text only; the host clock is controlled, no fake audio.
const out=resolve(process.argv[2]);await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true}),report=[];
try{
 for(const slug of ['cinerama','huayu','visualizer-jump'])for(const [target,width,height]of [['front',393,852],['lsp',306,185],['lsp',765,462]]){
  if(process.argv[3]&&slug!==process.argv[3])continue;
  const key=`${slug}-${target}-${width}`,directory=resolve(out,key);await mkdir(directory,{recursive:true});
  const page=await browser.newPage({viewport:{width,height}}),errors=[],frames=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
  await page.addInitScript(()=>{
   window.glyphs=[];const original=CanvasRenderingContext2D.prototype.fillText;
   CanvasRenderingContext2D.prototype.fillText=function(text,x,y,...args){
    if(this.canvas.isConnected&&['静默','布局','校验'].includes(text)){
     const m=this.getTransform();window.glyphs.push({text,color:this.fillStyle,font:this.font,x:m.a*x+m.c*y+m.e,y:m.b*x+m.d*y+m.f,width:this.measureText(text).width*m.a});
     if(window.glyphs.length>60)window.glyphs.splice(0,30);
    }
    return original.call(this,text,x,y,...args);
   };
  });
  const step=async t=>{await page.evaluate(t=>window.workshopFixture.step(t),t);await page.evaluate(()=>new Promise(r=>requestAnimationFrame(r)));};
  try{
   await page.goto(`http://127.0.0.1:4183/test/fixtures/workshop-third-batch/render.html?stage=${slug}&target=${target}&host=${target}&manual=1&late=1`);
   await page.waitForFunction(()=>window.workshopFixture);await page.waitForTimeout(120);
   await step(2.25);await step(2.25);
   await page.evaluate(()=>window.workshopFixture.lyrics('full'));
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(r)));await step(2.25);await step(2.25);
   const hydration=await page.evaluate(slug=>slug==='huayu'?window.glyphs.length>0:document.querySelector('[data-workshop-third]')?.textContent.includes('静默'),slug);
   if(!hydration)throw Error('late lyric document never reached painter');
   await page.evaluate(()=>{window.workshopFixture.colors('rgbDark');window.workshopFixture.pause(false);});
   await step(2.3);await step(2.4);
   await page.evaluate(()=>{
    window.mountPoint=document.querySelector('[data-workshop-third]').firstElementChild.firstElementChild;
    window.added=0;const observer=new MutationObserver(records=>{for(const r of records)window.added+=r.addedNodes.length;});
    observer.observe(window.mountPoint,{childList:true,subtree:true});
   });
   for(let n=0;n<105;n++){
    const time=2.5+n/30;
    // Repeated equivalent native/React snapshots must not reset the painter.
    if(n===18||n===35)await page.evaluate(()=>window.workshopFixture.refresh());
    await step(time);
    const frame=await page.evaluate(slug=>{
     const surface=document.querySelector('[data-workshop-third]'),reading=surface.querySelector('[data-workshop-reading]');
     const chat=surface.querySelector('.lyrics-stage');
     return {sameMount:window.mountPoint.isConnected,added:window.added,opacity:chat?Number(getComputedStyle(chat).opacity):1,
      textLayers:(reading?.children.length??0)+(surface.querySelector('[data-cinerama-full-ribbon]')?.children.length??0)+(surface.querySelector('[data-cinerama-full-frame]')?.children.length??0),failed:!!surface.querySelector('.is-failed')||!!surface.dataset.workshopError,
      glyph:window.glyphs.at(-1),text:slug==='visualizer-jump'?surface.textContent.includes('布局'):undefined};
    },slug);
    frames.push({n,time,...frame});
    if(!frame.sameMount||frame.failed)throw Error('painter reset/failed during continuous playback');
    if(slug==='huayu'&&frame.opacity<.99)throw Error('chat opacity restarted at line boundary');
    if(slug==='cinerama'&&(!frame.textLayers||n<50&&frame.added>0))throw Error('cinerama rebuilt or lost live text between lyric boundaries');
    await page.screenshot({path:resolve(directory,`${String(n).padStart(3,'0')}.png`)});
   }
   // A real palette change and a host font adjustment must still reach the same painter.
   for(const scale of [1.35,3])for(const colors of ['light','rgbDark']){
    await page.evaluate(({scale,colors})=>{window.glyphs=[];window.workshopFixture.pause(true);window.workshopFixture.colors(colors);window.workshopFixture.font(scale);},{scale,colors});
    await step(2.75);await step(2.75);
    if(slug==='huayu'){
     const glyph=await page.evaluate(()=>window.glyphs.at(-1)),side=Math.min(width*.7*.06,height*.95*.08);
     const rect=target==='front'?{left:0,top:0,right:width,bottom:height}:{left:width*.28+side,top:height*.2055,right:width*.98-side,bottom:height*.7755};
     if(!glyph||glyph.x<rect.left-1||glyph.y<=rect.top||glyph.x+glyph.width>rect.right+1||glyph.y>=rect.bottom)throw Error('large font pushed the current message outside the reading viewport');
    }
    await page.screenshot({path:resolve(directory,`${colors}-font-${scale}.png`)});
   }
   if(errors.length)throw Error(errors.join(';'));
   report.push({key,ok:true,hydration,frames,errors});
  }catch(error){report.push({key,ok:false,error:String(error),frames,errors});await page.screenshot({path:resolve(directory,'failed.png')});}
  finally{await page.close();}
  console.log(JSON.stringify({key,ok:report.at(-1).ok,error:report.at(-1).error,frames:frames.length}));
 }
}finally{
 await browser.close();await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2));
 const gallery=report.map(r=>`<h2>${r.key} ${r.ok?'PASS':'FAIL'}</h2><div>${r.frames.map(f=>`<figure><img loading="lazy" src="${r.key}/${String(f.n).padStart(3,'0')}.png"><figcaption>${f.time.toFixed(3)}s</figcaption></figure>`).join('')}</div>`).join('');
 await writeFile(resolve(out,'index.html'),`<!doctype html><meta charset="utf-8"><title>静默逐帧校验</title><style>body{background:#14141b;color:#eee;font:14px sans-serif}div{display:flex;flex-wrap:wrap}figure{margin:5px}img{max-width:306px;max-height:360px}figcaption{text-align:center}</style>${gallery}`);
}
if(report.some(r=>!r.ok))process.exitCode=1;
