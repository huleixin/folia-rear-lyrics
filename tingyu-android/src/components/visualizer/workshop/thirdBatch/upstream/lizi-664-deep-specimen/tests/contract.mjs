// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {layoutFor} from '../archiveLyrics.mjs';
import {lineAtTime,scanPosition} from '../client.mjs';
import {analyzePixels,proceduralSample} from '../archiveSample.mjs';
test('four actual layouts repeat with alternating vertical side',()=>{
 assert.deepEqual(Array.from({length:8},(_,i)=>{let x=layoutFor(i);return x.kind+(x.kind==='vertical'?'-'+x.side:'')}),
 ['strip','vertical-right','center','lower','strip','vertical-left','center','lower']);
});
test('seek ignores a stale index, gaps hold the last started line',()=>{
 const a=[{startTime:1,endTime:3},{startTime:6,endTime:8}];
 assert.equal(lineAtTime(a,0,1),-1);
 assert.equal(lineAtTime(a,2,1),0);
 assert.equal(lineAtTime(a,5,-1),0);
 assert.equal(lineAtTime(a,7,0),1);
});
test('transparent/no pixels are not successful album analysis',()=>{
 assert.equal(analyzePixels(new Uint8Array(16),2),null);
 assert.equal(analyzePixels(new Uint8Array(0),8),null);
});
test('genuine source white-black boundary produces local edge density',()=>{
 const n=8,b=new Uint8Array(n*n*4);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const i=(y*n+x)*4,v=x<4?5:245;b[i]=b[i+1]=b[i+2]=v;b[i+3]=255;
 }
 const a=analyzePixels(b,n);assert.ok(a);
 assert.ok(a.edges[3*n+3]>.9);assert.equal(a.edges[3*n+1],0);
 assert.ok(a.luminance[3*n+5]>.9&&a.luminance[3*n+1]<.1);
});
test('explicit program sample is deterministic for seed, not falsely a cover',()=>{
 const a=proceduralSample('synthetic'),b=proceduralSample('synthetic'),c=proceduralSample('different');
 assert.deepEqual(a.luminance,b.luminance);
 assert.notDeepEqual(a.luminance,c.luminance);
});

 test('downward scan cycles in 3.2 seconds and preview is stable',()=>{
 assert.ok(scanPosition(.5)>scanPosition(0));assert.ok(Math.abs(scanPosition(3.2)-scanPosition(0))<1e-8);assert.equal(scanPosition(0,true),scanPosition(40,true));
});
