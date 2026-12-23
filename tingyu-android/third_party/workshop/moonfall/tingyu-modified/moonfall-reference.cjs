const {chromium}=require('D:/tingyu/source/tingyu-repo/tingyu-android/node_modules/playwright');
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const original=path.join(__dirname,'corresponding-source','folium-original');
const out=path.join(__dirname,'qa');fs.mkdirSync(out,{recursive:true});
const base='https://moonfall-qa.invalid';
(async()=>{
const browser=await chromium.launch({headless:true});const denied=[],errs=[],report=[];
async function open(mode,wide){
 const ctx=await browser.newContext({viewport:wide?{width:960,height:540}:{width:420,height:720},deviceScaleFactor:1,serviceWorkers:'block'});const page=await ctx.newPage();
 page.on('pageerror',e=>errs.push(mode+': '+e.message));
 await ctx.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin!==base){denied.push(url.origin);return route.abort()}
  if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data: blob:; connect-src \'none\'; worker-src \'none\'; frame-src \'none\'"><style>html,body,#host{position:absolute;inset:0;margin:0;overflow:hidden;background:#10131b;color:white}</style><div id=host></div>'})
  const relative=decodeURIComponent(url.pathname).slice(1),from=relative.startsWith('original/')?original:__dirname;
  const file=path.resolve(from,relative.startsWith('original/')?relative.slice(9):relative);
  if(!file.startsWith(from+path.sep)||!file.endsWith('.mjs')||!fs.existsSync(file)){denied.push(url.pathname);return route.abort()}
  return route.fulfill({path:file,contentType:'text/javascript'});
 });
 await page.addInitScript(()=>{let rand=0xabcd1234;Math.random=()=>{rand=(Math.imul(1664525,rand)+1013904223)>>>0;return rand/4294967296};
 window.qaNow=1000;Object.defineProperty(performance,'now',{value:()=>window.qaNow,configurable:true});});
 await page.goto(base);
 await page.evaluate(async mode=>{
  const lyrics=['Where distant stars remember rain','Across the velvet autumn sky','A moonlit road will lead us home','And morning frees the winter light'].map((fullText,i)=>{const startTime=i*6,endTime=startTime+5.5,parts=fullText.split(' ');return {fullText,startTime,endTime,words:parts.map((text,j)=>({text:(j?' ':'')+text,startTime:startTime+j*(5.3/parts.length),endTime:startTime+(j+.95)*(5.3/parts.length)})),translation:'Original test subtitle '+(i+1)}});let t=0,settings={},paused=true;
  if(mode==='original'){
   let d;const callbacks={frame:new Set,resize:new Set,change:new Set,time:new Set};const sub=k=>fn=>{callbacks[k].add(fn);return ()=>callbacks[k].delete(fn)};
   (await import('/original/client.mjs')).default({registries:{visualizers:{register:v=>d=v}},log:{error:(...a)=>console.error(...a)},theme:{resolveFontStack:()=> 'Arial,sans-serif',resolveFontWeight:()=>800},lyrics:{resolveWordColor:()=>''}});
   const dispose=d.mount(document.querySelector('#host'),{lines:lyrics,song:{id:'qa-original',title:'Original reference song',artist:'QA author'},seed:'qa-original',staticMode:false,getTheme:()=>({wordColors:[{word:'stars',color:'#ff5555'}]}),getDisplay:()=>({showText:true}),getSurface:()=>({}),getSettings:()=>settings,getDuration:()=>24,getCoverUrl:()=>null,lyricTime:{get:()=>t},isPaused:()=>paused,audio:{getPower:()=>.4,getBands:()=>({bass:.4})},onFrame:sub('frame'),onResize:sub('resize'),onChange:sub('change'),onLyricTime:sub('time')});
   window.qaAdvance=(seconds,values,playing)=>{t=seconds;paused=!playing;window.qaNow+=1000;if(values){settings=values;for(const fn of callbacks.change)fn()}for(const fn of callbacks.frame)fn()};
   window.qaDispose=()=>dispose();
  }else{
   const {createMoonfallEngine}=await import('/MoonfallEngine.mjs');const {moonfallOptions,projectMoonfallLines}=await import('/MoonfallHostAdapter.mjs');
   // No fake rendering data: same authored timed lyrics as exact upstream reference, actual engine.
   const lines=projectMoonfallLines(lyrics.map(l=>({...l,text:l.fullText,romanization:''})),[{word:'stars',color:'#ff5555'}]);
   const host=document.querySelector('#host'),engine=createMoonfallEngine(host,{draft:moonfallOptions({}),fontStack:'Arial,sans-serif',maxDpr:()=>Infinity});
   engine.update(0,false,lines,0,'Original reference song',null,undefined,false);
   window.qaAdvance=(seconds,values,playing)=>{window.qaNow+=1000;if(values)engine.setSettings(moonfallOptions(values));engine.update(seconds*1000,playing,lines,0,'Original reference song',null,playing?.4:undefined,false)};
   window.qaDispose=()=>engine.dispose();
  }
  window.qaPixels=()=>{const c=document.querySelector('canvas');if(!c)throw Error('canvas absent');const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let binary='';for(let i=0;i<d.length;i+=32768)binary+=String.fromCharCode(...d.slice(i,i+32768));return {w:c.width,h:c.height,base64:btoa(binary)}};
 },mode);return {ctx,page};
}
for(const wide of [true,false]){
 const ref=await open('original',wide),candidate=await open('candidate',wide);
 for(const [name,t,settings,playing] of [['default-1',1,null,false],['default-8',8,null,false],['default-15',15,null,false],['palette-camera',18,{followCover:'0',palette:'2',camera:'1',zoom:114,moonSize:110,stars:35},false],['transparent',20,{transparentBackground:true,followCover:'0',palette:'1',fontSize:125},false],['resume',21,null,true]]){
  await Promise.all([ref.page.evaluate(args=>window.qaAdvance(...args),[t,settings,playing]),candidate.page.evaluate(args=>window.qaAdvance(...args),[t,settings,playing])]);
  const [a,b]=await Promise.all([ref.page.evaluate(()=>window.qaPixels()),candidate.page.evaluate(()=>window.qaPixels())]);
  assert.equal(a.w,b.w);assert.equal(a.h,b.h);
  const aa=Buffer.from(a.base64,'base64'),bb=Buffer.from(b.base64,'base64');
  let sum=0,count=0,nonzero=0;for(let i=0;i<aa.length;i++){const diff=Math.abs(aa[i]-bb[i]);sum+=diff;if(diff>10)count++;if(bb[i])nonzero++}
  assert.ok(nonzero>100,'candidate drew actual pixels');
  const hash=crypto.createHash('sha256').update(bb).digest('hex');
  report.push({viewport:wide?'landscape':'portrait',name,time:t,size:[a.w,a.h],mae:sum/aa.length,changedOver10:count/aa.length,exact:aa.equals(bb),hash});
  if(name==='default-8'||name==='transparent'){await candidate.page.screenshot({path:path.join(out,(wide?'wide':'portrait')+'-'+name+'-candidate.png')});await ref.page.screenshot({path:path.join(out,(wide?'wide':'portrait')+'-'+name+'-original.png')});}
 }
 await Promise.all([ref.page.evaluate(()=>window.qaDispose()),candidate.page.evaluate(()=>window.qaDispose())]);assert.equal(await candidate.page.locator('canvas').count(),0);assert.equal(await ref.page.locator('canvas').count(),0);
 await ref.ctx.close();await candidate.ctx.close();
}
assert.deepEqual(denied,[]);assert.deepEqual(errs,[]);
await browser.close();fs.writeFileSync(path.join(out,'actual-moonfall-reference.json'),JSON.stringify({report,denied,errs},null,2));
console.log(report.map(x=>x.viewport+' '+x.name+': MAE '+x.mae.toFixed(3)+' exact='+x.exact).join('\n'));
})().catch(e=>{console.error(e);process.exitCode=1});
