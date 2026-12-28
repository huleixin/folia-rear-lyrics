// SPDX-License-Identifier: AGPL-3.0-or-later
import {readingBounds,placeReadingLayer} from '../../readingSurface.mjs';
import {clamp,rng,ink,rgb,rgbMix,safeTheme,selectCaption,setFont,fitFont} from '../lizi-663-spring-verse/runtime.mjs';
import {archiveSource,proceduralSample,makeAnalysisRaster} from './archiveSample.mjs';
import {lyricCompositor,layoutFor} from './archiveLyrics.mjs';
// Original archive overlay. The independently selected full-screen host background remains visible.
// Only the scanner/grid/HUD and reading composition belong to Deep Specimen.
export const defaults=Object.freeze({transparentBackground:false,opacity:1,quality:'high',slices:5,mode:'auto',subject:'cover',frames:.7,dust:.55,tint:'light',camera:true,shake:true});
const enums={quality:['low','mid','high'],mode:['auto','xray','edge','halftone','negative'],subject:['cover','specimen'],tint:['off','light','deep']};
const numberLimits={opacity:[.2,1],slices:[3,7],frames:[0,1],dust:[0,1]};
function validated(ctx){
  const raw=ctx.getSettings?.()||{},s={...defaults};
  for(const [k,v] of Object.entries(defaults)){
    if(enums[k]&&enums[k].includes(raw[k]))s[k]=raw[k];
    else if(numberLimits[k]&&typeof raw[k]==='number'&&Number.isFinite(raw[k]))s[k]=clamp(raw[k],...numberLimits[k]);
    else if(typeof v==='boolean'&&typeof raw[k]==='boolean')s[k]=raw[k];
  }
  return s;
}
const modeAt=(cfg,index)=>cfg.mode==='auto'?['xray','edge','negative','halftone'][Math.max(0,index)%4]:cfg.mode;
export function lineAtTime(lines,time,hint){
  if(lines[hint]&&time>=+lines[hint].startTime&&time<=+lines[hint].endTime)return hint;
  let low=0,high=lines.length-1,out=-1;
  while(low<=high){const mid=(low+high)>>1;if(+lines[mid].startTime<=time){out=mid;low=mid+1;}else high=mid-1;}
  return out;
}
function newCanvas(doc){
 const c=doc.createElement('canvas');c.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';c.setAttribute('aria-hidden','true');return c;
}
function resizeCanvas(c,width,height,dpr){
 const w=Math.max(1,Math.round(width*dpr)),h=Math.max(1,Math.round(height*dpr));
 const changed=c.width!==w||c.height!==h;
 if(c.width!==w)c.width=w;if(c.height!==h)c.height=h;
 return changed;
}
function begin(g,c,w,h,opacity){
 g.setTransform(c.width/Math.max(1,w),0,0,c.height/Math.max(1,h),0,0);
 g.globalAlpha=1;g.globalCompositeOperation='source-over';g.clearRect(0,0,w,h);g.globalAlpha=opacity;
}
function luminance(c){return (c[0]*.2126+c[1]*.7152+c[2]*.0722)/255;}
function accentOf(cfg,data,theme){
 const base=[186,165,139];
 if(cfg.tint==='off')return [146,177,195];
 const source=data?.color??theme.accent;
 return rgbMix(base,source,cfg.tint==='deep'?.63:.20);
}
export function scanPosition(time,staticMode=false){
  // Independently authored repeating downward reticle, 3.2s across the upper half.
  return staticMode?.18:((time/3.2+.36)%1+1)%1;
}
function overlayPainter(){
 let particles=[],seedKey='';
 function motion(seed,count){
  if(seedKey!==seed){seedKey=seed;const rr=rng(seed);particles=Array.from({length:160},()=>[rr(),rr(),rr(),rr()]);}
  return particles.slice(0,count);
 }
 function paint(g,frame){
  const {w,h,cfg,time,staticMode,audio,bass,accent,isLight,baseFill,backdrop,seed}=frame;
  const t=staticMode?0:time,fg=isLight?[54,37,28]:[250,239,222],min=Math.min(w,h),frameDensity=cfg.frames;
  if(baseFill){g.fillStyle=ink(backdrop,1);g.fillRect(0,0,w,h);}
  // Screen-wide transparent reticle. No cover image or gradient is painted behind the selected host effect.
  const drift=cfg.camera&&!staticMode?Math.sin(t*.24)*min*.005:0;
  const step=Math.max(15,Math.min(h*.17,w*.10)/(0.72+.38*frameDensity));
  const ox=((drift%step)+step)%step,oy=0;
  g.lineWidth=Math.max(.45,Math.min(.7,min*.001));
  g.strokeStyle=ink(fg,.034+frameDensity*.052);
  g.beginPath();
  for(let x=ox;x<w;x+=step){g.moveTo(x,0);g.lineTo(x,h);}
  for(let y=oy;y<h;y+=step){g.moveTo(0,y);g.lineTo(w,y);}
  g.stroke();
  if(frameDensity>.1){
    g.strokeStyle=ink(fg,.09*frameDensity);g.strokeRect(.5,.5,w-1,h-1);
  }
  const count=Math.round((cfg.quality==='low'?58:cfg.quality==='mid'?88:126)*cfg.dust);
  const ps=motion(seed,count),wrap=v=>((v%1)+1)%1;
  g.lineWidth=.5;
  for(const p of ps){
    const x=wrap(p[0]+(t*.0022*(p[2]-.5)))*w,y=wrap(p[1]-(t*.0041*(.2+.8*p[3])))*h;
    const a=(.07+p[2]*.21)*(1+audio*.14),size=Math.max(.48,min*(.00064+.00135*p[3]*p[3]));
    g.fillStyle=ink(fg,a);g.beginPath();g.arc(x,y,size,0,Math.PI*2);g.fill();
  }
  // One narrow horizontal scan with restrained glow; beat only affects the scanner's subpixel motion.
  const scan=scanPosition(t,staticMode);
  const micro=cfg.shake&&!staticMode?Math.sin(t*23)*bass*min*.0016:0;
  const y=h*(.024+scan*.49)+micro,x0=w*.058,x1=w*.943;
  const gl=Math.max(.7,min*.006),grad=g.createLinearGradient(0,y-gl,0,y+gl);
  grad.addColorStop(0,ink(fg,0));grad.addColorStop(.43,ink(accent,.05));grad.addColorStop(.5,ink(fg,.18+audio*.07));grad.addColorStop(.57,ink(accent,.05));grad.addColorStop(1,ink(fg,0));
  g.fillStyle=grad;g.fillRect(x0,y-gl,x1-x0,gl*2);
  g.strokeStyle=ink(fg,.19+frameDensity*.11);g.lineWidth=Math.max(.5,min*.001);g.beginPath();g.moveTo(x0,y+.5);g.lineTo(x1,y+.5);g.stroke();
 }
 return {paint,dispose(){particles=[];}};
}
function badge(g,label,x,y,fs,fg,{align='left',maxW=Infinity,secondary='',fill=null}={}){
 setFont(g,fs,600,'monospace');const w=Math.min(maxW,Math.max(g.measureText(label).width,secondary?g.measureText(secondary).width:0)+fs*.65),h=fs*(secondary?2.35:1.68),xx=align==='right'?x-w:align==='center'?x-w*.5:x;
 if(fill){g.fillStyle=ink(fill,.83);g.fillRect(xx+.5,y+.5,Math.max(1,w-1),Math.max(1,h-1));}
 g.strokeStyle=ink(fg,.65);g.lineWidth=Math.max(.55,fs*.057);g.strokeRect(xx+.5,y+.5,Math.max(1,w-1),Math.max(1,h-1));
 g.textAlign='center';g.textBaseline='middle';g.fillStyle=ink(fg,.87);
 fitFont(g,label,Math.max(1,w-fs*.48),fs,610,'monospace');g.fillText(label,xx+w*.5,y+fs*.80);
 if(secondary){fitFont(g,secondary,Math.max(1,w-fs*.48),fs*.99,680,'sans-serif');g.fillText(secondary,xx+w*.5,y+fs*1.79);}
 return {x:xx,y,w,h};
}
function instrumentPanel(doc){
 let cache=new Map(),procedure=null,procSeed='';
 function raster(cfg,source,mode,accent,seed){
  let data=source.data,key=String(source.revision);
  if(cfg.subject==='specimen'){
    key='field:'+seed;
    if(seed!==procSeed){procSeed=seed;procedure=proceduralSample(seed);cache.clear();}
    data=procedure;
  }
  if(!data)return null;
  key=[key,mode,cfg.slices,accent.map(v=>Math.round(v)).join(',')].join(':');
  if(!cache.has(key)){
    if(cache.size>9)cache.delete(cache.keys().next().value);
    cache.set(key,makeAnalysisRaster(doc,data,mode,cfg.slices,accent));
  }
  return cache.get(key);
 }
 function paint(g,f){
  const {safe:r,cfg,time,staticMode,source,song,mode,layout,index,theme,accent,isLight,showText,caption,previous,seed}=f;
  const min=Math.min(r.width,r.height),compact=r.width<230||r.height<160,fg=isLight?[49,34,28]:[250,241,226],micro=clamp(min*.015,compact?5:7,12);
  const sidePad=Math.max(3,r.width*.025),top=r.top+Math.max(2,r.height*.028),bottom=r.top+r.height-Math.max(2,r.height*.027);
  const left=r.left+sidePad,right=r.left+r.width-sidePad;
  // Keep caption/HUD inside the reading rectangle, even in compact LSP camera avoidance geometry.
  if(!compact){
    badge(g,cfg.mode==='auto'?'MODE / AUTO':'MODE / '+mode.toUpperCase(),left,top,micro,fg,{maxW:r.width*.25});
    if(song.title)badge(g,'SAMPLE '+String(Math.max(0,index)+1).padStart(2,'0'),right,top,micro,fg,{align:'right',maxW:r.width*.28,secondary:String(song.title)});
  }
  const status=cfg.subject==='specimen'?'FIELD SAMPLE':source.state==='ready'?'COVER SAMPLE':source.state==='sampling'?'READING COVER':source.state==='unavailable'?'COVER UNAVAILABLE':'NO COVER';
  const tile=raster(cfg,source,mode,accent,seed),tileSide=tile?Math.min(r.height*.135,r.width*.16,105):0;
  // A tiny honest archive status, never a fake success or fixed large subject.
  const centerX=r.left+r.width*.5;
  const centerY=r.top+r.height*((r.width<540||r.height<320)&&layout?.kind==='center'?.23:.49);
  const panelY=centerY-(tileSide?tileSide*.57:0)-micro*.46;
  const statusFs=micro*(compact?.93:.92);
  if(tile){
    const tx=centerX-tileSide*.5,ty=panelY;
    g.save();g.globalAlpha*=.65;g.drawImage(tile,tx,ty,tileSide,tileSide);g.restore();
    g.strokeStyle=ink(fg,.36);g.lineWidth=.7;g.strokeRect(tx+.5,ty+.5,tileSide-1,tileSide-1);
    const y=ty+tileSide*(staticMode?.32:((time*.35)%1+1)%1);g.strokeStyle=ink(accent,.54);g.beginPath();g.moveTo(tx,y);g.lineTo(tx+tileSide,y);g.stroke();
  }
  badge(g,status,centerX,panelY+tileSide+(tileSide?micro*.25:0),statusFs,fg,{align:'center',maxW:r.width*.61,fill:isLight?[244,235,221]:[37,26,22]});
  if(!compact){
    const fs=micro*.94;
    if(showText&&(caption||previous)){
      const sub=previous||caption;g.textAlign='left';g.textBaseline='bottom';g.fillStyle=ink(fg,caption?.63:.35);
      fitFont(g,sub,r.width*.81,fs,500,theme.font);g.fillText(sub,left,bottom-micro*1.88);
    }
    badge(g,'DEEP ARCHIVE / '+String(Math.max(0,index)+1).padStart(2,'0'),left,bottom-micro*1.65,micro*.94,fg,{maxW:r.width*.46});
  }
  return status;
 }
 return {paint,dispose(){cache.clear();procedure=null;}};
}
export function mountDeepArchive(container,ctx){
 const doc=container.ownerDocument??document,root=doc.createElement('div');root.style.cssText='position:absolute;inset:0;overflow:hidden;pointer-events:none;';
 root.dataset.deepArchive='true';
 const background=newCanvas(doc);background.dataset.deepOverlay='true';const readLayer=doc.createElement('div');readLayer.style.cssText='position:absolute;overflow:hidden;pointer-events:none;';
 const foreground=newCanvas(doc);foreground.dataset.deepReading='true';readLayer.append(foreground);root.append(background,readLayer);container.append(root);
 const bg=background.getContext('2d',{alpha:true}),fg=foreground.getContext('2d',{alpha:true});
 if(!bg||!fg){root.remove();throw Error('deep_archive_canvas_unavailable');}
 const scanner=overlayPainter(),lyrics=lyricCompositor(),panel=instrumentPanel(doc);
 let dead=false,lastKey='',lastConfig='',lastTime=-Infinity,rasterKey='',width=0,height=0,r={left:0,top:0,width:1,height:1};
 let markDirty=()=>{lastKey='';};const src=archiveSource(doc,()=>{if(!dead){markDirty();ctx.requestFrame?.();}});
 const offs=[];
 function geometry(surf,cfg){
   width=Math.max(1,container.clientWidth);height=Math.max(1,container.clientHeight);r=readingBounds(ctx,width,height);
   const tier=cfg.quality==='low'?.63:cfg.quality==='mid'?.84:1,dpr=Math.max(.5,Math.min(2,(Number(surf.dprLimit)||1)*tier,Math.sqrt(2_200_000/(width*height)),2048/Math.max(width,height)));
   const next=[width,height,r.left,r.top,r.width,r.height,dpr].join('|');
   if(next===rasterKey)return;
   rasterKey=next;placeReadingLayer(readLayer,r);resizeCanvas(background,width,height,dpr);resizeCanvas(foreground,r.width,r.height,dpr);
   lyrics.clear();lastKey='';
 }
 function paint(force=false){
  if(dead||container.clientWidth<1||container.clientHeight<1)return;
  const cfg=validated(ctx),surf=ctx.getSurface?.()||{},display=ctx.getDisplay?.()||{},theme=safeTheme(ctx);
  geometry(surf,cfg);
  const actualTime=Math.max(0,Number(ctx.lyricTime?.get?.())||0),staticMode=ctx.staticMode===true||ctx.isPreview===true,paused=ctx.isPaused?.()===true;
  const lines=Array.isArray(ctx.lines)?ctx.lines:[],hint=ctx.getLineIndex?.()??-1,staticIndex=Number(ctx.staticLineIndex);
  const index=staticMode&&Number.isInteger(staticIndex)&&lines[staticIndex]?staticIndex:lineAtTime(lines,actualTime,hint),line=lines[index]??null;
  const time=staticMode&&line?Math.max(actualTime,(+line.startTime+Math.max(+line.startTime,+line.endTime))/2):actualTime;
  const song=ctx.song||{},seed=String(song.id||song.title||'archive'),caption=selectCaption(line,display),previous=String(lines[index-1]?.fullText??'');
  const showText=display.showText!==false,scale=clamp(display.lyricsFontScale??1,.5,2),transparent=cfg.transparentBackground===true||surf.transparent===true;
  // When hostBackground is true, never paint even an opaque stage setting's base. In independent export
  // without a host background and an explicitly opaque surface, use the existing theme backdrop color.
  const baseFill=!transparent&&surf.hostBackground!==true,backdrop=rgb(surf.backdropColor,theme.bg),isLight=luminance(backdrop)>.60;
  src.update(cfg.subject==='cover'?(ctx.getCoverUrl?.()||''):'');
  const source=src.snapshot(),accent=accentOf(cfg,source.data,theme),mode=modeAt(cfg,index),wordColors=Array.isArray(theme.raw.wordColors)?theme.raw.wordColors.slice(0,128):[];
  const still=paused||staticMode,audio=still?0:clamp(ctx.audio?.getPower?.()??0),bass=still?0:clamp(ctx.audio?.getBands?.()?.bass??0);
  const configKey=JSON.stringify([rasterKey,cfg,theme.accent,theme.bg,theme.font,theme.weight,showText,scale,transparent,baseFill,backdrop,seed,index,line?.fullText,caption,wordColors,source.revision,source.state,paused,staticMode]);
  const key=configKey+'|'+time+'|'+audio+'|'+bass;
  if(!force&&key===lastKey)return;
  // Never throttle a new lyric, seek, source or setting; high frequency duplicate fractional frames
  // are bounded independently from the host's own visibility-aware clock.
  const minGap=cfg.quality==='low'?1/30:cfg.quality==='mid'?1/42:1/60;
  const gap=time-lastTime;
  if(!force&&configKey===lastConfig&&gap>0&&gap<minGap)return;
  lastTime=time;lastConfig=configKey;lastKey=key;
  const safe={left:0,top:0,width:r.width,height:r.height},descriptor=layoutFor(index);
  begin(bg,background,width,height,cfg.opacity);
  scanner.paint(bg,{w:width,h:height,cfg,time,staticMode,audio,bass,accent,isLight,baseFill,backdrop,seed});
  begin(fg,foreground,r.width,r.height,cfg.opacity);
  let layout=descriptor;
  // The status indicator is offset away from the oversized central lyric and stays muted.
  const hudFrame={safe,cfg,time,staticMode,source,song,mode,layout:descriptor,index,theme,accent,isLight,showText,caption,previous,seed};
  if(showText&&line)layout=lyrics.paint(fg,{safe,line,lines,index,time,staticMode,theme,scale,accent,isLight,wordColors,rear:surf.target==='rear'});
  const status=panel.paint(fg,hudFrame);
  root.dataset.deepLayout=layout.kind+(layout.kind==='vertical'?'-'+layout.side:'');
  root.dataset.deepArchiveStatus=status;root.dataset.deepSource=source.state;root.dataset.deepHostBackground=String(surf.hostBackground===true);
  background.dataset.rendererPainted='true';background.dataset.originalLine=String(index);background.dataset.originalClock=time.toFixed(3);
 }
 const listen=(name,fn)=>{if(typeof ctx[name]==='function'){const off=ctx[name](fn);if(typeof off==='function')offs.push(off);}};
 listen('onFrame',()=>paint());listen('onResize',()=>paint(true));listen('onChange',()=>{markDirty();paint(true);});
 const fonts=()=>{lyrics.clear();markDirty();ctx.requestFrame?.();};doc.fonts?.addEventListener('loadingdone',fonts);
 paint(true);
 return ()=>{if(dead)return;dead=true;for(const off of offs)off();doc.fonts?.removeEventListener('loadingdone',fonts);src.dispose();scanner.dispose();panel.dispose();lyrics.clear();root.remove();};
}
export default function activate(host){
 host.registries.visualizers.register({id:'lizi-664-deep-specimen',hostLayers:{background:true,subtitles:false},mount:mountDeepArchive});
}
