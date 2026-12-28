// SPDX-License-Identifier: AGPL-3.0-or-later
// Original spectral archive: restrained holographic grid, floating diagnostic cross-sections,
// real lyric time and slim vertical reading strip. No upstream LIZI rendering code.
import {createOriginalStage,clamp,ease,cubic,mix,hash,rng,ink,rgbMix,grid,radial,texture,setFont,fitFont,clip,drawCover,rect} from '../lizi-663-spring-verse/runtime.mjs';
export const defaults=Object.freeze({transparentBackground:false,opacity:1,quality:'high',slices:5,mode:'auto',subject:'cover',frames:.7,dust:.55,tint:'light',camera:true,shake:true});
function frameCorners(g,x,y,w,h,c,alpha=.65){
 const l=Math.min(w,h)*.18;g.lineWidth=1;g.strokeStyle=ink(c,alpha);
 for(const sx of [-1,1])for(const sy of [-1,1]){const a=x+(sx===1?w:0),b=y+(sy===1?h:0);g.beginPath();g.moveTo(a-sx*l,b);g.lineTo(a,b);g.lineTo(a,b-sy*l);g.stroke()}
}
function background(f,p){
 const {g,w,h,cfg,theme,time,still,transparent,noise,audio}=f,t=still?0:time;
 const violet=rgbMix([92,74,156],p,.13),red=rgbMix([185,70,139],p,.10),azure=rgbMix([21,124,160],p,.27),gold=rgbMix([177,123,72],p,.08);
 if(!transparent){
  const bg=g.createLinearGradient(0,h,w,0);bg.addColorStop(0,ink(rgbMix([28,35,79],violet,.55)));bg.addColorStop(.5,ink(rgbMix([31,44,69],red,.25)));bg.addColorStop(1,ink(rgbMix([18,62,83],azure,.62)));g.fillStyle=bg;g.fillRect(0,0,w,h);
  radial(g,w*(.08+.07*Math.sin(t*.12)),h*.12,Math.max(w,h)*.62,ink(red,.55));
  radial(g,w*.94,h*(.16+.08*Math.sin(t*.19)),Math.max(w,h)*.69,ink(azure,.72));
  radial(g,w*.05,h*.95,Math.max(w,h)*.61,ink(violet,.68));
  radial(g,w*.88,h*.98,Math.max(w,h)*.62,ink(gold,.57+audio*.06));
 }
 grid(g,w,h,Math.max(32,Math.min(w,h)/10),ink([218,234,253],.115));
 texture(g,noise,w,h,.22);
 const rand=rng('specimens:'+f.song.id),q=cfg.quality==='low'?.45:cfg.quality==='mid'?.72:1,count=Math.round(85*q*clamp(cfg.dust,0,1));
 for(let i=0;i<count;i++){const x=((rand()+t*.002*(rand()-.5)+10)%1)*w,y=((rand()-t*.004*(.2+rand())+10)%1)*h;
  g.fillStyle=ink([217,242,255],.10+rand()*.24);g.fillRect(x,y,.6+rand()*1.1,.6+rand()*1.1);}
 const m=Math.min(w,h),frameCount=Math.floor(clamp(cfg.frames,0,1)*3);
 for(let i=0;i<frameCount;i++){const d=m*(.019+i*.013);g.lineWidth=.6;g.strokeStyle=ink(p,.13);g.strokeRect(d,d,w-2*d,h-2*d)}
}
function locator(f,r,p){
 const {g,cfg,still,time,bass,song,cover,seed,idx}=f,t=still?0:time,min=Math.min(r.width,r.height),wide=r.width>r.height*1.3;
 const mode=cfg.mode==='auto'?['xray','edge','halftone','negative'][Math.max(0,idx)%4]:cfg.mode,slices=Math.round(clamp(cfg.slices,3,7));
 const drive=cfg.camera&&!still?Math.sin(t*.37)*min*.035:0;
 const x=r.left+r.width*(wide?.66:.70)+drive,y=r.top+r.height*(wide?.49:.48)+(cfg.shake&&!still?Math.sin(t*30)*bass*min*.007:0);
 const size=min*(wide?.285:.33),scan=(t*.19)%1;
 g.save();g.translate(x,y);g.strokeStyle=ink(p,.44);g.lineWidth=.7;g.beginPath();g.arc(0,0,size*.58,0,Math.PI*2);g.stroke();
 g.strokeStyle=ink([231,247,253],.22);g.beginPath();g.moveTo(-size*.73,0);g.lineTo(-size*.37,0);g.moveTo(size*.37,0);g.lineTo(size*.73,0);g.moveTo(0,-size*.73);g.lineTo(0,-size*.37);g.moveTo(0,size*.37);g.lineTo(0,size*.73);g.stroke();
 const sc=size*.46,step=sc*.155;const q=cfg.quality==='low'?24:cfg.quality==='mid'?32:44;
 for(let j=slices-1;j>=0;j--){
  let u=j-(slices-1)/2,dist=u*step;
  g.save();g.translate(dist,-dist*.43);g.rotate(.23+u*.032+(still?0:Math.sin(t*.2)*.06));
  const rr=sc*(1-Math.abs(u)*.018),alpha=.20+(1-j/slices)*.28;g.strokeStyle=ink(p,alpha);g.lineWidth=.8;g.strokeRect(-rr,-rr,2*rr,2*rr);
  g.save();g.beginPath();g.rect(-rr,-rr,2*rr,2*rr);g.clip();
  if(cfg.subject==='cover'&&cover){
   g.globalAlpha=alpha*.58;if(mode==='negative'&&'filter' in g)g.filter='invert(.9) grayscale(.5)';else if(mode==='xray'||mode==='edge')g.filter='grayscale(1) contrast(1.6)';
   drawCover(g,cover,-rr,-rr,2*rr,2*rr);g.filter='none';g.globalAlpha=1;
  }
  const ringCount=cfg.quality==='low'?4:7;
  for(let ring=1;ring<=ringCount;ring++){
   const rad=rr*ring/ringCount*.78,phase=u*.52+(hash(seed)%168)/90;g.beginPath();
   for(let k=0;k<=q;k++){const a=k/q*Math.PI*2,v=rad*(1+.17*Math.sin(a*3+phase+t*.21)+.06*Math.sin(a*7-u));const vx=Math.cos(a)*v,vy=Math.sin(a)*v*.68;
    if(k===0)g.moveTo(vx,vy);else g.lineTo(vx,vy)}
   g.closePath();g.strokeStyle=ink(mode==='negative'?[253,234,190]:p,alpha*(mode==='edge'?1.1:.76));g.lineWidth=mode==='edge'?1.1:.65;g.stroke();
  }
  if(mode==='halftone'){const st=Math.max(4,rr*.22);g.fillStyle=ink(p,alpha*.8);for(let xx=-rr;xx<rr;xx+=st)for(let yy=-rr;yy<rr;yy+=st){g.beginPath();g.arc(xx,yy,st*.16,0,Math.PI*2);g.fill()}}
  g.fillStyle=ink(p,.31);g.fillRect(-rr,-rr+2*rr*scan,2*rr,.8);g.restore();g.restore();
 }
 frameCorners(g,-size*.58,-size*.58,size*1.16,size*1.16,[233,249,255],.68);
 g.textAlign='center';g.textBaseline='middle';setFont(g,Math.max(5,min*.024),520,'monospace');g.fillStyle=ink([230,248,255],.67);g.fillText('SECTION '+String(Math.max(0,idx)+1).padStart(2,'0'),0,size*.81);
 g.restore();
}
function painter(f){
 const {g,safe:r,cfg,theme,showText,glyphs,part,age,still,lyricsScale,idx,song}=f;
 const p=cfg.tint==='off'?[143,215,232]:rgbMix(f.palette||theme.accent,[157,221,236],cfg.tint==='deep'?.22:.62);
 g.globalAlpha=clamp(cfg.opacity,.2,1);background(f,p);locator(f,r,p);
 if(!showText)return;
 const min=Math.min(r.width,r.height),pd=Math.max(4,min*.035);
 clip(g,r,()=>{
  const left=r.left+pd,top=r.top+pd,right=r.left+r.width-pd,bottom=r.top+r.height-pd;
  const micro=Math.max(5,min*.022);
  // Two light and independent instrumentation labels, not a full reading card.
  g.textAlign='left';g.textBaseline='top';setFont(g,micro,600,'monospace');g.fillStyle=ink([242,250,255],.69);g.fillText('SCAN / '+String(Math.max(0,idx)+1).padStart(2,'0'),left,top);
  g.textAlign='right';fitFont(g,String(song.title||'SPECTRAL ARCHIVE'),r.width*.49,micro,530,theme.font);g.fillText(String(song.title||'SPECTRAL ARCHIVE'),right,top);
  if(!glyphs.length)return;
  const maxH=r.height*.66,columns=glyphs.length>15?Math.min(3,Math.ceil(glyphs.length/12)):1,count=Math.ceil(glyphs.length/columns);
  const slot=Math.min(maxH/Math.max(1,count),min*.105*lyricsScale),fs=Math.min(slot*.77,r.width*.16),startY=r.top+r.height*.50-count*slot*.50;
  const x0=r.left+r.width*.14,boxW=fs*1.65+slot*(columns-1),boxX=x0-fs*.82;
  const boxY=Math.max(top+micro*2,startY-slot*.12),boxBottom=Math.min(bottom-micro*2,startY+count*slot+slot*.12);
  g.strokeStyle=ink([223,241,251],.32);g.lineWidth=.65;g.strokeRect(boxX,boxY,boxW,boxBottom-boxY);frameCorners(g,boxX,boxY,boxW,boxBottom-boxY,p,.74);
  let focus=glyphs.find(ch=>ch.progress>0&&ch.progress<1)||glyphs.filter(ch=>ch.progress>=1).slice(-1)[0]||glyphs[0];
  const isNarrow=r.width<200;
  for(const ch of glyphs){
   const col=Math.floor(ch.index/count),row=ch.index%count,cx=x0+col*slot,cy=startY+slot*(row+.5),active=ch.index===focus.index;
   const lit=ch.progress>0,animate=still?0:(1-cubic((age-ch.index*.018)/.30))*slot*.22;
   g.save();g.translate(cx,cy-animate);g.textAlign='center';g.textBaseline='middle';
   const sz=fs*(active?1.17:lit?1:.88);setFont(g,sz,active?Math.max(780,theme.weight):theme.weight,theme.font);
   if(active){
    g.fillStyle=ink(p,.20);g.fillRect(-fs*.77,-slot*.48,fs*1.54,slot*.96);
    g.fillStyle=ink(p,.84);g.fillRect(-fs*.81,-slot*.48,Math.max(1,fs*.06),slot*.96);
    g.shadowColor=ink(p,.75);g.shadowBlur=Math.max(1,fs*.20);
   }
   g.lineWidth=Math.max(.5,sz*.019);g.strokeStyle='rgba(28,30,63,.4)';g.strokeText(ch.char,0,0);
   g.fillStyle=ink(active?ch.keyword||[200,248,255]:lit?ch.keyword||[247,247,255]:[224,233,250],active?1:lit?.92:.30);
   g.fillText(ch.char,0,0);g.restore();
  }
  // Only one line of secondary text, so the sparse vertical reading treatment remains dominant.
  if(part){g.textAlign='center';g.textBaseline='middle';g.fillStyle=ink([235,246,255],.70);fitFont(g,part,r.width*.86,min*.032*(f.d.subtitleFontScale??1),500,theme.font);g.fillText(part,r.left+r.width*.5,bottom-micro*.68);}
 });
}
export default function activate(host){createOriginalStage(host,'lizi-664-deep-specimen',defaults,painter,{cover:true})}
