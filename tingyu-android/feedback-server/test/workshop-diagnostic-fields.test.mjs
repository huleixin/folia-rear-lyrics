import test from 'node:test';
import assert from 'node:assert/strict';
import {sanitizeWorkshopDiagnosticFields as clean,isWorkshopDiagnosticEvent} from '../../src/services/diagnostics/workshopDiagnosticFields.mjs';
const frame='workshop-scene-shift-frame', failed='workshop-scene-shift-failed', host='workshop-front-host';
const raw={id:'ext:cloudy.huanjing',version:2,target:'front',host:'settings-preview',preview:true,scope:'manual',phase:'lyrics',width:1080,height:1920,cssWidth:540,cssHeight:960,lineCount:42,firstLyricTime:2.25,clock:3.125,sections:8,hostTransparent:false,stageTransparent:true,showText:true,cssVisible:true,documentVisible:true,hostEnabled:true,effectiveOpacity:0.8,nativeRoute:'settings',track:'private-song-hash',songId:'123',ref:'secret',lyrics:'private lyrics',coverUrl:'https://host/token',cookie:'test',account:'private',reason:'secret'};
const expected={id:'ext:cloudy.huanjing',version:2,target:'front',host:'settings-preview',scope:'manual',nativeRoute:'settings',phase:'lyrics',width:1080,height:1920,cssWidth:540,cssHeight:960,lineCount:42,sections:8,effectiveOpacity:0.8,preview:true,hostEnabled:true,documentVisible:true,cssVisible:true,showText:true,hostTransparent:false,stageTransparent:true,positionMs:3125,firstLineStartMs:2250};
test('actual frame metadata survives closed whitelist with numeric-only time aliases, no identity',()=>{
 assert.deepEqual(clean('ui',frame,raw),expected);assert.deepEqual(clean('ui',frame,expected),expected);
 const encoded=JSON.stringify(clean('ui',frame,raw));for(const forbidden of ['private','secret','https','cookie','track','lyrics" :'])assert(!encoded.includes(forbidden));
});
test('invalid field types, IDs, bounds, host, URLs, and arbitrary failure messages fail closed',()=>{
 assert.deepEqual(clean('ui',frame,{id:'ext:evil.private',version:-1,target:'https://evil',host:'other',scope:'x',nativeRoute:'http://a',phase:'anything',width:999999,height:-1,lineCount:'420',clock:Infinity,firstLyricTime:'lyric content',sections:99999,preview:1,effectiveOpacity:2,track:'abc'}),{});
 assert.deepEqual(clean('ui',failed,{id:'ext:cloudy.huanjing',version:2,phase:'render',error:'Bearer abc',track:'test'}),{id:'ext:cloudy.huanjing',version:2,phase:'render',errorType:'renderer-error'});
 assert.deepEqual(clean('ui',host,{id:'ext:folium.moonfall',version:2,status:'mounted',host:'player',preview:false,nativeRoute:'stage',positionMs:1234}),{id:'ext:folium.moonfall',version:2,status:'mounted',host:'player',preview:false,nativeRoute:'stage',positionMs:1234});
 assert(!isWorkshopDiagnosticEvent('audio',frame));assert.deepEqual(clean('audio',frame,raw),{});
});

test('retains actual paper/transparent frame phase and ready host receipt with no free-form values',()=>{
 for(const background of ['paper','transparent']) for(const phase of ['no-lyrics','prelude','lyrics']){
  const value=`${background}-${phase}`;assert.deepEqual(clean('ui',frame,{id:'ext:cloudy.huanjing',host:'player',phase:value,covered:false}),{id:'ext:cloudy.huanjing',host:'player',phase:value,covered:false});
 }
 assert.deepEqual(clean('ui',host,{id:'ext:cloudy.huanjing',host:'player',status:'ready',preview:false,covered:false,nativeRoute:'stage'}),{id:'ext:cloudy.huanjing',host:'player',status:'ready',preview:false,covered:false,nativeRoute:'stage'});
 assert.deepEqual(clean('ui',frame,{phase:'paper-private-song',covered:'true'}),{});assert.deepEqual(clean('ui',host,{status:'ready-private-song'}),{});
});

test('second-batch fixed IDs survive only admitted host diagnostic fields',()=>{
  const ids=['ext:tingyu.hz52','ext:tingyu.iron-time','ext:tingyu.word-tide','ext:tingyu.vinyl'];
  for(const id of ids){
    assert.deepEqual(clean('ui',host,{id,status:'ready',target:'front',songKey:'private',lyrics:'private'}),{id,target:'front',status:'ready'});
    assert.equal(clean('ui',frame,{id}).id,undefined);
  }
  assert.deepEqual(clean('ui',host,{id:'ext:tingyu.unknown',status:'ready',lyrics:'private'}),{status:'ready'});
});
