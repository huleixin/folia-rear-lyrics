/** MIT-based adaptation of Folium vinyl-disc v1.8.0, pomepii (2026).
 * Original source: https://github.com/Zhangyx0824/folia-mod-vinyl-disc/tree/8c8a3acc4ee5d21b84bc646e60ec48f59c40922c/vinyl-disc
 * License: third_party/workshop/vinyl-disc/LICENSE. The original DOM/SVG geometry,
 * typography, settings and material stops are translated to the fixed host-owned
 * Canvas painter; no executable or artwork is downloaded. */
import type {Scalar,StageContext,StageFrame,ProjectedLine} from '../stageContext';
import type {StageSize} from '../stageRuntime';

const TAU=Math.PI*2;
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
const num=(s:Readonly<Record<string,Scalar>>,k:string,d:number,lo:number,hi:number)=>typeof s[k]==='number'&&Number.isFinite(s[k])?clamp(s[k] as number,lo,hi):d;
const hex=(s:string|undefined,d:string)=>s&&/^#[0-9a-f]{6}$/i.test(s)?s:d;
const rgba=(s:string,a:number)=>{const n=parseInt(s.slice(1),16);return 'rgba('+((n>>16)&255)+','+((n>>8)&255)+','+(n&255)+','+a+')'};
type Rect={left:number;top:number;width:number;height:number};
type Layout={x:number;y:number;d:number;text:Rect;safe:Rect};
export function fidelityLayout(size:StageSize,side:string,ratio:number,showText:boolean):Layout|null{
 const safe=size.safeArea,w=clamp(safe.width,0,size.width-safe.left),h=clamp(safe.height,0,size.height-safe.top);
 if(!Number.isFinite(w+h)||w<24||h<24)return null;
 const x=safe.left,y=safe.top;
 // Same original Folium 15% margin, 3% gap, 42% max disc diameter.
 // Only tiny rear/small-window widths relax the margin to keep text readable.
 const compact=w<360, pad=Math.round(w*(compact?.09:.15)),gap=Math.round(w*.03);
 const d=Math.round(Math.max(Math.min(64,w*.42,h*.72),Math.min(h*ratio,w*.42)));
 const dx=showText?(side==='left'?x+pad+d/2:x+w-pad-d/2):x+w/2;
 return {x:dx,y:y+h/2,d,text:{left:side==='left'?x+pad+d+gap:x+pad,top:y,width:Math.max(1,w-2*pad-d-gap),height:h},safe:{left:x,top:y,width:w,height:h}};
}
function pill(c:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,r:number){c.beginPath();if(typeof c.roundRect==="function")c.roundRect(x,y,w,h,r);else{c.moveTo(x+r,y);c.lineTo(x+w-r,y);c.quadraticCurveTo(x+w,y,x+w,y+r);c.lineTo(x+w,y+h-r);c.quadraticCurveTo(x+w,y+h,x+w-r,y+h);c.lineTo(x+r,y+h);c.quadraticCurveTo(x,y+h,x,y+h-r);c.lineTo(x,y+r);c.quadraticCurveTo(x,y,x+r,y);c.closePath();}c.fill();}
const circle=(c:CanvasRenderingContext2D,x:number,y:number,r:number,fill:string|CanvasGradient)=>{c.beginPath();c.arc(x,y,Math.max(0,r),0,TAU);c.fillStyle=fill;c.fill();};
function clip(c:CanvasRenderingContext2D,r:Rect){c.beginPath();c.rect(r.left,r.top,r.width,r.height);c.clip();}
const colors=new WeakMap<object,string|null>();
function coverColor(cover:CanvasImageSource|null,fallback:string):string{
 if(!cover)return fallback;
 if(colors.has(cover))return colors.get(cover)||fallback;
 let shade:string|null=null;
 try {
  // Original 24x24 saturation/luminance-weighted sample; cache by trusted cover
  // identity, never fetch or retain the source image. Canvas failure is harmless.
  const cv=typeof OffscreenCanvas==='function'?new OffscreenCanvas(24,24):typeof document!=='undefined'?document.createElement('canvas'):null;
  if(cv){cv.width=cv.height=24;const g=cv.getContext('2d',{willReadFrequently:true}) as CanvasRenderingContext2D|null;
   if(g){g.drawImage(cover,0,0,24,24);const data=g.getImageData(0,0,24,24).data;
    let r=0,gr=0,b=0,sum=0;for(let i=0;i<data.length;i+=4){if(data[i+3]<160)continue;const hi=Math.max(data[i],data[i+1],data[i+2])/255,lo=Math.min(data[i],data[i+1],data[i+2])/255,l=(hi+lo)/2,s=hi===lo?0:(hi-lo)/(1-Math.abs(2*l-1));const wt=(.08+s*s)*Math.max(0,1-Math.abs(l-.5)*1.3);r+=data[i]*wt;gr+=data[i+1]*wt;b+=data[i+2]*wt;sum+=wt;}
    if(sum){const rn=r/sum/255,gn=gr/sum/255,bn=b/sum/255,hi=Math.max(rn,gn,bn),lo=Math.min(rn,gn,bn),d=hi-lo,l=(hi+lo)/2;let hue=0;if(d)hue=(hi===rn?((gn-bn)/d+6)%6:hi===gn?(bn-rn)/d+2:(rn-gn)/d+4)/6;const sat=d?d/(1-Math.abs(2*l-1)):0,L=clamp(l,.46,.62),S=clamp(sat*1.2+.08,.42,.85),a=S*Math.min(L,1-L);
     const channel=(n:number)=>{const k=(n+hue*12)%12;return Math.round(255*(L-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0')};shade='#'+channel(0)+channel(8)+channel(4);}
   }
  }
 }catch{/* tainted/unavailable cover: theme accent */}
 colors.set(cover,shade);return shade||fallback;
}

/** The original 900 ms cubic-bezier(.3,1.2,.45,1) tonearm transition.
 * State belongs to one canvas and song. The trusted host may request only the
 * remaining paused frames; there is no timer or rAF in this renderer. */
export type VinylArmMotion={song:string;from:number;to:number;started:number};
const armMotion=new WeakMap<CanvasRenderingContext2D,VinylArmMotion>();
function curve(x:number){let lo=0,hi=1;for(let i=0;i<18;i++){const t=(lo+hi)/2,k=1-t,bx=3*k*k*t*.3+3*k*t*t*.45+t*t*t;if(bx<x)lo=t;else hi=t;}const t=(lo+hi)/2,k=1-t;return 3*k*k*t*1.2+3*k*t*t+t*t*t;}
export function vinylArmAngle(state:VinylArmMotion,now:number){const p=clamp((now-state.started)/900,0,1);return p>=1?state.to:state.from+(state.to-state.from)*curve(p);}
export function advanceVinylArm(previous:VinylArmMotion|undefined,song:string,paused:boolean,now:number,staticMode=false):VinylArmMotion{
 const to=paused?-50:0;
 if(!previous||previous.song!==song||staticMode)return {song,from:to,to,started:now-900};
 if(previous.to!==to)return {song,from:vinylArmAngle(previous,now),to,started:now};
 return previous;
}
const clock=()=>typeof performance!=='undefined'?performance.now():Date.now();
export function vinylFidelityNeedsFrame(c:CanvasRenderingContext2D){const a=armMotion.get(c);return !!a&&a.from!==a.to&&clock()<a.started+900;}
function record(c:CanvasRenderingContext2D,l:Layout,ctx:StageContext,frame:StageFrame,s:Readonly<Record<string,Scalar>>,cover:CanvasImageSource|null,accent:string,armAngle:number){
 const d=l.d,r=d/2,x=l.x,y=l.y,label=r*num(s,'labelRatio',60,50,85)/100,period=num(s,'spinSeconds',20,6,60);
 
 const angle=(frame.lyricTime%period)/period*TAU;
 // Original diffuse/shadow material. Halo is drawn outside the lyric safe clip.
 c.save();
 try{
  const shadow=c.createRadialGradient(x,y+d*.045,r*.68,x,y+d*.045,r*1.5);shadow.addColorStop(0,'rgba(0,0,0,0.45)');shadow.addColorStop(.58,'rgba(0,0,0,0.18)');shadow.addColorStop(1,'rgba(0,0,0,0)');circle(c,x,y+d*.045,r*1.5,shadow);
  c.translate(x,y);c.rotate(angle);
  const base=c.createRadialGradient(0,0,0,0,0,r);base.addColorStop(0,'#262626');base.addColorStop(.3,'#1b1b1b');base.addColorStop(.7,'#121212');base.addColorStop(1,'#0d0d0d');circle(c,0,0,r,base);
  c.lineWidth=1;c.strokeStyle='rgba(255,255,255,0.045)';
  const pitch=ctx.appearance.quality==='low'?6:4;
  for(let q=label+4;q<r-1;q+=pitch){c.beginPath();c.arc(0,0,q,0,TAU);c.stroke();}
  c.beginPath();c.arc(0,0,r*.97,0,TAU);c.lineWidth=Math.max(.7,r*.014);c.strokeStyle='rgba(255,255,255,.10)';c.stroke();
  c.save();try{
   c.beginPath();c.arc(0,0,label,0,TAU);c.clip();c.fillStyle='#1f1a15';c.fillRect(-label,-label,label*2,label*2);
   const im=cover as {naturalWidth?:number;naturalHeight?:number;videoWidth?:number;videoHeight?:number;width?:number;height?:number}|null;
   const w=im?.naturalWidth||im?.videoWidth||im?.width||0,h=im?.naturalHeight||im?.videoHeight||im?.height||0;
   let drawn=false;if(cover&&w>0&&h>0){const crop=Math.min(w,h);try{c.drawImage(cover,(w-crop)/2,(h-crop)/2,crop,crop,-label,-label,label*2,label*2);drawn=true;}catch{/* unavailable */}}
   if(!drawn){for(let i=0;i<26;i++){c.beginPath();c.moveTo(0,0);c.arc(0,0,label,i*TAU/26,(i+1)*TAU/26);c.closePath();c.fillStyle=i%2?'#1e1a15':'#241f19';c.fill();}
    c.textAlign='center';c.textBaseline='middle';c.fillStyle='rgba(255,255,255,.82)';c.font='600 '+Math.max(8,Math.round(label*2*.13))+'px '+ctx.appearance.fontFamily;c.fillText(ctx.track.title||'?',0,-label*.17,label*1.52);
    c.globalAlpha=.7;c.font='400 '+Math.max(7,Math.round(label*2*.085))+'px '+ctx.appearance.fontFamily;c.fillText(ctx.track.artist||'',0,label*.20,label*1.52);
   }
  }finally{c.restore();}
  c.beginPath();c.arc(0,0,label,0,TAU);c.lineWidth=1;c.strokeStyle='rgba(0,0,0,.65)';c.stroke();
 }finally{c.restore();}
 if(s.showSpindle===true){circle(c,x,y,d*.017,'#070707');c.strokeStyle='rgba(255,255,255,.22)';c.lineWidth=1;c.stroke();}
 if(s.sheen!==false){c.save();try{
  // Exact original conic highlights, fixed independent of disc rotation.
  if(typeof c.createConicGradient==='function'){const g=c.createConicGradient(115*Math.PI/180,x,y);for(const [deg,alpha] of [[0,0],[28,0],[46,.09],[60,.02],[74,0],[196,0],[214,.06],[228,.01],[242,0],[360,0]])g.addColorStop(deg/360,'rgba(255,255,255,'+alpha+')');circle(c,x,y,r,g);}else{for(const [start,end,alpha] of [[143,161,.04],[161,175,.07],[175,189,.02],[311,329,.03],[329,343,.05],[343,357,.01]]){c.beginPath();c.moveTo(x,y);c.arc(x,y,r,start*Math.PI/180,end*Math.PI/180);c.closePath();c.fillStyle="rgba(255,255,255,"+alpha+")";c.fill();}}
 }finally{c.restore();}}
 if(s.showArm!==false){c.save();try{
  // Upstream SVG coordinates on the 0..100 scene (MIT): pivot (90,-8),
  // exact elbow path and 142-degree head shell, lifted -50 degrees on pause.
  c.translate(x-r,y-r);c.scale(d/100,d/100);c.translate(90,-8);c.rotate(armAngle*Math.PI/180);c.translate(-90,8);
  c.shadowColor='rgba(0,0,0,.4)';c.shadowBlur=2.2;c.shadowOffsetY=2.5;
  const rod=c.createLinearGradient(90,-8,77,21.2);rod.addColorStop(0,'#f4f4f6');rod.addColorStop(1,'#dcdce0');c.strokeStyle=rod;c.lineWidth=1.9;c.lineCap='round';c.lineJoin='round';c.beginPath();c.moveTo(90,-8);c.lineTo(85.64,12.07);c.quadraticCurveTo(85,15,82.63,16.83);c.lineTo(77,21.2);c.stroke();
  c.save();c.translate(77,21.2);c.rotate(142*Math.PI/180);c.translate(-77,-21.2);c.shadowColor='transparent';c.fillStyle='rgba(242,242,244,.88)';pill(c,71.5,18.7,11,5,2.5);c.fillStyle='rgba(255,255,255,.35)';pill(c,71.5,18.7,11,2.2,1.1);c.fillStyle='rgba(0,0,0,.07)';pill(c,71.5,21.6,11,2.1,1.05);circle(c,81.4,21.2,.95,'#3a3a3e');c.restore();
  c.shadowColor='transparent';circle(c,90,-8,4.3,'rgba(246,246,248,.9)');c.lineWidth=.45;c.strokeStyle='rgba(255,255,255,.5)';c.stroke();circle(c,90,-8,1.8,'#2a2a2e');
 }finally{c.restore();}}
}
function roundedText(c:CanvasRenderingContext2D,t:string,max:number){if(c.measureText(t).width<=max)return t;let out='';for(const ch of t){if(c.measureText(out+ch+'…').width>max)break;out+=ch;}return out+'…';}
function lineEase(p:number){let lo=0,hi=1;for(let i=0;i<12;i++){const t=(lo+hi)/2,k=1-t,bx=3*k*k*t*.2+3*k*t*t*.3+t*t*t;if(bx<p)lo=t;else hi=t;}const t=(lo+hi)/2,k=1-t;return 3*k*k*t*.8+3*k*t*t+t*t*t;}
type TextRow={active?:boolean;text:string;words?:readonly {text:string;startTime:number;endTime:number}[];px:number;weight:number;alpha:number;color:string;h:number;offset?:number};
function wrap(c:CanvasRenderingContext2D,text:string,width:number):string[]{
 const out:string[]=[];let row='';const push=()=>{if(row.trim())out.push(row.trimEnd());row='';};
 for(const token of text.slice(0,1024).match(/\n|[^\S\n]+|[^\s]+/gu)||[]){
  if(token==='\n'){push();continue;}
  if(c.measureText(row+token).width<=width){row+=(!row&&token.trim()==='')?'':token;continue;}
  if(row)push();if(!token.trim())continue;
  if(c.measureText(token).width<=width){row=token;continue;}
  for(const ch of token){if(row&&c.measureText(row+ch).width>width)push();row+=ch;}
 }push();return out;
}
function wrapTimed(c:CanvasRenderingContext2D,words:readonly {text:string;startTime:number;endTime:number}[],width:number){
 type W={text:string;startTime:number;endTime:number};const rows:W[][]=[];let row:W[]=[],used=0;
 const push=()=>{if(row.length)rows.push(row);row=[];used=0;};
 for(const word of words){const px=c.measureText(word.text).width;if(row.length&&used+px>width)push();
  if(px<=width){row.push(word);used+=px;continue;}
  const chars=Array.from(word.text);let start=0,part='';
  const add=(end:number)=>{const t=word.endTime-word.startTime;row.push({text:part,startTime:word.startTime+t*start/chars.length,endTime:word.startTime+t*end/chars.length});used+=c.measureText(part).width;part='';start=end;};
  for(let i=0;i<chars.length;i++){if(part&&c.measureText(part+chars[i]).width>width){add(i);push();}part+=chars[i];}if(part)add(chars.length);
 }push();return rows;
}
function subtitle(ctx:StageContext,line:ProjectedLine):string{if(!ctx.appearance.showTranslation)return '';const mode=ctx.appearance.subtitleContentMode;if(mode==='none')return '';return mode==='romanization'?line.romanization:mode==='both'?[line.translation,line.romanization].filter(Boolean).join('\n'):line.translation;}
function text(c:CanvasRenderingContext2D,l:Layout,ctx:StageContext,f:StageFrame,s:Readonly<Record<string,Scalar>>,accent:string){
 if(!ctx.appearance.showText)return;
 const r=l.text,face=ctx.appearance.fontFamily||'sans-serif',base=Math.round(clamp(l.safe.height*.0231,12,40)*num(s,'textScale',125,60,180)/100*ctx.appearance.lyricsScale),weight=ctx.appearance.fontWeight;
 const primary=hex(ctx.appearance.theme.primary,'#ffffff'),secondary=primary;
 const align=s.textAlign==='center'?'center':'left',x=align==='center'?r.left+r.width/2:r.left;
 const metadata=new Set<string>();for(const sep of [' - ','：',' – ',' · ',' -','- ','-','：']){metadata.add(ctx.track.title+sep+ctx.track.artist);metadata.add(ctx.track.artist+sep+ctx.track.title);}
 const usable=(i:number)=>!!ctx.lyrics[i]?.text.trim()&&!metadata.has(ctx.lyrics[i].text.trim());
 let shown=f.lineIndex;
 if(shown<0){for(let i=ctx.lyrics.length-1;i>=0;i--){if(ctx.lyrics[i].startTime<=f.lyricTime&&usable(i)){shown=i;break;}}}
 while(shown>=0&&!usable(shown))shown--;
 const rows:number[]=[];let count=0;
 for(let i=shown-1;i>=0&&count<2;i--)if(usable(i)){rows.unshift(i);count++}
 if(shown>=0)rows.push(shown);if(s.showNext!==false){count=0;for(let i=shown+1;i<ctx.lyrics.length&&count<4;i++)if(usable(i)){rows.push(i);count++}}
 const content:TextRow[]=[];
 for(const i of rows){const line=ctx.lyrics[i],active=i===shown,dist=Math.abs(i-shown),px=Math.round(active?base:base*.8),alpha=active?1:Math.max(.16,.62-(dist-1)*.15);c.font=(active?weight:600)+' '+px+'px '+face;
  if(active&&line.words.length>1){for(const words of wrapTimed(c,line.words,r.width))content.push({text:words.map(w=>w.text).join(''),words,active,px,weight,alpha,color:primary,h:px*1.5});} else{for(const p of wrap(c,line.text.trim(),r.width))content.push({text:p,active,px,weight:active?weight:600,alpha,color:primary,h:px*1.5});}
  const tr=subtitle(ctx,line);if(tr){const tp=Math.round(base*.62*ctx.appearance.subtitleScale);c.font='400 '+tp+'px '+face;for(const p of wrap(c,tr,r.width))content.push({text:p,active,px:tp,weight:400,alpha:alpha*(active?.78:.7),color:secondary,h:tp*1.58});}
  content.push({text:'',px:base,weight:400,alpha:0,color:primary,h:16*.9});
 }
 if(content.length)content.pop();
 const headH=base*1.35+Math.round(base*.8)*1.35+base*.35+16*1.6;
 // Original column centers header + lyric stack; constrained height is clipped
 // to the safe area (e.g. rear camera cutout). On very narrow panes preserve
 // current row by prioritizing the active line and dropping distant rows.
 let total=content.reduce((a,v)=>a+v.h,0);if(total+headH>r.height&&ctx.target==='rear'){while(content.length>1&&total+headH>r.height){let idx=content.findIndex(v=>v.alpha<1);if(idx<0)break;total-=content[idx].h;content.splice(idx,1);}}
 let yy=r.top+Math.max(0,(r.height-(headH+total))/2);
 c.save();try{
  clip(c,r);c.textBaseline='middle';c.textAlign=align;
  c.font='600 '+base+'px '+face;c.fillStyle=secondary;c.globalAlpha=.85;c.fillText(roundedText(c,ctx.track.title,r.width),x,yy+base*.675);yy+=base*1.35+base*.35;
  const apx=Math.round(base*.8);c.font='400 '+apx+'px '+face;c.globalAlpha=.55;c.fillText(roundedText(c,ctx.track.artist,r.width),x,yy+apx*.675);yy+=apx*1.35+16*1.6;
  const entered=shown>=0?clamp((f.lyricTime-ctx.lyrics[shown].startTime)/.32,0,1):1,appear=ctx.appearance.staticMode?1:lineEase(entered);
  for(const row of content){c.font=row.weight+' '+row.px+'px '+face;c.fillStyle=row.color;c.globalAlpha=row.alpha*(row.active?appear:1);const cy=yy+row.h/2+(row.active?(1-appear)*base*.35:0);yy+=row.h;if(!row.text)continue;
   if(!row.words){c.fillText(row.text,x,cy);continue;}
   // The original smooth per-word fill, 1.06 scale during active word.
   const totalWidth=c.measureText(row.text).width;let xx=align==='center'?x-totalWidth/2:x;c.textAlign='left';
   for(const word of row.words){const width=c.measureText(word.text).width,p=word.endTime>word.startTime?clamp((f.lyricTime-word.startTime)/(word.endTime-word.startTime),0,1):Number(f.lyricTime>=word.endTime);
    c.save();try{if(p>0&&p<1){c.translate(xx+width/2,cy);c.scale(1.06,1.06);c.translate(-xx-width/2,-cy);}c.fillStyle=primary;c.fillText(word.text,xx,cy);if(p>0){c.beginPath();c.rect(xx,cy-row.px,width*p,row.px*2);c.clip();c.fillStyle=accent;c.fillText(word.text,xx,cy);}}finally{c.restore();}xx+=width;
   }c.textAlign=align;
  }
 }finally{c.restore();}
}
export function drawVinylFidelity(c:CanvasRenderingContext2D,ctx:StageContext,frame:StageFrame,size:StageSize,s:Readonly<Record<string,Scalar>>,cover:CanvasImageSource|null):void{
 if(!Number.isFinite(size.width+size.height)||size.width<=0||size.height<=0)return;
 const l=fidelityLayout(size,s.discSide==='left'?'left':'right',num(s,'discSize',62,30,100)/100,ctx.appearance.showText);if(!l)return;
 const theme=ctx.appearance.theme,accent=coverColor(cover,hex(theme.accent,'#8a7cff'));
 c.save();try{
  if(!ctx.appearance.transparent&&s.transparentBackground!==true){c.fillStyle=hex(theme.background,'#121212');c.fillRect(0,0,size.width,size.height);}
  if(s.halo!=='off'){const a=s.halo==='theme'?hex(theme.accent,'#8a7cff'):accent,rad=l.d*.86,g=c.createRadialGradient(l.x,l.y,0,l.x,l.y,rad);g.addColorStop(0,rgba(a,.55));g.addColorStop(.36,rgba(a,.34));g.addColorStop(.54,rgba(a,.14));g.addColorStop(.684,rgba(a,0));g.addColorStop(1,rgba(a,0));circle(c,l.x,l.y,rad,g);}
  // Full background incl camera. Foreground is constrained to the actual safe
  // display area; normal front screens are not clipped except to stage bounds.
  const now=clock(),arm=advanceVinylArm(armMotion.get(c),ctx.track.instance,frame.paused,now,ctx.appearance.staticMode||s.showArm===false);armMotion.set(c,arm);clip(c,l.safe);record(c,l,ctx,frame,s,cover,accent,vinylArmAngle(arm,now));text(c,l,ctx,frame,s,accent);
 }finally{c.restore();}
}
