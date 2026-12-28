// SPDX-License-Identifier: AGPL-3.0-only
// Small pure helpers for independently written Sandglint stage; no market runtime.
export const clamp=(v,lo,hi)=>Number.isFinite(v)?Math.min(hi,Math.max(lo,v)):lo;
export const lerp=(a,b,t)=>a+(b-a)*clamp(t,0,1);
export const hashText=value=>{
  let h=0x811c9dc5;
  for(const c of String(value??'')){h^=c.codePointAt(0);h=Math.imul(h,0x01000193);}
  return (h>>>0)/4294967296;
};
export const hexRgb=value=>{
  let hex=String(value??'').trim();
  if(/^#[0-9a-f]{3}$/i.test(hex))hex='#'+[...hex.slice(1)].map(c=>c+c).join('');
  if(!/^#[0-9a-f]{6}$/i.test(hex))return null;
  return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
};
export const rgba=(rgb,a)=>'rgba('+rgb.map(v=>Math.round(clamp(v,0,1)*255)).join(',')+','+clamp(a,0,1)+')';
// Tonal palettes express the mica material, not externally sourced game or shader assets.
const COLORS=[
  ['#b9743b','#36bb8a','#3859de','#854edb'],
  ['#c88731','#ebc56c','#c25032','#f3dfa3'],
  ['#4aafdf','#7de4d9','#516ae6','#b1a9ec'],
  ['#ed7a9d','#d98a64','#a84cda','#faa7ba'],
  ['#62bd90','#318f9f','#8bcf8c','#88cfcd'],
  ['#b0b9c6','#a0b2c7','#d3d7db','#c7bdde']
];
export const fixedPalette=index=>(COLORS[Number(index)]??COLORS[0]).map(hexRgb);
const tone=(x,shift)=>x.map((v,i)=>clamp(v*shift[i]+0.06,0,1));
export const relatedColors=rgb=>[tone(rgb,[1.35,.83,.60]),tone([rgb[2],rgb[0],rgb[1]],[.76,1.20,.89]),tone([rgb[1],rgb[2],rgb[0]],[.64,.86,1.24]),tone(rgb,[.95,.54,1.31])];
export function colorSample(image,document){
  try{
    const sample=document.createElement('canvas');sample.width=36;sample.height=36;
    const g=sample.getContext('2d',{willReadFrequently:true});if(!g)return null;
    g.drawImage(image,0,0,36,36);const bytes=g.getImageData(0,0,36,36).data,bins=new Map();
    for(let i=0;i<bytes.length;i+=4){
      if(bytes[i+3]<160)continue;
      const r=bytes[i]/255,b=bytes[i+2]/255,gr=bytes[i+1]/255;
      const bright=0.2126*r+0.7152*gr+0.0722*b,sat=Math.max(r,gr,b)-Math.min(r,gr,b);
      if(bright<.07||bright>.93||sat<.07)continue;
      const k=(Math.floor(r*7)<<6)|(Math.floor(gr*7)<<3)|Math.floor(b*7),o=bins.get(k)??[0,0,0,0];
      o[0]+=r;o[1]+=gr;o[2]+=b;o[3]++;bins.set(k,o);
    }
    const ranked=[...bins.values()].sort((a,b)=>b[3]-a[3]),chosen=[];
    for(const v of ranked){
      const rgb=v.slice(0,3).map(c=>c/v[3]);
      if(chosen.every(c=>c.reduce((n,x,i)=>n+Math.abs(x-rgb[i]),0)>.29))chosen.push(tone(rgb,[1.22,1.22,1.22]));
      if(chosen.length===4)break;
    }
    if(!chosen.length)return null;
    const fallback=relatedColors(chosen[0]);
    while(chosen.length<4)chosen.push(fallback[chosen.length]);
    return chosen;
  }catch{return null;}
}
export function viewCamera(settings,time,line,index,brush,beat,compact,staticMode){
  const s=settings,rad=Math.PI/180,follow=s.cameraMode==='1'&&!staticMode;
  const active=!!line&&time>=line.startTime&&time<=line.endTime;
  const age=active?Math.max(0,time-line.startTime):0;
  const fraction=active?clamp(age/Math.max(.05,line.endTime-line.startTime),0,1):0;
  const settle=active?Math.exp(-age*4.2):0;
  const swing=follow?Math.sin(time*0.28+index*0.4)*s.camSwing*rad:0;
  const roll=follow?Math.sin(time*0.7+index*.7)*s.camRoll*rad:0;
  const nod=follow?Math.cos(time*.44)*s.camNod*rad:0;
  const kick=follow?s.camKick/100*settle*(0.07+0.045*beat):0;
  const zoom=clamp(s.zoom/100*(1+(follow?(active?s.camSwell/100*Math.sin(Math.PI*fraction):-s.camRelax/100)+kick:0)),0.5,2.7);
  const aim=follow?s.camFollow/100*(compact?0.05:0.18):0;
  const pan=[s.panX/300*0.62+(brush[0]-.5)*aim,s.panY/300*.62+(brush[1]-.5)*aim];
  const pitch=clamp(Math.sin(s.tilt*rad+nod),.44,1);
  return {angle:s.yaw*rad+swing+roll+kick*Math.sin(index*2.8),zoom,pitch,pan,roll};
}
export function latestLine(lines,time,hint,staticMode){
  if(staticMode&&lines[hint])return hint;
  if(lines[hint]&&time>=lines[hint].startTime&&time<=lines[hint].endTime)return hint;
  // Preserve the most recent lyric at ordinary instrumental gaps, including long pauses.
  let lo=0,hi=lines.length-1,found=-1;
  while(lo<=hi){let middle=(lo+hi)>>1;if(lines[middle].startTime<=time){found=middle;lo=middle+1;}else hi=middle-1;}
  return found;
}
