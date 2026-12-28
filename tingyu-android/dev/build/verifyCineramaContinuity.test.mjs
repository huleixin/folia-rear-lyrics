import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compileCineramaProgram,findCineramaPlanAtTime} from '../../src/components/visualizer/workshop/thirdBatch/upstream/cinerama/cineramaProgram.mjs';
import {resolveCineramaPresentation,resolveCineramaHeroChunkFrame} from '../../src/components/visualizer/workshop/thirdBatch/upstream/cinerama/cineramaAnimation.mjs';
import {isCineramaTransitionAdjacent,resolveCineramaHandoff} from '../../src/components/visualizer/workshop/thirdBatch/upstream/cinerama/cineramaTransition.mjs';

const line=(fullText,startTime,endTime)=>({fullText,startTime,endTime,words:[{text:fullText,startTime,endTime}]});
const program=compileCineramaProgram([line('ALPHA TEST',1,3),line('',4,5),line('BETA TEST',7,8)],'silent-continuity-test');
test('empty timed markers do not displace the last readable lyric or break program indices',()=>{
 assert.equal(program.plans.length,2);
 const [first,next]=program.plans;
 assert.equal(next.prevPlan,first);
 assert.equal(next.index,1);
 assert.equal(findCineramaPlanAtTime(program,0.99),null);
 assert.equal(findCineramaPlanAtTime(program,5.8),first);
 assert.equal(findCineramaPlanAtTime(program,7),next);
 assert.equal(isCineramaTransitionAdjacent(first,next),false);
});
test('long gap keeps a full line envelope, with same deterministic sample on seek or pause',()=>{
 const first=program.plans[0];
 const next=Boolean(program.plans[1]);
 for(const time of [first.window.endTime-.01,first.window.endTime,5,6.99]){
  const frame=resolveCineramaPresentation(first.window,time,next);
  assert.equal(frame.phase,'hold');
  assert.equal(frame.progress,1);
  assert.equal(frame.time,Math.min(time,first.window.endTime));
 }
 assert.deepEqual(resolveCineramaPresentation(first.window,5,next),resolveCineramaPresentation(first.window,6,next));
});
test('a true lyricless intro and final outro are still allowed to show the background',()=>{
 assert.equal(findCineramaPlanAtTime(compileCineramaProgram([], 'silent-no-lyrics'),2),null);
 const window=program.plans[1].window;
 assert.equal(resolveCineramaPresentation(window,window.startTime-.01,false).phase,'pre');
 const terminal=resolveCineramaPresentation(window,window.endTime+3,false);
 assert.equal(terminal.phase,'exit');
 assert.equal(terminal.progress,1);
});
test('hero last chunk stays readable at and after its end only when a next line exists',()=>{
 const chunk={startTime:1,endTime:2};
 const opts={last:true,retainTail:true,enter:.18,exit:.12};
 for(const time of [2,3,6.999]){
  const frame=resolveCineramaHeroChunkFrame(chunk,time,opts);
  assert.equal(frame.opacity,1);
  assert.equal(frame.sample,2);
 }
 assert.equal(resolveCineramaHeroChunkFrame(chunk,3,{...opts,retainTail:false}).opacity,0);
});
test('hero chunk crossfade retains an actual visible chunk at every internal boundary',()=>{
 const opts={last:false,retainTail:false,enter:.18,exit:.12};
 const first={startTime:1,endTime:2},next={startTime:2,endTime:3};
 for(let i=0;i<=35;i++){
  const time=2+i*.005;
  const previous=resolveCineramaHeroChunkFrame(first,time,opts);
  const incoming=resolveCineramaHeroChunkFrame(next,time,opts);
  assert.ok(Math.max(previous.opacity,incoming.opacity)>.02,'blank at '+time);
 }
});
test('short hero chunk has a visible pose even with very tight word timings',()=>{
 const chunk={startTime:2,endTime:2.004};
 const opts={last:true,retainTail:true,enter:.18,exit:.12};
 const frame=resolveCineramaHeroChunkFrame(chunk,2.002,opts);
 assert.ok(frame.opacity>.99);
 assert.equal(resolveCineramaHeroChunkFrame(chunk,2.01,opts).opacity,1);
});
test('outgoing dissolve cannot complete on opacity-zero candidate; resumes on actual content',()=>{
 assert.deepEqual(resolveCineramaHandoff(.4,.28,0),{complete:false,progress:.5});
 assert.deepEqual(resolveCineramaHandoff(.4,.28,.17),{complete:false,progress:.5});
 assert.deepEqual(resolveCineramaHandoff(.4,.28,.8),{complete:true,progress:1});
 assert.deepEqual(resolveCineramaHandoff(.07,.28,.9),{complete:false,progress:.25});
});
