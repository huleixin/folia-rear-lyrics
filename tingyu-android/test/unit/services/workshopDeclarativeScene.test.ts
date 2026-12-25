import {describe,it,expect} from 'vitest';
import {parseDeclarativeScene} from '../../../shared/workshopDeclarativeScene.mjs';
import {projectWorkshopActive,projectWorkshopPreview,isGeometryDescriptor} from '../../../src/components/visualizer/workshop/stageContext';
import {projectRearWorkshopDescriptor} from '../../../src/services/rearWorkshopProjection';

// workshopDeclarativeScene.test.ts - two synthetic scenes, never published.
const layer={kind:'rings',color:'#77EEFF',opacity:.7,count:8,x:.5,y:.35,size:.4,spread:.8,motion:'pulse',speed:.8,reactivity:.5};
const scene={renderer:'lyrics-scene-v1',color:'#FFFFFF',accentColor:'#AABBCC',backgroundColor:'#122233',shape:'circle',gradient:{color:'#332255',direction:'radial'},layers:[layer]};
const other={...scene,gradient:{color:'#771100',direction:'horizontal'},layers:[{...layer,kind:'bars',count:20,motion:'wave'}]};
function raw(id:string,stage:unknown){return {manifest:{schemaVersion:1,hostApi:1,minAppVersionCode:608,access:'pro',entryType:'declarative-v1',entryPath:'stage.json',id,versionCode:1,targets:['front','rear'],backends:['web'],visual:{audioReactive:true}},stage,parameters:{scale:1,showLyrics:true},generation:1,scope:'manual'};}
describe('finite data-only scenes',()=>{
 it('accepts arbitrary distinct IDs across front and app-owned rear transport',()=>{
  for(const [id,s] of [['ext:qa.aurora',scene],['ext:qa.sunset',other]] as const){
   const value=raw(id,s),front=projectWorkshopActive(value,'front'),rear=projectRearWorkshopDescriptor(value,null,true);
   expect(front&&isGeometryDescriptor(front)).toBe(true);
   expect(rear?.id).toBe(id);expect(rear?.stage).toEqual(s);
   expect(projectRearWorkshopDescriptor(value,null,false)).toBeNull();
   expect(projectWorkshopPreview({id,versionCode:1,generation:1,target:'front',stage:s,settings:{}})?.stage).toEqual(s);
  }
 });
 it('rejects extra keys, unsupported motion, invalid numeric values, external URIs and excessive complexity',()=>{
  const invalid=[{...scene,script:'alert(1)'},{...scene,layers:[]},{...scene,layers:[{...layer,count:61}]},{...scene,layers:[{...layer,count:60},{...layer,count:60},{...layer,count:1}]},{...scene,layers:[{...layer,motion:'script'}]},{...scene,layers:[{...layer,size:NaN}]},{...scene,layers:[{...layer,size:'0.4'}]},{...scene,layers:[{...layer,color:'url(https://fixture.invalid)'}]},{...scene,gradient:{...scene.gradient,file:'a'}}];
  for(const s of invalid){expect(parseDeclarativeScene(s)).toBeNull();expect(projectWorkshopActive(raw('ext:qa.aurora',s),'front')).toBeNull();}
 });
 it('fences host versions, paid access, reserved stage IDs and verifies deep freezing',()=>{
  const v=raw('ext:qa.aurora',scene);
  expect(projectWorkshopActive({...v,manifest:{...v.manifest,minAppVersionCode:607}},'front')).toBeNull();
  expect(projectWorkshopActive({...v,manifest:{...v.manifest,access:'free'}},'front')).toBeNull();
  expect(projectWorkshopActive(raw('ext:tingyu.vinyl',scene),'front')).toBeNull();
  expect(projectWorkshopActive(raw('ext:wjk.sweet-lyrics',scene),'front')).toBeNull();
  expect(Object.isFrozen(parseDeclarativeScene(scene)?.layers[0])).toBe(true);
 });
});
