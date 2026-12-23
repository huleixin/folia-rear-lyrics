import {describe,expect,it} from 'vitest';
import {canUseWorkshopTarget,eligibleFrontWorkshopIds,projectWorkshopTargetAvailability} from '@/utils/workshopRandomPool';
const base={available:true,manifest:{id:'ext:folium.moonfall',targets:['front','rear']}};
describe('verified workshop target availability',()=>{
 it('front and rear capabilities are independent even when global availability is true',()=>{
  const row={...base,availability:projectWorkshopTargetAvailability({front:{canUse:true},rear:{canUse:false}})};
  expect(canUseWorkshopTarget(row,'front')).toBe(true);expect(canUseWorkshopTarget(row,'rear')).toBe(false);
  expect(eligibleFrontWorkshopIds([row])).toEqual([base.manifest.id]);
 });
 it('present incomplete or malformed matrix fails closed, absent legacy matrix alone falls back',()=>{
  expect(canUseWorkshopTarget({...base,availability:projectWorkshopTargetAvailability(null)},'rear')).toBe(false);
  expect(canUseWorkshopTarget({...base,availability:projectWorkshopTargetAvailability({front:{canUse:'true'}})},'front')).toBe(false);
  expect(canUseWorkshopTarget(base,'rear')).toBe(true);
  expect(canUseWorkshopTarget({...base,available:false},'front')).toBe(false);
 });
 it('declared signed target and canonical capability must both match',()=>{
  const row={...base,manifest:{...base.manifest,targets:['front']},availability:projectWorkshopTargetAvailability({front:{canUse:false},rear:{canUse:true}})};
  expect(canUseWorkshopTarget(row,'rear')).toBe(false);expect(eligibleFrontWorkshopIds([row])).toEqual([]);
 });
});
