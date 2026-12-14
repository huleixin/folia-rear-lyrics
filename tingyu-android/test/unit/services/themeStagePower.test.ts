// @vitest-environment jsdom
import {afterEach,describe,expect,it,vi} from 'vitest';
import {getStagePowerPolicy,setStagePowerMode} from '@/utils/stagePowerPolicy';
import {getStageRenderScale} from '@/utils/stageQualityRuntime';
import {resolveStageRenderRatio} from '@/utils/stageRenderBudget';
import {applyThemePower,lowPowerProps,updatePowerData} from '../../../theme-stage/power';
import {getVisualizerLowPowerStats} from '@/utils/visualizerFrameChannel';

// These are software contract tests; no assertion measures physical AOD output.
afterEach(()=>{applyThemePower('NORMAL');updatePowerData(null);setStagePowerMode('NORMAL');vi.useRealTimers();});
describe('shared production stage power policy',()=>{
 it('keeps the rear glyph canvas native while the AOD background can render at reduced density',()=>{
  document.documentElement.dataset.foliaSurface='rear-lyrics-panel';
  const density=window.devicePixelRatio;
  expect(resolveStageRenderRatio(density,2,'hanabi')).toBe(density);
  applyThemePower('AOD');expect(getStageRenderScale('background')).toBe(.65);
  expect(resolveStageRenderRatio(density,2,'hanabi')).toBe(density);
  applyThemePower('NORMAL');expect(resolveStageRenderRatio(density,2,'hanabi')).toBe(density);
 });
 it('preserves text geometry and tuning while reducing decoration without mutating config',()=>{
  const p={lyricsFontScale:1.4,hanabiTuning:{sparkAmount:1,bloom:1,textMotion:1,riseSpeed:1},background:{mode:'monet'}};
  applyThemePower('AOD');const next=lowPowerProps(p);
  expect(next.hanabiTuning.sparkAmount).toBe(.35);expect(next.hanabiTuning.textMotion).toBe(1);
  expect(next.lyricsFontScale).toBe(1.4);expect(next.background).toBe(p.background);
  expect(p.hanabiTuning.sparkAmount).toBe(1);
 });
 it('has no active scheduler during deep sleep or paused AOD',()=>{
  vi.useFakeTimers();applyThemePower('DEEP_SLEEP');
  expect(getStagePowerPolicy().fps).toBe(0);expect(getVisualizerLowPowerStats().suspended).toBe(true);
  applyThemePower('AOD');expect(getVisualizerLowPowerStats().pending).toBe(false);
 });
});
