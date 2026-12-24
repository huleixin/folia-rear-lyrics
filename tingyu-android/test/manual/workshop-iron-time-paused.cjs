/** Actual app component, same local authored CJK/Latin fixture and clock as Android rear QA. */
const {createRequire}=require('node:module'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const req=createRequire(process.cwd()+'/package.json'),{chromium}=req('playwright'),{PNG}=req('pngjs');
const abs=p=>JSON.stringify(path.resolve(p).replaceAll('\\','/'));
(async()=>{
 const {rolldown}=await import(require('node:url').pathToFileURL(req.resolve('rolldown')).href);
 const source='export {default as React} from '+abs(req.resolve('react'))+';export {createRoot} from '+abs(req.resolve('react-dom/client'))+';export {flushSync} from '+abs(req.resolve('react-dom'))+';export {default as Renderer} from '+abs('src/components/visualizer/workshop/secondBatch/IronTimeRenderer.tsx')+';';
 const bundle=await rolldown({input:'iron-paused-regression',plugins:[{name:'entry',resolveId(id){if(id==='iron-paused-regression')return id;},load(id){if(id==='iron-paused-regression')return source;}}]});
 const {output}=await bundle.generate({format:'iife',name:'IronPause'});
 const out=process.env.IRON_PAUSED_OUTPUT||path.join(require('node:os').tmpdir(),'tingyu-iron-paused-regression');fs.mkdirSync(out,{recursive:true});
 const browser=await chromium.launch({headless:true});
 try{
 for(const [target,safe] of [['rear-full',null],['rear-safe',{left:241,top:20,width:454,height:418}]]){
   const page=await browser.newPage({viewport:{width:960,height:540}}),errors=[];
   page.on('pageerror',e=>errors.push(String(e)));
   await page.setContent('<style>body{margin:0;background:#09090b;font:16px sans-serif}#stage{position:absolute;inset:0}</style><main id=stage></main>');
   await page.addScriptTag({content:output[0].code});
   await page.evaluate(({safe})=>{
     const q=window.IronPause;let now=15000,queue=new Map(),next=1,ready=0,fail=0;
     Object.defineProperty(performance,'now',{value:()=>now});
     const lines=['晨光轻轻 穿过树林','Across a violet paper sky','晚风吹散 远山薄雾','The window frames a silver dawn'].map((fullText,i)=>{
       const startTime=i*6,parts=fullText.split(' '),len=5.3/parts.length;
       return {fullText,startTime,endTime:startTime+5.5,words:parts.map((word,j)=>({text:(j>0?' ':'')+word,startTime:startTime+j*len,endTime:startTime+j*len+len*.95})),translation:'Authored QA only'};
     });
     const value=init=>{let v=init,subs=new Set();return{get:()=>v,set:n=>{v=n;for(const cb of subs)cb(n)},on:(_e,cb)=>{subs.add(cb);return()=>subs.delete(cb)}}};
     const mv=value(1.6),zero=value(0),spectrum=value([]),component=q.createRoot(document.getElementById('stage'));
     const theme={name:'QA actual host default',backgroundColor:'#09090b',primaryColor:'#f4f4f5',accentColor:'#f4f4f5',secondaryColor:'#71717a',fontStyle:'sans',animationIntensity:'normal'};
     const driver={visible:()=>true,schedule:f=>{const n=next++;queue.set(n,f);return n},cancel:n=>queue.delete(n),afterCommit:f=>{f();return()=>{}}};
     const descriptor={id:'ext:tingyu.iron-time',versionCode:2,generation:0,target:'rear',scope:'manual',songIdentity:null,stage:{renderer:'iron-time-canvas-v1'},settings:{}};
     const props={descriptor,enabled:true,trackInstance:'workshop-second-batch-authored-rear-fixture',currentTime:mv,currentLineIndex:0,paused:true,lines,theme,seed:'workshop-second-batch-authored-rear-fixture',audioPower:zero,audioBands:{bass:zero,lowMid:zero,mid:zero,vocal:zero,treble:zero,spectrum},lyricsFontScale:1,showText:true,frameDriver:driver,rearSafeArea:safe??undefined,onSurfaceReady:()=>ready++,onSurfaceError:()=>fail++};
     q.flushSync(()=>component.render(q.React.createElement(q.Renderer,props)));
     function pump(){for(const [id,fn] of [...queue]){queue.delete(id);fn(now);}}
     window.seek=t=>{now+=100;mv.set(t);pump();};
     window.resizeSame=()=>{now+=100;window.dispatchEvent(new Event('resize'));pump();};
     window.pump=pump;
     window.report=()=>{let canvas=document.querySelector('canvas[data-workshop-stage]'),holders=[...document.querySelectorAll('[data-iron-lyrics] [data-overlap-fit-row] > span')];
       const visible=holders.filter(h=>getComputedStyle(h).visibility==='visible'&&h.style.opacity!=='0'&&Number(h.children[0]?.style.opacity)>.3).map(h=>h.children[0].textContent.trim());
       const ctx=canvas?.getContext('2d'),pixel=ctx?.getImageData(0,0,1,1).data;
       return{visible,time:canvas?.dataset.workshopLyricTime,line:canvas?.dataset.workshopLine,alpha:pixel?.[3],ready,fail,queue:queue.size};
     };
     window.dispose=()=>{q.flushSync(()=>component.unmount());return !document.querySelector('canvas')&&queue.size===0;};
     pump();
   },{safe});
   await page.evaluate(async()=>{await document.fonts.ready;window.pump();});
   const snapshots=[];
   async function capture(label,sec,line,word){
     const report=await page.evaluate(()=>window.report());
     assert.equal(report.time,sec);assert.equal(report.line,line);assert.equal(report.alpha,255);
     assert.equal(report.fail,0);assert.ok(report.visible.includes(word),label+' visible current word: '+JSON.stringify(report));
     const buf=await page.screenshot({path:path.join(out,target+'-'+label+'.png')});
     const png=PNG.sync.read(buf);let illuminated=0;
     for(let i=0;i<png.data.length;i+=4)if(Math.max(png.data[i],png.data[i+1],png.data[i+2])>40)illuminated++;
     assert.ok(illuminated>35,label+' black or nearly blank frame: '+illuminated);
     snapshots.push({label,report,illuminated});
   }
   await capture('cold-paused-1.6','1.600','0','轻轻');
   await page.evaluate(()=>window.resizeSame());
   await capture('same-time-resize-1.6','1.600','0','轻轻');
   await page.evaluate(()=>window.seek(8.1));
   await capture('paused-seek-8.1','8.100','1','a');
   await page.evaluate(()=>window.resizeSame());
   await capture('same-time-resize-8.1','8.100','1','a');
   await page.evaluate(()=>window.seek(1.6));
   await capture('backward-paused-seek-1.6','1.600','0','轻轻');
   assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>window.dispose()),true);
   fs.writeFileSync(path.join(out,target+'.json'),JSON.stringify(snapshots,null,2));console.log(target,snapshots.map(s=>({label:s.label,illuminated:s.illuminated,visible:s.report.visible})));
   await page.close();
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
