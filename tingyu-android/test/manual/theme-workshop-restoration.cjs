/* Replays synthetic native snapshots through the actual packaged theme WebView.
   Usage: node test/manual/theme-workshop-restoration.cjs <extracted theme ZIP> <report dir>
   PLAYWRIGHT_CHROMIUM_EXECUTABLE optionally points to a locally installed Chromium.
   No live service or account is involved. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { chromium } = require('playwright');
const [, , packageDir, outputDir] = process.argv;
if (!packageDir || !outputDir) throw new Error('Need extracted theme package and report directory');
fs.mkdirSync(outputDir, {recursive:true});
const identity = JSON.parse(fs.readFileSync(path.join(packageDir,'theme-resource.json')));
const web = path.resolve(packageDir,'web',identity.resourceBuildId);
const sandbox = {module:{exports:{}}};
vm.runInNewContext(fs.readFileSync(path.join(web,'core.js'),'utf8'),sandbox);
const core=sandbox.module.exports;
const raw = x=>Buffer.from(JSON.stringify(x),'utf8');
const sha = b=>crypto.createHash('sha256').update(b).digest('hex');
const packet = (b,i)=>({chunk:i,chunks:Math.ceil(b.length/8192),encoding:'identity',data:b.subarray(i*8192,(i+1)*8192).toString('base64'),rawBytes:b.length,wireBytes:b.length,wireCrc32:core.crc32(b),crc32:core.crc32(b),sha256:sha(b)});
const genericQA=process.env.TINGYU_THEME_QA_GENERIC==='1';
const descriptor = genericQA?{id:'ext:qa.future-stage',versionCode:7,generation:1,target:'rear',scope:'manual',songIdentity:null,stage:{renderer:'lyrics-scene-v1',color:'#FFFFFF',accentColor:'#89AAFF',backgroundColor:'#101820',shape:'circle',gradient:{color:'#345678',direction:'diagonal'},layers:[{kind:'rings',color:'#ABCDEF',opacity:.9,count:12,x:.5,y:.5,size:.3,spread:.3,motion:'pulse',speed:.8,reactivity:.5}]},settings:{audioReactive:true,scale:1,showLyrics:true,shape:'circle'}}:{id:'ext:tingyu.hz52',versionCode:2,generation:1,target:'rear',scope:'manual',songIdentity:null,stage:{renderer:'hz52-canvas-v1'},settings:{transparentBackground:false,reach:1,beatSensitivity:1,sensitivity:1,opacity:.8,fontScale:1}};
const config = raw({visualizerMode:'hanabi',lyricsFontScale:1,visualizerFrameRate:20,theme:{primaryColor:'#faf3df',secondaryColor:'#c7ced3',accentColor:'#d8abfc',backgroundColor:'#112233',fontStyle:'default'},background:{mode:'common',transparent:false},songTitle:'Synthetic fixture',songArtist:'QA'});
const lyrics = token=>raw({units:'seconds',isWordByWord:true,lines:[{fullText:token,startTime:160,endTime:190,words:[{text:token,startTime:160,endTime:190}]}]});
const cases=['initial','same-song','new-song','terminal-ordinary','handoff-recheck'];
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.json':'application/json','.fpx':'application/octet-stream'};
const expectedWorkshop=descriptor.id;
const report=[];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--disable-background-networking','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
 try { for(const variant of cases){
  const ctx=await browser.newContext({viewport:{width:700,height:480},serviceWorkers:'block'});
  try{
   const page=await ctx.newPage(),errors=[],events=[],blocked=[];
   let phase=variant==='initial'?'pending':'old',elapsed=0,forceRecheck=false,requestCount=0;
   const oldSong='qa-old-song',newSong=variant==='new-song'?'qa-new-song':oldSong;
   function snapshot(){
    requestCount++;
    if(phase==='pending'||forceRecheck){forceRecheck=false;return{enabled:true,pending:true,songId:newSong,generation:2};}
    const old=phase==='old',generation=old?1:2,songId=old?oldSong:newSong,session=old?'qa-old-owner':'qa-new-owner',revision=generation,transactionId='qa-tx-'+generation;
    const s={enabled:true,idle:false,pending:false,session,generation,revision,positionMs:163000,durationMs:200000,serverWallMs:Date.now(),serverElapsedMs:++elapsed,playing:true,rate:1,songId,transactionId,stage:6,stageId:'hanabi',protocolVersion:2,configKey:variant==='handoff-recheck'&&!old?'q-new-config':'q-config',lyricKey:'q-lyrics-'+songId,lyricBytes:lyrics(songId).length,lyricCrc32:core.crc32(lyrics(songId)),coverKey:'',nonce:'qa-nonce'};
    if(phase!=='ordinary'){s.workshopThemeAbi=1;s.workshopRearStage=descriptor;s.themeBinding={session,generation,transactionId,songId,leaseMs:30000};}
    return s;
   }
   await page.exposeFunction('__qaMamlRequest',async uri=>{
    const u=new URL(uri),kind=u.pathname,rid=u.searchParams.get('rid');let result={},ok=true;
    if(kind==='/snapshot')result=snapshot();
    else if(kind==='/config'){result=packet(config,Number(u.searchParams.get('chunk')));if(variant==='handoff-recheck'&&phase==='transfer'){phase='pending';forceRecheck=true;}}
    else if(kind==='/lyrics'){const token=u.searchParams.get('key').replace('q-lyrics-','');result=packet(lyrics(token),Number(u.searchParams.get('chunk')));}
    else if(kind==='/telemetry'){events.push(JSON.parse(u.searchParams.get('data')));result={ok:true};}
    else {ok=false;result={error:'unsupported fixture route'};}
    return raw({rid,ok,result}).toString('base64');
   });
   await page.addInitScript(()=>{
    if(window!==window.parent)return;
    const state={};window.qaNativeState=state;
    window.maml={putString:(k,v)=>{state[k]=v},putInt:(k,v)=>{state[k]=v},getStringByName:k=>state[k]||'',getDoubleByName:k=>state[k]||0,doAction(action){if(action==='request')window.__qaMamlRequest(state.request_uri).then(payload=>window.themeAccept(payload,0));}};
   });
   await ctx.route('**/*',route=>{
    const u=new URL(route.request().url()),n=u.pathname.slice(1)||'index.html',file=path.resolve(web,n);
    if(u.origin!=='http://theme-workshop.invalid'||!file.startsWith(web+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){blocked.push(u.href);return route.abort();}
    return route.fulfill({path:file,contentType:types[path.extname(file)]||'application/octet-stream'});
   });
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto('http://theme-workshop.invalid/');await page.evaluate(()=>window.themeLifecycle('resume'));
   const waitStage=id=>page.waitForFunction(id=>window.themeDiagnostics?.().renderedStageId===id&&window.themeDiagnostics?.().firstFrame==='web-visible; physical-output-unverified',id,{timeout:30000});
   const sample=()=>page.evaluate(()=>{
    const d=window.themeDiagnostics?.(),frame=document.querySelector('#renderer').contentDocument,state=window.qaNativeState;
    return{stage:d?.renderedStageId,frame:d?.firstFrame,song:d?.song,tx:d?.renderedTransactionId,workshop:!!frame.querySelector('[data-theme-workshop]'),canvases:frame.querySelectorAll('.theme-slot canvas').length,mamlReady:state.webAodReady||0,mamlSong:state.webAodSong||'',pending:!!d?.restorationPending};
   });
   if(variant!=='initial')await waitStage(expectedWorkshop);
   const before=await sample(),mark=events.length;
   if(variant==='handoff-recheck')phase='transfer';else phase='pending';
   await page.evaluate(()=>window.themeRefresh());
   await page.waitForTimeout(4500);
   const pending=await sample();
   const pendingEvents=events.slice(mark).filter(e=>e.event==='runtime-created');
   await page.screenshot({path:path.join(outputDir,variant+'-pending.png')});
   phase=variant==='terminal-ordinary'?'ordinary':'new';
   await page.evaluate(()=>window.themeRefresh());
   await waitStage(variant==='terminal-ordinary'?'hanabi':expectedWorkshop);
   const restored=await sample();
   await page.screenshot({path:path.join(outputDir,variant+'-restored.png')});
   const result={variant,before,pending,restored,pendingEvents,errors,blocked,requestCount};
   report.push(result);fs.writeFileSync(path.join(outputDir,'report.json'),JSON.stringify({identity,report},null,2));
   assert.equal(pending.mamlReady,0,variant+' presented unverified frame');
   assert.equal(pending.workshop,false,variant+' retained unverified workshop');
   assert.equal(pending.canvases,0,variant+' mounted a fallback canvas');
   assert.equal(pendingEvents.length,0,variant+' created fallback runtime while pending');
   assert.equal(restored.mamlReady,1);assert.equal(restored.mamlSong,newSong);assert.equal(restored.tx,'qa-tx-2');
   assert.equal(restored.workshop,variant!=='terminal-ordinary');
   assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
   console.log(variant,'PASS',pending.mamlReady,restored.stage,restored.tx);
  }finally{await ctx.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
