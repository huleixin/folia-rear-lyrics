import {describe,expect,it} from 'vitest';
import {drawVinylFidelity,fidelityLayout,advanceVinylArm,vinylArmAngle,vinylFidelityNeedsFrame} from '../../../src/components/visualizer/workshop/secondBatch/VinylFidelity';
import {makeStageContext,projectLyrics,sampleStageFrame,NO_AUDIO} from '../../../src/components/visualizer/workshop/stageContext';
import type {StageSize} from '../../../src/components/visualizer/workshop/stageRuntime';
const front:StageSize={width:780,height:420,orientation:'landscape',safeArea:{left:0,top:0,width:780,height:420}};
const rear:StageSize={width:765,height:462,orientation:'landscape',safeArea:{left:250,top:80,width:503,height:297}};
const ctx=makeStageContext({target:'front',instance:'fixture',title:'Local test record',artist:'Fixture artist',duration:60,lyrics:projectLyrics(Array.from({length:7},(_,i)=>({fullText:'Fixture line '+i,startTime:i*3,endTime:i*3+3,words:[],translation:'Translation '+i}))),fontFamily:'sans-serif',transparent:false,showText:true,showTranslation:true,staticMode:false,quality:'normal',theme:{primary:'#f5f4ef',accent:'#c69b69',background:'#171821'}});
function recorder(){const events:{name:string;args:unknown[]}[]=[];const vals:Record<string,unknown>={};const gradient={addColorStop:()=>{}};const c=new Proxy({} as CanvasRenderingContext2D,{get(_o,k){if(typeof k!=='string')return undefined;if(k in vals)return vals[k];if(k==='measureText')return (s:string)=>({width:Array.from(s).length*6});return (...args:unknown[])=>{events.push({name:k,args});if(k.startsWith('create')&&k.endsWith('Gradient'))return gradient;}},set(_o,k,v){vals[String(k)]=v;return true;}});return {c,events};}
describe('Vinyl fidelity renderer (original MIT visual composition)',()=>{
 it('matches actual original 42% width cap, 62% height, 15% pad and default right side',()=>{
   const l=fidelityLayout(front,'right',.62,true)!;
   expect(l.d).toBe(260);expect(l.x).toBe(533);expect(l.y).toBe(210);expect(l.text.left).toBe(117);
   expect(fidelityLayout(front,'left',.62,true)?.x).toBe(247);
   expect(fidelityLayout(front,'right',.62,false)?.x).toBe(390);
 });
 it('contains foreground in rear camera-safe area while painting full background',()=>{
   const l=fidelityLayout(rear,'right',.62,true)!;expect(l.x+l.d/2).toBeLessThan(rear.safeArea.left+rear.safeArea.width);expect(l.text.left).toBeGreaterThan(rear.safeArea.left);
   const {c,events}=recorder();drawVinylFidelity(c,ctx,sampleStageFrame(ctx,7.2,false,NO_AUDIO),rear,{},null);
   expect(events[0]?.name).toBe('save');expect(events.find(x=>x.name==='fillRect')?.args).toEqual([0,0,765,462]);expect(events.find(x=>x.name==='rect')?.args).toEqual([250,80,503,297]);
 });
 it('displays original metadata and up-to-two prior/four upcoming lyrics',()=>{
   const {c,events}=recorder();drawVinylFidelity(c,ctx,sampleStageFrame(ctx,7.2,false,NO_AUDIO),front,{},null);
   const text=events.filter(x=>x.name==='fillText').map(x=>x.args[0]);expect(text).toContain('Local test record');expect(text).toContain('Fixture line 0');expect(text).toContain('Fixture line 6');
   const b=recorder();drawVinylFidelity(b.c,ctx,sampleStageFrame(ctx,7.2,false,NO_AUDIO),front,{showNext:false},null);expect(b.events.filter(x=>x.name==='fillText').map(x=>x.args[0])).not.toContain('Fixture line 6');
 });
 it('preserves default 20-second period, freezes current pose and lifts original arm on pause',()=>{
   const paint=(time:number,paused:boolean)=>{const r=recorder();drawVinylFidelity(r.c,ctx,sampleStageFrame(ctx,time,paused,NO_AUDIO),front,{},null);return r.events.filter(x=>x.name==='rotate').map(x=>x.args[0]);};
   const a=paint(5,false),b=paint(5,true);expect(a[0]).toBeCloseTo(Math.PI/2);expect(a[0]).toBe(b[0]);expect(a[1]).toBe(0);expect(b[1]).toBeCloseTo(-50*Math.PI/180);
 });
 it('animates original 900ms lift and smoothly reverses without stale state across songs',()=>{
   const playing=advanceVinylArm(undefined,'one',false,0);
   const lifting=advanceVinylArm(playing,'one',true,100);
   expect(vinylArmAngle(lifting,100)).toBeCloseTo(0,3);
   expect(vinylArmAngle(lifting,350)).toBeLessThan(-20);
   expect(vinylArmAngle(lifting,1000)).toBe(-50);
   const reversing=advanceVinylArm(lifting,'one',false,350);
   expect(vinylArmAngle(reversing,350)).toBeCloseTo(vinylArmAngle(lifting,350),3);
   expect(vinylArmAngle(reversing,1250)).toBe(0);
   expect(vinylArmAngle(advanceVinylArm(reversing,'two',true,400),400)).toBe(-50);
   const {c}=recorder();drawVinylFidelity(c,ctx,sampleStageFrame(ctx,7.2,false,NO_AUDIO),front,{},null);expect(vinylFidelityNeedsFrame(c)).toBe(false);
   drawVinylFidelity(c,ctx,sampleStageFrame(ctx,7.2,true,NO_AUDIO),front,{},null);expect(vinylFidelityNeedsFrame(c)).toBe(true);
 });
 it('honors transparent background, disabled tonearm and sheen',()=>{
   const {c,events}=recorder();drawVinylFidelity(c,ctx,sampleStageFrame(ctx,7.2,false,NO_AUDIO),front,{transparentBackground:true,halo:'off',sheen:false,showArm:false},null);
   expect(events.slice(0,events.findIndex(x=>x.name==='clip')).some(x=>x.name==='fillRect')).toBe(false);expect(events.some(x=>x.name==='quadraticCurveTo')).toBe(false);expect(events.some(x=>x.name==='createConicGradient')).toBe(false);
 });
});
