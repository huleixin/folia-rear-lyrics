import {describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {THIRD_BATCH_SCHEMAS} from '../../../shared/workshopThirdBatch.mjs';
vi.mock('@tingyu/components/visualizer/workshop/stageContext',()=>import('@/components/visualizer/workshop/stageContext'));
import {projectThemeWorkshop,THEME_WORKSHOP_IDS} from '../../../theme-stage/workshopDescriptor';
import {projectWorkshopActive,projectWorkshopPreview,isThirdBatchDescriptor} from '@/components/visualizer/workshop/stageContext';
// Exercise the actual admission boundary, including malicious mutations and schema downgrade.
const fixtures:any[]=JSON.parse(readFileSync(new URL('../../../android/app/src/test/resources/workshop-third-batch-manifests.json',import.meta.url),'utf8'));
describe('third batch finite compiled contracts',()=>{
 it.each(fixtures.map((manifest:any)=>[manifest.id,manifest] as [string,any]))('%s preserves fixed settings on both targets',(id:string,manifest:any)=>{
  const schema=THIRD_BATCH_SCHEMAS[id],stage={renderer:schema.renderer},parameters=Object.fromEntries(schema.settings.map(s=>[s.id,s.default]));
  const raw={manifest,stage,parameters,generation:1,scope:'manual'};
  expect(THEME_WORKSHOP_IDS).toContain(id);
  const binding={session:'fixture',generation:1,transactionId:'tx',songId:'silent-test',leaseMs:30000};
  const projected=projectWorkshopActive(raw,'rear')!;
  const snapshot={...binding,enabled:true,workshopThemeAbi:1,themeBinding:binding,workshopRearStage:projected};
  expect(projectThemeWorkshop(snapshot,0)?.descriptor.id).toBe(id);
  expect(projectThemeWorkshop({...snapshot,themeBinding:{...binding,transactionId:'stale'}},0)).toBeNull();
  expect(projectThemeWorkshop({...snapshot,workshopRearStage:{...projected,settings:{...projected.settings,scriptUrl:'https://invalid.example'}}},0)).toBeNull();

  for(const target of ['front','rear'] as const){
   const active=projectWorkshopActive(raw,target);expect(active).not.toBeNull();expect(isThirdBatchDescriptor(active!)).toBe(true);
   expect(projectWorkshopPreview({...active},target)).toEqual(active);
   expect(projectWorkshopActive({...raw,manifest:{...manifest,versionCode:2}},target)).toBeNull();
   expect(projectWorkshopActive({...raw,manifest:{...manifest,minAppVersionCode:609}},target)).toBeNull();
   expect(projectWorkshopActive({...raw,manifest:{...manifest,access:'free'}},target)).toBeNull();
   expect(projectWorkshopActive({...raw,manifest:{...manifest,targets:['front']}},target)).toBeNull();
   expect(projectWorkshopActive({...raw,stage:{renderer:'sweet-lyrics-v1'}},target)).toBeNull();
   expect(projectWorkshopActive({...raw,parameters:{...parameters,scriptUrl:'https://invalid.example/script.js'}},target)).toBeNull();
   expect(projectWorkshopPreview({...active,stage:{renderer:'lyrics-geometry-v1',color:'#ffffff',accentColor:'#ffffff',backgroundColor:'#000000',shape:'circle'}},target)).toBeNull();
  }
 });
});
