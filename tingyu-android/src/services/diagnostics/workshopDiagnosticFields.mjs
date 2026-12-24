// Workshop-only allowlist. No free-form strings, track identity, hashes of songs, or raw lyric data.
const IDS = ['ext:cloudy.huanjing','ext:zilux.pixel-journey','ext:folium.moonfall','ext:wjk.sweet-lyrics','ext:tingyu.hz52','ext:tingyu.iron-time','ext:tingyu.word-tide','ext:tingyu.vinyl'];
const FRAME = 'workshop-scene-shift-frame';
const FAILED = 'workshop-scene-shift-failed';
const HOST = 'workshop-front-host';
const EVENTS = [FRAME,FAILED,HOST];
const PHASES = ['no-lyrics','prelude','lyrics','paper-no-lyrics','paper-prelude','paper-lyrics','transparent-no-lyrics','transparent-prelude','transparent-interlude','transparent-lyrics'];
const FAILURE_PHASES = ['init','render','resize','surface','resource','first-frame','context-lost','dispose','unknown'];
const HOST_STATUS = ['mounted','covered','disabled','descriptor-unavailable','selection-conflict','first-frame-failed','fallback','ready'];
const ERRORS = ['Error','TypeError','RangeError','ReferenceError','SyntaxError','SecurityError','InvalidStateError','NotSupportedError','AbortError','IndexSizeError','QuotaExceededError','NetworkError','renderer-error'];
const FLAGS = ['preview','covered','hostEnabled','documentVisible','cssVisible','showText','hostTransparent','stageTransparent'];
/** @param {unknown} name */
export function isWorkshopDiagnosticName(name){return typeof name==='string'&&EVENTS.includes(name);}
/** @param {unknown} module @param {unknown} name */
export function isWorkshopDiagnosticEvent(module,name){return (module==='ui'||module==='rear')&&isWorkshopDiagnosticName(name);}
/** @param {unknown} value @param {number} max @return {value is number} */
const bounded = (value,max) => typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=max;
/** @param {unknown} value @param {number} max @return {value is number} */
const integer = (value,max) => bounded(value,max)&&Number.isSafeInteger(value);
/** Pure and idempotent on canonical fields. Only verified scalar metadata; legacy numeric time aliases normalized once.
 * @param {unknown} module @param {unknown} name @param {unknown} input
 * @returns {Record<string,string|number|boolean>} */
export function sanitizeWorkshopDiagnosticFields(module,name,input){
  /** @type {Record<string,string|number|boolean>} */const out={};
  if(!isWorkshopDiagnosticEvent(module,name)||!input||typeof input!=='object'||Array.isArray(input))return out;
  const f=/** @type {Record<string,unknown>} */(input);
  if(typeof f.id==='string'&&IDS.includes(f.id)&&(name===HOST||f.id==='ext:cloudy.huanjing'))out.id=f.id;
  if(integer(f.version,1000000)&&f.version>0)out.version=f.version;
  for(const [key,allowed] of Object.entries({target:['front','rear'],host:['player','settings-preview','rear'],scope:['manual','song'],nativeRoute:['stage','settings','home','library','search','player','unknown']})){
    if(typeof f[key]==='string'&&allowed.includes(/** @type {string} */(f[key])))out[key]=/** @type {string} */(f[key]);
  }
  if(name===FRAME&&typeof f.phase==='string'&&PHASES.includes(f.phase))out.phase=f.phase;
  if(name===FAILED&&typeof f.phase==='string'&&FAILURE_PHASES.includes(f.phase))out.phase=f.phase;
  if(name===HOST&&typeof f.status==='string'&&HOST_STATUS.includes(f.status))out.status=f.status;
  for(const [key,max] of Object.entries({width:16384,height:16384,cssWidth:16384,cssHeight:16384,lineCount:20000,sections:4096})){
    if(integer(f[key],max))out[key]=/** @type {number} */(f[key]);
  }
  if(bounded(f.effectiveOpacity,1))out.effectiveOpacity=f.effectiveOpacity;
  for(const key of FLAGS)if(typeof f[key]==='boolean')out[key]=/** @type {boolean} */(f[key]);
  // Old renderer sent clock / firstLyricTime in seconds. Numeric-only aliases are deliberately converted;
  // no lyric-shaped strings or track identifier are ever copied.
  if(integer(f.positionMs,86400000))out.positionMs=f.positionMs;
  else if(bounded(f.clock,86400))out.positionMs=Math.round(f.clock*1000);
  if(integer(f.firstLineStartMs,86400000))out.firstLineStartMs=f.firstLineStartMs;
  else if(bounded(f.firstLyricTime,86400))out.firstLineStartMs=Math.round(f.firstLyricTime*1000);
  if(name===FAILED){const err=f.errorType??f.error;if(typeof err==='string')out.errorType=ERRORS.includes(err)?err:'renderer-error';}
  return out;
}
