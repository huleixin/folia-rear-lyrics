import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildThirdBatchArtifact} from './buildWorkshopThirdBatch.mjs';
import {THIRD_BATCH_SCHEMAS,thirdBatchMinHost} from '../../shared/workshopThirdBatch.mjs';
import {validateStage,readZip} from '../../feedback-server/src/stage-workshop-format.mjs';
import {deterministicStageZip} from './buildWorkshopSecondBatch.mjs';
// These local test artifacts cannot be published: their provenance is a synthetic test token.
for(const id of Object.keys(THIRD_BATCH_SCHEMAS))test(id+' immutable parameter package rejects capability changes',async()=>{
 const a=await buildThirdBatchArtifact(id,'a'.repeat(40)),b=await buildThirdBatchArtifact(id,'a'.repeat(40));assert.deepEqual(a.zip,b.zip);
 const checked=await validateStage(a.zip);assert.equal(checked.manifest.id,id);
 const files=await readZip(a.zip);
 for(const mutation of [m=>m.minAppVersionCode=thirdBatchMinHost(id)-1,m=>m.versionCode=2,m=>m.access='free',m=>m.settings[0].default='script',m=>m.targets=['front']]){
  const manifest=structuredClone(a.manifest);mutation(manifest);
  const bytes=deterministicStageZip([['manifest.json',Buffer.from(JSON.stringify(manifest))],['stage.json',files.get('stage.json')]]);
  await assert.rejects(()=>validateStage(bytes));
 }
});

test('three original renderers keep stable IDs and short independent display names',async()=>{
 const names={
  'ext:tingyu.lizi-665-color-gazette':['墨刊','Ink Folio','彩色刊报'],
  'ext:tingyu.lizi-663-spring-verse':['跃字','Kinetic Type','弹簧诗行'],
  'ext:tingyu.lizi-664-deep-specimen':['深潜','Deep Scan','深渊标本'],
 };
 for(const [id,[chinese,english,old]] of Object.entries(names)){
  const {manifest}=await buildThirdBatchArtifact(id,'a'.repeat(40));
  assert.equal(manifest.id,id);assert.equal(manifest.name,chinese);
  assert(manifest.description.startsWith(english+' · '));
  assert(!manifest.name.includes(old)&&!manifest.description.includes(old));
  assert.equal(manifest.access,'pro');assert.equal(manifest.minAppVersionCode,618);
 }
});
