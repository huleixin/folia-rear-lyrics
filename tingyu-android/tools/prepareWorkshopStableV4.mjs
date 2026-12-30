#!/usr/bin/env node
// Default is offline preflight only. No beta credentials, tokens in logs, or existing rows changed.
// Explicit --mode stage/activate/retire is for the authorised release operator only.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { STABLE_V4_APPROVED } from '../feedback-server/src/stage-workshop-stable-v2.mjs';
import { validateStage } from '../feedback-server/src/stage-workshop-format.mjs';
import { validateStaticWebp } from '../feedback-server/src/stage-workshop-stable.mjs';

const argv=process.argv.slice(2), flags={};
for(let i=0;i<argv.length;i+=2){
  if(!argv[i].startsWith('--')||i+1>=argv.length)throw Error('Expected flag/value pairs');
  flags[argv[i].slice(2)]=argv[i+1];
}
const mode=flags.mode??'dry-run';
if(!['dry-run','stage','activate','retire'].includes(mode))throw Error('invalid mode');
const required=k=>{if(!flags[k])throw Error('Missing --'+k);return flags[k];};
const folder=path.resolve(required('packs')),themeFolder=path.resolve(required('theme'));
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const verify=(file,hash,size)=>{
  const bytes=fs.readFileSync(file);
  if(bytes.length!==size||digest(bytes)!==hash)throw Error('Hash/size mismatch: '+path.basename(file));
  return bytes;
};
const exactTheme={version:'1.2.39',build:'tingyu-theme-1.2.39-1421dc95d3ce-maml',renderer:'tingyu-theme-1.2.39-d442125f7c18-js',hash:'009a8700bc346d17ad22b62dd727da0e74cf21a8b1ea6c6afcdb65124d90ce84',size:11424418,sourceHash:'da4751d87557f8898390b39d14ebf537736fad4b02215d7c5863d84a351fd198',sourceSize:63167903};
const meta=JSON.parse(fs.readFileSync(path.join(themeFolder,'build-report.json'),'utf8'));
if(meta.themeVersion!==exactTheme.version||meta.compatibilityThemeBuildId!==exactTheme.build||meta.rendererBuildId!==exactTheme.renderer||meta.sha256!==exactTheme.hash||meta.bytes!==exactTheme.size||meta.protocolVersion!==2||meta.minVersionCode!==618)throw Error('Reviewed theme metadata mismatch');
verify(path.join(themeFolder,'tingyu-theme-1.2.39.zip'),exactTheme.hash,exactTheme.size);
verify(path.join(themeFolder,'tingyu-theme-1.2.39-corresponding-source.zip'),exactTheme.sourceHash,exactTheme.sourceSize);
const receipt=JSON.parse(fs.readFileSync(path.join(folder,'receipt.json'),'utf8'));
if(receipt.sourceCommit!=='287b74647207a938ab072a28085c936e1557e61b'||receipt.publishable!==true||receipt.artifacts.length!==6)throw Error('Reviewed pack receipt mismatch');
const files=[];
for(const [id,pin] of Object.entries(STABLE_V4_APPROVED)){
 const a=receipt.artifacts.find(x=>x.id===id);
 if(!a||a.sha256!==pin[0]||a.size!==pin[1]||a.previewSha256!==pin[2]||a.previewSize!==pin[3])throw Error('Pack receipt mismatch: '+id);
 const slug=id.split('.')[1], bytes=verify(path.join(folder,slug+'-v1.zip'),pin[0],pin[1]), preview=verify(path.join(folder,slug+'.webp'),pin[2],pin[3]);
 const parsed=await validateStage(bytes);validateStaticWebp(preview);
 if(parsed.manifest.id!==id||parsed.manifest.versionCode!==1||parsed.manifest.sourceCommit!==receipt.sourceCommit||parsed.manifest.license!=='AGPL-3.0'||parsed.manifest.minAppVersionCode!==618||parsed.sha256!==pin[0])throw Error('Manifest policy mismatch: '+id);
 files.push({id,versionCode:1,sha256:pin[0],size:pin[1],previewSha256:pin[2],previewSize:pin[3],bytes,preview});
}
const entries=files.map(({id,versionCode,sha256,previewSha256})=>({id,versionCode,sha256,previewSha256}));
const plan={mode,scope:'formal-stable-v4-only',sourceCommit:receipt.sourceCommit,entries:files.map(({bytes,preview,...rest})=>rest),theme:exactTheme,themeHistory:'https://cnb.cool/tingyu-2026/releases/-/git/raw/main/themes/history/stable/1.2.39.json',physicalAodVerified:false,productionPaidDownloadVerified:false};
if(mode==='dry-run'){
 if(flags.out)fs.writeFileSync(path.resolve(flags.out),JSON.stringify(plan,null,2)+'\n');
 console.log(JSON.stringify(plan,null,2));process.exit(0);
}
if(flags.confirm!=='formal-fourth-batch')throw Error('Operator confirmation required');
const credential=process.env.FEEDBACK_ADMIN_TOKEN;
if(!credential)throw Error('FEEDBACK_ADMIN_TOKEN must be supplied in the operator environment (no beta token)');
const ORIGIN='https://feedback.20262000.xyz',A='/api/admin/stage-workshop/stable-v2';
async function request(endpoint,method,body,extra={}){
 const r=await fetch(ORIGIN+A+endpoint,{method,headers:{Authorization:'Bearer '+credential,'X-Tingyu-Product':'android',...extra},body,redirect:'error',signal:AbortSignal.timeout(60000)});
 const j=await r.json().catch(()=>null);
 if(!r.ok||!j)throw Error(method+' '+endpoint+' HTTP '+r.status+' '+String(j?.error??'invalid_response').slice(0,96));
 return j;
}
const state=()=>request('/fourth/state','GET');
async function verifyPublic(url,hash,size,description){
 const r=await fetch(url,{signal:AbortSignal.timeout(120000)});
 if(!r.ok||!r.body)throw Error(description+' unavailable: '+r.status);
 const reader=r.body.getReader(),sum=crypto.createHash('sha256');let n=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;
  if(n>size)throw Error(description+' exceeded expected size');sum.update(value);}}
 finally{await reader.cancel().catch(()=>{});}
 if(n!==size||sum.digest('hex')!==hash)throw Error(description+' integrity failure');
}
if(mode==='stage'){
 for(const f of files){
  const up=await request('/scene/package','PUT',f.bytes,{'Content-Type':'application/zip'});
  if(up.sha256!==f.sha256)throw Error('Upload readback mismatch: '+f.id);
  const p=await request('/scene/preview','PUT',f.preview,{'Content-Type':'image/webp','X-Stage-ID':f.id,'X-Stage-Version':'1'});
  if(p.sha256!==f.previewSha256)throw Error('Preview readback mismatch: '+f.id);
 }
}else{
 if(mode==='activate'){
  if(flags['source-reviewed']!=='true'||flags['compatibility-reviewed']!=='true'||flags['security-reviewed']!=='true')throw Error('Operator must explicitly attest all reviews before activation');
  // Source distribution must be available before any public catalogue activation.
  // The release operator supplies the exact public corresponding-source SHA, not a beta receipt.
  const sourceUrl=required('public-source-url'),sourceSha=required('public-source-sha256'),sourceBytes=Number(required('public-source-bytes'));
  if(!sourceUrl.startsWith('https://cnb.cool/tingyu-2026/releases/-/releases/download/')||!/^[a-f0-9]{64}$/.test(sourceSha)||!Number.isSafeInteger(sourceBytes)||sourceBytes<1||sourceBytes>200*1024*1024)throw Error('Invalid public source receipt');
  await verifyPublic(sourceUrl,sourceSha,sourceBytes,'Public corresponding-source');
  // Theme remains independent/versioned; its public corresponding source is required too.
  const themeSource='https://cnb.cool/tingyu-2026/releases/-/releases/download/theme-v1.2.39/tingyu-theme-1.2.39-corresponding-source.zip';
  await verifyPublic(themeSource,exactTheme.sourceHash,exactTheme.sourceSize,'Public theme source');
  const tm=await fetch(plan.themeHistory,{signal:AbortSignal.timeout(30000)});
  if(!tm.ok)throw Error('Public theme history unavailable: '+tm.status);
  const m=await tm.json();
  if(m.channel!=='stable'||m.themeVersion!==exactTheme.version||m.themeBuildId!==exactTheme.build||m.rendererVersion!==exactTheme.renderer||m.minVersionCode!==627||m.sha256!==exactTheme.hash||m.fileSize!==exactTheme.size)throw Error('Public theme history mismatch');
  if(!m.downloadUrl?.startsWith('https://cnb.cool/tingyu-2026/releases/-/releases/download/theme-v1.2.39/'))throw Error('Public theme package origin mismatch');
  await verifyPublic(m.downloadUrl,exactTheme.hash,exactTheme.size,'Public theme package');
 }
 const result=await request('/fourth/'+mode,'POST',JSON.stringify({confirm:true,entries,licenseReviewed:true,compatibilityReviewed:true,securityReviewed:true}),{'Content-Type':'application/json'});
 if(result.status!==(mode==='activate'?'live':'retired')||result.count!==6)throw Error('Atomic transition receipt mismatch');
}
const observed=await state(),expectedStatus={stage:'staged',activate:'live',retire:'retired'}[mode];
if(observed.records.length!==6||!files.every(e=>observed.records.filter(r=>e.id===r.id&&e.versionCode===r.versionCode&&e.sha256===r.sha256&&e.size===r.size&&e.previewSha256===r.previewSha256&&(r.status===expectedStatus||(mode==='stage'&&r.status==='live'))).length===1))throw Error('Final exact state mismatch');
const out={...plan,observed:observed.records};
if(flags.out)fs.writeFileSync(path.resolve(flags.out),JSON.stringify(out,null,2)+'\n');
console.log(JSON.stringify(out,null,2));
