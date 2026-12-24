const {createRequire}=require('module');const req=createRequire(process.cwd()+'/package.json');
const {chromium}=req('playwright'),fs=require('fs'),path=require('path');
const base='src/components/visualizer/workshop/secondBatch/';
const crypto=require('crypto'),assert=require('node:assert/strict');
const reference=process.env.IRON_REFERENCE_SOURCE;
if(!reference)throw Error('Set IRON_REFERENCE_SOURCE to the reviewed, local MIT client.mjs (no network download is performed).');
assert.equal(crypto.createHash('sha256').update(fs.readFileSync(reference)).digest('hex'),'4f9661ce81c36ff66079718f08aeb26f2a9fbb02425aca764740ba16c6d9e29b');
const temp=process.env.IRON_PARITY_OUTPUT||path.join(require('node:os').tmpdir(),'tingyu-iron-parity');
fs.mkdirSync(temp,{recursive:true});
const abs=p=>JSON.stringify(path.resolve(p).replaceAll('\\','/'));
(async()=>{const {rolldown}=await import(require('url').pathToFileURL(req.resolve('rolldown')).href);
const code='export {default as React} from '+abs(req.resolve('react'))+';export {createRoot} from '+abs(req.resolve('react-dom/client'))+';export {flushSync} from '+abs(req.resolve('react-dom'))+';export {default as Renderer} from '+abs(base+'IronTimeRenderer.tsx')+';export {default as Original} from '+abs(reference)+';export {segmentLyricWords} from '+abs('src/utils/lyrics/wordSegmentation.ts')+';export {resolveThemeFontStack,resolveThemeFontWeight} from '+abs('src/utils/fontStacks.ts')+';export * as host from '+abs('src/components/visualizer/workshop/stageContext.ts')+';';
const bundle=await rolldown({input:'iron-parity',plugins:[{name:'entry',resolveId(id){if(id==='iron-parity')return id;},load(id){if(id==='iron-parity')return code;}}]});
const {output}=await bundle.generate({format:'iife',name:'IronParity'});const compiled=output[0].code;
const browser=await chromium.launch({headless:true});
const result=[];
try{
for(const [target,w,h,safe] of [['front',412,732,null],['rear-full',765,462,null],['rear-safe',765,462,{left:241,top:20,width:454,height:418}]]){
  for(const variant of ['original','current']){
    if(target==='rear-safe'&&variant==='original')continue;
    const page=await browser.newPage({viewport:{width:w,height:h}});let errors=[];page.on('pageerror',e=>errors.push(String(e)));
    await page.setContent('<style>body{margin:0;background:#100d0b;font:16px sans-serif}#stage{position:absolute;inset:0}</style><main id=stage></main>');
    await page.addScriptTag({content:compiled});
    await page.evaluate(({variant,target,safe,w,h})=>{
      const q=window.IronParity;
      let now=0;Object.defineProperty(performance,'now',{value:()=>now});
      let rng=123456789;Math.random=()=>((rng=Math.imul(1664525,rng)+1013904223|0)>>>0)/4294967296;
      let t=0,paused=false,queue=new Map(),next=1;
      const lines=['晨光轻轻穿过树林','Across a violet paper sky','晚风吹散远山薄雾'].map((fullText,i)=>{
       const startTime=1+i*5;const letters=Array.from(fullText);return {fullText,startTime,endTime:startTime+3.8,words:letters.map((text,j)=>({text,startTime:startTime+j*3.8/letters.length,endTime:startTime+(j+1)*3.8/letters.length})),translation:'Authored QA only'};});
      const theme={name:'QA',backgroundColor:'#100d0b',primaryColor:'#f4f4f5',accentColor:'#f4f4f5',secondaryColor:'#aaa',fontStyle:'sans',animationIntensity:'normal'};
      const value=(init)=>{let v=init,subs=new Set();return{get:()=>v,set:n=>{v=n;for(const cb of subs)cb(n)},on:(_e,cb)=>{subs.add(cb);return()=>subs.delete(cb)}}};
      const mv=value(0),zero=value(0),spectrum=value([]),ctx=q.host.makeStageContext({target:'front',instance:'qa-iron-parity',lyrics:q.host.projectLyrics(lines),fontFamily:q.resolveThemeFontStack(theme),fontWeight:q.resolveThemeFontWeight(theme,700),theme:{primary:'#fff',accent:'#fff',background:'#100d0b'},showText:true});
      if(variant==='original'){
        let reg,frame;
        const folium={registries:{visualizers:{register(v){reg=v}}},theme:{resolveFontStack:()=>q.resolveThemeFontStack(theme),resolveFontWeight:(_t,w)=>q.resolveThemeFontWeight(theme,w)},lyrics:{segmentWords:l=>q.segmentLyricWords(l).map(s=>({...s,index:Array.from(l.fullText.slice(0,s.index)).length}))}};
        q.Original(folium);
        window.stopIron=reg.mount(document.getElementById('stage'),{lines,seed:'qa-iron-parity',getLineIndex:()=>q.host.sampleStageFrame(ctx,t,false,q.host.NO_AUDIO).lineIndex,getDisplay:()=>({lyricsFontScale:1,showText:true}),getTheme:()=>theme,getSettings:()=>({}),getSurface:()=>({transparent:false}),isPaused:()=>paused,lyricTime:{get:()=>t},onFrame:fn=>{frame=fn;return()=>{}},onChange:()=>()=>{},onResize:()=>()=>{}});
        window.advanceIron=end=>{while(t<end-.0001){t=Math.min(end,t+1/60);now=t*1000;frame();}};
      }else{
        const root=q.createRoot(document.getElementById('stage')),frameDriver={visible:()=>true,schedule:fn=>{const id=next++;queue.set(id,fn);return id},cancel:id=>queue.delete(id),afterCommit:fn=>{fn();return()=>{}}};
        let ready=0,fail=0;
        const descriptor={id:'ext:tingyu.iron-time',versionCode:2,generation:0,target:target==='rear-safe'?'rear':'front',scope:'manual',songIdentity:null,stage:{renderer:'iron-time-canvas-v1'},settings:{}};
        const config={descriptor,enabled:true,trackInstance:'qa-iron-parity',currentTime:mv,currentLineIndex:0,lines,theme,seed:'qa-iron-parity',audioPower:zero,audioBands:{bass:zero,lowMid:zero,mid:zero,vocal:zero,treble:zero,spectrum},lyricsFontScale:1,showText:true,frameDriver,rearSafeArea:safe??undefined,onSurfaceReady:()=>ready++,onSurfaceError:()=>fail++};
        function paint(){for(const [id,fn] of [...queue]){queue.delete(id);fn(now);}}
        q.flushSync(()=>root.render(q.React.createElement(q.Renderer,config)));
        window.advanceIron=end=>{while(t<end-.0001){t=Math.min(end,t+1/60);now=t*1000;mv.set(t);paint();}};
        window.stopIron=()=>q.flushSync(()=>root.unmount());
        window.ironState=()=>({ready,fail,queue:queue.size});
        window.pauseSeek=sec=>{paused=true;q.flushSync(()=>root.render(q.React.createElement(q.Renderer,{...config,paused:true})));t=sec;now+=100;mv.set(t);paint();};
      }
      window.inspectIron=()=>({canvas:[...document.querySelectorAll('canvas')].map(c=>({w:c.width,h:c.height,stage:c.dataset.workshopStage||null,time:c.dataset.workshopLyricTime||null,line:c.dataset.workshopLine||null,audio:c.dataset.workshopAudio||null})),text:document.querySelector('#stage').textContent,clip:document.querySelector('[data-iron-lyrics]')?.parentElement.getBoundingClientRect().toJSON()??null,state:window.ironState?.()??null});
    },{variant,target,safe,w,h});
    const receipts=[];
    for(const sec of [0.6,1.3,2.1,3.5,5.8,6.6,8.3]){
      await page.evaluate(sec=>window.advanceIron(sec),sec);
      await page.screenshot({path:path.join(temp,'parity-'+variant+'-'+target+'-'+sec+'.png')});
      receipts.push({sec,...await page.evaluate(()=>window.inspectIron())});
    }
    if(variant==='current'){
      await page.evaluate(()=>window.pauseSeek(2.1));await page.screenshot({path:path.join(temp,'parity-current-'+target+'-pause-seek.png')});
      receipts.push({sec:'paused-2.1',...await page.evaluate(()=>window.inspectIron())});
      await page.evaluate(()=>window.stopIron());const disposed=await page.evaluate(()=>document.querySelectorAll('canvas').length===0&&window.ironState().queue===0);if(!disposed)errors.push('dispose leaked');
    }
    result.push({target,variant,errors,receipts});await page.close();
  }
}
const {PNG}=req('pngjs');
const metrics=[];
for(const target of ['front','rear-full']){
    for(const sec of [0.6,1.3,2.1,3.5,5.8,6.6,8.3]){
        const a=PNG.sync.read(fs.readFileSync(path.join(temp,'parity-original-'+target+'-'+sec+'.png')));
        const b=PNG.sync.read(fs.readFileSync(path.join(temp,'parity-current-'+target+'-'+sec+'.png')));
        assert.equal(a.width,b.width);assert.equal(a.height,b.height);
        let sum=0,over8=0;
        for(let i=0;i<a.data.length;i+=4){
            const d=[0,1,2].map(k=>Math.abs(a.data[i+k]-b.data[i+k]));
            sum+=d[0]+d[1]+d[2];if(Math.max(...d)>8)over8++;
        }
        const mae=sum/(a.width*a.height*3),match=1-over8/(a.width*a.height);
        metrics.push({target,sec,mae,match});
        // Pixel parity tolerance for Chromium implementations; small rounding differences are expected.
        assert.ok(mae<=2&&match>=.97,'IronTime original frame divergence: '+target+' '+sec+' '+mae+' '+match);
    }
}
for(const row of result){
    assert.deepEqual(row.errors,[]);
    if(row.variant!=='current')continue;
    const paused=row.receipts.at(-1);
    assert.equal(paused.canvas[0].time,'2.100');assert.equal(paused.canvas[0].line,'0');assert.equal(paused.canvas[0].audio,'unavailable');
    assert.equal(paused.state.ready,1);assert.equal(paused.state.fail,0);assert.equal(paused.state.queue,0);
    assert.ok(paused.text.includes('晨'));
    if(row.target==='rear-safe'){
       assert.equal(paused.canvas[0].w,765);assert.equal(paused.canvas[0].h,462);
       assert.ok(paused.clip.left>=241&&paused.clip.right<=695&&paused.clip.top>=20&&paused.clip.bottom<=438);
    }
}
fs.writeFileSync(path.join(temp,'parity-report.json'),JSON.stringify({result,metrics},null,2));console.log(result.map(x=>({target:x.target,variant:x.variant,errors:x.errors,frames:x.receipts.length,state:x.receipts[x.receipts.length-1].state})));
}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1});
