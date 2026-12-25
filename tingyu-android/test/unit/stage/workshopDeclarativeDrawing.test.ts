import {describe,it,expect} from 'vitest';
import {drawDeclarativeScene} from '../../../src/components/visualizer/workshop/drawDeclarativeScene';
import {parseDeclarativeScene} from '../../../shared/workshopDeclarativeScene.mjs';
import {type GeometryRuntimeDescriptor,type StageContext,type StageFrame} from '../../../src/components/visualizer/workshop/stageContext';
// workshopDeclarativeDrawing.test.ts - purely synthetic clock and energy values.
const stage=parseDeclarativeScene({renderer:'lyrics-scene-v1',color:'#FFFFFF',accentColor:'#AABBCC',backgroundColor:'#111122',shape:'circle',gradient:{color:'#334455',direction:'radial'},layers:[{kind:'rings',color:'#AACCFF',opacity:1,count:8,x:.5,y:.4,size:.4,spread:.8,motion:'pulse',speed:1,reactivity:1}]})!;
const settings:GeometryRuntimeDescriptor['settings']={audioReactive:true,scale:1,showLyrics:true,shape:'circle'};
function paint(time:number,bass:number,quality:'normal'|'low'='normal',paused=false,staticMode=false){
 const arcs:number[][]=[],rects:number[][]=[];
 const ctx={save(){},restore(){},createRadialGradient(){return {addColorStop(){}};},fillRect(...v:number[]){rects.push(v);},beginPath(){},arc(...v:number[]){arcs.push(v);},stroke(){}} as unknown as CanvasRenderingContext2D;
 const context={appearance:{transparent:false,quality,staticMode}} as StageContext;
 const frame={lyricTime:time,paused,audio:{available:true,bands:{bass}}} as StageFrame;
 drawDeclarativeScene(ctx,context,frame,{width:526,height:462,safeArea:{left:160,top:50,width:340,height:350},orientation:'landscape'},stage,settings);
 return {rects,arcs};
}
describe('scene rendering budget and clock',()=>{
 it('fills whole rear canvas and bounds low tier draw calls',()=>{
  expect(paint(0,0).rects).toEqual([[0,0,526,462]]);
  expect(paint(0,0).arcs).toHaveLength(8);expect(paint(0,0,'low').arcs).toHaveLength(4);
 });
 it('uses deterministic host time and bounded audio energy, not background timers',()=>{
  const a=paint(1,0), b=paint(2,0),c=paint(1,1);
  expect(a.arcs).not.toEqual(b.arcs);expect(c.arcs[0][2]).toBeGreaterThan(a.arcs[0][2]);
  expect(paint(1,3)).toEqual(c);expect(paint(1,1,'normal',true)).toEqual(a);
  expect(paint(1,1,'normal',false,true)).toEqual(paint(10,0,'normal',false,true));
  expect(paint(1,0)).toEqual(a);
 });
});
