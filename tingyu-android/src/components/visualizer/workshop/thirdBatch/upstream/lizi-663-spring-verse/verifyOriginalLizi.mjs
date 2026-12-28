// SPDX-License-Identifier: AGPL-3.0-or-later
// Reproducible local test of the actual three source painters, no protected media.
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,dirname,relative} from 'node:path';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const slugs=['lizi-663-spring-verse','lizi-664-deep-specimen','lizi-665-color-gazette'];
const output=resolve(process.argv[2]||'./verification-original-lizi');
await mkdir(output,{recursive:true});
const html='<!doctype html><meta charset=utf-8><style>*{box-sizing:border-box}body{margin:0;background:#132232;}#host{position:absolute;inset:0;overflow:hidden;background:linear-gradient(140deg,#446a94,#1c2748)}</style><div id=host></div>';
const server=createServer(async(req,res)=>{
 try{
  const u=new URL(req.url,'http://127.0.0.1');if(u.pathname==='/'){res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});res.end(html);return}
  if(!/^\/upstream\/lizi-66[345]-[^/]+\/(client|runtime)\.mjs$/.test(u.pathname)&&u.pathname!=='/readingSurface.mjs')throw new Error('forbidden');
  const path=resolve(root,'.'+u.pathname);if(relative(root,path).startsWith('..'))throw new Error('escape');
  const bytes=await readFile(path);res.writeHead(200,{'Content-Type':'text/javascript;charset=utf-8'});res.end(bytes);
 }catch(e){res.writeHead(404);res.end('not found')}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});const results=[];
const sizes=[['portrait',393,852,{left:0,top:0,width:393,height:852}],['landscape',852,393,{left:0,top:0,width:852,height:393}],['rear',526,462,{left:140,top:86,width:366,height:270}],['tiny-rear',230,200,{left:64,top:40,width:162,height:124}]];
try {
 for(const slug of slugs) for(const [target,width,height,safe] of sizes){
  const page=await browser.newPage({viewport:{width,height}}),errors=[],key=slug+'-'+target;
  const folder=resolve(output,key);await mkdir(folder,{recursive:true});
  page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
  try {
   await page.goto(url);
   await page.evaluate(async({slug,width,height,safe,target})=>{
    const lyrics=['纸飞机沿着晨风旅行','山岚吹醒寂静的窗','新的地图没有方向也不怕漫长的雨和路'];const line=(text,start,end)=>({fullText:text,startTime:start,endTime:end,translation:'A quiet morning before the journey',words:Array.from(text).map((char,i,a)=>({text:char,startTime:start+(end-start)*i/a.length,endTime:start+(end-start)*(i+1)/a.length}))});
    let lines=[line(lyrics[0],1,4.8),line(lyrics[1],7,9.4),line(lyrics[2],11,18)];
    let t=0,paused=false,hidden=false,staticMode=false,config={},showText=true,fontScale=1,themeColor='#81e8e0',song={id:'test-A',title:'Examination fixture',artist:'Synthetic only'};
    const sets={onFrame:new Set(),onResize:new Set(),onChange:new Set()};
    let paints=0;
    const track=[];
    const native=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(text,x,y,...args){if(this.canvas.isConnected){const m=this.getTransform();track.push({text,x:m.a*x+m.c*y+m.e,y:m.b*x+m.d*y+m.f});}return native.call(this,text,x,y,...args)};
    const probe=document.createElement('canvas');probe.width=256;probe.height=256;const pg=probe.getContext('2d');const grad=pg.createLinearGradient(0,0,256,256);grad.addColorStop(0,'#e36089');grad.addColorStop(.5,'#3e86b2');grad.addColorStop(1,'#c2d3ad');pg.fillStyle=grad;pg.fillRect(0,0,256,256);pg.fillStyle='#f3ecdf';pg.beginPath();pg.arc(130,124,62,0,Math.PI*2);pg.fill();
    const cover=probe.toDataURL('image/png');let entry;
    const context={lyricTime:{get:()=>t},getLineIndex:()=>lines.findIndex(x=>t>=x.startTime&&t<x.endTime),get lines(){return lines},get song(){return song},get staticMode(){return staticMode},isPreview:false,
      getSurface:()=>({safeArea:safe,target:target.includes('rear')?'rear':'front',dprLimit:1.25,transparent:false,hostBackground:true}),
      getTheme:()=>({accentColor:themeColor,textColor:'#f4f7ff',backgroundColor:'#132232',fontFamily:'Microsoft YaHei, sans-serif',fontWeight:700,wordColors:[{word:'晨风',color:'#ffd57a'}]}),
      getDisplay:()=>({showText,showSubtitleTranslation:true,subtitleContentMode:'translation',lyricsFontScale:fontScale,subtitleFontScale:1}),
      getSettings:()=>config,getCoverUrl:()=>cover,isPaused:()=>paused,getDuration:()=>22,
      audio:{getPower:()=>paused?0:.42+.24*Math.sin(t*5),getBands:()=>({bass:paused?0:.37+.22*Math.sin(t*9),lowMid:.6,mid:.5,vocal:.6,treble:.4})},
      requestFrame:()=>step(t),
    };
    for(const k of Object.keys(sets))context[k]=fn=>{sets[k].add(fn);return()=>sets[k].delete(fn)};
    function step(value){t=value;track.length=0;for(const fn of sets.onFrame)fn(t*1000);paints++;}
    (await import('/upstream/'+slug+'/client.mjs')).default({registries:{visualizers:{register:v=>entry=v}}});
    const host=document.querySelector('#host');let dispose=entry.mount(host,context);
    const change=()=>{track.length=0;for(const fn of sets.onChange)fn()};
    window.fixture={step,change,get paints(){return paints},setPaused(v){paused=v;change()},setStatic(v){staticMode=v;change()},setText(v){showText=v;change()},setScale(v){fontScale=v;change()},setConfig(v){config={...v};change()},setTheme(v){themeColor=v;change()},
      resize(w,h){host.style.width=w+'px';host.style.height=h+'px';for(const f of sets.onResize)f({width:w,height:h})},
      cut(){dispose();song={id:'test-B',title:'New fixture track',artist:'Synthetic only'};lines=[line('海岸灯塔等待天明',0,8)];t=2;dispose=entry.mount(host,context);step(t)},
      counts(){return Object.values(sets).map(s=>s.size)},dispose(){dispose()},probe(){
       const c=host.querySelector('canvas');if(!c)return null;const g=c.getContext('2d'),d=g.getImageData(0,0,c.width,c.height).data;
       let hash=2166136261,alpha=0;for(let i=0;i<d.length;i+=20){hash=Math.imul(hash^d[i],16777619);hash=Math.imul(hash^d[i+1],16777619);hash=Math.imul(hash^d[i+2],16777619);alpha+=d[i+3]>0}
       const corners=[[1,1],[c.width-2,1],[1,c.height-2],[c.width-2,c.height-2]].map(([x,y])=>g.getImageData(x,y,1,1).data[3]);
       const lyricSet=new Set(Array.from(lines.map(x=>x.fullText).join('')));
       const outside=track.filter(x=>lyricSet.has(x.text)).filter(x=>x.x/c.width*host.clientWidth<safe.left-2||x.x/c.width*host.clientWidth>safe.left+safe.width+2||x.y/c.height*host.clientHeight<safe.top-2||x.y/c.height*host.clientHeight>safe.top+safe.height+2);
       return {w:c.width,h:c.height,hash:hash>>>0,alpha,corners,line:c.dataset.originalLine,clock:c.dataset.originalClock,painted:c.dataset.rendererPainted,lyricCalls:track.filter(x=>lyricSet.has(x.text)).length,outside};
      }};
   },{slug,width,height,safe,target});
   await page.waitForTimeout(80);
   const sample=async(t,label)=>{const info=await page.evaluate(t=>{window.fixture.step(t);return window.fixture.probe()},t);if(!info?.alpha||info.painted!=='true')throw Error('blank frame '+t);if(info.outside.length)throw Error('lyric anchor escaped safe area '+JSON.stringify(info.outside));
    if(label)await page.screenshot({path:resolve(folder,label+'.png')});return info};
   const frames=[];for(let i=0;i<55;i++){const t=1+i*.14;
    frames.push({t,...await sample(t,i===1?'01-enter':i===14?'02-mid':i===33?'03-gap':i===50?'04-next':null)});
   }
   if(new Set(frames.map(f=>f.hash)).size<20||frames.some(f=>f.corners.some(a=>a<240)||f.lyricCalls<1))throw Error('static or partially unpainted physical background');
   if(frames.find(f=>f.t>5&&f.t<6)?.line!=='0'||!frames.find(f=>f.t>7.2&&f.t<8&&f.line==='1'))throw Error('line gap/next selection failed');
   await page.evaluate(()=>window.fixture.setPaused(true));const paused1=await sample(7.8),paused2=await sample(7.8);if(paused1.hash!==paused2.hash)throw Error('same paused clock changed');
   const seek=await sample(2.3,'05-seek');if(seek.line!=='0')throw Error('backseek line mismatch');
   await page.evaluate(()=>{window.fixture.setScale(1.8);window.fixture.setTheme('#ec83ad')});await sample(13.6,'06-long-large-font');
   await page.evaluate(()=>window.fixture.setText(false));const hidden=await sample(13.6,'07-hide-text');
   if(hidden.lyricCalls!==0)throw Error('hidden lyrics still painted');
   await page.evaluate(()=>{window.fixture.setText(true);window.fixture.setScale(1);window.fixture.setConfig({transparentBackground:true})});const transp=await sample(8.1,'08-transparent');
   if(transp.hash===hidden.hash)throw Error('transparent/text setting made no difference');
   const controls=slug.includes('spring')?{stiffness:420,damping:6,stagger:90,glow:1,size:1.3,liquid:true,bg:false,dim:.2,shake:false}:slug.includes('specimen')?{quality:'low',slices:3,mode:'negative',subject:'specimen',frames:0,dust:1,tint:'off',camera:false,shake:false}:{quality:'low',palette:'editorial',paperTone:'white',camStyle:'gentle',markStyle:'stamp',grain:0,shake:true};
   await page.evaluate(controls=>window.fixture.setConfig(controls),controls);const altered=await sample(8.1,'09-altered');
   if(altered.hash===transp.hash)throw Error('parameter update made no difference');
   await page.evaluate(()=>window.fixture.cut());const cut=await sample(2.0,'10-cut');
   if(cut.line!=='0'||cut.hash===seek.hash)throw Error('new track did not remount');
   await page.evaluate(()=>window.fixture.dispose());const released=await page.evaluate(()=>({counts:window.fixture.counts(),canvas:!!document.querySelector('#host canvas')}));
   if(released.canvas||released.counts.some(x=>x!==0)||errors.length)throw Error('lifecycle cleanup or errors: '+JSON.stringify({released,errors}));
   results.push({key,ok:true,count:frames.length,distinct:new Set(frames.map(f=>f.hash)).size,pausedSame:paused1.hash===paused2.hash,seek:seek.line,cut:cut.line,controlsChanged:true,released,errors});
  }catch(e){results.push({key,ok:false,error:String(e),errors});await page.screenshot({path:resolve(folder,'failed.png')}).catch(()=>{})}
  finally{await page.close()}
  console.log(JSON.stringify(results.at(-1)));
 }
}finally{await browser.close();server.close();await writeFile(resolve(output,'original-lizi-report.json'),JSON.stringify(results,null,2))}
if(results.some(r=>!r.ok))process.exitCode=1;
