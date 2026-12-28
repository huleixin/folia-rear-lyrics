// SPDX-License-Identifier: AGPL-3.0-or-later
// Independent visual fixture; all text/timing/backdrop synthetic and no audio.
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {dirname,resolve,join,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
const dir=dirname(fileURLToPath(import.meta.url)),root=resolve(dir,'../..');
const out=resolve(process.argv[2]||'test-results/spring-verse-correction');
await mkdir(out,{recursive:true});
const html='<!doctype html><meta charset=utf-8><style>*{box-sizing:border-box}html,body,#stage{margin:0;position:absolute;inset:0;overflow:hidden}body{background:#9f743d}#backdrop{position:absolute;inset:0;background:radial-gradient(ellipse at 96% 0%,#fff9e7 0%,#f9e7bc 18%,transparent 61%),radial-gradient(ellipse at 6% 87%,#614c37 0%,transparent 57%),linear-gradient(108deg,#9a713d 0%,#d2a94f 57%,#f4dca3 100%);}</style><div id=backdrop></div><div id=stage></div>';
const server=createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/'){res.writeHead(200,{'content-type':'text/html;charset=utf-8'});return res.end(html)}
 if(!/^\/upstream\/lizi-663-spring-verse\/(?:client|runtime)\.mjs$/.test(path)&&path!=='/readingSurface.mjs')throw Error('forbidden');
 const absolute=resolve(root,'.'+path);if(relative(root,absolute).startsWith('..'))throw Error('path');
 res.writeHead(200,{'content-type':'text/javascript;charset=utf-8'});res.end(await readFile(absolute));
 }catch{res.writeHead(404);res.end('Not found')}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
const matched=process.argv.includes("--matched-timing");
const cases=[['reference-size',1064,694,{left:0,top:0,width:1064,height:694}],['front',393,852,{left:0,top:0,width:393,height:852}],['landscape',852,393,{left:0,top:0,width:852,height:393}],['rear',526,462,{left:140,top:86,width:366,height:270}],['tiny-rear',230,200,{left:64,top:40,width:162,height:124}]];
const report=[];
let sampleText=['\u5fae\u98ce\u7a7f\u8fc7\u957f\u957f\u7eb8\u9875','\u5c9b\u95f4\u4e00\u68f5\u6811\u9192\u4e86','\u6211\u4eec\u628a\u6668\u5149\u88c5\u8fdb\u53e3\u888b','\u6162\u6162\u8d70\u5230\u6d77\u8fb9','Sailing through a silver afternoon','\u96e8\u6ef4\u6cbf\u7740\u5c4b\u6a90\u6162\u6162\u843d\u4e0b','\u7a7a\u767d\u5730\u56fe\u4e5f\u6709\u81ea\u5df1\u7684\u65b9\u5411'];
let schedule=[[.4,2.6],[2.9,5.1],[5.4,7.9],[8.4,10.8],[11.2,13.2],[13.5,16.4],[17,20.5]];
if(matched){
 // Approximate visible phrase intervals from the reference; no original lyrics,
 // score/audio timing reconstruction, original music or images enter the renderer.
 sampleText=['晨风穿过林荫','河岸那一朵花慢慢开','旧钟里一颗星安静','微光落进了遥远的纸窗','窗前蓝色的海慢慢醒','春日里轻轻听','小猫站在那扇窗看雨','玻璃上的风很轻','山脚下草木安然向着晨光慢慢生长','远方有一片橘色云闪耀柔和光芒','青鸟飞啊飞','水面泛着光 Light','一条小路 Blue Sky','绿草铺满了院里的路','漫过远方海岛缓缓进入晨光小径','晴天里想起海浪和悠长夏日','在屋檐边看着云朵慢慢飘过山谷','夜晚的香气很轻柔','向着柔软云边散步','Soft sunlight crosses the window in silence','Tiny crystal waves flow through blue water'];
 schedule=[[0,.95],[1.25,2.53],[2.92,4.35],[4.65,6.07],[6.45,7.73],[8.08,9.48],[9.75,11.53],[11.85,12.87],[13.14,16.62],[16.96,19.85],[20.16,21.43],[21.73,23.09],[23.22,24.67],[25.12,27.06],[27.40,30.35],[30.86,33.84],[34.22,36.84],[37.17,38.96],[39.25,40.55],[40.90,44.29],[44.60,46.15]];
}
for(const [profile,w,h,safe] of (matched?cases.slice(0,1):cases)){
 const page=await browser.newPage({viewport:{width:w,height:h},deviceScaleFactor:1});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
 try{
 await page.goto(url);
 await page.evaluate(async({w,h,safe,sampleText,schedule,profile})=>{
 const m=await import('/upstream/lizi-663-spring-verse/client.mjs');let entry;
 const stage=document.querySelector('#stage'),native=CanvasRenderingContext2D.prototype.fillText,calls=[];
 CanvasRenderingContext2D.prototype.fillText=function(text,x,y,...rest){if(this.canvas.isConnected&&this.canvas.dataset.workshopOriginal){const p=this.getTransform();calls.push({text,x:p.a*x+p.c*y+p.e,y:p.b*x+p.d*y+p.f,font:this.font,alpha:this.globalAlpha,filter:this.filter,scale:p.a,fill:this.fillStyle});}return native.call(this,text,x,y,...rest);};
 function line(text,start,end){const arr=Array.from(text);return{fullText:text,startTime:start,endTime:end,words:arr.map((char,i)=>({text:char,startTime:start+(end-start)*i/arr.length,endTime:start+(end-start)*(i+1)/arr.length}))};}
 let lines=sampleText.map((text,i)=>line(text,...schedule[i])),time=0,paused=false,staticMode=false,showText=true,scale=1,settings={},song={id:'synthetic-A',title:'Synthetic A',artist:'No music'},disposers=[];
 const sets={onFrame:new Set(),onChange:new Set(),onResize:new Set()};
 const context={get lines(){return lines},get lyricDocumentKey(){return JSON.stringify(lines)},get song(){return song},get staticMode(){return staticMode},get staticLineIndex(){return Math.max(0,lines.findLastIndex(l=>l.startTime<=time))},isPreview:false,lyricTime:{get:()=>time},getLineIndex:()=>lines.findIndex(l=>time>=l.startTime&&time<l.endTime),getSettings:()=>settings,
 getSurface:()=>({target:profile.includes('rear')?'rear':'front',transparent:true,hostBackground:true,safeArea:safe,dprLimit:1}),getTheme:()=>({fontFamily:'Microsoft YaHei, sans-serif',fontWeight:700,textColor:'#ffffff',backgroundColor:'#715332',accentColor:'#d9af5a',wordColors:[]}),getDisplay:()=>({showText,showSubtitleTranslation:false,lyricsFontScale:scale,subtitleFontScale:1,subtitleContentMode:'translation'}),getDuration:()=>schedule.at(-1)[1]+.5,
 isPaused:()=>paused,audio:{getPower:()=>paused?0:.42+.12*Math.sin(time*3),getBands:()=>({bass:paused?0:.24+.15*Math.sin(time*9)})}};
 for(const k of Object.keys(sets))context[k]=fn=>{sets[k].add(fn);return()=>sets[k].delete(fn)};
 const change=()=>{calls.length=0;for(const fn of sets.onChange)fn()};
 m.default({registries:{visualizers:{register(v){entry=v;}}}});let dispose=entry.mount(stage,context);
 const step=t=>{calls.length=0;time=t;for(const fn of sets.onFrame)fn(t*1000);};
 const probe=()=>{
  const canvas=stage.querySelector('canvas');if(!canvas)return null;const g=canvas.getContext('2d'),d=g.getImageData(0,0,canvas.width,canvas.height).data;
  let hash=2166136261,alpha=0;for(let i=0;i<d.length;i+=16){for(let k=0;k<4;k++)hash=Math.imul(hash^d[i+k],16777619);if(d[i+3])alpha++}
  const corners=[[0,0],[canvas.width-1,0],[0,canvas.height-1],[canvas.width-1,canvas.height-1]].map(([x,y])=>g.getImageData(x,y,1,1).data[3]);
  const clearLeft=profile.includes('rear')?g.getImageData(0,0,Math.floor(safe.left),canvas.height).data.every((b,i)=>i%4!==3||b===0):true;
  return{w:canvas.width,h:canvas.height,hash:hash>>>0,alpha,corners,clearLeft,line:canvas.dataset.originalLine,clock:canvas.dataset.originalClock,painted:canvas.dataset.rendererPainted,calls:[...calls],outside:calls.filter(c=>c.x<safe.left-1||c.x>safe.left+safe.width+1||c.y<safe.top-1||c.y>safe.top+safe.height+1)};
 };
 const composite=document.createElement('canvas');composite.width=w;composite.height=h;const c=composite.getContext('2d');
 const frame=t=>{step(t);const gradient=c.createLinearGradient(0,h,w,0);gradient.addColorStop(0,'#85603a');gradient.addColorStop(.56,'#c69b46');gradient.addColorStop(1,'#f7e6ba');c.fillStyle=gradient;c.fillRect(0,0,w,h);
 const glow=c.createRadialGradient(w*.96,h*.06,0,w*.96,h*.06,w*.7);glow.addColorStop(0,'rgba(255,251,233,.93)');glow.addColorStop(1,'rgba(255,245,214,0)');c.fillStyle=glow;c.fillRect(0,0,w,h);c.drawImage(stage.querySelector('canvas'),0,0,w,h);return composite.toDataURL('image/jpeg',.85).split(',')[1];};
 window.fixture={step,probe,change,frame,frameWithStats(t){const data=frame(t);return {data,stats:calls.map(({x,y,alpha,filter,scale,font,fill})=>({x,y,alpha,filter,scale,font,fill}))}},setPaused(v){paused=v;change()},setStill(v){staticMode=v;change()},setText(v){showText=v;change()},setScale(v){scale=v;change()},configure(v){settings={...v};change()},cut(){dispose();song={id:'synthetic-B',title:'Synthetic B'};lines=[line('Another new fixture only',0,8)];time=1.8;dispose=entry.mount(stage,context);step(time)},dispose(){dispose()},released(){return{canvas:!!stage.querySelector('canvas'),listeners:Object.values(sets).map(s=>s.size)}},cold(t){dispose();calls.length=0;time=t;dispose=entry.mount(stage,context);return probe()}};
 },{w,h,safe,profile,sampleText,schedule});
 if(matched){
  const frames=join(out,'matched-frames');await mkdir(frames,{recursive:true});const stats=[];
  const fps=20.0216684723727,count=923;
  for(let i=0;i<count;i++){const t=i/fps,result=await page.evaluate(t=>window.fixture.frameWithStats(t),t);await writeFile(join(frames,String(i).padStart(4,'0')+'.jpg'),Buffer.from(result.data,'base64'));stats.push({frame:i,time:t,calls:result.stats});}
  await writeFile(join(out,'matched-render-calls.json'),JSON.stringify({fps,count,schedule,frames:stats}));
  await page.evaluate(()=>window.fixture.dispose());const released=await page.evaluate(()=>window.fixture.released());
  if(released.canvas||released.listeners.some(Boolean)||errors.length)throw Error('cleanup '+JSON.stringify({released,errors}));
  report.push({profile,ok:true,matchedFrames:count,released});console.log(JSON.stringify(report.at(-1)));continue;
 }
 const samples=[];
 for(const [t,label] of [[.44,'start'],[.9,'first-enter'],[1.8,'first-mid'],[2.55,'first-complete'],[2.8,'gap'],[3.3,'second-enter'],[4.8,'second-complete'],[6.7,'third'],[9.7,'fourth'],[12.5,'latin'],[19.5,'long-line']]){
  const probe=await page.evaluate(t=>{window.fixture.step(t);return window.fixture.probe()},t);
  if(!probe.alpha||probe.outside.length||probe.corners.some(x=>x!==0)||!probe.clearLeft)throw Error('invalid sample '+t+':'+JSON.stringify({...probe,calls:undefined}));
  await page.screenshot({path:join(out,profile+'-'+label+'.png')});samples.push({t,hash:probe.hash,line:probe.line,bright:probe.calls.filter(c=>c.alpha>.9&&c.filter==='none').length,blurred:probe.calls.filter(c=>c.filter!=='none').length});
 }
 if(new Set(samples.map(s=>s.hash)).size<10)throw Error('static timeline');
 // At different times in a sentence, settled glyph geometry stays fixed.
 const stable=await page.evaluate(()=>{window.fixture.step(2);let a=window.fixture.probe().calls;window.fixture.step(2.2);let b=window.fixture.probe().calls;return {a:a[0],b:b[0]}});
 if(!stable.a||!stable.b||Math.abs(stable.a.x-stable.b.x)>1||Math.abs(stable.a.y-stable.b.y)>1||stable.a.font!==stable.b.font)throw Error('settled word moved or resized');
 await page.evaluate(()=>window.fixture.setPaused(true));const paused=await page.evaluate(()=>{window.fixture.step(4.1);const a=window.fixture.probe();window.fixture.step(4.1);return [a,window.fixture.probe()];});
 if(paused[0].hash!==paused[1].hash)throw Error('paused mismatch');
 const direct=await page.evaluate(()=>{window.fixture.step(6.7);return window.fixture.probe()});
 const cold=await page.evaluate(()=>window.fixture.cold(6.7));
 if(cold.line!==direct.line||cold.clock!==direct.clock||JSON.stringify(cold.calls)!==JSON.stringify(direct.calls)||Math.abs(cold.alpha-direct.alpha)>Math.max(50,direct.alpha*.05)){console.log('coldDebug',JSON.stringify({direct,cold}));throw Error('cold frame mismatch');}
 const back=await page.evaluate(()=>{window.fixture.step(.9);return window.fixture.probe()});
 if(back.line!=='0')throw Error('seek did not restore first line');
 await page.evaluate(()=>{window.fixture.setScale(1.8);window.fixture.step(19.5)});const big=await page.evaluate(()=>window.fixture.probe());
 if(!big.alpha||big.outside.length)throw Error('large type overflow');await page.screenshot({path:join(out,profile+'-large-font.png')});
 await page.evaluate(()=>window.fixture.setText(false));const hidden=await page.evaluate(()=>window.fixture.probe());if(hidden.alpha!==0)throw Error('hidden text or backdrop painted');
 await page.evaluate(()=>{window.fixture.setText(true);window.fixture.setScale(1);window.fixture.configure({bg:false,dim:.1,liquid:true,stiffness:420,damping:6,stagger:90,glow:1});window.fixture.step(3.3)});const settings=await page.evaluate(()=>window.fixture.probe());if(settings.hash===samples[5].hash)throw Error('settings inactive');
 // Build a 20fps renderer-backed silent frame sequence on an independent warm
 // fixture backdrop only at the exact reference resolution; encode with local OpenCV.
 if(profile==='reference-size'&&process.argv.includes('--video')){
  await page.evaluate(()=>{window.fixture.setPaused(false);window.fixture.configure({});});
  const frames=join(out,'frames');await mkdir(frames,{recursive:true});
  for(let i=0;i<420;i++){const data=await page.evaluate(t=>window.fixture.frame(t),i/20);await writeFile(join(frames,String(i).padStart(4,'0')+'.jpg'),Buffer.from(data,'base64'));}
 }
 await page.evaluate(()=>window.fixture.cut());const cut=await page.evaluate(()=>window.fixture.probe());if(!cut.alpha||cut.line!=='0'||cut.hash===back.hash)throw Error('track reset');
 await page.evaluate(()=>window.fixture.dispose());const released=await page.evaluate(()=>window.fixture.released());
 if(released.canvas||released.listeners.some(Boolean)||errors.length)throw Error('cleanup '+JSON.stringify({released,errors}));
 report.push({profile,ok:true,samples,stableAnchor:true,pauseStable:true,coldSeekStable:true,transparent:true,controlsChanged:true,released});
 }catch(e){report.push({profile,ok:false,error:String(e),errors});await page.screenshot({path:join(out,profile+'-FAILED.png')})}finally{await page.close();}
 console.log(JSON.stringify(report.at(-1)));
}
await browser.close();server.close();await writeFile(join(out,'report.json'),JSON.stringify(report,null,2));if(report.some(x=>!x.ok))process.exitCode=1;
