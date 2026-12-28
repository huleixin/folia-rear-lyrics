import {projectedImages} from './projectedImages';
import {setVisualizerRenderingSuspended} from '@tingyu/utils/visualizerFrameChannel';
import {applyThemePower,updatePowerData,stageHeartbeat,setStageFrame,stageFailed,themePower,setHostDriven} from './power';
import {selectWallpaper,defaultWallpaper} from './StandbyWallpaper';
import {RENDERER_BUILD_ID,PROTOCOL_VERSION} from './generated/build';
import {loaders} from './generated/stage-loaders';
import {WORKSHOP_THEME_ABI,projectThemeWorkshop,verifyThemeWorkshopFont,type ThemeWorkshopSelection} from './workshopDescriptor';
import type {SweetRuntimeDescriptor} from '@tingyu/components/visualizer/workshop/stageContext';
// Production playback transport: immutable resources and sparse authoritative time anchors.
export type StageDelivery={owner:string;transactionId:string;config:any;audio:any;stage:number;songId:string;isWordByWord?:boolean;lines:any[];coverUrl:string|null;background:any;playing:boolean;rate:number;position:()=>number;duration?:number;workshop?:ThemeWorkshopSelection|null};
const w=window as any,C=w.ThemeCore,clock=new C.Clock();
const status:any={sample:'tingyu-theme',rendererBuildId:RENDERER_BUILD_ID,protocolVersion:PROTOCOL_VERSION,workshopThemeAbi:WORKSHOP_THEME_ABI,themeBuildId:w.TINGYU_THEME_BUILD?.themeBuildId||'unknown-html',htmlBuildId:w.TINGYU_THEME_BUILD?.htmlBuildId||'unknown-html',renderer:'upstream-stage',surface:'system-MAML-WebView',connected:false,stageMounted:false,life:'init',lyricBytes:0,lyrics:0,integrity:'pending',cover:'pending',fps:0,error:null,queryCount:0,restores:0};
let visibleSong='', visibleTransaction='';
let themeWorkshop:ThemeWorkshopSelection|null=null,lastWorkshopPulse=0,lastWorkshopRefresh=0;
function renewWorkshop(s:any){themeWorkshop=projectThemeWorkshop(s);}
function currentWorkshop(){return themeWorkshop&&themeWorkshop.expiresAt>performance.now()?themeWorkshop:null;}
let idleSince=0, requestedSong='', requestedTransaction='';
function expectStage(song='', transaction='') {
 if(song!==requestedSong || transaction!==requestedTransaction) setStageFrame('');
 requestedSong=song;requestedTransaction=transaction;
}
function forgetFrame() {
 visibleSong=visibleTransaction='';setStageFrame('');
}

// The native provider has not yet committed the restored workshop/owner.
// Do not publish the previous configuration with workshop=null: that mounts
// its built-in fallback, and may present it as the ready frame of the same song.
// Immutable lyric/config caches can stay resident; nothing may consume them
// until an authoritative snapshot is committed again.
function suspendPendingStage() {
 themeWorkshop=null;
 expectStage();
 forgetFrame();
 snapshot=null;
 aodAnchor=null;
 status.dataReady=false;
 status.stageMounted=false;
 status.layoutStable=false;
 status.firstFrame='pending';
 status.renderedStageId=null;
 status.renderedTransactionId=null;
 status.transactionId=null;
 status.requestedStage=null;
 status.receivedStage=null;
 status.committedTransaction=null;
 if(!status.restorationPending){
  status.restorationPending=true;
  updatePowerData(null);
  listeners.forEach(fn=>fn(null));
 }
}

function claimVisibleFrame() {
 if(active && visibleSong && visibleSong===requestedSong && visibleTransaction===requestedTransaction && snapshot?.transactionId===visibleTransaction) setStageFrame(visibleSong);
}
let ownedFont:FontFace|null=null,loadedFontId="";
let seq=0,pending:any=null,chain=Promise.resolve(),epoch=0,active=false,timer:any=0,busy=false,doc:any=null,snapshot:any=null,config:any=null,configKey='',lyricKey='',coverKey='',coverUrl:string|null=null,lastOwner='',frames=0,frameAt=performance.now(),lastTelemetry=0;
const listeners=new Set<(data:StageDelivery|null)=>void>();
const nativeSent:any={};
let reportedAodRow='', nextRowReport=0;
function syncNative(){if(!w.maml)return;const values:any={jsRendererBuildId:RENDERER_BUILD_ID,jsHtmlBuildId:status.htmlBuildId,jsRequested:String(status.requestedStage??'?')+' '+String(status.transactionId||''),jsRendered:String(status.renderedStageId||'none')+' '+String(status.renderedTransactionId||''),jsSize:JSON.stringify(status.firstFrameGeometry||{}).slice(0,200),jsFirstFrame:status.firstFrame||'waiting',jsError:String(status.error||nativeSent.jsError||'none').slice(0,180)};for(const [k,v]of Object.entries(values))if(nativeSent[k]!==v){try{w.maml.putString(k,v);nativeSent[k]=v;}catch{}}}
function show(){syncNative();window.dispatchEvent(new Event('theme-state'));const p=document.getElementById('theme-status');if(p)p.textContent=JSON.stringify({...status,positionMs:Math.round(clock.at()),calibrationMs:clock.errorMs,song:snapshot?.songId,generation:snapshot?.generation,stage:snapshot?.stage},null,1);}
function record(event:string,detail:any={}){
 const compact:any={tuneSupported:Object.prototype.hasOwnProperty.call(loaders,'tune'),miroSupported:Object.prototype.hasOwnProperty.call(loaders,'miro')};for(const key of ['rendererBuildId','themeBuildId','htmlBuildId','protocolVersion','workshopThemeAbi','surface','transactionId','requestedStage','receivedStage','renderedStageId','renderedTransactionId','stageMounted','layoutStable','firstFrame','life','queryCount','restores','error','firstFrameGeometry'])if(status[key]!==undefined)compact[key]=key==='error'?String(status[key]).slice(0,400):status[key];
 const value={sample:status.sample,event,detail,status:compact,wallMs:Date.now()};
 if(active){let text=JSON.stringify(value);if(text.length>2900)text=JSON.stringify({...value,detail:{truncated:true}});request('/telemetry?data='+encodeURIComponent(text)).catch(()=>{});}
}
function request(path:string):Promise<any>{
  const generation=epoch;
  const run=()=>new Promise<any>((resolve,reject)=>{
    if(!active||generation!==epoch)return reject(Error('suspended/old epoch'));
    const id='theme-'+(++seq),uri=path+(path.includes('?')?'&':'?')+'rid='+id,t0=performance.now();status.queryCount++;
    const timeout=setTimeout(()=>{if(pending?.id===id)pending=null;reject(Error('Provider/MAML timeout '+path.split('?')[0]));},4500);
    pending={id,resolve,reject,timeout,t0};
    try{
      {w.maml.putString('request_uri','content://io.github.huleixin.tingyu.theme'+uri);w.maml.putInt('request_seq',seq);w.maml.doAction('request');}
    }catch(e){clearTimeout(timeout);pending=null;reject(e);}
  });
  const retry=async()=>{for(let attempt=0;;attempt++){try{return await run();}catch(e){if(attempt>=1||generation!==epoch||!active||path.startsWith('/command')||path.startsWith('/telemetry'))throw e;status.retries=(status.retries||0)+1;}}};const task=chain.then(retry);chain=task.catch(()=>{});return task;
}
w.themeAccept=(base64:string,ms:number)=>{
  try{const p=pending;if(!p)return;if(typeof base64!=='string'||!base64.trim()){status.emptyResponses=(status.emptyResponses||0)+1;return;}const reply=C.decode(base64);if(!p||reply.rid!==p.id)return;clearTimeout(p.timeout);pending=null;status.queryMs=performance.now()-p.t0;status.providerMs=ms;if(!reply.ok){p.reject(Error(reply.error));return;}status.connected=true;status.lastQuery=Date.now();p.resolve(reply.result);}
  catch(e){status.invalidResponses=(status.invalidResponses||0)+1;status.lastInvalidLength=typeof base64==='string'?base64.length:-1;show();/* Keep pending until a matching complete response or bounded timeout. */}
};
async function bytes(path:string,guard:number){const a=new C.Assembly(path);for(let i=0;;i++){if(guard!==epoch||!active)throw Error('old resource transfer');const p=await request(path+(path.includes('?')?'&':'?')+'chunk='+i);a.add(p);if(i+1===p.chunks)break;}const raw=await a.finish();if(guard!==epoch)throw Error('retired resource');return raw;}
/** Only the current verified theme descriptor may receive the trusted signed font. */
export async function loadThemeWorkshopFont(d:SweetRuntimeDescriptor):Promise<ArrayBuffer|null> {
  const initial=currentWorkshop(),guard=epoch;
  if(!active||!initial||initial.descriptor.id!==d.id||initial.descriptor.versionCode!==d.versionCode||initial.descriptor.generation!==d.generation||!snapshot?.nonce)return null;
  const key=initial.key,b=initial.binding,nonce=String(snapshot.nonce),size=d.fontAsset.size,chunks=Math.ceil(size/8192);
  if(size!==1119336||chunks!==137||nonce.length>256)return null;
  const path='/workshop-font?id='+encodeURIComponent(d.id)+'&version='+d.versionCode+'&sha256='+d.fontAsset.sha256+'&session='+encodeURIComponent(b.session)+'&generation='+b.generation+'&transaction='+encodeURIComponent(b.transactionId)+'&nonce='+encodeURIComponent(nonce);
  const assembly=new C.Assembly(path);let lastRefresh=performance.now();
  const valid=()=>guard===epoch&&active&&currentWorkshop()?.key===key&&snapshot?.nonce===nonce;
  try{
    for(let i=0;i<chunks;i++){
      if(!valid())return null;
      if(performance.now()-lastRefresh>=8000){const s=await request('/snapshot');const next=projectThemeWorkshop(s);if(!next||next.key!==key||s.nonce!==nonce||!valid())return null;themeWorkshop=next;lastRefresh=performance.now();}
      const packet=await request(path+'&chunk='+i);
      if(!valid()||packet.mime!=='font/woff2'||packet.chunk!==i||packet.chunks!==chunks||packet.encoding!=='identity'||packet.rawBytes!==size||packet.wireBytes!==size||packet.sha256!==d.fontAsset.sha256||typeof packet.data!=='string'||packet.data.length>10924)return null;
      assembly.add(packet);
    }
    const raw:Uint8Array=await assembly.finish();if(!valid()||raw.byteLength!==size)return null;
    const result=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength) as ArrayBuffer;
    return valid()&&await verifyThemeWorkshopFont(result,d)&&valid()?result:null;
  }catch{return null;}
}
export async function readStandbyPart(id:string,part:'poster'|'motion'|'fallback',wanted:()=>boolean,revision?:string):Promise<ArrayBuffer|null>{
  const path='/standby?id='+encodeURIComponent(id)+'&part='+part;
  const revisionParam=revision?'&rev='+encodeURIComponent(revision):'';
  const assembly=new C.Assembly(path);
  const guard=epoch;
  for(let i=0;;i++){
    if(!active||guard!==epoch||!wanted()||document.hidden)throw Error('retired wallpaper');
    const packet=await request(path+revisionParam+'&chunk='+i);
    if(!active||guard!==epoch||!wanted()||document.hidden)throw Error('retired wallpaper');
    if(part==='fallback' && packet.pending===true)return null;
    assembly.add(packet);
    if(i+1===packet.chunks)break;
  }
  return (await assembly.finish()).buffer;
}
export function standbyVisible(revision?:string){
  if(revision && standbyPlayback().running){
    request('/standby-status?phase=displayed&rev='+encodeURIComponent(revision)).catch(()=>{});
  }
}
type AodAnchor = {epoch:number; generation:number; serverMs:number; positionMs:number; localMs:number};
let aodAnchor:AodAnchor|null=null;
function lyricPosition(){
  const anchor=aodAnchor;
  if(themePower().aod && snapshot?.playing && anchor?.epoch===epoch && anchor.generation===snapshot.generation && anchor.serverMs>=snapshot.serverElapsedMs){
    return Math.min(snapshot.durationMs-(snapshot.lyricOffsetMs||0),anchor.positionMs+(performance.now()-anchor.localMs)*(snapshot.rate||1));
  }
  return clock.at()-(snapshot?.lyricOffsetMs||0);
}
w.themeAodFrame=(generation:number,serverMs:number,positionMs:number,ageMs:number)=>{
  if(!active || !themePower().aod || !snapshot?.playing || generation!==snapshot.generation || requestedSong!==snapshot.songId || requestedTransaction!==snapshot.transactionId)return;
  if(![serverMs,positionMs,ageMs].every(Number.isFinite) || ageMs<0)return;
  if(serverMs>=snapshot.serverElapsedMs && (!aodAnchor || aodAnchor.epoch!==epoch || serverMs>=aodAnchor.serverMs)){
    aodAnchor={epoch,generation,serverMs,positionMs:positionMs+ageMs*(snapshot.rate||1),localMs:performance.now()};
  }
  window.dispatchEvent(new Event('theme-aod-frame'));
};
function publish(){
  if(!active||!doc||!snapshot)return;
  const data:StageDelivery={config,audio:snapshot.audio||{},transactionId:snapshot.transactionId||"legacy-untraced",owner:snapshot.session+':'+snapshot.generation,stage:snapshot.stage,songId:snapshot.songId,lines:doc.lines,isWordByWord:doc.isWordByWord,coverUrl,background:{mode:'common',transparent:false,common:{useCoverColorBg:snapshot.background===0,opacity:.72,disableGeometricBackground:snapshot.background===1,disableVignette:false}},playing:snapshot.playing,rate:snapshot.rate||1,position:lyricPosition,duration:Number(snapshot.durationMs)/1000,workshop:currentWorkshop()};
  lastOwner=data.owner;updatePowerData(data);listeners.forEach(fn=>fn(data));if(active)applyThemePower(status.life==='enterAod'?'AOD':'NORMAL');if(document.documentElement.dataset.themeResync==='true')requestAnimationFrame(()=>requestAnimationFrame(()=>{delete document.documentElement.dataset.themeResync;}));claimVisibleFrame();stageHeartbeat(status.needsFresh);if(themePower().aod){const slot=Math.floor(Date.now()/60000);document.documentElement.style.setProperty('--aod-x',((slot%3)-1)*3+'px');document.documentElement.style.setProperty('--aod-y',((Math.floor(slot/3)%3)-1)*2+'px');}status.dataReady=true;document.documentElement.dataset.themeSuspended=String(themePower().asleep);show();
  status.playing=data.playing;status.coverKey=coverKey;status.lyricKey=lyricKey;
}
async function refresh(){
  if(!active||busy)return;busy=true;const guard=epoch;
  try{
    const s=await request('/snapshot');if(guard!==epoch||!active)return;
    // Reject stale/retired snapshots before mutating the visible selection or resource transaction.
    const previous=clock.sample;if(clock.retired.has(s.session)||(previous&&previous.session===s.session&&(s.generation<previous.generation||s.revision<previous.revision||(s.revision===previous.revision&&s.serverElapsedMs<previous.serverElapsedMs))))return;
    if(s.enabled===false){status.restorationPending=false;themeWorkshop=null;expectStage();forgetFrame();applyThemePower(status.life==='enterAod'?'AOD':'NORMAL');selectWallpaper(canShowWallpaper()?defaultWallpaper:null);snapshot=null;doc=null;config=null;lyricKey=configKey=coverKey='';if(coverUrl)URL.revokeObjectURL(coverUrl);coverUrl=null;resolveResources.clear();missingPhotoEpoch=-1;if(ownedFont)document.fonts.delete(ownedFont);ownedFont=null;loadedFontId="";updatePowerData(null);listeners.forEach(fn=>fn(null));status.enabled=false;return;}
    status.enabled=true;
    if(s.idle===true){
      status.restorationPending=false;themeWorkshop=null;
      // A decoder replacement can briefly clear both ownership records.
      if(snapshot && !s.explicitStop && !idleSince){idleSince=performance.now();setTimeout(()=>{if(guard===epoch && idleSince)refresh();},350);}
      if(snapshot && !s.explicitStop && performance.now()-idleSince<320)return;
      expectStage();forgetFrame();
      if(snapshot){snapshot=null;clock.invalidate();status.stageMounted=false;}
      updatePowerData(null);listeners.forEach(fn=>fn(null));
      applyThemePower(status.life==='enterAod'?'AOD':'NORMAL');
      // The dedicated bottom player or native compatibility surface owns idle
      // video. Do not start a second decoder/transfer in the lyrics frame.
      const dedicated = s.wallpaper?.kind === 'video' && w.maml?.getDoubleByName?.('standbyDedicated') === 1;
      const nativeFailed = w.maml?.getDoubleByName?.('standbyUseAtlas') === 1 &&
        w.maml?.getDoubleByName?.('atlas_failed') === 1;
      selectWallpaper(canShowWallpaper() && (!dedicated || nativeFailed) ? s.wallpaper : null);
      notifyStandbyPower();
      delete document.documentElement.dataset.themeResync;
      return;
    }
    idleSince=0;selectWallpaper(null);
    if(s.pending){suspendPendingStage();return;}
    expectStage(s.songId,s.transactionId);

    if(status.transactionId!==s.transactionId){status.transactionId=s.transactionId;status.receivedStage=s.stage;status.requestedStage=s.stage;record('snapshot-received',{transactionId:s.transactionId,stage:s.stage,providerProtocol:s.protocolVersion,apkBuildId:s.apkBuildId});}
    const owner=s.session+':'+s.generation;
    const nextWorkshop=projectThemeWorkshop(s);
    if(themeWorkshop&&(!nextWorkshop||themeWorkshop.key!==nextWorkshop.key)){
      suspendPendingStage();
      expectStage(s.songId,s.transactionId);
    }
    // Keep the last committed stage while immutable resources are validated.
        let transferred=false,nextDoc=doc,nextConfig=config;
    let images:Awaited<ReturnType<typeof resolveResources>>|undefined;
    if(s.configKey!==configKey || (missingPhotoEpoch>=0 && missingPhotoEpoch!==guard)){transferred=true;const raw=await bytes('/config?key='+encodeURIComponent(s.configKey),guard);nextConfig=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));images=await resolveResources(nextConfig,guard,config?.background?.customImage?.url);
    if(nextConfig.uploadedFont&&nextConfig.uploadedFont.id!==loadedFontId){try{const f=nextConfig.uploadedFont;const face=new FontFace(f.family,'url('+f.url+')');await face.load();if(ownedFont)document.fonts.delete(ownedFont);document.fonts.add(face);ownedFont=face;loadedFontId=f.id;}catch{status.font='fallback';}}}

    if(s.lyricKey!==lyricKey){
      transferred=true;
      const raw=await bytes('/lyrics?key='+encodeURIComponent(s.lyricKey),guard);
      if(raw.length!==s.lyricBytes||C.crc32(raw)!==s.lyricCrc32)throw Error('lyrics/snapshot checksum mismatch');
      const parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
      // Convert units once; reuse every upstream word/layout/animation implementation unchanged.
      nextDoc=parsed.units==='seconds'?parsed:{...parsed,lines:parsed.lines.map((line:any)=>({...line,startTime:line.startMs/1000,endTime:line.endMs/1000,words:line.words.map((word:any)=>({...word,startTime:word.startMs/1000,endTime:word.endMs/1000}))}))};
      status.lyricBytes=raw.length;status.lyrics=nextDoc.lines.length;status.words=nextDoc.lines.reduce((n:number,l:any)=>n+(l.words?.length||0),0);status.integrity=w.crypto?.subtle?'length+CRC32+SHA256 OK':'length+CRC32 OK';
    }
    try{if(s.coverKey&&s.coverKey!==coverKey){
      transferred=true;
      status.cover='loading';
      const raw=await bytes('/image?key='+encodeURIComponent(s.coverKey),guard);
      const next=URL.createObjectURL(new Blob([raw],{type:'image/png'}));
      try{const image=new Image();image.src=next;await image.decode();if(guard!==epoch){URL.revokeObjectURL(next);return;}status.cover='blob decoded '+image.naturalWidth+'x'+image.naturalHeight;}
      catch(e){URL.revokeObjectURL(next);throw e;}
      const old=coverUrl;coverUrl=next;coverKey=s.coverKey;if(old)setTimeout(()=>URL.revokeObjectURL(old),3000);
    }
    }catch(e){status.cover='failed; built-in fallback: '+String(e);coverKey=s.coverKey;}
    const latest=transferred?await request('/snapshot'):s;
    if(guard!==epoch||!active)return;
    if(latest.pending){
      // Ignore a stale/retired completion just as in the primary snapshot path.
      const prior=clock.sample;
      if(!clock.retired.has(latest.session)&&!(prior&&prior.session===latest.session&&(latest.generation<prior.generation||latest.revision<prior.revision||(latest.revision===prior.revision&&latest.serverElapsedMs<prior.serverElapsedMs))))suspendPendingStage();
      return;
    }
    if(latest.idle||latest.session!==s.session||latest.generation!==s.generation||latest.lyricKey!==s.lyricKey||latest.coverKey!==s.coverKey||latest.configKey!==s.configKey){status.error='old-song transfer discarded';return;}
    if(!clock.accept(latest))return;
    if(images){
      missingPhotoEpoch=images.missing?guard:-1;
      status.resource=images.missing?'custom image unavailable; built-in fallback':
        images.dimensions || (nextConfig.background?.customImage?.url ? 'custom image reused' : 'default');
    }
    if(!latest.coverKey&&coverUrl){URL.revokeObjectURL(coverUrl);coverUrl=null;coverKey='';}status.restorationPending=false;status.transactionId=latest.transactionId;status.receivedStage=latest.stage;status.requestedStage=latest.stage;snapshot=latest;doc=nextDoc;config=nextConfig;configKey=s.configKey;lyricKey=s.lyricKey;renewWorkshop(latest);publish();status.error=null;if(status.committedTransaction!==latest.transactionId){status.committedTransaction=latest.transactionId;record('bridge-commit',{transactionId:latest.transactionId,stage:latest.stage});}
    if(status.needsFresh){status.needsFresh=false;status.lastRestore=Date.now();status.restores++;record('restored',{song:snapshot.songId,lyricKey,coverKey,position:clock.at()});}
  }catch(e){if(guard===epoch)fail('transport',e);}finally{if(guard===epoch)busy=false;show();}
}
function canShowWallpaper(){return active && !themePower().aod;}
export function standbyPlayback(){
  const aod=themePower().aod;
  return {aod,running:active && !document.hidden && !aod};
}
function notifyStandbyPower(){window.dispatchEvent(new Event('theme-standby-power'));}
export function standbyReport(event:string,part:string,reason?:string){
  status.standby={event,part,...(reason?{reason}:{})};
  record('standby-media',status.standby);
}
function schedule(){clearTimeout(timer);if(active && !(themePower().aod && nativeRowDriven))timer=setTimeout(async()=>{await refresh();schedule();},status.enabled===false?15000:themePower().aod?5000:2000);}
function fail(layer:string,e:any){status.error=layer+': '+String(e?.stack||e);show();if(layer!=='transport'){forgetFrame();stageFailed('舞台渲染失败，已回退精简歌词');}if(active)record('error',{layer,message:String(e)});}
function lifecycle(life:string){
  const entering=life==='enterAod';const follow=!nativeIdle && nativeAodMode===1 && nativeAodAllowed && !nativeAodFailed;
  const sleeping=life==='pause'||life==='aod-fallback'||entering&&!follow;
  const nextActive=!sleeping && (entering||['init','resume','exitAod','resume-gap'].includes(life));
  if(!nextActive&&!sleeping)return;
  // The provider policy, the lifecycle callback and pageshow may describe the same host transition.
  const bright=(v:string)=>['resume','init','exitAod','resume-gap'].includes(v);
  if(active && (entering && status.life===life || bright(life) && bright(status.life))){refresh();return;}
  if(!active && sleeping && status.life===(life==='aod-fallback'?'aod-fallback':'pause'))return;
  status.life=life==='aod-fallback'?'aod-fallback':sleeping?'pause':life;frames=0;frameAt=performance.now();status.fps=0;status.physicalFrame='unverified';
  // Keep the committed stage and all immutable resources mounted across power transitions.
  // Retire only in-flight transfers; resume must fetch one current authoritative anchor.
  selectWallpaper(null);
  epoch++;active=nextActive;busy=false;clearTimeout(timer);status.needsFresh=true;
  if(themeWorkshop&&(!active||life==='resume-gap')){themeWorkshop=null;listeners.forEach(fn=>fn(null));}
  if(pending){clearTimeout(pending.timeout);pending.reject(Error('lifecycle changed'));pending=null;}chain=Promise.resolve();
  if(active&&!entering){applyThemePower('NORMAL');document.documentElement.dataset.themeResync='true';}else applyThemePower(sleeping?'DEEP_SLEEP':entering?'AOD':'NORMAL');
  notifyStandbyPower();
  if(active && entering){claimVisibleFrame();stageHeartbeat(true);}
  if(active){if(themePower().aod){const slot=Math.floor(Date.now()/60000);document.documentElement.style.setProperty('--aod-x',((slot%3)-1)*3+'px');document.documentElement.style.setProperty('--aod-y',((Math.floor(slot/3)%3)-1)*2+'px');}record('lifecycle',{life,epoch});refresh().then(schedule);}show();
}
function stickyLife(){
 try {
  const m=w.maml;
  if(m?.getDoubleByName?.('webDeep')===1)return 'pause';
  if(m?.getDoubleByName?.('isAodState')===1)return 'enterAod';
  const v=m?.getStringByName?.('life');if(v==='pause'||v==='enterAod')return v;
 } catch {}
 return 'resume';
}
w.themeLifecycle=lifecycle;
export const themeBridge={
  subscribe(fn:(value:StageDelivery|null)=>void){listeners.add(fn);return()=>{listeners.delete(fn);};},
  start(){
    const m=w.maml;
    if(stickyLife()==='enterAod' && m?.getDoubleByName){
      try {
        const state=m.getDoubleByName('aod_displayState');
        w.themeAodState(m.getDoubleByName('aod_displayMode'),
          Number(!!m.getDoubleByName('webBoot') || !!m.getDoubleByName('webFollow')),
          state,m.getDoubleByName('webAodFailed'),0,m.getDoubleByName('aod_idle'));
      } catch {}
    }
    document.addEventListener('visibilitychange',()=>{notifyStandbyPower();if(!document.hidden)lifecycle(stickyLife());else if(stickyLife()!=='enterAod')lifecycle('pause');});window.addEventListener('pageshow',()=>lifecycle(stickyLife()));lifecycle(stickyLife());},
  lifecycle,fail,
  frame(positionMs?:number){
    const workshopNow=performance.now();
    if(active&&themeWorkshop){
      if(themeWorkshop.expiresAt<=workshopNow){themeWorkshop=null;publish();}
      else if(workshopNow-lastWorkshopPulse>=10000){lastWorkshopPulse=workshopNow;record('workshop-capability-heartbeat');}
      if(themePower().aod&&workshopNow-lastWorkshopRefresh>=10000){lastWorkshopRefresh=workshopNow;void refresh();}
    }
    if(themePower().aod && !document.hidden)stageHeartbeat();status.clockFrames=(status.clockFrames||0)+1;status.clockSampleMs=positionMs;frames++;const now=performance.now();if(now-frameAt>1000){status.fps=Math.round(frames*1000/(now-frameAt));frames=0;frameAt=now;show();}},
  nativeStageDrawn(transaction:string,line:number){
    if(!active || !themePower().aod || !snapshot?.playing || !visibleSong ||
       visibleSong!==requestedSong || transaction!==visibleTransaction || transaction!==requestedTransaction)return;
    const m=w.maml;
    if(!m?.doAction)return;
    stageHeartbeat(true);
    m.doAction('aodStageDrawn');
    const row=epoch+':'+transaction+':'+line;
    if(row!==reportedAodRow && performance.now()>=nextRowReport && m.getDoubleByName?.('aod_diagnostics')===1){
      reportedAodRow=row;nextRowReport=performance.now()+5000;
      record('aod-web-probe',{event:'stage-drawn',line,positionMs:Math.round(lyricPosition()),displayState:status.displayState,hidden:document.hidden,hostUpdateRequested:true});
    }
  },
  record,
  transaction(){return snapshot?.transactionId;},
  workshopCurrent(key:string){return active&&currentWorkshop()?.key===key;},
  rendererState(value:any){Object.assign(status,value);if(value.stageMounted===false)forgetFrame();show();},
  visibleFrame(song:string,transaction:string){
    if(song===snapshot?.songId && transaction===snapshot?.transactionId){visibleSong=song;visibleTransaction=transaction;claimVisibleFrame();}
  },
  diagnostics(){return{...status,durationMs:snapshot?.durationMs,positionMs:clock.at(),song:snapshot?.songId,stage:snapshot?.stage,generation:snapshot?.generation};},
  async command(action:string,arg=0){if(!snapshot||!active||themePower().aod)return;await request('/command?action='+encodeURIComponent(action)+'&arg='+arg+'&id=theme-'+Date.now()+'-'+seq+'&nonce='+encodeURIComponent(snapshot.nonce)+'&session='+encodeURIComponent(snapshot.session)+'&generation='+snapshot.generation);setTimeout(()=>refresh(),150);},
};
w.themeDiagnostics=themeBridge.diagnostics;w.themeCommand=themeBridge.command;
w.themeRefresh=refresh;

w.themeBridgeReport=(kind:string,error:any)=>fail(kind,error);

w.themeBridgeReportRuntime=(stage:string,gpu:any)=>record('runtime-created',{transactionId:snapshot?.transactionId,stage,gpu});

const resolveResources = projectedImages((id,guard)=>bytes('/image?key='+encodeURIComponent(id),guard),()=>epoch);
let missingPhotoEpoch = -1;

let nativeAodMode=0,nativeAodAllowed=false,nativeAodFailed=false,nativeRowDriven=false;
let nativeIdle=false;
w.themeSuspendForFallback=()=>lifecycle('aod-fallback');
w.themeAodState=(mode:number,allowed:number,displayState:number,failed=0,rowDriven=0,idle=0)=>{
 const idleChanged=nativeIdle!==(idle===1);
 nativeIdle=idle===1;
 if(nativeRowDriven!==(rowDriven===1)){
   nativeRowDriven=rowDriven===1;setHostDriven(nativeRowDriven);if(active)schedule();
 }
 const oldDisplay=status.displayState;status.displayState=displayState;status.aodRequestedMode=mode;
 if(oldDisplay!==displayState && active && status.life==='enterAod')refresh();
 const previousMode=nativeAodMode;nativeAodMode=mode;nativeAodAllowed=allowed===1;nativeAodFailed=failed===1;
 const life=stickyLife();
 if(life==='pause')return;
 if(life==='enterAod'){
  const next=!nativeIdle&&mode===1&&allowed===1&&!nativeAodFailed?'enterAod':nativeAodFailed&&!nativeIdle?'aod-fallback':'pause';
  if(previousMode!==mode||status.life!==next)lifecycle(next);
  else if(idleChanged && active)refresh();
 }
 nativeAodMode=mode;
};
