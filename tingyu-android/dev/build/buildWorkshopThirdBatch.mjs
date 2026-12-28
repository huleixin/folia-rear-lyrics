import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {THIRD_BATCH_SCHEMAS,THIRD_BATCH_METADATA,THIRD_BATCH_MIN_HOST,FOURTH_BATCH_SCHEMAS,FOURTH_BATCH_MIN_HOST,thirdBatchMinHost,fourthBatchId} from '../../shared/workshopThirdBatch.mjs';
import {deterministicStageZip,canonicalOpaqueWebp} from './buildWorkshopSecondBatch.mjs';
import {validateStage} from '../../feedback-server/src/stage-workshop-format.mjs';
// Deterministic parameter-only artifacts. This tool neither signs nor publishes packages.
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const json=x=>Buffer.from(JSON.stringify(x));
export async function buildThirdBatchArtifact(id,sourceCommit){
 const schema=THIRD_BATCH_SCHEMAS[id],record=THIRD_BATCH_METADATA[id];
 if(!schema||!record||!/^[a-f0-9]{40}$/.test(sourceCommit))throw Error('source_provenance');
 const stage=json({renderer:schema.renderer});
 const manifest={schemaVersion:2,id,versionCode:1,versionName:'1.0.0',hostApi:2,minAppVersionCode:thirdBatchMinHost(id),entryType:'declarative-v2',entryPath:'stage.json',targets:['front','rear'],backends:['web'],access:'pro',name:record.name,
  description:record.originalAlternative?(record.englishName??record.name)+' · 听屿独立实现，非原版直接移植；保留原创同风格的动态效果。':`${record.name} · 原版 ${record.version} 固定源码适配，独立舞台实例、听屿歌词时钟与正背屏配置。`,author:record.originalAlternative?'听屿原创适配 / 灵感及来源见对应源码':`听屿 / ${record.author}`,sourceUrl:'https://github.com/huleixin/folia-rear-lyrics',license:schema.license,sourceCommit,reviewed:true,
  files:[{path:'stage.json',sha256:hash(stage),size:stage.length}],settings:schema.settings,visual:{styles:record.styles,audioReactive:record.audioReactive},quality:['low','normal'],changelog:'新增原版舞台，沿用统一 Pro、独立正背屏参数和本机固定渲染器。外部头像文件不进入远程参数包。'};
 const zip=deterministicStageZip([['manifest.json',json(manifest)],['stage.json',stage]]);
 const checked=await validateStage(zip);if(checked.sha256!==hash(zip))throw Error('artifact_validation');
 return {id,slug:record.slug,manifest,zip,sha256:hash(zip),size:zip.length,stageSha256:hash(stage)};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const {values}=parseArgs({options:{out:{type:'string'},'preview-dir':{type:'string'},'source-commit':{type:'string'},fixture:{type:'boolean',default:false},fourth:{type:'boolean',default:false}}});
 if(!values.out||!values['preview-dir']||!values['source-commit'])throw Error('out, preview-dir and source-commit are required');
 const source=values['source-commit'];
 if(!values.fixture)execFileSync('git',['diff','--exit-code',source,'--','shared/workshopThirdBatch.mjs','shared/workshopFourthBatch.mjs','src/components/visualizer/workshop/thirdBatch','third_party/workshop-third-batch','dev/build/buildWorkshopThirdBatch.mjs','dev/build/buildWorkshopThirdBatchEngines.mjs'],{cwd:root,stdio:'inherit',windowsHide:true});
 const out=resolve(values.out);mkdirSync(out,{recursive:true});const artifacts=[];
 for(const id of Object.keys(values.fourth?FOURTH_BATCH_SCHEMAS:THIRD_BATCH_SCHEMAS).filter(id=>values.fourth||!fourthBatchId(id))){
  const artifact=await buildThirdBatchArtifact(id,source),preview=await canonicalOpaqueWebp(readFileSync(resolve(values['preview-dir'],artifact.slug+'.webp')));
  writeFileSync(resolve(out,artifact.slug+'-v1.zip'),artifact.zip);writeFileSync(resolve(out,artifact.slug+'.webp'),preview);
  writeFileSync(resolve(out,artifact.slug+'.manifest.json'),JSON.stringify(artifact.manifest,null,2));
  const {zip,...receipt}=artifact;artifacts.push({...receipt,previewSha256:hash(preview),previewSize:preview.length});
 }
 writeFileSync(resolve(out,'receipt.json'),JSON.stringify({schemaVersion:1,publishable:!values.fixture,sourceCommit:source,minAppVersionCode:values.fourth?FOURTH_BATCH_MIN_HOST:THIRD_BATCH_MIN_HOST,artifacts},null,2));
 console.log(JSON.stringify({count:artifacts.length,bytes:artifacts.reduce((n,a)=>n+a.size,0),out,fixture:values.fixture}));
}
