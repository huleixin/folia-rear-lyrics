// SPDX-License-Identifier: AGPL-3.0-or-later
// Original Tingyu workshop implementation. Its only inputs are the reviewed host clock,
// the user's current lyrics/cover and fixed, bounded settings. No external stage assets.
import {readingBounds} from '../../readingSurface.mjs';
export const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,Number.isFinite(+v)?+v:lo));
export const ease=t=>{t=clamp(t);return t*t*(3-2*t)};
export const cubic=t=>1-Math.pow(1-clamp(t),3);
export const mix=(a,b,t)=>a+(b-a)*clamp(t);
export const hash=s=>{let n=2166136261;for(const ch of String(s)){n^=ch.codePointAt(0);n=Math.imul(n,16777619)}return n>>>0};
export function rng(seed){let x=hash(seed)||1;return()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296}}
export const rgba=(r,g,b,a=1)=>'rgba('+[r,g,b].map(v=>Math.round(clamp(v,0,255))).join(',')+','+clamp(a)+')';
export function rgb(color,fallback=[120,165,224]){
 const s=String(color||'').trim();
 const m=s.match(/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
 if(m){let h=m[1];if(h.length===3)h=h.split('').map(c=>c+c).join('');return [0,2,4].map(i=>parseInt(h.slice(i,i+2),16))}
 const r=s.match(/^rgba?\(\s*(\d+)[, ]+\s*(\d+)[, ]+\s*(\d+)/i);return r?[+r[1],+r[2],+r[3]]:fallback;
}
export const rgbMix=(a,b,t)=>a.map((x,i)=>mix(x,b[i],t));
export const ink=(rgb,a=1)=>rgba(rgb[0],rgb[1],rgb[2],a);
export function safeTheme(ctx){
 const t=ctx.getTheme?.()||{};return {accent:rgb(t.accentColor||t.primaryColor),bg:rgb(t.backgroundColor,[16,22,39]),text:rgb(t.textColor||t.foregroundColor,[244,247,255]),font:String(t.fontFamily||t.fontFamilyStack?.[0]||'sans-serif'),weight:clamp(t.fontWeight??700,400,950),raw:t};
}
function rowText(line){return String(line?.fullText??line?.text??'').trim()}
const splitter=typeof Intl!=='undefined'&&typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null;
export const split=s=>splitter?Array.from(splitter.segment(String(s||'')),x=>x.segment):Array.from(String(s||''));
export function lineAt(lines,time,index){
 if(index>=0&&index<lines.length)return index;
 for(let i=lines.length-1;i>=0;i--)if(+lines[i].startTime<=time&&rowText(lines[i]))return i;
 return -1;
}
export function lyricGlyphs(line,time){
 if(!line)return [];
 const begin=+line.startTime||0,end=Math.max(begin+.35,+line.endTime||begin+4);
 const chars=split(rowText(line));
 const timed=Array.isArray(line.words)?line.words.filter(w=>typeof w.text==='string'&&w.text&&Number.isFinite(+w.startTime)&&Number.isFinite(+w.endTime)):[];
 let pieces=[];
 if(timed.length){
  for(const word of timed){
   const gs=split(word.text);for(let i=0;i<gs.length;i++)pieces.push({char:gs[i],start:+word.startTime,end:Math.max(+word.startTime+.02,+word.endTime)});
  }
  // If provider word text omits spaces/punctuation, keep the full displayed lyric and
  // align timings by sequential grapheme matching, not by replacing the original text.
  let wi=0,past=begin;return chars.map((char,i)=>{
   let match=null;for(let k=wi;k<Math.min(wi+5,pieces.length);k++)if(pieces[k].char===char){match=pieces[k];wi=k+1;break}
   const start=match?.start??past,finish=match?.end??Math.min(end,start+.16);past=start;
   return {char,index:i,start,finish,progress:clamp((time-start)/Math.max(.04,finish-start))};
  });
 }
 return chars.map((char,i)=>{const start=begin+(end-begin)*i/Math.max(1,chars.length),finish=begin+(end-begin)*(i+1)/Math.max(1,chars.length);
  return {char,index:i,start,finish,progress:clamp((time-start)/Math.max(.04,finish-start))};});
}
export function selectCaption(line,d){
 if(d?.showSubtitleTranslation===false||d?.hideTranslationSubtitle||d?.subtitleContentMode==='none')return '';
 return String(d?.subtitleContentMode==='romanization'?line?.romanization??'':line?.translation??'').trim();
}
export function fitFont(g,text,maxW,size,weight,font){
 size=Math.max(1,size);g.font=weight+' '+size+'px '+font;
 const m=g.measureText(text).width;if(m>maxW){size=Math.max(1,size*maxW/m);g.font=weight+' '+size+'px '+font}return size;
}
export function setFont(g,size,weight,font){g.font=weight+' '+Math.max(1,size)+'px '+font;}
export function glyphRows(g,glyphs,w,h,preferred,weight,font,gap=.055,maxRows=3){
 let size=Math.max(1,preferred),rows=[];
 for(let pass=0;pass<20;pass++){
  setFont(g,size,weight,font);rows=[];let row=[],used=0;
  for(const item of glyphs){const width=g.measureText(item.char).width+size*gap;
    if(row.length&&used+width>w){rows.push({items:row,width:used});row=[];used=0}
    row.push({...item,width});used+=width}
  if(row.length)rows.push({items:row,width:used});
  if(rows.length<=maxRows&&size*rows.length*1.32<=h&&rows.every(r=>r.width<=w+.1))break;
  size*=.88;
 }
 return {size,rows};
}
export function clip(g,r,fn){g.save();g.beginPath();g.rect(r.left,r.top,r.width,r.height);g.clip();try{fn()}finally{g.restore()}}
export function rect(g,x,y,w,h,r=0){g.beginPath();if(r>0&&g.roundRect)g.roundRect(x,y,w,h,Math.min(r,w/2,h/2));else g.rect(x,y,w,h)}
export function grid(g,w,h,step,color,offset=0){
 step=Math.max(step,12);g.strokeStyle=color;g.lineWidth=.6;g.beginPath();
 for(let x=offset%step;x<w;x+=step){g.moveTo(x,0);g.lineTo(x,h)}
 for(let y=offset%step;y<h;y+=step){g.moveTo(0,y);g.lineTo(w,y)}g.stroke();
}
export function radial(g,x,y,r,color){if(!(r>0))return;const grad=g.createRadialGradient(x,y,0,x,y,r);grad.addColorStop(0,color);grad.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=grad;g.fillRect(x-r,y-r,2*r,2*r)}
export function makeNoise(seed){const a=document.createElement('canvas');a.width=a.height=128;const g=a.getContext('2d');if(!g)return a;
 const d=g.createImageData(128,128),rand=rng(seed);
 for(let i=0;i<d.data.length;i+=4){const v=rand()<.5?0:255;d.data[i]=d.data[i+1]=d.data[i+2]=v;d.data[i+3]=Math.floor(rand()*36)}
 g.putImageData(d,0,0);return a}
export function texture(g,tile,w,h,alpha){try{const pattern=g.createPattern(tile,'repeat');if(!pattern)return;g.save();g.globalAlpha=clamp(alpha);g.fillStyle=pattern;g.fillRect(0,0,w,h);g.restore()}catch{}}
export function drawCover(g,img,x,y,w,h){
 const sw=img?.naturalWidth,sh=img?.naturalHeight;if(!(sw>0&&sh>0&&w>0&&h>0))return false;
 const ratio=Math.max(w/sw,h/sh),dw=sw*ratio,dh=sh*ratio;g.save();g.beginPath();g.rect(x,y,w,h);g.clip();
 try{g.drawImage(img,x+(w-dw)/2,y+(h-dh)/2,dw,dh);return true}catch{return false}finally{g.restore()}
}
export function createOriginalStage(folium,id,defaults,painter,{cover=false}={}){
 folium.registries.visualizers.register({id,hostLayers:{background:true,subtitles:false},mount(container,ctx){
  const canvas=document.createElement('canvas');canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';
  canvas.dataset.workshopOriginal=id;container.appendChild(canvas);
  const g=canvas.getContext('2d',{alpha:true});if(!g){canvas.remove();throw Error('original_stage_canvas_unavailable')}
  let disposed=false,coverUrl='',coverRev=0,img=null,palette=null,tile=makeNoise(id),lastKey='',rasterW=0,rasterH=0;
  const disposers=[];
  function updateCover(url){
   if(!cover||url===coverUrl)return;coverUrl=url;coverRev++;img=null;palette=null;
   if(typeof url!=='string'||!/^https?:|^blob:|^data:image\//i.test(url))return;
   const image=new Image();if(/^https?:/i.test(url))image.crossOrigin='anonymous';
   image.onload=()=>{if(disposed||url!==coverUrl)return;img=image;coverRev++;
    try{const probe=document.createElement('canvas');probe.width=probe.height=12;const p=probe.getContext('2d');p.drawImage(image,0,0,12,12);
     const data=p.getImageData(0,0,12,12).data;let sum=[0,0,0],weight=0;
     for(let i=0;i<data.length;i+=4){const v=[data[i],data[i+1],data[i+2]],l=(v[0]+v[1]+v[2])/765,c=(Math.max(...v)-Math.min(...v))/255,w=(.12+c)*Math.max(.08,1-Math.abs(l-.5)*1.7);if(data[i+3]>100){sum=sum.map((n,k)=>n+v[k]*w);weight+=w}}
     if(weight>0)palette=sum.map(v=>v/weight);
    }catch{}lastKey='';ctx.requestFrame?.();
   };image.onerror=()=>{if(url===coverUrl){img=null;palette=null;}};image.src=url;
  }
  function paint(force=false){
   if(disposed)return;
   const width=container.clientWidth,height=container.clientHeight;if(width<1||height<1)return;
   const surf=ctx.getSurface?.()||{},cfg={...defaults,...(ctx.getSettings?.()||{})},d=ctx.getDisplay?.()||{},th=safeTheme(ctx);
   const quality=cfg.quality==='low'?.7:cfg.quality==='mid'?.85:1;
   const dpr=Math.max(.5,Math.min(2,(+surf.dprLimit||1)*quality,Math.sqrt(3e6/(width*height)),2048/Math.max(width,height)));
   const rw=Math.max(1,Math.round(width*dpr)),rh=Math.max(1,Math.round(height*dpr));
   if(rw!==rasterW||rh!==rasterH){canvas.width=rw;canvas.height=rh;rasterW=rw;rasterH=rh;lastKey=''}
   const time=Math.max(0,Number(ctx.lyricTime?.get?.())||0),paused=ctx.isPaused?.()===true,still=ctx.staticMode===true||ctx.isPreview===true;
   const lines=Array.isArray(ctx.lines)?ctx.lines:[],idx=still&&Number.isInteger(ctx.staticLineIndex)&&ctx.staticLineIndex>=0&&ctx.staticLineIndex<lines.length?ctx.staticLineIndex:lineAt(lines,time,ctx.getLineIndex?.()??-1),line=lines[idx]||null;
   const song=ctx.song||{},part=selectCaption(line,d),safe=readingBounds(ctx,width,height);
   const audio=paused||still?0:clamp(ctx.audio?.getPower?.()??0),bass=paused||still?0:clamp(ctx.audio?.getBands?.()?.bass??0);
   const transparent=!!(cfg.transparentBackground||surf.transparent),showText=d.showText!==false,lyricsScale=clamp(d.lyricsFontScale??1,.5,2);
   updateCover(ctx.getCoverUrl?.()||'');
   const wordColors=Array.isArray(th.raw.wordColors)?th.raw.wordColors.slice(0,128):[];
   const key=JSON.stringify([rw,rh,time,still,paused,idx,song.id,ctx.lyricDocumentKey??JSON.stringify(lines),rowText(line),part,th.accent,th.bg,th.text,th.font,th.weight,wordColors,safe,cfg,transparent,showText,lyricsScale,coverRev,palette,audio,bass]);
   if(!force&&key===lastKey)return;lastKey=key;
   const glyphs=lyricGlyphs(line,time);
   const lyricText=rowText(line);let offset=0;const spans=[];
   for(const entry of wordColors){const needle=String(entry?.word||'').trim(),color=String(entry?.color||'');if(!needle||needle.length>128||!/^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(color))continue;
    let found=lyricText.indexOf(needle);while(found>=0&&spans.length<256){spans.push({start:found,end:found+needle.length,color:rgb(color)});found=lyricText.indexOf(needle,found+needle.length)}
   }
   spans.sort((a,b)=>(b.end-b.start)-(a.end-a.start));for(const ch of glyphs){const span=spans.find(r=>offset<r.end&&offset+ch.char.length>r.start);if(span)ch.keyword=span.color;offset+=ch.char.length;}
   const active=glyphs.findIndex(x=>x.progress>0&&x.progress<1);
   const age=Math.max(0,time-(+line?.startTime||0)),next=lines[idx+1],prev=idx>0?lines[idx-1]:null;
   g.setTransform(rw/width,0,0,rh/height,0,0);g.globalAlpha=1;g.globalCompositeOperation='source-over';g.clearRect(0,0,width,height);
   painter({g,w:width,h:height,safe,cfg,d,theme:th,transparent,time,still,paused,audio,bass,line,idx,age,glyphs,active,
    text:rowText(line),previous:rowText(prev),next:rowText(next),lines,part,song,lyricsScale,showText,noise:tile,cover:img,palette,
    seed:String(song.id||song.title||'preview')+':'+idx});
   canvas.dataset.rendererPainted='true';canvas.dataset.originalLine=String(idx);canvas.dataset.originalClock=time.toFixed(3);
  }
  const listen=(method,fn)=>{if(typeof ctx[method]==='function'){let off=ctx[method](fn);if(typeof off==='function')disposers.push(off)}};
  listen('onFrame',()=>paint());listen('onResize',()=>paint(true));listen('onChange',()=>paint(true));paint(true);
  return ()=>{disposed=true;for(const off of disposers)off();canvas.remove();img=null;tile=null};
 }});
}
