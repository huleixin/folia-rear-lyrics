// Worker-compatible isolated validator; no Node-only APIs.
import { parseDeclarativeScene } from '../../shared/workshopDeclarativeScene.mjs';
import { SECOND_BATCH_SCHEMAS, secondBatchSchema } from '../../shared/workshopSecondBatch.mjs';
import { THIRD_BATCH_SCHEMAS, thirdBatchMinHost, thirdBatchSchema } from '../../shared/workshopThirdBatch.mjs';

const bad=(code)=>{throw Object.assign(new Error(code),{code})};
const HASH=/^[a-f0-9]{64}$/;
export const ID=/^ext:[a-z][a-z0-9]*(?:\.[a-z][a-z0-9-]*){1,5}$/;
const TXT=/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/;
export const MAX_ZIP_V1=96*1024;
export const MAX_ZIP=1400*1024;
const FILE_LIMITS=Object.freeze({'manifest.json':32768,'stage.json':2048,'font.woff2':1258292,'font-LICENSE.txt':16384});
const SWEET_ID='ext:wjk.sweet-lyrics';
const SWEET_SETTINGS={
 heartCount:{type:'number',default:8,min:6,max:12,step:1},
 density:{type:'number',default:1.2,min:0.3,max:2.5,step:0.1},
 stageLight:{type:'enum',default:'on',values:['on','off']},
 textScale:{type:'number',default:1,min:0.7,max:1.6,step:0.05},
 bounce:{type:'number',default:0.75,min:0,max:1,step:0.05},
 decor:{type:'enum',default:'on',values:['on','off']},
 nextLine:{type:'enum',default:'on',values:['on','off']}
};
const FIXED_SCHEMAS=Object.freeze({...SECOND_BATCH_SCHEMAS,"ext:cloudy.huanjing":{"renderer":"scene-shift-v1","license":"AGPL-3.0","settings":[{"id":"transparentBackground","type":"bool","default":false},{"id":"sceneSet","type":"enum","values":["auto","note","strands","clip","cycle"],"default":"auto"},{"id":"transitions","type":"enum","values":["auto","wipe","pull","blinds","glitch","off"],"default":"auto"},{"id":"intensity","type":"enum","values":["calm","normal","chaotic"],"default":"normal"},{"id":"scrollSpeed","type":"number","min":0,"max":200,"step":5,"default":100},{"id":"countdown","type":"bool","default":true},{"id":"lyricScale","type":"number","min":75,"max":130,"step":5,"default":100},{"id":"showImpression","type":"bool","default":true},{"id":"showMarks","type":"bool","default":true},{"id":"showFolio","type":"bool","default":true},{"id":"showDecor","type":"bool","default":true},{"id":"showGrain","type":"bool","default":true},{"id":"showLight","type":"bool","default":true},{"id":"accentColor","type":"color","default":"#c7362f"}]},"ext:zilux.pixel-journey":{"renderer":"pixel-journey-v1","license":"AGPL-3.0","settings":[{"id":"transparentBackground","type":"bool","default":false},{"id":"scenes","type":"number","min":0,"max":63,"step":1,"default":0},{"id":"acts","type":"number","min":0,"max":7,"step":1,"default":0},{"id":"speed","type":"number","min":0,"max":200,"step":5,"default":100},{"id":"motion","type":"number","min":0,"max":150,"step":5,"default":100},{"id":"fox","type":"number","min":0,"max":1,"step":1,"default":1},{"id":"size","type":"number","min":65,"max":140,"step":5,"default":100},{"id":"translation","type":"number","min":0,"max":1,"step":1,"default":1},{"id":"sparks","type":"number","min":0,"max":180,"step":5,"default":100},{"id":"scan","type":"number","min":0,"max":60,"step":5,"default":0},{"id":"contrast","type":"number","min":0,"max":75,"step":5,"default":15},{"id":"interval","type":"number","min":10,"max":60,"step":1,"default":24},{"id":"magic","type":"number","min":0,"max":1,"step":1,"default":1},{"id":"detail","type":"number","min":0,"max":2,"step":1,"default":1},{"id":"camera","type":"number","min":0,"max":3,"step":1,"default":0},{"id":"depth","type":"number","min":0,"max":150,"step":5,"default":100}]},"ext:folium.moonfall":{"renderer":"moonfall-canvas-v1","license":"AGPL-3.0-only","settings":[{"id":"transparentBackground","type":"bool","default":false},{"id":"quality","type":"enum","values":["0","1","2"],"default":"1"},{"id":"camera","type":"enum","values":["0","1","2"],"default":"0"},{"id":"travelDirection","type":"enum","values":["0","1"],"default":"0"},{"id":"zoom","type":"number","min":72,"max":140,"step":2,"default":100},{"id":"tilt","type":"number","min":-14,"max":14,"step":1,"default":0},{"id":"descent","type":"number","min":0,"max":140,"step":5,"default":60},{"id":"roll","type":"number","min":-8,"max":8,"step":0.5,"default":0},{"id":"intro","type":"enum","values":["0","1"],"default":"0"},{"id":"eccentricity","type":"number","min":0,"max":100,"step":5,"default":0},{"id":"sweep","type":"number","min":0,"max":150,"step":5,"default":45},{"id":"sway","type":"number","min":0,"max":100,"step":5,"default":0},{"id":"bank","type":"number","min":0,"max":100,"step":5,"default":0},{"id":"breath","type":"number","min":0,"max":100,"step":5,"default":0},{"id":"showLyrics","type":"enum","values":["0","1"],"default":"1"},{"id":"arcSide","type":"enum","values":["0","1","2"],"default":"0"},{"id":"font","type":"enum","values":["0","1","2"],"default":"1"},{"id":"lyricColor","type":"enum","values":["0","1","2","3"],"default":"0"},{"id":"fontSize","type":"number","min":65,"max":135,"step":5,"default":100},{"id":"letterGap","type":"number","min":0,"max":200,"step":5,"default":100},{"id":"inset","type":"number","min":30,"max":170,"step":5,"default":100},{"id":"arc","type":"number","min":65,"max":125,"step":5,"default":100},{"id":"slide","type":"number","min":0,"max":150,"step":5,"default":100},{"id":"entrance","type":"number","min":100,"max":1500,"step":20,"default":780},{"id":"exit","type":"number","min":100,"max":1500,"step":20,"default":840},{"id":"lyricWave","type":"enum","values":["0","1"],"default":"1"},{"id":"highlight","type":"number","min":0,"max":150,"step":5,"default":80},{"id":"contrast","type":"number","min":0,"max":100,"step":5,"default":90},{"id":"spin","type":"number","min":-10,"max":10,"step":0.5,"default":4},{"id":"rise","type":"number","min":0,"max":100,"step":5,"default":65},{"id":"width","type":"number","min":65,"max":140,"step":5,"default":100},{"id":"base","type":"number","min":10,"max":100,"step":2,"default":52},{"id":"waveDirection","type":"enum","values":["0","1"],"default":"0"},{"id":"strength","type":"number","min":0,"max":160,"step":5,"default":95},{"id":"speed","type":"number","min":0,"max":200,"step":5,"default":100},{"id":"breadth","type":"number","min":25,"max":180,"step":5,"default":95},{"id":"spacing","type":"number","min":55,"max":180,"step":5,"default":105},{"id":"rail","type":"enum","values":["0","1"],"default":"1"},{"id":"line","type":"number","min":40,"max":160,"step":5,"default":90},{"id":"threads","type":"number","min":0,"max":130,"step":5,"default":70},{"id":"runners","type":"number","min":0,"max":100,"step":5,"default":75},{"id":"runnerSpeed","type":"number","min":0,"max":180,"step":5,"default":85},{"id":"mainMoon","type":"enum","values":["0","1"],"default":"1"},{"id":"satellites","type":"enum","values":["0","1"],"default":"1"},{"id":"moonSize","type":"number","min":35,"max":150,"step":5,"default":75},{"id":"moonPhase","type":"number","min":0,"max":360,"step":5,"default":125},{"id":"lunarSpeed","type":"number","min":0,"max":200,"step":5,"default":80},{"id":"orbitRadius","type":"number","min":0,"max":140,"step":5,"default":100},{"id":"moonOrbit","type":"number","min":0,"max":170,"step":5,"default":45},{"id":"moonHalo","type":"number","min":0,"max":150,"step":5,"default":75},{"id":"smallMoons","type":"enum","values":["0","1"],"default":"1"},{"id":"smallSize","type":"number","min":45,"max":160,"step":5,"default":100},{"id":"smallSpeed","type":"number","min":0,"max":180,"step":5,"default":90},{"id":"followCover","type":"enum","values":["0","1"],"default":"1"},{"id":"palette","type":"enum","values":["0","1","2","3"],"default":"0"},{"id":"decor","type":"enum","values":["0","1"],"default":"1"},{"id":"constellation","type":"enum","values":["0","1"],"default":"1"},{"id":"stars","type":"number","min":0,"max":100,"step":5,"default":75},{"id":"dust","type":"number","min":0,"max":100,"step":5,"default":55},{"id":"bloom","type":"number","min":0,"max":150,"step":5,"default":80},{"id":"sky","type":"number","min":10,"max":150,"step":5,"default":100},{"id":"ocean","type":"enum","values":["0","1"],"default":"1"},{"id":"showEcho","type":"enum","values":["0","1"],"default":"1"},{"id":"showAstrolabe","type":"enum","values":["0","1"],"default":"1"},{"id":"echo","type":"number","min":0,"max":150,"step":5,"default":80},{"id":"astrolabe","type":"number","min":0,"max":150,"step":5,"default":75},{"id":"aurora","type":"number","min":0,"max":150,"step":5,"default":65},{"id":"sparks","type":"number","min":0,"max":150,"step":5,"default":75},{"id":"bass","type":"number","min":0,"max":150,"step":5,"default":65}]}});
export const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b))).map(n=>n.toString(16).padStart(2,'0')).join('');
const obj=(v)=>v&&typeof v==='object'&&!Array.isArray(v);
function fields(v,required,optional=[]){if(!obj(v)||Object.keys(v).some(k=>!required.includes(k)&&!optional.includes(k))||required.some(k=>!Object.hasOwn(v,k)))bad('schema_fields');}
function str(v,n=128){if(typeof v!=='string'||v.length===0||v.length>n||TXT.test(v))bad('schema_text');return v}
function int(v,min=1,max=2147483647){if(!Number.isSafeInteger(v)||v<min||v>max)bad('schema_integer');return v}
function one(v,allowed){if(!allowed.includes(v))bad('schema_enum');return v}
function arr(v,allowed){if(!Array.isArray(v)||v.length===0||v.length>allowed.length||new Set(v).size!==v.length||v.some(x=>!allowed.includes(x)))bad('schema_array')}
const crcTable=Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=(n&1)?(0xedb88320^(n>>>1)):(n>>>1);return n>>>0});
function crc32(b){let n=0xffffffff;for(const x of b)n=crcTable[(n^x)&255]^(n>>>8);return (n^0xffffffff)>>>0}
function u16(b,i){if(i<0||i+2>b.length)bad('zip_truncated');return new DataView(b.buffer,b.byteOffset,b.byteLength).getUint16(i,true)}
function u32(b,i){if(i<0||i+4>b.length)bad('zip_truncated');return new DataView(b.buffer,b.byteOffset,b.byteLength).getUint32(i,true)}
function utf8(b){try{return new TextDecoder('utf-8',{fatal:true}).decode(b)}catch{bad('utf8')}}
function parseJson(b){try{const raw=utf8(b),v=JSON.parse(raw);if(JSON.stringify(v)!==raw)bad('json_noncanonical');return v}catch(e){if(e.code==='json_noncanonical')throw e;bad('json')} }
export async function readZip(raw){
 const b=new Uint8Array(raw);if(b.length<22||b.length>MAX_ZIP)bad('zip_size');const e=b.length-22;
 const count=u16(b,e+8);if(u32(b,e)!==0x06054b50||u16(b,e+4)||u16(b,e+6)||![2,4].includes(count)||u16(b,e+10)!==count||u16(b,e+20)||(count===2&&b.length>MAX_ZIP_V1))bad('zip_eocd');
 let pos=u32(b,e+16);const cdStart=pos;if(pos+u32(b,e+12)!==e)bad('zip_directory');
 const map=new Map(),ranges=[];
 for(let i=0;i<count;i++){
  if(u32(b,pos)!==0x02014b50)bad('zip_central');
  const made=u16(b,pos+4),flags=u16(b,pos+8),method=u16(b,pos+10),crc=u32(b,pos+16),compressed=u32(b,pos+20),size=u32(b,pos+24),n=u16(b,pos+28),extra=u16(b,pos+30),comment=u16(b,pos+32),disk=u16(b,pos+34),ext=u32(b,pos+38),local=u32(b,pos+42);
  if(n<1||n>32||extra||comment||disk||flags&~0x800||![0,8].includes(method)||compressed<1||compressed>MAX_ZIP||size<1||size>1258292||(size>compressed*40)||(made>>>8===3&&((ext>>>16)&0xf000)!==0&&((ext>>>16)&0xf000)!==0x8000)||(ext&0x10))bad('zip_entry_policy');
  const path=utf8(b.subarray(pos+46,pos+46+n));if(!Object.hasOwn(FILE_LIMITS,path)||size>FILE_LIMITS[path]||map.has(path))bad('zip_path');
  if(u32(b,local)!==0x04034b50||u16(b,local+6)!==flags||u16(b,local+8)!==method||u32(b,local+14)!==crc||u32(b,local+18)!==compressed||u32(b,local+22)!==size||u16(b,local+26)!==n||u16(b,local+28)!==0||utf8(b.subarray(local+30,local+30+n))!==path)bad('zip_header_mismatch');
  const start=local+30+n,end=start+compressed;if(end>cdStart)bad('zip_overlap');ranges.push([local,end]);
  let value;try{value=method===0?b.subarray(start,end):await boundedInflate(b.subarray(start,end),size)}catch{bad('zip_inflate')}
  if(value.length!==size||crc32(value)!==crc)bad('zip_crc');map.set(path,new Uint8Array(value));pos+=46+n;
 }
 ranges.sort((a,b)=>a[0]-b[0]);if(pos!==e||ranges[0][0]!==0||ranges.some((r,i)=>i>0&&ranges[i-1][1]!==r[0])||ranges.at(-1)[1]!==cdStart||map.size!==count||!map.has('manifest.json')||!map.has('stage.json'))bad('zip_layout');return map;
}
export async function validateStage(raw){
 const map=await readZip(raw),m=parseJson(map.get('manifest.json')),s=parseJson(map.get('stage.json'));
 fields(m,['schemaVersion','id','versionCode','versionName','hostApi','minAppVersionCode','entryType','entryPath','targets','backends','access','name','description','author','sourceUrl','license','sourceCommit','reviewed','files','settings','visual','quality','changelog'],['maxAppVersionCode']);
 const abi2=m.schemaVersion===2&&m.hostApi===2&&m.entryType==='declarative-v2';
 const sweet=abi2&&m.id===SWEET_ID&&m.license==='MIT';
 const third=Object.hasOwn(THIRD_BATCH_SCHEMAS,m.id);
 const fixed=abi2&&(third?thirdBatchSchema(m.id,m.versionCode):Object.hasOwn(FIXED_SCHEMAS,m.id)?(Object.hasOwn(SECOND_BATCH_SCHEMAS,m.id)?secondBatchSchema(m.id,m.versionCode):FIXED_SCHEMAS[m.id]):null);
 if(third&&(!fixed||m.minAppVersionCode<thirdBatchMinHost(m.id)||m.access!=='pro'||m.targets?.length!==2||!m.targets.includes('front')||!m.targets.includes('rear')))bad('third_batch_policy');
 if(fixed&&m.license!==fixed.license)bad('manifest_license');
 if(!abi2&&(m.id===SWEET_ID||Object.hasOwn(FIXED_SCHEMAS,m.id)))bad('manifest_reserved_id');
 if((!sweet&&!fixed&&(m.schemaVersion!==1||m.hostApi!==1||m.entryType!=='declarative-v1'))||m.reviewed!==true||m.entryPath!=='stage.json')bad('manifest_capability');
 if(!ID.test(str(m.id,96)))bad('manifest_id');int(m.versionCode);if(!/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(str(m.versionName,32)))bad('manifest_version');int(m.minAppVersionCode);if(m.maxAppVersionCode!==undefined)int(m.maxAppVersionCode,m.minAppVersionCode);
 arr(m.targets,['front','rear']);arr(m.backends,['web']);one(m.access,['free','pro']);if(Object.hasOwn(SECOND_BATCH_SCHEMAS,m.id)&&(!abi2||(![1,2].includes(m.versionCode)||m.minAppVersionCode<(m.versionCode===2?602:601))||m.access!=='pro'||m.targets.length!==2))bad('preview_policy');str(m.name,64);str(m.description,512);str(m.author,96);str(m.license,64);str(m.sourceCommit,128);str(m.changelog,1024);
 let url;try{url=new URL(str(m.sourceUrl,512))}catch{bad('source_url')};if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash)bad('source_url');
 const required=sweet?['stage.json','font.woff2','font-LICENSE.txt']:['stage.json'];
 if((!sweet&&raw.byteLength>MAX_ZIP_V1)||map.size!==required.length+1||!Array.isArray(m.files)||m.files.length!==required.length)bad('files');
 const filePaths=new Set();for(const file of m.files){fields(file,['path','sha256','size']);if(!required.includes(file.path)||filePaths.has(file.path)||!map.has(file.path)||!HASH.test(file.sha256)||(await sha(map.get(file.path)))!==file.sha256||file.size!==map.get(file.path).length)bad('manifest_file_hash');filePaths.add(file.path);}
 if(!Array.isArray(m.settings)||(sweet?m.settings.length!==7:fixed?m.settings.length!==fixed.settings.length:m.settings.length>4))bad('settings');const ids=new Set();
 for(const x of m.settings){
  if(fixed){
   const expected=fixed.settings.find(k=>k.id===x?.id);if(!expected||ids.has(x.id))bad('setting_id');ids.add(x.id);fields(x,Object.keys(expected));for(const [k,v] of Object.entries(expected)){if(Array.isArray(v)){if(!Array.isArray(x[k])||x[k].length!==v.length||x[k].some((n,i)=>n!==v[i]))bad('setting_enum')}else if(x[k]!==v)bad('setting_value')}continue;
  }
  if(sweet){if(!obj(x)||!Object.hasOwn(SWEET_SETTINGS,x.id)||ids.has(x.id))bad('setting_id');ids.add(x.id);
   const expected=SWEET_SETTINGS[x.id];fields(x,['id',...Object.keys(expected)]);
   for(const [k,v] of Object.entries(expected)){if(Array.isArray(v)){if(!Array.isArray(x[k])||x[k].length!==v.length||x[k].some((n,i)=>n!==v[i]))bad('setting_enum')}else if(x[k]!==v)bad('setting_value')}
   continue;
  }
  if(!obj(x))bad('setting');if(ids.has(x.id)||!['audioReactive','scale','showLyrics','shape'].includes(x.id))bad('setting_id');ids.add(x.id);
  if(x.type==='bool'){fields(x,['id','type','default']);if(typeof x.default!=='boolean'||!['audioReactive','showLyrics'].includes(x.id))bad('setting_bool')}
  else if(x.type==='number'){fields(x,['id','type','default','min','max','step']);if(x.id!=='scale'||![x.default,x.min,x.max,x.step].every(Number.isFinite)||x.min<0.5||x.max>2||x.min>x.max||x.default<x.min||x.default>x.max||x.step<=0||x.step>1)bad('setting_number')}
  else if(x.type==='enum'){fields(x,['id','type','default','values']);if(x.id!=='shape')bad('setting_enum');arr(x.values,['circle','square','diamond']);one(x.default,x.values)}else bad('setting_type');
 }
 fields(m.visual,['styles','audioReactive']);if(!Array.isArray(m.visual.styles)||m.visual.styles.length>8||new Set(m.visual.styles).size!==m.visual.styles.length||m.visual.styles.some(x=>!['calm','lyrical','dynamic','romantic','dreamy','rhythmic','minimal','atmospheric'].includes(x))||typeof m.visual.audioReactive!=='boolean')bad('visual');
 arr(m.quality,['low','normal']);
 if(sweet){
   fields(s,['renderer','font']);if(s.renderer!=='sweet-lyrics-v1'||s.font!=='font.woff2')bad('stage_renderer');
   validateSweetFont(map.get('font.woff2'));
   if(await sha(map.get('font.woff2'))!=='325bce3f530ffcccdfe672b5a9aede2cd9554b67a0867b93d5bf99278f96f3b4')bad('font_unapproved_hash');
   const license=utf8(map.get('font-LICENSE.txt'));for(const marker of ['SIL OPEN FONT LICENSE Version 1.1','PREAMBLE','PERMISSION & CONDITIONS','DISCLAIMER'])if(!license.includes(marker))bad('font_license');
   if(map.get('font-LICENSE.txt').byteLength!==11168||await sha(map.get('font-LICENSE.txt'))!=='89f66f87f055b4aed8cac1777f15ad990bef22d3bb721318705ebc5b10809bc8')bad('font_license_unapproved_hash');
   // The fixed known font still requires upstream provenance and human review before publication.
 } else if(fixed){
   fields(s,['renderer']);if(s.renderer!==fixed.renderer)bad('stage_renderer');
 } else if(s.renderer==='lyrics-scene-v1'){
   if(m.access!=='pro'||m.minAppVersionCode<608||m.targets.length!==2||!parseDeclarativeScene(s))bad('scene_contract');
 } else {
   fields(s,['renderer','color','accentColor','backgroundColor','shape']);if(s.renderer!=='lyrics-geometry-v1'||![s.color,s.accentColor,s.backgroundColor].every(x=>typeof x==='string'&&/^#[0-9a-fA-F]{6}$/.test(x)))bad('stage_renderer');one(s.shape,['circle','square','diamond']);
 }
 return {manifest:m,stage:s,size:raw.byteLength,sha256:await sha(raw)};
}

// Fixed Sweet WOFF2 CFF table set, no custom tags, transformations, SVG/bitmap or metadata/private payloads.
// Structural metadata plus exact separately audited font hash; source license/asset review remains a publication gate.
export function validateSweetFont(b){
 if(!(b instanceof Uint8Array)||b.length<48||b.length>1258292)bad('font_size');
 const d=new DataView(b.buffer,b.byteOffset,b.byteLength),U16=i=>d.getUint16(i,false),U32=i=>d.getUint32(i,false);
 if(U32(0)!==0x774f4632||U32(4)!==0x4f54544f||U32(8)!==b.length||U16(14)!==0||U16(12)!==10)bad('font_header');
 const sfnt=U32(16),compressed=U32(20);
 if(sfnt<12||sfnt>16*1024*1024||compressed<1||compressed>b.length||[28,32,36,40,44].some(i=>U32(i)!==0))bad('font_budget');
 let pos=48,total=12+16*10;const allowed=new Set([13,27,6,0,1,2,3,4,5,7]),seen=new Set();
 const base128=()=>{let n=0;for(let i=0;i<5;i++){if(pos>=b.length)bad('font_directory');const x=b[pos++];if(i===0&&x===0x80)bad('font_base128');n=n*128+(x&127);if(n>0xffffffff)bad('font_base128');if(!(x&128))return n;}bad('font_base128')};
 for(let i=0;i<10;i++){if(pos>=b.length)bad('font_directory');const f=b[pos++],tag=f&63;if(f>>>6||!allowed.has(tag)||seen.has(tag))bad('font_table');seen.add(tag);const size=base128();if(size<1||size>16*1024*1024)bad('font_budget');total+=Math.ceil(size/4)*4;if(total>16*1024*1024)bad('font_budget')}
 if(total!==sfnt||pos+compressed>b.length||b.length-pos-compressed>3||b.subarray(pos+compressed).some(x=>x))bad('font_layout');
 return true;
}
async function boundedInflate(raw,size){
 const reader=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();let total=0;const chunks=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>size){await reader.cancel();bad('zip_bomb')}chunks.push(value)}const out=new Uint8Array(total);let pos=0;for(const chunk of chunks){out.set(chunk,pos);pos+=chunk.length}return out}finally{reader.releaseLock()}
}


