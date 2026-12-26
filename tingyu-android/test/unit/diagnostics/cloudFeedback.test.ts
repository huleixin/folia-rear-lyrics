import {describe,it,expect} from 'vitest';
import {sanitizeFeedback,validateFeedback,safeStack,evidence,isFailureEvent} from '@/services/feedback/schema.mjs';
import {previousFailure} from '@/services/feedback/crashRecovery';

// test/unit/diagnostics/cloudFeedback.test.ts: privacy boundaries and prior-session crash selection.
describe('cloud diagnostics',()=>{
 it.each(['lx-install','install','reinstall','uninstall','source-installed','player-ready'])('does not classify %s as a playback failure',name=>{
  expect(isFailureEvent(name)).toBe(false);
 });
 it.each(['player-error','resolve-failed','failure','buffering','buffer-stall','network-timeout','stutter','ERROR','audio:failure'])('keeps %s as failure evidence',name=>{
  expect(isFailureEvent(name)).toBe(true);
 });
 it('keeps the playback error when a later install was labelled error by an older client',()=>{
  const events=[{m:'playback',l:'error',e:'player-error',f:{code:2004,httpStatus:404}},{m:'media3',l:'error',e:'lx-install',f:{}}];
  const input={category:'playback',metadata:{version:'test'},diagnostics:{events,crashes:[]}};
  expect(evidence(input).feature).toBe('playback:player-error');
  expect(evidence({...input,diagnostics:{events:events.slice(1),crashes:[]}}).key).toBeNull();
 });
 it('keeps code locations and removes exception payloads and unknown fields',()=>{
  const stack=safeStack('Error: Cookie=secret\n at play (https://localhost/assets/audio.js:4:7)\nCaused by: java.lang.Error: password=secret\n at java.lang.Thread.run(Thread.java:5)');
  expect(stack).toContain('audio.js:4:7');expect(stack).toContain('Thread.java:5');expect(stack).not.toMatch(/password|Cookie|localhost|secret/);
  const clean=sanitizeFeedback({category:'playback',description:'failed',metadata:{version:'1.5.40'},diagnostics:{events:[{m:'audio',l:'error',e:'failure',f:{cookie:'unsafe',errorCode:4,lyrics:'private'}}],crashes:[]}});
  expect(validateFeedback(clean)).toEqual(clean);expect(()=>validateFeedback({...clean,password:'secret'})).toThrow();expect(evidence(clean).key).toContain('audio');
 });
 it('selects prior errors, excluding navigation breadcrumbs and current-session errors',()=>{
  const before=Date.now(),base={type:'Error',message:'',at:before-1000};
  const found=previousFailure([{...base,source:'activity-lifecycle',type:'onCreate'},{...base,source:'native-uncaught'},{...base,at:before+1,source:'window-error'}],before);
  expect(found?.source).toBe('native-uncaught');
 });
});
