import assert from 'node:assert/strict';
import test from 'node:test';
import { sanitizeFeedback, validateFeedback } from '../../src/services/feedback/schema.mjs';
import { fixture, submission } from './harness.mjs';

test('feedback handler persists new crash and USB fields in its diagnostic object', async () => {
  const f=fixture();
  const report=sanitizeFeedback({category:'crash',description:'诊断协议回归',diagnostics:{
    crashes:[{at:1,source:'window-error',type:'Error',name:'Error',message:'Maximum update depth exceeded',stack:' at run (MobileHome.js:23:70928)'}],
    usbExclusive:{vid:0x12d1,pid:0x3a07,startedAtMs:1,updatedAtMs:2,status:'failed',failureStage:'permission',failureReason:'Permission denied'}}});
  const s=await submission(f,report);
  assert.equal((await f.call('/api/feedback',s.request)).status,201);
  const saved=JSON.parse([...f.objects.values()][0].body.toString());
  assert.equal(saved.crashes[0].message,'Maximum update depth exceeded');
  assert.equal(saved.crashes[0].name,'Error');
  assert.equal(saved.usbExclusive.failureStage,'permission');
});

test('new crash fields preserve message/name, scrub secrets, and keep old reports valid', () => {
  const input={category:'crash',description:'测试',diagnostics:{events:[{m:'js',e:'window-error',f:{name:'RangeError',message:'Maximum update depth exceeded'}}],crashes:[{at:1,source:'window-error',type:'Error',
    name:'RangeError',message:'Maximum update depth exceeded\nhttps://example.com/private\nCookie: secret',
    stack:' at run (MobileHome.js:23:70928)'}]}};
  const report=sanitizeFeedback(input);
  assert.equal(report.diagnostics.crashes[0].name,'RangeError');
  assert.equal(report.diagnostics.events[0].f.message,'Maximum update depth exceeded');
  assert.match(report.diagnostics.crashes[0].message,/Maximum update depth exceeded/);
  assert.doesNotMatch(report.diagnostics.crashes[0].message,/example.com|Cookie: secret/);
  assert.deepEqual(validateFeedback(report),report);
  delete input.diagnostics.crashes[0].name;delete input.diagnostics.crashes[0].message;
  const old=sanitizeFeedback(input);
  assert.equal('message' in old.diagnostics.crashes[0],false);
  assert.equal('usbExclusive' in old.diagnostics,false);
  assert.deepEqual(validateFeedback(old),old);
});

test('USB chain and retained attempt survive event pressure, disconnection and cloud validation', () => {
  const fields={attemptId:'test-attempt',vid:0x12d1,pid:0x3a07,deviceName:'USB Audio',stage:'interface-claim',
    status:'failed',reason:'claimInterface=false',returnCode:-7,uacVersion:1,bitDepths:'16,24',sampleRates:'44100,48000,96000',clockType:'endpoint',token:'private'};
  const chain=['usb-device-enumerate','usb-permission-request','usb-permission-result','usb-exclusive-init','usb-connection-open',
    'usb-descriptor-read','usb-descriptor-parse','usb-interface-claim','usb-exclusive-init','usb-device-detached']
    .map((e,t)=>({t,m:'audio',l:'info',e,f:fields}));
  const noise=Array.from({length:650},(_,i)=>({t:100+i,m:'ui',e:'paint',f:{}}));
  const report=sanitizeFeedback({category:'playback',description:'USB 测试',diagnostics:{events:[...chain,...noise],
    usbExclusive:{...fields,startedAtMs:1,updatedAtMs:2,failureStage:'interface-claim',failureReason:'claimInterface=false'}}});
  assert.equal(report.diagnostics.events.length,500);
  assert.deepEqual(report.diagnostics.events.slice(0,chain.length).map(e=>e.e),chain.map(e=>e.e));
  assert.equal(report.diagnostics.events[7].f.returnCode,-7);
  assert.equal(report.diagnostics.usbExclusive.vid,0x12d1);
  assert.equal(report.diagnostics.usbExclusive.failureReason,'claimInterface=false');
  assert.doesNotMatch(JSON.stringify(report),/private/);
  assert.deepEqual(validateFeedback(report),report);
});

test('exit, memory, and completed USB PCM evidence survives submission', async () => {
  const f = fixture();
  const exitTimestampMs = 1796467286000;
  const report = sanitizeFeedback({ category: 'crash', description: '退出记录', diagnostics: { events: [
    { t: exitTimestampMs + 2000, m: 'playback', e: 'previous-process-exit', f: {
      reason: 13, status: 9, importance: 400, description: 'System exit /data/private/file',
      exitTimestampMs, pssKb: 580000, rssKb: 620000,
    } },
    { m: 'playback', e: 'memory-pressure', f: { level: 20, javaHeapKb: 85000, nativeHeapKb: 64000 } },
    { m: 'audio', e: 'usb-iso-first-pcm-complete', f: {
      attemptId: 'unit-attempt', streamId: 'unit-stream', status: 'success', bytes: 2304, rateHz: 48000,
    } },
  ] } });
  const s = await submission(f, report);
  assert.equal((await f.call('/api/feedback', s.request)).status, 201);
  const saved = JSON.parse([...f.objects.values()][0].body.toString());
  assert.deepEqual(saved.events[0].f, {
    reason: '13', status: 9, importance: 400, description: 'System exit [path-redacted]',
    exitTimestampMs, pssKb: 580000, rssKb: 620000,
  });
  assert.deepEqual(saved.events[1].f, { level: 20, javaHeapKb: 85000, nativeHeapKb: 64000 });
  assert.equal(saved.events[2].f.streamId, 'unit-stream');
  assert.equal(saved.events[2].f.bytes, 2304);
});
