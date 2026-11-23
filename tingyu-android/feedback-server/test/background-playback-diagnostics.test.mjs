import assert from 'node:assert/strict';
import test from 'node:test';
import { sanitizeFeedback, validateFeedback } from '../../src/services/feedback/schema.mjs';

test('background evidence survives the cloud event limit and keeps the closed /1 schema', () => {
  const samples = ['background-0', 'background-2000', 'background-5000', 'background-10000', 'background-20000', 'foreground'];
  const sampleEvents = samples.map((phase, index) => ({
    t: index + 1, m: 'playback', l: 'info', e: 'background-playback-summary',
    f: {
      phase, elapsedMs: 100000 + index, channel: 'native', positionMs: index * 1000,
      status: 'service:running fgs:true cachePlaying:true cachePositionMs:34017',
      quality: 'focusManaged:true suppression:0 readyChangeReason:1 offloadSleeping:false',
      route: 'systemMediaRouteTypes:2', state: 'live playbackState:3 playWhenReady:true volume:1.0 audioSessionId:29',
      token: 'not-for-upload', cookie: 'private', account: 'private', mediaUrl: 'https://example.com/music',
    },
  }));
  const noise = Array.from({ length: 625 }, (_, index) => ({ t: 100 + index, m: 'ui', l: 'info', e: 'paint', f: {} }));
  const report = sanitizeFeedback({ category: 'playback', description: 'Background playback', diagnostics: { events: [...sampleEvents, ...noise] } });
  assert.equal(report.diagnostics.schema, 'tingyu-cloud-diagnostic/1');
  assert.equal(report.diagnostics.events.length, 500);
  assert.deepEqual(report.diagnostics.events.slice(0, 6).map(event => event.f.phase), samples);
  assert.equal(report.diagnostics.events[3].f.positionMs, 3000);
  assert.match(report.diagnostics.events[3].f.status, /cachePositionMs:34017/);
  assert.match(report.diagnostics.events[3].f.quality, /suppression:0/);
  assert.doesNotMatch(JSON.stringify(report), /not-for-upload|private|example.com/);
  assert.deepEqual(validateFeedback(report), report);
});
