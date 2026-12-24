/** Local-only deterministic 602 fidelity resources. v1 files are never rewritten. Previews
 * are opaque 320x200 images from the separately verified actual rendered v2 implementation. */
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {dirname,resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {SECOND_BATCH_FIDELITY_SCHEMAS} from '../../shared/workshopSecondBatch.mjs';
import {deterministicStageZip,isFullSha,canonicalOpaqueWebp} from './buildWorkshopSecondBatch.mjs';
import {validateStage} from '../../feedback-server/src/stage-workshop-format.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const sha=b=>createHash('sha256').update(b).digest('hex');
const json=o=>Buffer.from(JSON.stringify(o));
const records={
 'ext:tingyu.hz52':{slug:'hz52',name:'52Hz',author:'Tingyu / Folia Mod Samples',description:'基于原版 52Hz 1.0.1 静态 Pixi 渲染适配，逐字发光、歌词轮廓距离场与真实音频扩散涟漪。正背屏独立配置。',styles:['calm','lyrical','minimal','atmospheric'],audioReactive:true},
 'ext:tingyu.iron-time':{slug:'iron-time',name:'锻火 · IronTime',author:'Tingyu / voidkio',description:'基于 MIT 原版 IronTime 1.0.0 静态适配，真实金属字块、锤击弹簧与飞溅火花，保留原版调节参数及背屏安全歌词区。',styles:['dynamic','rhythmic','atmospheric'],audioReactive:true},
 'ext:tingyu.word-tide':{slug:'word-tide',name:'字潮 · Word Tide',author:'Tingyu / furry-maimai-fork / Muci',description:'基于字潮 1.5.1 合法静态布局、镜头与轨道渲染适配，预编译表达式。未复制来源不明的 LUT、字体或素材，色彩预设采用独立解析曲线。',styles:['dynamic','rhythmic','lyrical','atmospheric'],audioReactive:true},
 'ext:tingyu.vinyl':{slug:'vinyl',name:'黑胶唱片 · Vinyl',author:'Tingyu / pomepii',description:'参考 MIT 原版 1.8.0 精确唱片比例、旋转、玻璃唱臂、原始多行歌词窗与升降动作。Canvas 字体栅格及阴影与原 DOM 略有区别。',styles:['calm','lyrical','minimal','romantic'],audioReactive:false}
};
export async function buildFidelityArtifact(id,sourceCommit){
 const r=records[id],schema=SECOND_BATCH_FIDELITY_SCHEMAS[id];
 if(!r||!schema||!isFullSha(sourceCommit))throw Error('unknown fidelity stage or source commit');
 const stage=json({renderer:schema.renderer});
 const manifest={schemaVersion:2,id,versionCode:2,versionName:'1.0.1',hostApi:2,minAppVersionCode:602,entryType:'declarative-v2',entryPath:'stage.json',targets:['front','rear'],backends:['web'],access:'pro',name:r.name,description:r.description,author:r.author,sourceUrl:'https://github.com/huleixin/folia-rear-lyrics',license:schema.license,sourceCommit,reviewed:true,files:[{path:'stage.json',sha256:sha(stage),size:stage.length}],settings:schema.settings,visual:{styles:r.styles,audioReactive:r.audioReactive},quality:['low','normal'],changelog:'重新对照实际原版渲染，恢复原版构图与关键动效。此版本仅兼容 602 及以上宿主；不修改已发布的 v1 文件。'};
 const manifestBytes=json(manifest),zip=deterministicStageZip([['manifest.json',manifestBytes],['stage.json',stage]]),validated=await validateStage(zip);
 if(validated.sha256!==sha(zip)||validated.manifest.versionCode!==2||validated.manifest.minAppVersionCode!==602)throw Error('fidelity artifact validation');
 return {id,slug:r.slug,zip,manifest,sha256:sha(zip),size:zip.length,manifestSha256:sha(manifestBytes),stageSha256:sha(stage),settingsSha256:sha(json(schema.settings))};
}
function verifySource(sourceCommit){
 const options={cwd:root,encoding:'utf8',windowsHide:true};
 const rev=execFileSync('git',['rev-parse',sourceCommit+'^{commit}'],options).trim();if(rev!==sourceCommit)throw Error('source commit mismatch');
 // Committed source, settings, host adapters and provenance only. Other in-progress files are not compared or overwritten.
 execFileSync('git',['diff','--exit-code',sourceCommit,'--','shared/workshopSecondBatch.mjs','src/components/visualizer/workshop','public/licenses/workshop','third_party/workshop','dev/build/buildWorkshopFidelity.mjs'],options);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const {values}=parseArgs({options:{out:{type:'string'},'preview-dir':{type:'string'},'source-commit':{type:'string'}}});
 const out=resolve(values.out||''),previews=resolve(values['preview-dir']||''),sourceCommit=values['source-commit'];
 if(!values.out||!values['preview-dir']||!isFullSha(sourceCommit)||existsSync(out))throw Error('explicit new output and immutable source required');
 verifySource(sourceCommit);mkdirSync(out,{recursive:true});const receipts=[];
 for(const id of Object.keys(records)){
  const a=await buildFidelityArtifact(id,sourceCommit),file=a.slug+'-1.0.1.zip',preview=a.slug+'-preview.webp';
  const thumb=canonicalOpaqueWebp(readFileSync(join(previews,preview)));
  writeFileSync(join(out,file),a.zip,{flag:'wx'});writeFileSync(join(out,preview),thumb,{flag:'wx'});
  receipts.push({id,file,preview,versionCode:2,minAppVersionCode:602,sha256:a.sha256,size:a.size,manifestSha256:a.manifestSha256,stageSha256:a.stageSha256,settingsSha256:a.settingsSha256,previewSha256:sha(thumb),previewSize:thumb.length});
 }
 writeFileSync(join(out,'receipt.json'),JSON.stringify({sourceCommit,receipts},null,2),{flag:'wx'});console.log(JSON.stringify({sourceCommit,receipts},null,2));
}
