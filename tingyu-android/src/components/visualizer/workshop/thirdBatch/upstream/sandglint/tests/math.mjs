// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {timedGlyphs} from '../lyrics.mjs';
import {latestLine,viewCamera,fixedPalette,relatedColors} from '../stageMath.mjs';
import {schema,defaults,labels,options} from '../stageMeta.mjs';
// Pure contract tests; no DOM, external source files, or real songs.
test('all declared keys have bounded defaults and real labels/options',()=>{
 const ids=new Set();
 assert.equal(schema.renderer,'sandglint-webgl2-v1');
 for(const field of schema.settings){
  assert.ok(!ids.has(field.id));ids.add(field.id);assert.ok(labels[field.id]);assert.equal(defaults[field.id],field.default);
  if(field.type==='number')assert.ok(field.min<=field.default&&field.default<=field.max&&field.step>0);
  if(field.type==='enum'){assert.ok(field.values.includes(field.default));assert.ok(field.values.every(v=>options[field.id][v]));}
 }
 assert.equal(ids.size,54);
});
test('unicode timed glyph spans, whitespace and keyword color use host timing',()=>{
 const line={fullText:'星 河😀',startTime:1,endTime:4,words:[
  {text:'星',startTime:1,endTime:2},{text:'河😀',startTime:2.1,endTime:4}
 ]};
 const glyphs=timedGlyphs(line,[{word:'星',color:'#d7b96c'}]);
 assert.deepEqual(glyphs.map(g=>g.text),['星',' ','河','😀']);
 assert.equal(glyphs[0].from,1);assert.equal(glyphs[0].to,2);assert.ok(glyphs[0].tint);
 assert.equal(glyphs[2].from,2.1);assert.equal(glyphs[3].to,4);
 assert.ok(glyphs.every(g=>g.from>=line.startTime&&g.to>=g.from));
});
test('line-only timing does not create arbitrary whole song offsets',()=>{
 const glyphs=timedGlyphs({fullText:'原创新行',startTime:5,endTime:8,words:[]});
 assert.ok(glyphs.every(g=>g.from===5&&g.to===8));
});
test('instrumental gap holds previous line; seek and prelude respect bounds',()=>{
 const lines=[{startTime:1,endTime:3},{startTime:6,endTime:8}];
 assert.equal(latestLine(lines,0,-1,false),-1);
 assert.equal(latestLine(lines,4,-1,false),0);
 assert.equal(latestLine(lines,7,1,false),1);
 assert.equal(latestLine(lines,2,1,false),0);
 assert.equal(latestLine([],2,-1,false),-1);
});
test('finite camera remains bounded for extreme controls and static does not follow',()=>{
 const line={startTime:1,endTime:5};
 for(const s of [defaults,{...defaults,zoom:260,tilt:27,yaw:180,camKick:120,panX:300,panY:-300}]){
  const frame=viewCamera(s,2,line,1,[1,0],1,true,false);assert.ok(frame.zoom>=.5&&frame.zoom<=2.7);
  assert.ok(frame.pitch>=.44&&frame.pitch<=1);assert.ok(frame.pan.every(Number.isFinite));
  const a=viewCamera(s,0,line,1,[.5,.5],0,true,true),b=viewCamera(s,60,line,1,[.5,.5],1,true,true);
  assert.deepEqual(a,b);
 }
});
test('palettes provide finite four-channel optical colors',()=>{
 for(let n=0;n<6;n++){
  const p=fixedPalette(String(n));assert.equal(p.length,4);
  assert.ok(p.flat().every(v=>v>=0&&v<=1));
 }
 assert.ok(relatedColors([.2,.7,.4]).flat().every(v=>v>=0&&v<=1));
});
