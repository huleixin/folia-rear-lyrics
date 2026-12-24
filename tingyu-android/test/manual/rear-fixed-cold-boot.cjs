const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const {chromium}=require('playwright');
const dist=path.resolve(process.env.REAR_DIST_DIR||'dist');
const origin='https://rear.folia.local',mode='workshop-iron-time-v2-fixed';
const owner={engine:'media3',songKey:'fixture',epoch:'fixture#1',outputSessionId:'speaker',sessionId:'native',eventRevision:1,title:'Fixture',artist:'QA',positionMs:1000,durationMs:100000,playing:false};
const config={activePlaybackContext:'main',stageSource:null,hasTrack:true,song:{id:'fixture',name:'Fixture'},songArtist:'QA',songAlbum:null,coverUrl:null,
  lyrics:{lines:[{fullText:'A quiet test line',startTime:0,endTime:12,words:[{text:'A quiet test line',startTime:0,endTime:12}]}],isWordByWord:false},
  theme:{name:'QA',backgroundColor:'#183126',primaryColor:'#ffffff',secondaryColor:'#b1dcc9',accentColor:'#86d8b8',fontStyle:'sans',animationIntensity:'normal'},
  isDaylight:false,visualizerMode:mode,lyricsFontScale:1,visualizerOpacity:1,subtitleOverlayOpacity:1,staticMode:false,hideTranslationSubtitle:false,seed:'qa',rearTapControls:true,updatedAt:1,playbackSongKey:owner.songKey,playbackEpoch:owner.epoch,playbackSessionId:owner.outputSessionId};
const mime={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.woff':'font/woff','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.ttf':'font/ttf'};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:526,height:462},serviceWorkers:"block"});let ready=0,requestedLazy=false,release;const held=new Promise(r=>release=r);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();
  if(u.pathname==='/__folia_rear/state')return route.fulfill({json:{revision:1,config,owner,track:owner,clock:{currentTime:1,duration:100,playerState:'PAUSED',playbackRate:1,sentAtMs:Date.now(),playbackSongKey:owner.songKey,playbackSessionId:owner.outputSessionId,playbackEpoch:owner.epoch}}});
  if(u.pathname==='/__folia_rear/ready'){ready++;return route.fulfill({json:{}});}
  if(u.pathname.startsWith('/__folia_rear/'))return route.fulfill({json:{}});
  if(/\/SecondBatchStage-[^/]+\.js$/.test(u.pathname)){requestedLazy=true;await held;}
  const file=path.resolve(dist,'.'+decodeURIComponent(u.pathname));if(!file.startsWith(dist+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:'Missing local fixture asset'});
  return route.fulfill({body:fs.readFileSync(file),contentType:mime[path.extname(file)]||'application/octet-stream'});
 });
 const wait=async(fn,what,ms=15000)=>{const end=Date.now()+ms;while(Date.now()<end){if(await fn())return;await new Promise(r=>setTimeout(r,40));}throw Error('timed out '+what);};
 try {
  await page.goto(origin+'/rear-lyrics.html?nativeCard=1&layer=lyrics',{waitUntil:'domcontentloaded'});
  await page.locator('[data-fixed-rear-preparing]').waitFor({state:'visible',timeout:15000});
  assert.equal(await page.locator('canvas').count(),0);await wait(()=>ready>0,'native prep shell ready');const prepared=ready;
  await wait(()=>requestedLazy,'fixed lazy request');assert.equal(await page.locator('[data-visualizer-mode=classic]').count(),0);assert.equal(await page.locator('canvas').count(),0);assert.equal(ready,prepared);
  release();await page.locator(`canvas[data-fixed-stage="${mode}"]`).waitFor({state:'visible',timeout:10000});await wait(()=>ready>prepared,'actual fixed ready');
  assert.equal(await page.locator('[data-visualizer-mode=classic]').count(),0);assert.deepEqual(errors,[]);console.log(JSON.stringify({neutralShellReady:prepared,zeroCanvasWhilePending:true,zeroBuiltIn:true,actualFixedReady:ready,errors}));
 }finally{release();await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

