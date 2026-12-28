// SPDX-License-Identifier: AGPL-3.0-only
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,dirname,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
// Real local-only browser evidence, silent synthetic lyrics; no music or external resources.
const base=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
const out=resolve(process.argv[2]??'D:/tingyu/tmp/sandglint-verification');
await mkdir(out,{recursive:true});
const html=`<!doctype html><meta charset="utf-8"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#dca6b7}#stage{position:absolute;inset:0}</style><div id="stage"></div><script type="module">
import activate from '/upstream/sandglint/client.mjs';
import {defaults} from '/upstream/sandglint/stageMeta.mjs';
const events={frame:new Set(),resize:new Set(),change:new Set()};
const subs=(key,fn)=>{events[key].add(fn);return()=>events[key].delete(fn)};
const title='合成测试';
let time=1.7,paused=false,power=0.25,trans=false,dpr=1,rear=false,staticMode=false,showText=true;
let settings={...defaults},dispose,lines,entry,coverUrl=null;
const makeLine=(text,start,end,translation)=>{
  const chars=Array.from(text),step=(end-start)/chars.length;
  return {fullText:text,startTime:start,endTime:end,translation,words:chars.map((c,i)=>({text:c,startTime:start+i*step,endTime:start+(i+1)*step}))};
};
const regular=[makeLine('星河沿着风缓缓闪耀',1,4.6,'Synthetic A'),makeLine('穿越夜色触摸微光',6.8,10.1,'Synthetic B'),makeLine('愿所有漫长旅途都被温柔光芒照亮',11.6,15.5,'Synthetic C')];
lines=regular;
const stage=document.getElementById('stage');
const ctx={get lines(){return lines},seed:'sandglint-fixture',song:{id:'synthetic',title,artist:'Synthetic'},get staticMode(){return staticMode},
 get staticLineIndex(){return 0},lyricTime:{get:()=>time},getLineIndex:()=>lines.findIndex(line=>time>=line.startTime&&time<=line.endTime),
 isPaused:()=>paused,getDuration:()=>20,getTheme:()=>({primaryColor:'#f5f5f8',accentColor:'#86bab9',wordColors:[{word:'星河',color:'#ecbd7d'}]}),
 getDisplay:()=>({lyricsFontScale:1,showText,showSubtitleTranslation:true}),
 getCoverUrl:()=>coverUrl,getSettings:()=>settings,getSurface:()=>({transparent:trans,target:rear?'rear':'front',dprLimit:dpr,
 safeArea:rear?{left:innerWidth*.34,top:innerHeight*.19,width:innerWidth*.66,height:innerHeight*.58}:{left:0,top:0,width:innerWidth,height:innerHeight}}),
 audio:{getPower:()=>power,getBands:()=>({bass:power,treble:.4})},
 onFrame:fn=>subs('frame',fn),onResize:fn=>subs('resize',fn),onChange:fn=>subs('change',fn),
 requestFrame:()=>{for(const f of events.frame)f(time*1000)}
};
const pump=()=>{
 for(const f of events.change)f();
 for(const f of events.frame)f(time*1000);
};
window.fixture={mount(opts={}){
 if(dispose)dispose();
 time=opts.time??1.7;paused=opts.paused??false;rear=opts.rear??false;power=opts.power??.25;trans=opts.transparent??false;showText=opts.showText??true;staticMode=opts.staticMode??false;
 settings={...defaults,...opts.settings};coverUrl=opts.cover??null;
 lines=opts.lines==='empty'?[]:opts.lines==='long'?[regular[2]]:regular;
 if(opts.forceFallback){
 const original=HTMLCanvasElement.prototype.getContext;
 HTMLCanvasElement.prototype.getContext=function(type,...args){return type==='webgl2'?null:original.call(this,type,...args)};
 dispose=entry.mount(stage,ctx);HTMLCanvasElement.prototype.getContext=original;
 }else dispose=entry.mount(stage,ctx);
 pump();
 },set(opts={}){
  if('time'in opts)time=opts.time;if('power'in opts)power=opts.power;if('paused'in opts)paused=opts.paused;
  if('transparent'in opts)trans=opts.transparent;if('showText'in opts)showText=opts.showText;
  if('settings'in opts)settings={...settings,...opts.settings};
  pump();
 },probe(){
 const r=document.querySelector('[data-sandglint-root]'),b=r?.querySelector('canvas'),c=r?.querySelector('[data-sandglint-lyrics]'),rect=c?.getBoundingClientRect(),g=c?.getContext('2d');
 let alpha=0,opaque=0;
 if(g){const px=g.getImageData(0,0,c.width,c.height).data;for(let i=3;i<px.length;i+=4){if(px[i]>1)alpha++;if(px[i]>=240)opaque++;}}
 let bgAlpha=[];
 if(r?.dataset.sandglintBackend==='webgl2'&&b){
  const gl=b.getContext('webgl2'),p=new Uint8Array(4);
  for(const x of [.02,.18,.5,.85,.98]){gl.readPixels(Math.round(x*(b.width-1)),Math.round(b.height*.52),1,1,gl.RGBA,gl.UNSIGNED_BYTE,p);bgAlpha.push([...p]);}
 }
 return {backend:r?.dataset.sandglintBackend,error:r?.dataset.sandglintFallback,line:r?.dataset.sandglintLine,time:r?.dataset.sandglintTime,bg:[b?.width,b?.height],textRect:rect&&{x:rect.x,y:rect.y,width:rect.width,height:rect.height},alpha,opaque,bgAlpha,subscribers:Array.from(Object.values(events),s=>s.size)};
 },dispose(){dispose?.();dispose=null;return {children:stage.children.length,subscribers:Array.from(Object.values(events),s=>s.size)}}};
activate({registries:{visualizers:{register:value=>entry=value}},theme:{resolveFontStack:()=>'"Microsoft YaHei",sans-serif',resolveFontWeight:()=>700}});
window.fixture.mount();
</script>`;
const srv=createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,'http://localhost').pathname;
    if(path==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);return;}
    const file=resolve(base,'.'+decodeURIComponent(path));
    if(!file.startsWith(base+sep)||extname(file)!=='.mjs'){res.writeHead(403);res.end();return;}
    const data=await readFile(file);res.setHeader('Content-Type','text/javascript; charset=utf-8');res.end(data);
  }catch(e){res.writeHead(404);res.end(String(e));}
});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+srv.address().port;
const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader-webgl','--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});
const report=[];
const hash=buf=>createHash('sha256').update(buf).digest('hex');
try{
 if(!process.argv.includes('--motion'))for(const item of [
  {name:'front-wide',viewport:{width:1280,height:720},rear:false},
  {name:'front-portrait',viewport:{width:393,height:852},rear:false},
  {name:'lsp-rear',viewport:{width:765,height:462},rear:true},
  {name:'compact-rear',viewport:{width:230,height:200},rear:true},
  {name:'transparent-rear',viewport:{width:526,height:462},rear:true,transparent:true},
  {name:'fallback',viewport:{width:526,height:462},rear:true,forceFallback:true}
 ]){
  const page=await browser.newPage({viewport:item.viewport,deviceScaleFactor:1});const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>new URL(route.request().url()).origin===url?route.continue():route.abort());
  try{
   await page.goto(url);await page.waitForFunction(()=>window.fixture);
   await page.evaluate(opts=>window.fixture.mount(opts),item);
   const first=await page.evaluate(()=>window.fixture.probe());
   assert.equal(first.backend,item.forceFallback?'canvas2d':'webgl2',first.error);
   assert.equal(first.line,'0');assert.ok(first.alpha>30,'foreground alpha expected');
   if(item.rear)assert.ok(first.textRect.x>=item.viewport.width*0.33&&first.textRect.y>=item.viewport.height*.185,'safe reading rect');
   const snapshots=[];
   const times=[1.08,2.25,3.55,4.59,5.3,6.82,8.92,10.6,12.8];
   for(const time of times){
    const probe=await page.evaluate(t=>{window.fixture.set({time:t,power:t===3.55?.95:.25});return window.fixture.probe()},time);
    assert.ok(probe.alpha>20,'no gap at '+time);assert.equal(probe.backend,first.backend);
    if(!item.forceFallback&&!item.transparent)assert.ok(probe.bgAlpha.every(p=>p[3]===255),'full physical viewport opaque at time '+time);
    const png=await page.screenshot({path:resolve(out,item.name+'-'+time+'.png')});
    snapshots.push({time,line:probe.line,pixels:probe.alpha,hash:hash(png)});
   }
   assert.ok(new Set(snapshots.map(v=>v.hash)).size>=times.length-1,'animated frames distinct');
   await page.evaluate(()=>window.fixture.set({time:7.3,paused:true}));const a=await page.screenshot();
   await page.waitForTimeout(200);const b=await page.screenshot();assert.equal(hash(a),hash(b),'pause freeze');
   const seek=await page.evaluate(()=>{window.fixture.set({time:2.25});return window.fixture.probe()});assert.equal(seek.line,'0');
   const hidden=await page.evaluate(()=>{window.fixture.set({showText:false});return window.fixture.probe()});assert.equal(hidden.alpha,0);
   const end=await page.evaluate(()=>window.fixture.dispose());assert.equal(end.children,0);assert.deepEqual(end.subscribers,[0,0,0]);
   assert.equal(errors.length,0,errors.join('; '));
   report.push({name:item.name,ok:true,first,snapshots,paused:true,seek:seek.line,dispose:end});
  }catch(e){report.push({name:item.name,ok:false,error:String(e),errors});await page.screenshot({path:resolve(out,item.name+'-failed.png')}).catch(()=>{});}
  finally{await page.close();}
 }
 if(process.argv.includes('--motion')){
  const page=await browser.newPage({viewport:{width:526,height:462},deviceScaleFactor:1});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>new URL(route.request().url()).origin===url?route.continue():route.abort());
  try{
   await page.goto(url);await page.waitForFunction(()=>window.fixture);
   const sequences=[];
   for(const power of [0,1]){
    await page.evaluate(p=>window.fixture.mount({rear:true,time:1.0,power:p}),power);
    const metrics=await page.evaluate(p=>{
     const samples=[],started=performance.now();
     for(let i=1;i<=60;i++){
      const time=1+i/30;
      window.fixture.set({time,power:p});
      if(i%10===0){const result=window.fixture.probe();samples.push({time,backend:result.backend,alpha:result.alpha,bgAlpha:result.bgAlpha});}
     }
     return {elapsedMs:performance.now()-started,samples};
    },power);
    assert.ok(metrics.samples.every(r=>r.backend==='webgl2'&&r.alpha>50));
    const image=await page.screenshot({path:resolve(out,'continuous-power-'+power+'.png')});sequences.push({power,hash:hash(image),...metrics});
   }
   assert.notEqual(sequences[0].hash,sequences[1].hash,'audio drives visible output at same time');
   const beforePause=await page.screenshot();
   await page.evaluate(()=>{for(let i=0;i<20;i++)window.fixture.set({time:3,paused:true,power:0});});
   const settledPause=await page.screenshot();
   await page.evaluate(()=>{for(let i=0;i<20;i++)window.fixture.set({time:3,paused:true,power:0});});
   assert.equal(hash(settledPause),hash(await page.screenshot()),'same paused timestamp remains static under repeated frame delivery');
   const coverSvg='<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72"><path fill="#ec643c" d="M0 0h36v36H0z"/><path fill="#8425c3" d="M36 0h36v36H36z"/><path fill="#2dc478" d="M0 36h36v36H0z"/><path fill="#223bd5" d="M36 36h36v36H36z"/></svg>';
   const cover='data:image/svg+xml;base64,'+Buffer.from(coverSvg).toString('base64');
   await page.evaluate(()=>window.fixture.mount({rear:true,time:3,paused:true,settings:{followCover:'1'}}));
   const beforeCover=hash(await page.screenshot());
   await page.evaluate(cover=>window.fixture.mount({rear:true,time:3,paused:true,cover,settings:{followCover:'1'}}),cover);
   await page.waitForTimeout(450);
   const coverFrame=hash(await page.screenshot({path:resolve(out,'cover-follows.png')}));
   assert.notEqual(coverFrame,beforeCover,'host cover palette visibly changes scene');
   const alpha=await page.evaluate(()=>{window.fixture.mount({rear:true,time:3,transparent:true});return window.fixture.probe().bgAlpha});
   assert.ok(alpha.some(v=>v[3]<255),'transparent background not opaque');
   await page.evaluate(()=>{
    window.fixture.mount({rear:true,time:3});
    const canvas=document.querySelector('[data-sandglint-root] canvas');
    const gl=canvas.getContext('webgl2');gl.getExtension('WEBGL_lose_context').loseContext();
   });
   await page.waitForFunction(()=>document.querySelector('[data-sandglint-root]')?.dataset.sandglintBackend==='canvas2d');
   const fallback=await page.evaluate(()=>{window.fixture.set({time:3.3});return window.fixture.probe()});
   assert.ok(fallback.alpha>30&&fallback.backend==='canvas2d','context loss keeps real readable fallback');
   assert.equal(errors.length,0,errors.join('; '));
   report.push({name:'motion-audio-cover-context-loss',ok:true,sequences,coverFrame,alpha,fallback});
  }catch(error){report.push({name:'motion-audio-cover-context-loss',ok:false,error:String(error),errors});await page.screenshot({path:resolve(out,'motion-failed.png')}).catch(()=>{});}
  finally{await page.close();}
 }
}finally{await browser.close();await new Promise(r=>srv.close(r));}
await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify(report.map(r=>({name:r.name,ok:r.ok,error:r.error,errors:r.errors,backend:r.first?.backend,frames:r.snapshots?.length})),null,2));
if(report.some(r=>!r.ok))process.exitCode=1;
