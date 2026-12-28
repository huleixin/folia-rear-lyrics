// SPDX-License-Identifier: AGPL-3.0-or-later
// Original kinetic type based on independently implemented analytic damped motion.
import {createOriginalStage,clamp,ease,cubic,mix,ink,rgbMix,grid,radial,texture,setFont,fitFont,clip} from './runtime.mjs';
export const defaults=Object.freeze({transparentBackground:false,opacity:1,stiffness:210,damping:14.5,stagger:42,glow:.65,size:1,liquid:false,bg:true,dim:.55,shake:true});
function spring(t,k,c){
 t=Math.max(0,t);const omega=Math.sqrt(clamp(k,80,420)),z=clamp(c,6,32)/(2*omega);
 if(z>=1)return 1-Math.exp(-omega*t)*(1+omega*t);
 const wd=omega*Math.sqrt(1-z*z);
 return 1-Math.exp(-z*omega*t)*(Math.cos(wd*t)+z*omega*Math.sin(wd*t)/wd);
}
function focalGlyph(f){
 if(!f.glyphs.length)return {i:0,elapsed:0};
 let live=f.glyphs.filter(x=>x.progress>0&&x.progress<1);
 if(live.length>1){const i=Math.min(live.length-1,Math.floor(clamp(live[0].progress)*live.length)),g=live[i];return {i:g.index,elapsed:Math.max(0,f.time-g.start-(g.finish-g.start)*i/live.length)}}
 const g=live[0]||f.glyphs.filter(x=>x.progress>=1).slice(-1)[0]||f.glyphs[0];
 return {i:g.index,elapsed:Math.max(0,f.time-g.start)};
}
function background(f){
 const {g,w,h,cfg,theme,time,still,audio,transparent,noise}=f,t=still?0:time;
 const a=theme.accent,plum=rgbMix([153,128,201],a,.12),sky=rgbMix([115,190,203],a,.18),rose=rgbMix([219,139,180],a,.09),honey=rgbMix([237,193,125],a,.08);
 if(!transparent){
  const grad=g.createLinearGradient(0,h,w,0);
  grad.addColorStop(0,ink(rgbMix(plum,[83,91,151],.24)));grad.addColorStop(.49,ink(rgbMix(rose,[146,136,175],.38)));grad.addColorStop(1,ink(rgbMix(sky,[148,194,205],.32)));
  g.fillStyle=grad;g.fillRect(0,0,w,h);
  if(cfg.bg){
   radial(g,w*(.12+.06*Math.sin(t*.17)),h*(.14+.06*Math.cos(t*.17)),Math.max(w,h)*.63,ink(rose,.83));
   radial(g,w*(.83+.05*Math.sin(t*.15)),h*(.12+.08*Math.sin(t*.19)),Math.max(w,h)*.66,ink(sky,.88));
   radial(g,w*(.03+.10*Math.sin(t*.21)),h*(.93+.03*Math.cos(t*.19)),Math.max(w,h)*.68,ink(plum,.92));
   radial(g,w*(.90+.06*Math.sin(t*.14)),h*(.94+.04*Math.cos(t*.24)),Math.max(w,h)*.69,ink(honey,.87+audio*.09));
  }
  g.fillStyle='rgba(16,20,48,'+clamp(cfg.dim,0,1)*.16+')';g.fillRect(0,0,w,h);
 }
 grid(g,w,h,Math.max(33,Math.min(w,h)/11),'rgba(244,246,255,.11)',t*.4);
 texture(g,noise,w,h,.24);
 if(cfg.liquid){
  for(let layer=1;layer>=0;layer--){
   let y=h-h*(.045+layer*.032+audio*.02),amp=h*.02*(.5+audio);
   g.beginPath();g.moveTo(0,h);g.lineTo(0,y);
   for(let x=0;x<=w+5;x+=5)g.lineTo(x,y+amp*Math.sin(x/w*9+t*(.85+layer*.18)+layer*1.6)+.4*amp*Math.sin(x/w*19-t*.55));
   g.lineTo(w,h);g.closePath();g.fillStyle=ink(layer?plum:sky,.32);g.fill();
  }
 }
}
function painter(f){
 const {g,safe:r,cfg,theme,showText,glyphs,part,still,time,bass,lyricsScale,previous,next,song}=f;
 g.globalAlpha=clamp(cfg.opacity,.2,1);background(f);if(!showText||!glyphs.length)return;
 const min=Math.min(r.width,r.height),pd=Math.max(4,min*.045),wide=r.width>=r.height*1.2;
 const focus=focalGlyph(f),current=glyphs[focus.i],elapsed=still?1.5:focus.elapsed;
 const response=still?1:spring(elapsed,clamp(cfg.stiffness,80,420),clamp(cfg.damping,6,32));
 const overshoot=still?0:Math.max(-.23,Math.min(.23,response-1)),motion=still?0:(1-response);
 const beat=cfg.shake&&!still?bass*min*.014:0,margin=r.left+pd;
 clip(g,r,()=>{
  // A dominant current character, with smaller time-adjacent text suspended nearby.
  // This is a kinetic layout built from the real media clock, not a uniform lyric line.
  const desired=Math.min(r.width*(wide?.31:.55),r.height*(wide?.47:.36))*clamp(cfg.size,.75,1.3)*lyricsScale;
  const hero=Math.min(desired,r.width*(wide?.40:.63),r.height*.54),side=Math.max(8,hero*.29);
  const before=glyphs.slice(Math.max(0,focus.i-(wide?3:2)),focus.i),after=glyphs.slice(focus.i+1,focus.i+1+(wide?4:2));
  let cx=r.left+r.width*(wide?.47:.46),cy=r.top+r.height*(wide?.52:.46);
  if(!wide&&focus.i===glyphs.length-1)cx=r.left+r.width*.50;
  const centerX=cx+Math.sin((focus.i+1)*1.4)*r.width*.045,centerY=cy-motion*hero*.12-beat;
  let heroSize=fitFont(g,current.char,r.width*(wide?.34:.55),hero,Math.max(theme.weight,820),theme.font);
  g.save();g.translate(centerX,centerY);g.scale(1+overshoot*.34,1+overshoot*.6);g.textAlign='center';g.textBaseline='middle';
  g.font=Math.max(theme.weight,820)+' '+heroSize+'px '+theme.font;
  g.shadowColor='rgba(34,22,59,.43)';g.shadowBlur=Math.max(1,heroSize*clamp(cfg.glow,.2,1)*.19);
  g.lineWidth=Math.max(.8,heroSize*.018);g.strokeStyle='rgba(65,48,81,.34)';g.strokeText(current.char,0,0);
  g.fillStyle=ink(current.keyword||[255,255,251],.98);g.fillText(current.char,0,0);g.restore();
  const delay=clamp(cfg.stagger,12,95)/1000;
  function satellites(items,beforeSide){
   if(!items.length)return;
   const text=items.map(x=>x.char).join(''),maxW=wide?r.width*.23:r.width*.29;
   let fs=fitFont(g,text,maxW,side,Math.max(550,theme.weight-70),theme.font);
   const stepW=g.measureText(text).width/Math.max(1,items.length);
   const base=beforeSide?Math.max(margin+stepW*.5,centerX-heroSize*.55-maxW*.35):Math.min(r.left+r.width-pd-maxW,centerX+heroSize*.55);
   const y=beforeSide?centerY-heroSize*.48:centerY+heroSize*.17;
   g.textBaseline='middle';g.textAlign=beforeSide?'right':'left';
   // Separate glyph anchors rise/fall with their own delayed damped response; even in
   // narrow layouts they stay inside the safe reading rectangle.
   let x=beforeSide?Math.min(centerX-heroSize*.53,r.left+r.width-padSafe()):base;
   if(beforeSide){items=items.slice().reverse()}
   for(let j=0;j<items.length;j++){
    const ch=items[j],k=still?1:spring(Math.max(0,elapsed-j*delay),clamp(cfg.stiffness,80,420),clamp(cfg.damping,6,32));
    const alpha=beforeSide?(.28+.17*(1-j/items.length)):(.72-.12*(j/items.length));
    const dy=still?0:(1-k)*fs*(beforeSide?-.6:.6),xx=clamp(x,r.left+pd+fs*.50,r.left+r.width-pd-fs*.50);
    g.save();g.translate(xx,clamp(y+dy+(j%2?fs*.13:0),r.top+pd+fs*.48,r.top+r.height-pd-fs*.48));setFont(g,fs*(1-j*.045),Math.max(570,theme.weight-50),theme.font);g.fillStyle=ink(ch.keyword||[255,255,251],alpha);g.shadowColor='rgba(40,21,56,.44)';g.shadowBlur=2;g.fillText(ch.char,0,0);g.restore();
    x+=(beforeSide?-1:1)*stepW;
   }
  }
  function padSafe(){return pd+heroSize*.04}
  // Narrow hero layout naturally places the retired words upstream and following words downstream.
  satellites(before,true);satellites(after,false);
  const topY=r.top+r.height*.18,bottomY=r.top+r.height*.80;
  g.textAlign='left';g.textBaseline='middle';
  const context=previous||String(song.title||'');if(context){fitFont(g,context,r.width*.54,min*.032,530,theme.font);g.shadowBlur=1;g.shadowColor='rgba(48,25,66,.40)';g.fillStyle=ink([255,252,250],.45);g.fillText(context,r.left+pd,topY);}
  // Compact line trace records the entire current phrase, with the actual active unit marked.
  const full=glyphs.map(ch=>ch.char).join(''),font=fitFont(g,full,r.width*.78,min*.041,560,theme.font);
  g.textAlign='left';const fullW=g.measureText(full).width;let pen=r.left+(r.width-fullW)/2;
  for(const ch of glyphs){setFont(g,font,ch.index===focus.i?710:560,theme.font);const w=g.measureText(ch.char).width;g.shadowBlur=1;g.fillStyle=ink(ch.index===focus.i?ch.keyword||[255,255,255]:[255,251,249],ch.index===focus.i?.94:.42);g.fillText(ch.char,pen,bottomY);pen+=w;}
  if(part){g.textAlign='center';fitFont(g,part,r.width*.82,min*.035*(f.d.subtitleFontScale??1),500,theme.font);g.fillStyle=ink([255,253,252],.78);g.fillText(part,r.left+r.width*.5,r.top+r.height*.90);}
 });
}
export default function activate(host){createOriginalStage(host,'lizi-663-spring-verse',defaults,painter)}
