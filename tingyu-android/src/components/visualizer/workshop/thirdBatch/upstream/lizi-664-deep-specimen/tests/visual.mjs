// SPDX-License-Identifier: AGPL-3.0-or-later
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,dirname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
// Direct actual stage renderer. All visual host background and lyric examples are synthetic;
// no reference recording pixels, music or external services enter the output.
const base=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
const out=resolve(process.argv[2]??'D:/tingyu/tmp/deep-correction-proof');await mkdir(out,{recursive:true});
const html=`<!doctype html><meta charset="utf-8"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#2c1a13}#stage,#host{position:absolute;inset:0;width:100%;height:100%}</style><canvas id="host"></canvas><div id="stage"></div><script type="module">
import activate from '/upstream/lizi-664-deep-specimen/client.mjs';
const host=document.getElementById('host'),stage=document.getElementById('stage');
let mode='wide',time=.65,paused=false,power=.2,transparent=false,hostBackground=true,showText=true,dpr=1,cover='',settings={},dispose,entry;
const sets={frame:new Set(),change:new Set(),resize:new Set()};
const on=(k,f)=>{sets[k].add(f);return()=>sets[k].delete(f)};
const texts=['样本沿着晨雾缓缓漂移','仪表记录微尘的方向','每个坐标都在发出自己的光芒','当静默穿过透明边界','远航磁带留下轻盈刻痕','在微亮折线下寻找新的标记','微小记号连接宽阔不息的回廊','流动线条轻轻贴近窗边','细碎白光落在空荡的观测台','所有阴影都留在这页纸上','一道温柔的长弧跨过淡蓝色的城市','未知样本开启另一段时序','观测记录停在宁静时刻'];
const comparisonStarts=[0,1.61,4.61,8.04,11.19,14.44,17.62,20.94,24.20,27.35,30.64,33.95,37.08,40.26,41.5];
function makeLine(s,i,matched=false){
 const start=matched?comparisonStarts[i]:.2+i*3.12,end=matched?comparisonStarts[i+1]-.19:start+2.73,chars=Array.from(s),dt=(end-start)/chars.length;
 return {fullText:s,startTime:start,endTime:end,translation:'Original synthetic test '+(i+1),words:chars.map((char,j)=>({text:char,startTime:start+j*dt,endTime:start+(j+1)*dt}))};
}
let lines=texts.map((s,i)=>makeLine(s,i)),song={title:'静默样本 · 合成测试',id:'synthetic',artist:'Demo'};
function bounds(){
 return mode==='rear'||mode==='tiny'?{left:innerWidth*.34,top:innerHeight*.18,width:innerWidth*.66,height:innerHeight*.62}:{left:0,top:0,width:innerWidth,height:innerHeight};
}
const ctx={
 get lines(){return lines},get song(){return song},get seed(){return song.id},staticMode:false,lyricTime:{get:()=>time},getLineIndex:()=>lines.findIndex(l=>time>=l.startTime&&time<=l.endTime),isPaused:()=>paused,
 getDuration:()=>41.5,getTheme:()=>({primaryColor:'#f4e6d8',accentColor:'#c09367',backgroundColor:'#2e1c14',fontFamily:'"Microsoft YaHei",sans-serif',fontWeight:700,wordColors:[{word:'微光',color:'#dcc59f'}]}),
 getSettings:()=>settings,getDisplay:()=>({showText,lyricsFontScale:1,showSubtitleTranslation:true,subtitleContentMode:'translation'}),
 getCoverUrl:()=>cover,getSurface:()=>({target:mode==='rear'||mode==='tiny'?'rear':'front',transparent,hostBackground,dprLimit:dpr,backdropColor:'#2e1c14',safeArea:bounds()}),
 audio:{getPower:()=>power,getBands:()=>({bass:power})},onFrame:f=>on('frame',f),onChange:f=>on('change',f),onResize:f=>on('resize',f),requestFrame:()=>fire('frame')
};
function fire(k){for(const f of sets[k])f(k==='resize'?{width:innerWidth,height:innerHeight}:time*1000)}
// Independent original warm gradient merely simulates an already-selected host background for this test.
function paintHost(t){
 const w=innerWidth,h=innerHeight;
 if(host.width!==w)host.width=w;if(host.height!==h)host.height=h;
 const g=host.getContext('2d'),base=g.createLinearGradient(0,h*.9,w*.7,0);
 base.addColorStop(0,'#1d100d');base.addColorStop(.44,'#58391e');base.addColorStop(1,'#2a1915');g.fillStyle=base;g.fillRect(0,0,w,h);
 const x=w*(.45+.22*Math.sin(t*.16)),y=h*(.45+.28*Math.cos(t*.14)),r=Math.max(w,h)*.57;
 const shade=g.createRadialGradient(x,y,0,x,y,r);
 shade.addColorStop(0,'rgba(158,96,42,.48)');shade.addColorStop(.48,'rgba(104,63,24,.25)');shade.addColorStop(1,'rgba(24,14,11,0)');
 g.fillStyle=shade;g.fillRect(0,0,w,h);
}
window.fixture={
 mount(o={}){
  dispose?.();dispose=null;mode=o.mode??'wide';time=o.time??.65;paused=o.paused??false;power=o.power??.2;
  transparent=o.transparent??false;hostBackground=o.hostBackground??true;showText=o.showText??true;cover=o.cover??'';settings=o.settings??{};
  lines=o.empty?[]:(o.matched?[...texts,'观察继续照见新坐标']:texts).map((s,i)=>makeLine(s,i,o.matched));song={title:'静默样本 · 合成测试',id:o.songId??'synthetic',artist:'Demo'};
  paintHost(time);dispose=entry.mount(stage,ctx);fire('resize');fire('frame');
 },
 set(o={}){
 const prev=[mode,paused,transparent,hostBackground,showText,settings,cover];if('mode'in o)mode=o.mode;if('time'in o)time=o.time;if('paused'in o)paused=o.paused;if('power'in o)power=o.power;if('transparent'in o)transparent=o.transparent;if('hostBackground'in o)hostBackground=o.hostBackground;if('showText'in o)showText=o.showText;if('settings'in o)settings={...settings,...o.settings};if('cover'in o)cover=o.cover;
 if(!paused)paintHost(time);
 if(prev.some((v,i)=>v!==[mode,paused,transparent,hostBackground,showText,settings,cover][i]))fire('change');else fire('frame');
 },
 probe(){
  const root=stage.querySelector('[data-deep-archive]'),b=root?.querySelector('[data-deep-overlay]'),c=root?.querySelector('[data-deep-reading]');
  if(!root||!b||!c)return null;
  const g=b.getContext('2d'),pixels=g.getImageData(0,0,b.width,b.height).data;
  let nonzero=0,opaque=0,max=0;for(let i=3;i<pixels.length;i+=4){if(pixels[i])nonzero++;if(pixels[i]>=254)opaque++;max=Math.max(max,pixels[i]);}
  const rd=c.getBoundingClientRect(),bp=b.getBoundingClientRect();
  const a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let lit=0;for(let i=3;i<a.length;i+=4)if(a[i]>10)lit++;
  return {layout:root.dataset.deepLayout,status:root.dataset.deepArchiveStatus,source:root.dataset.deepSource,hostBackground:root.dataset.deepHostBackground,time:b.dataset.originalClock,line:b.dataset.originalLine,overlay:{x:bp.x,y:bp.y,w:bp.width,h:bp.height,alphaFraction:nonzero/(pixels.length/4),opaqueFraction:opaque/(pixels.length/4),max},reading:{x:rd.x,y:rd.y,w:rd.width,h:rd.height,lit},subscriptions:Object.values(sets).map(s=>s.size)};
 },
 composite(target){
 const g=target.getContext('2d'),r=stage.getBoundingClientRect();
 g.clearRect(0,0,target.width,target.height);g.drawImage(host,0,0,target.width,target.height);
 for(const canvas of stage.querySelectorAll('canvas')){
  const box=canvas.getBoundingClientRect();g.drawImage(canvas,box.x-r.x,box.y-r.y,box.width,box.height);
 }
 },
 dispose(){dispose?.();dispose=null;return {children:stage.childElementCount,subscriptions:Object.values(sets).map(s=>s.size)}}
};
activate({registries:{visualizers:{register:e=>entry=e}}});
window.addEventListener('resize',()=>{paintHost(time);fire('resize')});
window.fixture.mount();
</script>`;
const server=createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);return;}
  if(path==='/bad-cover'){res.writeHead(404);res.end();return;}
  const file=resolve(base,'.'+decodeURIComponent(path));
  if(!file.startsWith(base+sep)||!file.endsWith('.mjs')){res.writeHead(403);res.end();return;}
  res.setHeader('Content-Type','text/javascript; charset=utf-8');res.end(await readFile(file));
 }catch(e){res.writeHead(404);res.end(String(e));}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,args:['--disable-gpu']});
const report=[];const hash=b=>createHash('sha256').update(b).digest('hex');
try{
 if(process.argv.includes('--video')){
  const page=await browser.newPage({viewport:{width:1064,height:694},deviceScaleFactor:1});await page.goto(url);await page.waitForFunction(()=>window.fixture);
  const data=await page.evaluate(async ()=>{
    const canvas=document.createElement('canvas');canvas.width=1064;canvas.height=694;const stream=canvas.captureStream(20);
    const mime=MediaRecorder.isTypeSupported('video/webm;codecs=vp8')?'video/webm;codecs=vp8':'video/webm';
    const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:2400000}),chunks=[];
    recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
    const stop=new Promise((resolve,reject)=>{recorder.onstop=resolve;recorder.onerror=reject;});
    window.fixture.mount({time:0,mode:'wide',matched:true});window.fixture.composite(canvas);recorder.start();
    const began=performance.now();let count=0;
    await new Promise(resolve=>{
      const step=setInterval(()=>{
        const t=Math.min(41.5,(performance.now()-began)/1000);
        window.fixture.set({time:t,power:.15+.35*Math.pow(.5+.5*Math.sin(t*8),4)});
        window.fixture.composite(canvas);count++;
        if(t>=41.5){clearInterval(step);resolve();}
      },50);
    });
    recorder.stop();await stop;for(const track of stream.getTracks())track.stop();
    const blob=new Blob(chunks,{type:'video/webm'});const buf=new Uint8Array(await blob.arrayBuffer());let str='';
    for(let i=0;i<buf.length;i+=16384)str+=String.fromCharCode(...buf.subarray(i,i+16384));
    const end=window.fixture.dispose();return {base64:btoa(str),count,end};
  });
  await writeFile(resolve(out,'deep-original-correction-1064x694.webm'),Buffer.from(data.base64,'base64'));
  console.log('video recorded actual '+data.count+' render frames; cleanup '+JSON.stringify(data.end));await page.close();
 }else{
  for(const item of [{mode:'wide',width:1064,height:694},{mode:'portrait',width:393,height:852},{mode:'rear',width:526,height:462},{mode:'tiny',width:230,height:200}]){
   const page=await browser.newPage({viewport:{width:item.width,height:item.height},deviceScaleFactor:1}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',r=>['data:','blob:'].includes(new URL(r.request().url()).protocol)||new URL(r.request().url()).origin===url?r.continue():r.abort());
   try{
    await page.goto(url);await page.waitForFunction(()=>window.fixture);
    await page.evaluate(item=>window.fixture.mount(item),item);
    const samples=[];
    for(const [i,t,kind] of [[0,1.2,'strip'],[1,4.42,'vertical-right'],[2,7.84,'center'],[3,11.15,'lower'],[4,13.48,'strip'],[5,17.1,'vertical-left']]){
      const d=await page.evaluate(t=>{window.fixture.set({time:t});return window.fixture.probe()},t);
      assert.equal(d.layout,kind);assert.equal(d.status,'NO COVER');assert.equal(d.line,String(i));assert.ok(d.reading.lit>10);
      assert.equal(d.overlay.w,item.width);assert.ok(d.overlay.opaqueFraction<.015&&d.overlay.alphaFraction<.22,'stage must not paint an independent opaque background');
      if(item.mode==='rear'||item.mode==='tiny')assert.ok(d.reading.x>=item.width*.33&&d.reading.y>=item.height*.17,'unsafe reading');
      const path=resolve(out,item.mode+'-'+kind+'-'+i+'.png');await page.screenshot({path});samples.push(d);
    }
    const a=await page.evaluate(()=>{window.fixture.set({time:8.0,paused:true});return window.fixture.probe()});
    const s1=await page.screenshot();await page.evaluate(()=>{for(let i=0;i<9;i++)window.fixture.set({time:8.0,paused:true});});
    assert.equal(hash(await page.screenshot()),hash(s1),'paused frames must hold');
    const gap=await page.evaluate(()=>{window.fixture.set({time:6.18});return window.fixture.probe()});assert.equal(gap.line,'1');
    const seek=await page.evaluate(()=>{window.fixture.set({time:1});return window.fixture.probe()});assert.equal(seek.layout,'strip');
    if(item.mode==='wide'){
      await page.evaluate(()=>window.fixture.mount({hostBackground:false,transparent:true}));
      const trans=await page.evaluate(()=>window.fixture.probe());assert.ok(trans.overlay.opaqueFraction<.015);
      await page.evaluate(()=>window.fixture.set({transparent:false}));
      const fallback=await page.evaluate(()=>window.fixture.probe());assert.ok(fallback.overlay.opaqueFraction>.95);
      await page.evaluate(()=>window.fixture.mount({hostBackground:true,settings:{subject:'specimen'}}));
      const field=await page.evaluate(()=>window.fixture.probe());assert.equal(field.status,'FIELD SAMPLE');
      const svg='<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#a53d54"/><circle cx="52" cy="51" r="32" fill="#f41"/><path d="M14 15L87 82L13 70Z" fill="#2ae"/></svg>';
      const cover='data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64');
      await page.evaluate(c=>window.fixture.mount({cover:c}),cover);
      await page.waitForFunction(()=>window.fixture.probe()?.source==='ready',{},{timeout:10000});
      assert.equal(await page.evaluate(()=>window.fixture.probe()?.status),'COVER SAMPLE');
      await page.screenshot({path:resolve(out,'real-synthetic-cover-analysis.png')});
      await page.evaluate(c=>window.fixture.set({cover:c}),url+'/bad-cover');
      await page.waitForFunction(()=>window.fixture.probe()?.source==='unavailable',{},{timeout:10000});
      assert.equal(await page.evaluate(()=>window.fixture.probe()?.status),'COVER UNAVAILABLE');
      await page.screenshot({path:resolve(out,'cover-unavailable.png')});
      await page.evaluate(()=>window.fixture.set({cover:''}));
      assert.equal(await page.evaluate(()=>window.fixture.probe()?.status),'NO COVER');
    }
    const disposed=await page.evaluate(()=>window.fixture.dispose());assert.equal(disposed.children,0);assert.deepEqual(disposed.subscriptions,[0,0,0]);assert.equal(errors.length,0,errors.join('; '));
    report.push({mode:item.mode,ok:true,samples,pause:a.time,seek:seek.line,disposed});
   }catch(e){report.push({mode:item.mode,ok:false,error:String(e),errors});await page.screenshot({path:resolve(out,item.mode+'-failed.png')}).catch(()=>{});}
   finally{await page.close();}
  }
  await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report.map(r=>({mode:r.mode,ok:r.ok,error:r.error,errors:r.errors})),null,2));if(report.some(r=>!r.ok))process.exitCode=1;
 }
}finally{await browser.close();await new Promise(r=>server.close(r));}
