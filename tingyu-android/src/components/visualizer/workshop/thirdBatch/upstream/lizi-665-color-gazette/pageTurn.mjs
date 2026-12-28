// SPDX-License-Identifier: AGPL-3.0-or-later
import {clamp,ease} from '../lizi-663-spring-verse/runtime.mjs';
import {editionSize} from './broadsheet.mjs';
// A page turn is a pure function of media time. The transition is scheduled
// around an edition boundary, not around a render frame or wall-clock timer.
export function pageTurn(lines,idx,time,still){
 if(still||idx<0)return null;
 const start=Math.floor(idx/editionSize)*editionSize;
 const boundary=idx%editionSize===0&&start>0?start:((idx+1)%editionSize===0?idx+1:-1);
 if(boundary<=0||!lines[boundary])return null;
 const point=Number(lines[boundary].startTime);
 if(!Number.isFinite(point))return null;
 const previousEnd=Number(lines[boundary-1]?.endTime),begin=Math.max(point-.74,Math.min(Number.isFinite(previousEnd)?previousEnd:point-.12,point-.05)),end=begin+.68,pullStart=begin-.64;
 if(time<pullStart||time>end&&idx>=boundary||idx<boundary-1||idx>boundary)return null;
 return {boundary,begin,end,pullStart,pull:ease((time-pullStart)/(begin-pullStart)),phase:clamp((time-begin)/(end-begin)),active:time>=begin&&time<=end};
}
// A ruled sheet bent along its horizontal material coordinate. For each
// vertex integrate the unit tangent along the page width. This preserves the
// leaf's material arc length (the page bends, rather than shrinking).
export function curledLeaf(phase,pageWorldWidth,columns=32,rows=20){
 const t=ease(phase),wave=Math.sin(Math.PI*t),points=[];
 for(let j=0;j<=rows;j++){
  const v=j/rows;
  // Bottom outer corner leads, then the curl migrates toward the top and spine.
  const twist=(v-.5)*1.16;
  let x=0,z=0;
  for(let i=0;i<=columns;i++){
   const u=i/columns,theta=Math.PI*t+wave*((u-.42)*1.36+twist);
   if(i){const mid=(i-.5)/columns,ang=Math.PI*t+wave*((mid-.42)*1.36+twist);x+=Math.cos(ang)*.5/columns;z+=Math.sin(ang)*.5/columns*pageWorldWidth;}
   const lighting=.80+.16*Math.abs(Math.cos(theta))+.04*Math.sin(Math.PI*v)*wave;
   const paperU=clamp(x+.5),baseCurve=.045*Math.sin(paperU*Math.PI)+.018*Math.sin(v*Math.PI)-.038*Math.exp(-(((paperU-.91)*17)**2))+.035*Math.pow(paperU,10);const lift=baseCurve+.024*Math.sin(Math.PI*u)*wave+.007;
   points.push(x,.5-v,z+lift,.5+.5*u,v,clamp(lighting,.64,1));
  }
 }
 return new Float32Array(points);
}
