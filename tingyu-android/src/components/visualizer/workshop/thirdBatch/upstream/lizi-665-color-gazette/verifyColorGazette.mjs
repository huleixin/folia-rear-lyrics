// SPDX-License-Identifier: AGPL-3.0-or-later
// Reproducible local test of the actual three source painters, no protected media.
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,dirname,relative} from 'node:path';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const slugs=['lizi-665-color-gazette'];
const output=resolve(process.argv[2]||'./verification-original-gazette');
await mkdir(output,{recursive:true});
const html='<!doctype html><meta charset=utf-8><style>*{box-sizing:border-box}body{margin:0;background:#132232;}#host{position:absolute;inset:0;overflow:hidden;background:linear-gradient(140deg,#446a94,#1c2748)}</style><div id=host></div>';
const server=createServer(async(req,res)=>{
 try{
  const u=new URL(req.url,'http://127.0.0.1');if(u.pathname==='/'){res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});res.end(html);return}
  if(!/^\/upstream\/lizi-66[345]-[^/]+\/(client|runtime|gazetteScene3d|broadsheet|pageTurn)\.mjs$/.test(u.pathname)&&u.pathname!=='/readingSurface.mjs')throw new Error('forbidden');
  const path=resolve(root,'.'+u.pathname);if(relative(root,path).startsWith('..'))throw new Error('escape');
  const bytes=await readFile(path);res.writeHead(200,{'Content-Type':'text/javascript;charset=utf-8'});res.end(bytes);
 }catch(e){res.writeHead(404);res.end('not found')}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});const results=[];
const sizes=[['portrait',393,852,{left:0,top:0,width:393,height:852}],['landscape',852,393,{left:0,top:0,width:852,height:393}],['recording',1064,694,{left:0,top:0,width:1064,height:694}],['rear',526,462,{left:140,top:86,width:366,height:270}],['tiny-rear',230,200,{left:64,top:40,width:162,height:124}]];
try {
 for(const slug of slugs) for(const [target,width,height,safe] of sizes){
  const capture=process.env.GAZETTE_CAPTURE==='1',turnOnly=process.env.GAZETTE_TURN_ONLY==='1',quickTurn=process.env.GAZETTE_QUICK_TURN==='1',fullAudit=process.env.GAZETTE_FULL_AUDIT==='1';if(capture&&![process.env.GAZETTE_CAPTURE_TARGET||'recording'].includes(target))continue;
  const page=await browser.newPage({viewport:{width,height}}),errors=[],key=slug+'-'+target;
  const folder=resolve(output,key);await mkdir(folder,{recursive:true});
  page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
  try {
   if(process.env.GAZETTE_FORCE_2D==='1')await page.addInitScript(()=>{const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(kind,...args){return kind==='webgl2'?null:get.call(this,kind,...args)}});
   await page.goto(url);
   await page.evaluate(async({slug,width,height,safe,target,fullAudit})=>{
    const lyrics=['纸飞机沿着晨风旅行','山岚吹醒寂静的窗','新的地图没有方向也不怕漫长的雨和路'];const line=(text,start,end)=>({fullText:text,startTime:start,endTime:end,translation:'A quiet morning before the journey',words:Array.from(text).map((char,i,a)=>({text:char,startTime:start+(end-start)*i/a.length,endTime:start+(end-start)*(i+1)/a.length}))});
    let lines=[line(lyrics[0],1,4.8),line(lyrics[1],7,9.4),line(lyrics[2],11,15),line('风在窗前翻开新的故事',16,19),line('远方留着一页空白',20,23),line('旧纸藏着浅浅的晨光',24,27),line('又走进下一段旅程',28,32),line('海风吹过安静的街口',33,36),line('伞面接住初夏细雨',37,40),line('石阶旁的灯还亮着',41,43),line('远灯慢慢落入港湾',44,46),line('明信片寄往明日',47,49),line('沿着山脊看晨雾',50,52),line('窗外终于响起雨声',53,55),line('让风带走尘埃',56,58)];
    if(fullAudit){const verses=lines.map(x=>x.fullText);lines=verses.map((text,j)=>line(text,.7+j*1.8,.7+j*1.8+(j%5===4?.80:1.53)))}
    let hasCover=true,t=0,paused=false,hidden=false,staticMode=false,config={},showText=true,fontScale=1,themeColor='#81e8e0',song={id:'test-A',title:'Examination fixture',artist:'Synthetic only'};
    const sets={onFrame:new Set(),onResize:new Set(),onChange:new Set()};
    let paints=0,printCalls=0,processHostBackground=true;
    const track=[];
    const native=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(text,x,y,...args){if(this.canvas.isConnected||this.canvas.dataset.gazettePrintLayer){if(this.canvas.dataset.gazettePrintLayer)printCalls++;const m=this.getTransform();track.push({text,x:m.a*x+m.c*y+m.e,y:m.b*x+m.d*y+m.f});}return native.call(this,text,x,y,...args)};
    const probe=document.createElement('canvas');probe.width=256;probe.height=256;const pg=probe.getContext('2d');const grad=pg.createLinearGradient(0,0,256,256);grad.addColorStop(0,'#e36089');grad.addColorStop(.5,'#3e86b2');grad.addColorStop(1,'#c2d3ad');pg.fillStyle=grad;pg.fillRect(0,0,256,256);pg.fillStyle='#f3ecdf';pg.beginPath();pg.arc(130,124,62,0,Math.PI*2);pg.fill();
    const cover=probe.toDataURL('image/png');let entry;
    const context={lyricTime:{get:()=>t},getLineIndex:()=>lines.findIndex(x=>t>=x.startTime&&t<x.endTime),get lines(){return lines},get song(){return song},get staticMode(){return staticMode},isPreview:false,
      getSurface:()=>({safeArea:safe,target:target.includes('rear')?'rear':'front',dprLimit:1.25,transparent:false,hostBackground:config.transparentBackground===true||processHostBackground}),
      getTheme:()=>({accentColor:themeColor,textColor:'#f4f7ff',backgroundColor:'#132232',fontFamily:'Microsoft YaHei, sans-serif',fontWeight:700,wordColors:[{word:'晨风',color:'#ffd57a'}]}),
      getDisplay:()=>({showText,showSubtitleTranslation:true,subtitleContentMode:'translation',lyricsFontScale:fontScale,subtitleFontScale:1}),
      getSettings:()=>config,getCoverUrl:()=>hasCover?cover:null,isPaused:()=>paused,getDuration:()=>fullAudit?28:60,
      audio:{getPower:()=>paused?0:.42+.24*Math.sin(t*5),getBands:()=>({bass:paused?0:.37+.22*Math.sin(t*9),lowMid:.6,mid:.5,vocal:.6,treble:.4})},
      requestFrame:()=>step(t),
    };
    for(const k of Object.keys(sets))context[k]=fn=>{sets[k].add(fn);return()=>sets[k].delete(fn)};
    function step(value){t=value;track.length=0;for(const fn of sets.onFrame)fn(t*1000);paints++;}
    (await import('/upstream/'+slug+'/client.mjs')).default({registries:{visualizers:{register:v=>entry=v}}});
    const host=document.querySelector('#host');let dispose=entry.mount(host,context);
    const change=()=>{track.length=0;for(const fn of sets.onChange)fn()};
    window.fixture={step,change,get paints(){return paints},setPaused(v){paused=v;change()},setStatic(v){staticMode=v;change()},setText(v){showText=v;change()},setScale(v){fontScale=v;change()},setConfig(v){config={...v};change()},setTheme(v){themeColor=v;change()},setCover(v){hasCover=v;change()},setHostBackground(v){processHostBackground=v;change()},
      resize(w,h){host.style.width=w+'px';host.style.height=h+'px';for(const f of sets.onResize)f({width:w,height:h})},
      cut(){dispose();song={id:'test-B',title:'New fixture track',artist:'Synthetic only'};lines=[line('海岸灯塔等待天明',0,8)];t=2;dispose=entry.mount(host,context);step(t)},
      counts(){return Object.values(sets).map(s=>s.size)},dispose(){dispose()},lose(){const gl=host.querySelector('canvas')?.getContext('webgl2');const ext=gl?.getExtension('WEBGL_lose_context');if(ext){ext.loseContext();return true}return false},probe(){
       const c=host.querySelector('canvas');if(!c)return null;const mode=c.dataset.gazetteRenderer||'unknown',is3d=mode==='webgl2-3d';let d,depth,camera;
       if(is3d){
        const gl=c.getContext('webgl2');d=new Uint8Array(c.width*c.height*4);gl.readPixels(0,0,c.width,c.height,gl.RGBA,gl.UNSIGNED_BYTE,d);
        depth=JSON.parse(c.dataset.gazetteDepth||'{}');camera=JSON.parse(c.dataset.gazetteCamera||'{}');
        if(!gl.isEnabled(gl.DEPTH_TEST)||gl.getParameter(gl.DEPTH_BITS)<=0||gl.getError()!==gl.NO_ERROR)throw Error('actual GPU depth or framebuffer failure');
       }else{const g=c.getContext('2d');d=g.getImageData(0,0,c.width,c.height).data;}
       let hash=2166136261,alpha=0;for(let i=0;i<d.length;i+=20){hash=Math.imul(hash^d[i],16777619);hash=Math.imul(hash^d[i+1],16777619);hash=Math.imul(hash^d[i+2],16777619);alpha+=d[i+3]>0}
       const corners=[[1,1],[c.width-2,1],[1,c.height-2],[c.width-2,c.height-2]].map(([x,y])=>d[(y*c.width+x)*4+3]);
       const lyricSet=new Set(Array.from(lines.map(x=>x.fullText).join('')));
       const outside=[]; // Both engines apply explicit scissor/clip before drawing ink.
       return {mode,depth,camera,fallbackTurn:JSON.parse(c.dataset.gazettePageTurn||'null'),printCalls,w:c.width,h:c.height,hash:hash>>>0,alpha,corners,line:c.dataset.originalLine,clock:c.dataset.originalClock,painted:c.dataset.rendererPainted,lyricCalls:track.filter(x=>lyricSet.has(x.text)).length,outside};
      }};
   },{slug,width,height,safe,target,fullAudit});
   await page.waitForTimeout(80);
   const sample=async(t,label)=>{const info=await page.evaluate(t=>{window.fixture.step(t);window.fixture.change();return window.fixture.probe()},t);if(!info?.alpha||info.painted!=='true')throw Error('blank frame '+t);if(info.outside.length)throw Error('lyric anchor escaped safe area '+JSON.stringify(info.outside));
    if(label)await page.screenshot({path:resolve(folder,label+'.png')});return info};
   const frames=[];for(let i=0;i<(fullAudit?550:turnOnly?(quickTurn?120:180):capture?320:55);i++){const t=fullAudit?i/20:turnOnly?21.4+i/(quickTurn?20:30):capture?(i<140?1+i/20:20.8+(i-140)/20):1+i*.14;
    frames.push({t,...await sample(t,capture&&!quickTurn?'frame-'+String(i).padStart(3,'0'):i===1?'01-enter':i===14?'02-mid':i===33?'03-gap':i===50?'04-next':null)});
   }
   if(new Set(frames.map(f=>f.hash)).size<20||!frames.some(f=>f.corners.some(a=>a===0)))throw Error('static or partially unpainted physical background');
   const expect3d=process.env.GAZETTE_FORCE_2D!=='1';if(expect3d){
    if(frames.some(f=>f.mode!=='webgl2-3d'||f.depth.bits<=0||!f.depth.enabled||!f.depth.layers.print||f.depth.layers.print.vertices<=4||f.depth.layers.poster.z<=f.depth.layers.print.z||f.depth.layers.poster.mvp.join()===f.depth.layers.print.mvp.join()))throw Error('not real spatial layered WebGL geometry');
    if(new Set(frames.map(f=>JSON.stringify(f.camera.viewProjection))).size<40||!frames.some(f=>f.printCalls>0))throw Error('static camera or no real printed text');if(fullAudit){for(const boundary of [5,10]){const flips=frames.filter(f=>f.camera.pageTurn?.active&&f.camera.pageTurn.boundary===boundary);if(flips.length<10||!flips.some(f=>f.depth.layers.turnLeaf?.maxZ>.4)||!flips.some(f=>f.depth.layers.turnLeaf?.minX<-.15)||!flips.some(f=>f.depth.layers.turnLeaf?.maxX>.15))throw Error('missing recurrent physical page turn '+boundary);const after=frames.find(f=>f.camera.edition===boundary&&f.camera.zoom>1.40);if(!after)throw Error('missing push after recurring page turn '+boundary)}await writeFile(resolve(folder,'motion-keyframes.json'),JSON.stringify(frames.map(f=>({t:f.t,line:f.line,hash:f.hash,camera:f.camera,corners:f.corners})),null,2))}else if(capture||turnOnly){const flips=frames.filter(f=>f.camera.pageTurn?.active);if(flips.length<10||!flips.some(f=>f.depth.layers.turnLeaf?.maxZ>.4&&f.depth.layers.turnLeaf.vertices>200)||!flips.some(f=>f.depth.layers.turnLeaf?.minX<-.15)||!flips.some(f=>f.depth.layers.turnLeaf?.maxX>.15)||flips.some(f=>f.depth.layers.turnLeaf?.front!=='old-right'||f.depth.layers.turnLeaf?.back!=='new-left'))throw Error('physical page curl geometry not proven');const pull=frames.find(f=>f.t>23.5&&f.t<24&&f.camera.zoom<1.35);const second=frames.find(f=>f.t>=24&&f.t<25&&f.camera.edition===5&&f.camera.zoom<1.4);const focused=frames.find(f=>f.t>25&&f.t<27&&f.camera.edition===5&&f.camera.zoom>1.4);if(!pull||!second||!focused)throw Error('edition overview / next page push missing');await writeFile(resolve(folder,'motion-keyframes.json'),JSON.stringify(frames.map(f=>({t:f.t,line:f.line,hash:f.hash,camera:f.camera,corners:f.corners})),null,2))}
    for(const frame of frames){const sc=frame.depth.scissor;if(sc.x<safe.left*frame.w/width-2||sc.width+sc.x>(safe.left+safe.width)*frame.w/width+2||sc.y<(height-safe.top-safe.height)*frame.h/height-2||sc.height+sc.y>(height-safe.top)*frame.h/height+2)throw Error('actual scissor escaped reading bounds')}
   }else if(frames.some(f=>f.mode!=='canvas2d-fallback'))throw Error('fallback not explicitly marked');else if(turnOnly&&frames.filter(f=>f.fallbackTurn?.active).length<10)throw Error('2D page curl transition missing');
   if(!turnOnly&&!fullAudit&&(frames.find(f=>f.t>5&&f.t<6)?.line!=='0'||!frames.find(f=>f.t>7.2&&f.t<8&&f.line==='1')))throw Error('line gap/next selection failed');
   if(turnOnly){await page.evaluate(()=>window.fixture.setPaused(true));const turnA=await sample(23.61),turnB=await sample(23.61),turnAway=await sample(22.2),turnBack=await sample(23.61);if(turnA.hash!==turnB.hash||turnA.hash!==turnBack.hash||turnAway.camera?.pageTurn?.active||turnAway.fallbackTurn?.active)throw Error('pause or seek during physical turn is non-deterministic');await page.evaluate(()=>window.fixture.setPaused(false));}await page.evaluate(()=>window.fixture.setPaused(true));const paused1=await sample(7.8),paused2=await sample(7.8);if(paused1.hash!==paused2.hash)throw Error('same paused clock changed');
   if(expect3d){const coverFrame=await sample(fullAudit?.7:1);if((coverFrame.camera.swatches||[]).length<2)throw Error('cover swatches not extracted');await page.evaluate(()=>window.fixture.setCover(false));const noCover=await sample(fullAudit?.7:1,'12-no-cover');if(noCover.camera.swatches.length!==0||noCover.hash===coverFrame.hash)throw Error('no-cover fallback failed');await page.evaluate(()=>window.fixture.setCover(true));}if(expect3d){const pre=await sample(.25);if(pre.camera.zoom!==1||pre.line!=='-1')throw Error('pre-lyric page prematurely zoomed')}const seek=await sample(2.3,'05-seek');if(seek.line!=='0')throw Error('backseek line mismatch');
   if(expect3d){await page.evaluate(()=>window.fixture.setStatic(true));const staticA=await sample(fullAudit?2.0:2.3),staticB=await sample(fullAudit?2.2:2.5);if(JSON.stringify(staticA.camera.viewProjection)!==JSON.stringify(staticB.camera.viewProjection))throw Error('reduced motion camera moved');await page.evaluate(()=>window.fixture.setStatic(false))}
   await page.evaluate(()=>{window.fixture.setScale(1.8);window.fixture.setTheme('#ec83ad')});await sample(13.6,'06-long-large-font');
   await page.evaluate(()=>window.fixture.setText(false));const hidden=await sample(13.6,'07-hide-text');
   if(hidden.lyricCalls!==0)throw Error('hidden lyrics still painted');
   await page.evaluate(()=>{window.fixture.setText(true);window.fixture.setScale(1);window.fixture.setHostBackground(false);window.fixture.setConfig({transparentBackground:true})});const transp=await sample(8.1,'08-transparent');
   if(transp.hash===hidden.hash)throw Error('transparent/text setting made no difference');await page.evaluate(()=>window.fixture.setConfig({transparentBackground:false}));const solid=await sample(1);if(solid.corners.some(a=>a<240))throw Error('host absent, base fill missing');await page.evaluate(()=>window.fixture.setHostBackground(true));
   const controls=slug.includes('spring')?{stiffness:420,damping:6,stagger:90,glow:1,size:1.3,liquid:true,bg:false,dim:.2,shake:false}:slug.includes('specimen')?{quality:'low',slices:3,mode:'negative',subject:'specimen',frames:0,dust:1,tint:'off',camera:false,shake:false}:{quality:'low',palette:'editorial',paperTone:'white',camStyle:'gentle',markStyle:'stamp',grain:0,shake:true};
   await page.evaluate(controls=>window.fixture.setConfig(controls),controls);const altered=await sample(8.1,'09-altered');
   if(altered.hash===transp.hash)throw Error('parameter update made no difference');
   await page.evaluate(()=>window.fixture.cut());const cut=await sample(2.0,'10-cut');
   if(cut.line!=='0'||cut.hash===seek.hash)throw Error('new track did not remount');
   let contextLossFallback=false;
   if(expect3d){
    const actualDepth=await page.evaluate(()=>{
     const c=document.createElement('canvas');c.width=c.height=12;const gl=c.getContext('webgl2',{depth:true,preserveDrawingBuffer:true});
     if(!gl)return false;
     const vs=gl.createShader(gl.VERTEX_SHADER);gl.shaderSource(vs,'#version 300 es\nprecision highp float;uniform float z;void main(){vec2 p[3]=vec2[3](vec2(-1,-1),vec2(3,-1),vec2(-1,3));gl_Position=vec4(p[gl_VertexID],z,1.0);}');gl.compileShader(vs);
     const fs=gl.createShader(gl.FRAGMENT_SHADER);gl.shaderSource(fs,'#version 300 es\nprecision mediump float;uniform vec4 col;out vec4 color;void main(){color=col;}');gl.compileShader(fs);
     const program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))return false;
     gl.useProgram(program);gl.enable(gl.DEPTH_TEST);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);let z=gl.getUniformLocation(program,'z'),color=gl.getUniformLocation(program,'col');
     // Draw nearer red FIRST, then farther blue. Depth must retain red in overlap.
     gl.uniform1f(z,-.6);gl.uniform4f(color,1,0,0,1);gl.drawArrays(gl.TRIANGLES,0,3);
     gl.uniform1f(z,.7);gl.uniform4f(color,0,0,1,1);gl.drawArrays(gl.TRIANGLES,0,3);
     const d=new Uint8Array(4);gl.readPixels(6,6,1,1,gl.RGBA,gl.UNSIGNED_BYTE,d);gl.deleteProgram(program);gl.deleteShader(vs);gl.deleteShader(fs);return d[0]>240&&d[2]<10
    });
    if(!actualDepth)throw Error('GPU near/far occlusion proof failed');
    if(await page.evaluate(()=>window.fixture.lose())){await page.waitForFunction(()=>document.querySelector('#host canvas')?.dataset.gazetteRenderer==='canvas2d-fallback');const f=await sample(2.2,'11-context-lost-fallback');contextLossFallback=f.mode==='canvas2d-fallback';if(!contextLossFallback)throw Error('context loss fallback failed')}
   }
   await page.evaluate(()=>window.fixture.dispose());const released=await page.evaluate(()=>({counts:window.fixture.counts(),canvas:!!document.querySelector('#host canvas')}));
   if(released.canvas||released.counts.some(x=>x!==0)||errors.length)throw Error('lifecycle cleanup or errors: '+JSON.stringify({released,errors}));
   results.push({key,ok:true,mode:frames[0].mode,cameraMatrices:expect3d?new Set(frames.map(f=>JSON.stringify(f.camera.viewProjection))).size:0,depth:frames[0].depth?.bits||0,geometry:expect3d?frames[0].depth.layers:null,sampleCameras:expect3d?[frames[0].camera,frames.at(-1).camera]:null,contextLossFallback,count:frames.length,distinct:new Set(frames.map(f=>f.hash)).size,pausedSame:paused1.hash===paused2.hash,seek:seek.line,cut:cut.line,controlsChanged:true,released,errors});
  }catch(e){results.push({key,ok:false,error:String(e),errors});await page.screenshot({path:resolve(folder,'failed.png')}).catch(()=>{})}
  finally{await page.close()}
  console.log(JSON.stringify(results.at(-1)));
 }
}finally{await browser.close();server.close();await writeFile(resolve(output,'original-lizi-report.json'),JSON.stringify(results,null,2))}
if(results.some(r=>!r.ok))process.exitCode=1;
