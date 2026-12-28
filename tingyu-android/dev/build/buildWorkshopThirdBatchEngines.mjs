import {rolldown} from 'rolldown';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {THIRD_BATCH_METADATA,fourthBatchId} from '../../shared/workshopThirdBatch.mjs';
// Compile reviewed local source into per-mount factories: no eval, plugin loader or remote code.
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const base=resolve(root,'src/components/visualizer/workshop/thirdBatch');
const only=process.argv[2];
if(only&&!Object.values(THIRD_BATCH_METADATA).some(record=>record.slug===only))
 throw Error('unknown third-batch engine: '+only);
await mkdir(resolve(base,'compiled'),{recursive:true});
for(const [slug,entry] of [['huayu','huayuEngineEntry'],['zhaixing','zhaixingEngineEntry']]){
 if(only&&slug!==only)continue;
 const build=await rolldown({input:resolve(base,'upstream',slug,'vendor/build/src',entry+'.ts'),platform:'browser'});
 try{await build.write({format:'esm',file:resolve(base,'upstream',slug,'vendor',slug+'-engine.mjs'),minify:false,codeSplitting:false});}finally{await build.close();}
}
for(const [id,record] of Object.entries(THIRD_BATCH_METADATA)){
 if(only&&record.slug!==only)continue;
 const build=await rolldown({input:resolve(base,'upstream',record.slug,'client.mjs'),platform:'browser',treeshake:true});
 try{
  const generated=await build.generate({format:'iife',name:'ReviewedStage',exports:'named',codeSplitting:false,minify:false});
  const code=generated.output.find(x=>x.type==='chunk').code;
  await writeFile(resolve(base,'compiled',record.slug+'.mjs'),`// SPDX-License-Identifier: ${record.upstreamLicense}\n// ${fourthBatchId(id)?record.originalAlternative?"Independent reviewed artwork and renderer; reference only: ":"Upstream adaptation: ":""}${record.sourceUrl} @ ${record.sourceCommit}\n// Isolated static factory; retain ${fourthBatchId(id)?"corresponding":"original"} source and license in third_party/workshop-third-batch.\nexport function createStage(){\n${code}\nreturn ReviewedStage.default;\n}\n`);
  await writeFile(resolve(base,'compiled',record.slug+'.d.mts'),'export function createStage(): (host: import("../hostBridge").ReviewedHost) => void;\n');
  console.log(record.slug,code.length);
 }finally{await build.close();}
}
