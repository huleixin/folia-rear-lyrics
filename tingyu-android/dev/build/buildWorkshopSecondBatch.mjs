/**
 * Local-only deterministic declarative Stage Workshop artifacts for the second mobile batch.
 * Does not have credentials, network access, catalog signatures, or deployment operations.
 * An immutable source commit is mandatory; --fixture explicitly permits schema/render work
 * before corresponding source is frozen, and the output receipt is marked non-publishable.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { SECOND_BATCH_SCHEMAS } from '../../shared/workshopSecondBatch.mjs';
import { readZip, validateStage } from '../../feedback-server/src/stage-workshop-format.mjs';
import { validateStaticWebp } from '../../feedback-server/src/stage-workshop-stable.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const relativeRenderer='src/components/visualizer/workshop/secondBatch';
const commonSourceUrl='https://github.com/huleixin/folia-rear-lyrics';
const records=Object.freeze({
 'ext:tingyu.hz52': {
  slug:'hz52', file:'Hz52.ts', draw:'drawHz52', name:'52Hz', englishName:'52Hz',
  origin:'Folia Mod Samples / Folium maintainers', originVersion:'1.0.1',
  originUrl:'https://github.com/chthollyphile/folium-compound/tree/94cf81dca787da4e5e15e8687a72a82ce7e1d4a6/mods/official/visualizer52hz',
  originCommit:'94cf81dca787da4e5e15e8687a72a82ce7e1d4a6',
  licenseReference:'AGPL-3.0; original Folia source commit 62fe53b938ff0ed78cffb253ab5c2f79fdaa4179, exact Git blobs matched',
  attribution:'third_party/workshop/hz52/README.md', styles:['calm','lyrical','minimal','atmospheric'],audioReactive:true,
  description:'52Hz · 听屿独立适配；整行歌词随真实节奏扩散轮廓年轮，逐字点亮。无音频数据时为静态轮廓，不伪造节拍；无当前歌词时展示歌曲信息。行为参考 Folia Mod Samples 52Hz 1.0.1，并非原版逐像素移植。',
  background:'#121d2a',primary:'#edf4f7',
 },
 'ext:tingyu.iron-time': {
  slug:'iron-time',file:'IronTime.ts',draw:'drawIronTime',name:'锻火 · IronTime',englishName:'IronTime',
  origin:'voidkio',originVersion:'1.0.0',
  originUrl:'https://github.com/voidkio/iron-time/tree/9e9fa6c57e9ca1d9cbedf8ff7bb4b8b6d9272a27',
  originCommit:'9e9fa6c57e9ca1d9cbedf8ff7bb4b8b6d9272a27',licenseReference:'MIT, Copyright 2026 voidkio',
  attribution:'third_party/workshop/iron-time/README.md', styles:['dynamic','rhythmic','atmospheric'],audioReactive:true,
  description:'锻火 · IronTime｜金属字形升温、锤击错动、飞溅火星与逐字冷却的本机歌词舞台。行为参考 voidkio 的 IronTime 1.0.0；采用听屿独立 Canvas2D 实现，未复制上游代码、预览图或媒体素材。',
  background:'#1b1615',primary:'#f8e5ca',
 },
 'ext:tingyu.word-tide': {
  slug:'word-tide',file:'WordTide.ts',draw:'drawWordTide',name:'字潮 · Word Tide',englishName:'Word Tide',
  origin:'furry-maimai-fork / Muci reference',originVersion:'1.5.1',
  originUrl:'https://github.com/furry-maimai-fork/zichao/commit/43403d6eaacfa5028a65f19edfe4948084475c80',
  originCommit:'43403d6eaacfa5028a65f19edfe4948084475c80',licenseReference:'AGPL-3.0; complete Muci upstream asset chain not established; no imported upstream code or assets',
  attribution:'third_party/workshop/word-tide-independent/AUDIT.md',styles:['dynamic','rhythmic','lyrical','atmospheric'],audioReactive:true,
  description:'字潮 · Word Tide｜原创文字海报构图、逐词揭示与克制镜头运动。行为参考 Folium 字潮 1.5.1；不使用原 Muci 脚本、LUT、滤镜或任何第三方素材，独立实现并非原引擎复刻。',
  background:'#1c1728',primary:'#f5f0fc',
 },
 'ext:tingyu.vinyl': {
  slug:'vinyl',file:'Vinyl.ts',draw:'drawVinyl',name:'黑胶唱片 · Vinyl',englishName:'Vinyl',
  origin:'pomepii',originVersion:'1.8.0',
  originUrl:'https://github.com/Zhangyx0824/folia-mod-vinyl-disc/tree/8c8a3acc4ee5d21b84bc646e60ec48f59c40922c',
  originCommit:'8c8a3acc4ee5d21b84bc646e60ec48f59c40922c',licenseReference:'MIT, Copyright 2026 pomepii',
  attribution:'third_party/workshop/vinyl-disc/NOTICE.md',styles:['calm','lyrical','minimal','romantic'],audioReactive:false,
  description:'黑胶唱片 · Vinyl｜当前歌曲封面作碟心，播放时转动、暂停时唱臂抬起；多行逐字歌词、透明选项与正背屏安全排布。行为参考 pomepii 的 Folium 模组 1.8.0；听屿原创 Canvas2D 适配，未导入原代码与素材。',
  background:'#171821',primary:'#f5f4ef',
 }
});
if(Object.keys(records).sort().join()!==Object.keys(SECOND_BATCH_SCHEMAS).sort().join())throw Error('second batch schema mismatch');
export const SECOND_BATCH_ARTIFACTS=records;
const hash=b=>createHash('sha256').update(b).digest('hex');
const json=v=>Buffer.from(JSON.stringify(v),'utf8');
function crc32(buf) {
 let n=0xffffffff;
 for(const b of buf){n^=b;for(let i=0;i<8;i++)n=(n>>>1)^(0xedb88320&-(n&1));}
 return (n^0xffffffff)>>>0;
}
/** Exact two-file store-only ZIP. No timestamps, extras, comments, paths or platform metadata. */
export function deterministicStageZip(entries) {
 if(entries.length!==2||entries[0][0]!=='manifest.json'||entries[1][0]!=='stage.json')throw Error('only canonical stage entries are supported');
 const local=[],central=[];let offset=0;
 for(const [name,data] of entries){
  const filename=Buffer.from(name,'utf8'),crc=crc32(data);
  const lh=Buffer.alloc(30);lh.writeUInt32LE(0x04034b50,0);lh.writeUInt16LE(20,4);
  lh.writeUInt16LE(0x21,12); // 1980-01-01, fixed DOS date; time 00:00:00.
  lh.writeUInt32LE(crc,14);lh.writeUInt32LE(data.length,18);lh.writeUInt32LE(data.length,22);lh.writeUInt16LE(filename.length,26);
  const ch=Buffer.alloc(46);ch.writeUInt32LE(0x02014b50,0);ch.writeUInt16LE(20,4);ch.writeUInt16LE(20,6);
  ch.writeUInt16LE(0x21,14);ch.writeUInt32LE(crc,16);ch.writeUInt32LE(data.length,20);ch.writeUInt32LE(data.length,24);
  ch.writeUInt16LE(filename.length,28);ch.writeUInt32LE(offset,42);
  local.push(lh,filename,data);central.push(ch,filename);offset+=30+filename.length+data.length;
 }
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);
 end.writeUInt32LE(central.reduce((n,b)=>n+b.length,0),12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...local,...central,end]);
}
export const isFullSha=s=>typeof s==='string'&&/^[0-9a-f]{40}$/.test(s);
export async function buildStageArtifact(id,sourceCommit) {
 const meta=records[id],schema=SECOND_BATCH_SCHEMAS[id];
 if(!meta||!schema)throw Error('unknown second batch id');
 if(!isFullSha(sourceCommit))throw Error('sourceCommit must be a full lowercase Git SHA-1');
 const stage=json({renderer:schema.renderer});
 const manifest={schemaVersion:2,id,versionCode:1,versionName:'1.0.0',hostApi:2,minAppVersionCode:601,entryType:'declarative-v2',entryPath:'stage.json',
  targets:['front','rear'],backends:['web'],access:'pro',name:meta.name,description:meta.description,author:'听屿 · Tingyu / '+meta.origin,
  sourceUrl:commonSourceUrl,license:schema.license,sourceCommit,reviewed:true,files:[{path:'stage.json',sha256:hash(stage),size:stage.length}],
  settings:schema.settings,visual:{styles:meta.styles,audioReactive:meta.audioReactive},quality:['low','normal'],
  changelog:'初版独立适配：按需下载静态配置、本地固定渲染器、正背屏画面与设置。上游行为及许可证核对见对应源码第三方说明；未声称逐像素移植。'};
 const manifestBytes=json(manifest);
 const zip=deterministicStageZip([['manifest.json',manifestBytes],['stage.json',stage]]);
 const valid=await validateStage(zip);
 const unpacked=await readZip(zip);
 if(unpacked.size!==2||valid.sha256!==hash(zip)||valid.manifest.sourceCommit!==sourceCommit||valid.manifest.minAppVersionCode!==601)throw Error('validateStage mismatch');
 return {id,manifest,zip,stageSha256:hash(stage),manifestSha256:hash(manifestBytes),settingsSha256:hash(json(manifest.settings)),sha256:valid.sha256,size:valid.size};
}

function git(args){return execFileSync('git',args,{cwd:root,encoding:'utf8',windowsHide:true,maxBuffer:16*1024*1024}).trim();}
function gitBytes(args){return execFileSync('git',args,{cwd:root,windowsHide:true,maxBuffer:16*1024*1024});}
function verifySource(sourceCommit,fixture) {
 if(!isFullSha(sourceCommit)||git(['rev-parse','--verify',sourceCommit+'^{commit}'])!==sourceCommit)throw Error('not an existing immutable commit');
 if(fixture)return;
 // Fail closed if a real build points at older/different sources. Confirm all renderer,
 // schema, and provenance inputs come from the exact source commit, including generator.
 const prefix=git(['rev-parse','--show-prefix']);
 const files=['shared/workshopSecondBatch.mjs','src/utils/lyrics/graphemeTiming.ts',
  ...Object.values(records).flatMap(meta=>[relativeRenderer+'/'+meta.file,meta.attribution])];
 for(const path of files){
  const actual=readFileSync(join(root,path)),frozen=gitBytes(['show',sourceCommit+':'+prefix+path]);
  // Git text filters may normalize checkout EOL; compare normalized text and otherwise exact bytes.
  const normalize=b=>b.toString('utf8').replace(/\r\n/g,'\n');
  if(!actual.equals(frozen)&&normalize(actual)!==normalize(frozen))throw Error('source mismatch: '+path);
 }
}
/** Rewrap only the encoder's single opaque VP8/VP8L image chunk. Browser ICC metadata is not needed by this fixed sRGB canvas. */
export function canonicalOpaqueWebp(encoded){
 if(encoded.length<20||encoded.toString('ascii',0,4)!=='RIFF'||encoded.toString('ascii',8,12)!=='WEBP'||encoded.readUInt32LE(4)!==encoded.length-8)throw Error('preview encoder RIFF');
 let image=null;
 for(let i=12;i<encoded.length;){
  if(i+8>encoded.length)throw Error('preview encoder truncated');
  const tag=encoded.toString('ascii',i,i+4),size=encoded.readUInt32LE(i+4),end=i+8+size+(size&1);
  if(size<1||end>encoded.length)throw Error('preview encoder chunk');
  if(tag==='VP8 '||tag==='VP8L'){if(image)throw Error('multiple WebP frames');image=encoded.subarray(i,end);}
  else if(tag==='VP8X'){if(size!==10||(encoded[i+8]&0x12)!==0)throw Error('animated/alpha preview not allowed');}
  else if(!['ICCP','EXIF','XMP '].includes(tag))throw Error('unexpected WebP encoder chunk: '+tag);
  i=end;
 }
 if(!image)throw Error('no WebP image');
 const head=Buffer.alloc(12);head.write('RIFF',0,'ascii');head.writeUInt32LE(image.length+4,4);head.write('WEBP',8,'ascii');
 const output=Buffer.concat([head,image]);validateStaticWebp(output);return output;
}
function url(code){return 'data:text/javascript;base64,'+Buffer.from(code,'utf8').toString('base64');}
function moduleSource(meta){
 const raw=readFileSync(join(root,relativeRenderer,meta.file),'utf8');
 let code=stripTypeScriptTypes(raw,{mode:'strip'});
 if(meta.slug==='iron-time'){
  const dep=url(stripTypeScriptTypes(readFileSync(join(root,'src/utils/lyrics/graphemeTiming.ts'),'utf8'),{mode:'strip'}));
  const from="'../../../../utils/lyrics/graphemeTiming'";
  if(!code.includes(from))throw Error('unexpected IronTime dependency');
  code=code.replace(from,JSON.stringify(dep));
 }
 return url(code);
}
/** Render a genuine, synthetic-data-only stage preview. Fixed Chromium, logical size, font and
 * stage clock. Independent geometric cover placeholder; no copyrighted art/music or network.
 * Browser WebP encoding is deterministic across repeated runs with the same browser and fonts. */
async function renderPreviews(stages) {
 const browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage','--no-first-run']});
 try {
  const page=await browser.newPage({viewport:{width:640,height:400},deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.setContent('<!doctype html><meta charset=utf-8><style>html,body{margin:0}canvas{display:block}</style><canvas id="stage" width="640" height="400"></canvas>');
  await page.evaluate(()=>document.fonts.ready.then(()=>true));
  const previews={};
  for(const artifact of stages){
   const meta=records[artifact.id];
   const result=await page.evaluate(async ({module,draw,meta,params})=>{
    const painter=(await import(module))[draw];
    if(typeof painter!=='function')throw Error('unknown actual renderer');
    const canvas=document.querySelector('#stage'),c=canvas.getContext('2d',{willReadFrequently:true});
    const fixture=document.createElement('canvas');fixture.width=fixture.height=320;
    const a=fixture.getContext('2d');const grad=a.createLinearGradient(0,0,320,320);grad.addColorStop(0,'#e1a861');grad.addColorStop(.6,'#a55d47');grad.addColorStop(1,'#49354e');
    a.fillStyle=grad;a.fillRect(0,0,320,320);a.fillStyle='#efd8ab';a.beginPath();a.arc(216,103,65,0,Math.PI*2);a.fill();
    a.fillStyle='#304652';a.beginPath();a.moveTo(0,210);a.lineTo(95,108);a.lineTo(210,220);a.lineTo(320,160);a.lineTo(320,320);a.lineTo(0,320);a.fill();
    const label={hz52:'听见 52Hz','iron-time':'锻火·IronTime','word-tide':'字潮 Word Tide',vinyl:'黑胶唱片'}[meta.slug];
    const text=label, tokens=Array.from(text),start=3,end=9;
    const words=tokens.map((text,i)=>({text,startTime:start+(end-start)*i/tokens.length,endTime:start+(end-start)*(i+1)/tokens.length}));
    const line={text,startTime:start,endTime:end,words,translation:'STAGE PREVIEW / '+meta.englishName,romanization:''};
    const context={abi:1,target:'front',track:{instance:'local-render-fixture-'+meta.slug,title:label,artist:'听屿舞台工坊',duration:60,cover:'unavailable'},
     lyrics:[{text:'本地舞台预览',startTime:0,endTime:3,words:[],translation:'',romanization:''},line,{text:'听屿舞台工坊',startTime:9,endTime:12,words:[],translation:'',romanization:''}],
     appearance:{fontFamily:'Microsoft YaHei, Noto Sans CJK SC, sans-serif',fontWeight:600,lyricsScale:1,subtitleScale:1,transparent:false,showText:true,showTranslation:true,subtitleContentMode:'translation',staticMode:false,quality:'normal',
      theme:{primary:meta.primary,accent:params.accentColor,background:meta.background}}};
    const size={width:640,height:400,safeArea:{left:0,top:0,width:640,height:400},orientation:'landscape'};
    // Synthetic test-only spectrum, not audio/music. Feed bounded samples of the
    // supplied renderer's input contract; no generated or copyrighted song is used.
    for(let n=0;n<31;n++){
     const time=4+n/20,wordIndex=Math.max(0,words.findLastIndex(w=>w.startTime<=time)),word=words[wordIndex],wordProgress=Math.max(0,Math.min(1,(time-word.startTime)/Math.max(.001,word.endTime-word.startTime)));
     const power=n===0||n===10||n===20?.95:.16;
     const audio=meta.audioReactive?{available:true,power,bands:{bass:power,lowMid:.22,mid:.15,vocal:.20,treble:.12}}:{available:false,power:null,bands:null};
     c.clearRect(0,0,640,400);painter(c,context,{lyricTime:time,paused:false,discontinuity:n===0,lineIndex:1,wordIndex,wordProgress,audio},size,params,fixture);
    }
    const output=document.createElement('canvas');output.width=320;output.height=200;
    const o=output.getContext('2d',{willReadFrequently:true});o.drawImage(canvas,0,0,320,200);
    const pixels=o.getImageData(0,0,320,200).data,colors=new Set();let opaque=0;
    for(let i=0;i<pixels.length;i+=4){if(pixels[i+3]===255)opaque++;colors.add((pixels[i]<<16)|(pixels[i+1]<<8)|pixels[i+2]);}
    if(opaque!==320*200||colors.size<32)throw Error('blank/unfilled preview');
    // No user-supplied imagery, metadata chunks, markup, or animation.
    let webp='';for(const quality of [.86,.72,.60,.48,.36]){webp=output.toDataURL('image/webp',quality);if((webp.length-23)*.75<=24*1024)break;}
    return {webp,png:canvas.toDataURL('image/png'),colors:colors.size,opaque};
   },{module:moduleSource(meta),draw:meta.draw,meta,params:Object.fromEntries(artifact.manifest.settings.map(setting=>[setting.id,setting.default]))});
   if(errors.length)throw Error('renderer JS error: '+errors.join(';'));
   const webp=canonicalOpaqueWebp(Buffer.from(result.webp.split(',')[1],'base64')),png=Buffer.from(result.png.split(',')[1],'base64');
   validateStaticWebp(webp);previews[artifact.id]={webp,png,colors:result.colors,opaque:result.opaque};
  }
  return previews;
 }finally{await browser.close();}
}

async function main(){
 const {values}=parseArgs({options:{'source-commit':{type:'string'},'out-dir':{type:'string'},fixture:{type:'boolean',default:false}},strict:true});
 const sourceCommit=values['source-commit'],dir=values['out-dir'];
 if(!dir||!isAbsolute(dir))throw Error('--out-dir must be an absolute local directory outside the repository');
 const output=resolve(dir),within=relative(root,output);
 if(within===''||(!within.startsWith('..')&&!isAbsolute(within)))throw Error('output directory must be outside source checkout');
 if(existsSync(output)&&!statSync(output).isDirectory())throw Error('output is not a directory');
 verifySource(sourceCommit,values.fixture);
 const artifacts=[];for(const id of Object.keys(records))artifacts.push(await buildStageArtifact(id,sourceCommit));
 const previews=await renderPreviews(artifacts);
 // Write only after every ZIP and thumbnail passed server validators; never overwrite
 // different immutable artifacts in the same output directory.
 mkdirSync(output,{recursive:true});
 const safeWrite=(name,content)=>{
  const path=join(output,name),body=Buffer.isBuffer(content)?content:Buffer.from(content,'utf8');
  if(existsSync(path)){if(!readFileSync(path).equals(body))throw Error('immutable output collision: '+name);return;}
  writeFileSync(path,body,{flag:'wx'});
 };
 const receipts=artifacts.map(a=>{
  const m=records[a.id],p=previews[a.id],file=m.slug+'-1.0.0.zip',preview=m.slug+'-preview.webp';
  safeWrite(file,a.zip);safeWrite(preview,p.webp);safeWrite(m.slug+'-render.png',p.png);
  return {id:a.id,name:m.name,englishName:m.englishName,sourceCommit,file,size:a.size,sha256:a.sha256,manifestSha256:a.manifestSha256,
   stageSha256:a.stageSha256,settingsSha256:a.settingsSha256,preview,previewSize:p.webp.length,previewSha256:hash(p.webp),previewDimensions:[320,200],previewOpaquePixels:p.opaque,previewColors:p.colors,
   exactStageSourceSha256:hash(readFileSync(join(root,relativeRenderer,m.file))),license:a.manifest.license,
   origin:m.origin,originVersion:m.originVersion,originUrl:m.originUrl,originCommit:m.originCommit,licenseReference:m.licenseReference,attribution:m.attribution,
   validation:'server validateStage & validateStaticWebp passed; static resource data only; no signing or deployment'};
 });
 const receipt={generatorSha256:hash(readFileSync(fileURLToPath(import.meta.url))),purpose:'local second-batch artifact preparation, no publication or signing',fixtureOnly:values.fixture,publishable:!values.fixture,sourceCommit,minAppVersionCode:601,receipts};
 safeWrite('receipt.json',JSON.stringify(receipt,null,2)+'\n');
 console.log(JSON.stringify(receipt,null,2));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 main().catch(err=>{console.error(err?.message||err);process.exitCode=1;});
}