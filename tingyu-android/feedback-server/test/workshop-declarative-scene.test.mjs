import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {validateStage} from '../src/stage-workshop-format.mjs';
import {deterministicStageZip} from '../../dev/build/buildWorkshopSecondBatch.mjs';

// workshop-declarative-scene.test.mjs - exact real deterministic data ZIP, offline.
const read=name=>JSON.parse(readFileSync(new URL('../../test/fixtures/workshop-scenes/'+name,import.meta.url),'utf8'));
function pack(manifest,stage){
 const bytes=Buffer.from(JSON.stringify(stage));
 return deterministicStageZip([['manifest.json',Buffer.from(JSON.stringify({...manifest,files:[{path:'stage.json',sha256:createHash('sha256').update(bytes).digest('hex'),size:bytes.length}]}))],['stage.json',bytes]]);
}
test('two new scene IDs pass actual ZIP and manifest validation',async()=>{
 for(const name of ['aurora','sunset']){
  const manifest=read(name+'.manifest.json'),stage=read(name+'.stage.json');
  const validated=await validateStage(pack(manifest,stage));
  assert.equal(validated.manifest.id,'ext:qa.'+name);assert.deepEqual(validated.stage,stage);
 }
});
test('paid, host and data-only scene boundaries reject malicious packs',async()=>{
 const manifest=read('aurora.manifest.json'),stage=read('aurora.stage.json');
 for(const [m,s] of [
  [{...manifest,access:'free'},stage],
  [{...manifest,minAppVersionCode:607},stage],
  [{...manifest,targets:['front']},stage],
  [{...manifest,id:'ext:tingyu.vinyl'},stage],
  [manifest,{...stage,script:'alert(1)'}],
  [manifest,{...stage,layers:[{...stage.layers[0],count:61}]}],
  [manifest,{...stage,layers:[...Array(3)].map(()=>({...stage.layers[0],count:50}))}],
  [manifest,{...stage,layers:[{...stage.layers[0],color:'url(https://fixture.invalid)'}]}],
  [manifest,{...stage,layers:[{...stage.layers[0],size:'1'}]}],
 ])await assert.rejects(()=>validateStage(pack(m,s)));
});
