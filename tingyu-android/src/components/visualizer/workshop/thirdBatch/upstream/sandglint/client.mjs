// SPDX-License-Identifier: AGPL-3.0-only
import {defaults,schema} from './stageMeta.mjs';
import {pigmentField,reducedPigments} from './pigments.mjs';
import {lyricPainter} from './lyrics.mjs';
import {readingBounds,placeReadingLayer} from '../../readingSurface.mjs';
import {clamp,hashText,hexRgb,fixedPalette,relatedColors,colorSample,viewCamera,latestLine} from './stageMath.mjs';
// Independently authored host adapter, fluid simulation and optical pass.
// Only the fixed bundled engine is loaded; installed resources supply bounded configuration.
const read=(fn,fallback)=>{try{const v=fn();return v??fallback;}catch{return fallback;}};
const settingsOf=ctx=>{
  const raw=read(()=>ctx.getSettings(),{}),result={...defaults};
  for(const field of schema.settings){
    const v=raw[field.id];
    if(field.type==='number'&&typeof v==='number'&&Number.isFinite(v))result[field.id]=clamp(v,field.min,field.max);
    else if(field.type==='bool'&&typeof v==='boolean')result[field.id]=v;
    else if(field.type==='enum'&&field.values.includes(String(v)))result[field.id]=String(v);
  }
  return result;
};
function canvasOf(doc){const c=doc.createElement('canvas');Object.assign(c.style,{position:'absolute',inset:'0',width:'100%',height:'100%',display:'block',pointerEvents:'none'});c.setAttribute('aria-hidden','true');return c;}
function dimension(canvas,w,h,dpr){const ww=Math.max(1,Math.round(w*dpr)),hh=Math.max(1,Math.round(h*dpr));if(canvas.width!==ww)canvas.width=ww;if(canvas.height!==hh)canvas.height=hh;}
function fontInfo(folium,ctx,theme){
  return {font:String(read(()=>folium.theme.resolveFontStack(theme),'sans-serif')||'sans-serif'),weight:clamp(Number(read(()=>folium.theme.resolveFontWeight(theme,700),700)),100,900)};
}
export function mountSandglint(folium,container,ctx){
  const doc=container.ownerDocument??document,root=doc.createElement('div');
  root.dataset.sandglintRoot='true';
  root.style.cssText='position:absolute;inset:0;overflow:hidden;pointer-events:none;';
  const reading=doc.createElement('div');reading.style.cssText='position:absolute;overflow:hidden;pointer-events:none;';
  const foreground=canvasOf(doc);foreground.dataset.sandglintLyrics='true';reading.append(foreground);
  const painter=lyricPainter(foreground);
  let background=canvasOf(doc),engine=null,failed=false,dead=false,width=0,height=0,bounds={left:0,top:0,width:1,height:1};
  let dirty=true,reset=true,lastTime=null,lastIndex=-1,lastBrush=[0.5,0.5],surface={},quality=1,textDpr=1,ratio=1;
  let settings=settingsOf(ctx),theme=read(()=>ctx.getTheme(),{}),display=read(()=>ctx.getDisplay(),{}),font=fontInfo(folium,ctx,theme);
  let coverImage=null,coverUrl=null,coverToken=0,palette=fixedPalette(settings.palette),stateKey='';
  let lines=Array.isArray(ctx.lines)?ctx.lines:[],seed=hashText(ctx.seed??ctx.song?.id??'sandglint')*2.7;
  root.append(background,reading);container.append(root);
  const useReduced=reason=>{
    if(dead||failed)return;
    failed=true;
    root.dataset.sandglintBackend='canvas2d';
    root.dataset.sandglintFallback=String(reason).slice(0,180);
    background.removeEventListener('webglcontextlost',lost);
    engine?.dispose();engine=null;
    const replacement=canvasOf(doc);
    root.replaceChild(replacement,background);background=replacement;
    engine=reducedPigments(background);
    if(width>0&&height>0)dimension(background,width,height,ratio);
    dirty=reset=true;
  };
  function lost(event){
    event.preventDefault();
    if(dead||failed)return;
    useReduced('webgl_context_lost');ctx.requestFrame?.();
  }
  background.addEventListener('webglcontextlost',lost);
  try{engine=pigmentField(background);root.dataset.sandglintBackend='webgl2';}
  catch(error){useReduced(error instanceof Error?error.message:'webgl2_unavailable');}
  function releaseCover(){
    if(!coverImage)return;
    coverImage.onload=coverImage.onerror=null;coverImage=null;
  }
  function refreshPalette(force=false){
    const mode=settings.followCover==='1',url=mode?read(()=>ctx.getCoverUrl(),null):null;
    const themeColor=hexRgb(theme?.accentColor)||hexRgb(theme?.primaryColor);
    const fallback=mode&&themeColor?relatedColors(themeColor):fixedPalette(settings.palette);
    if(!mode||!url){coverToken++;releaseCover();coverUrl=null;palette=fallback;return;}
    if(!force&&url===coverUrl)return;
    coverToken++;const token=coverToken;releaseCover();coverUrl=url;palette=fallback;
    // The only image read is the host's already selected cover. No arbitrary resource requests.
    const image=new Image();coverImage=image;image.crossOrigin='anonymous';image.decoding='async';
    const finish=ok=>{
      if(dead||token!==coverToken||coverImage!==image)return;
      if(ok){const sample=colorSample(image,doc);if(sample)palette=sample;}
      releaseCover();dirty=true;ctx.requestFrame?.();
    };
    image.onload=()=>finish(true);image.onerror=()=>finish(false);image.src=url;
  }
  const resize=(w,h)=>{
    const nextW=Math.round(clamp(Number(w||container.clientWidth),1,4096)),nextH=Math.round(clamp(Number(h||container.clientHeight),1,4096));
    const currentSurface=read(()=>ctx.getSurface(),{});
    const nextBounds=readingBounds(ctx,nextW,nextH);
    const rawLimit=Number(currentSurface.dprLimit)||1;
    const nextQuality=Math.min(Number(settings.quality)||0,rawLimit<0.85?1:2);
    const nextRatio=Math.max(.55,Math.min(rawLimit,Math.sqrt(1_900_000/(nextW*nextH)),2048/Math.max(nextW,nextH),([.72,.9,1][nextQuality])*Math.max(.8,rawLimit)));
    const nextText=Math.max(.5,Math.min(rawLimit,2,2048/Math.max(nextBounds.width,nextBounds.height)));
    const key=[nextW,nextH,nextRatio,nextBounds.left,nextBounds.top,nextBounds.width,nextBounds.height,nextText,nextQuality].join('|');
    const oldKey=[width,height,ratio,bounds.left,bounds.top,bounds.width,bounds.height,textDpr,quality].join('|');
    surface=currentSurface;
    if(key===oldKey)return;
    width=nextW;height=nextH;bounds=nextBounds;ratio=nextRatio;textDpr=nextText;quality=nextQuality;
    placeReadingLayer(reading,bounds);
    dimension(background,width,height,ratio);dimension(foreground,bounds.width,bounds.height,textDpr);
    painter.invalidate();dirty=reset=true;
  };
  function update(){
    if(dead)return;
    const nextSettings=settingsOf(ctx),previous=settings;
    const nextTheme=read(()=>ctx.getTheme(),{}),nextFont=fontInfo(folium,ctx,nextTheme),nextDisplay=read(()=>ctx.getDisplay(),{});
    const nextSurface=read(()=>ctx.getSurface(),{});
    const next=JSON.stringify([nextSettings,nextTheme?.wordColors??null,nextTheme?.primaryColor,nextTheme?.accentColor,nextFont,nextDisplay.lyricsFontScale,nextDisplay.showText,nextDisplay.showSubtitleTranslation,nextSurface.transparent,nextSurface.dprLimit]);
    const shouldRefresh=nextSettings.followCover!==previous.followCover||nextTheme?.accentColor!==theme?.accentColor||nextSettings.palette!==previous.palette;
    const nextLines=Array.isArray(ctx.lines)?ctx.lines:[];
    if(nextLines!==lines){lines=nextLines;painter.invalidate();dirty=true;}
    if(next!==stateKey){stateKey=next;settings=nextSettings;theme=nextTheme;display=nextDisplay;font=nextFont;dirty=true;resize(width,height);}
    refreshPalette(shouldRefresh);
    surface=nextSurface;
  }
  function render(){
    if(dead||!engine)return;
    if(!width||!height)resize(container.clientWidth,container.clientHeight);
    if(width<2||height<2)return;
    const time=Math.max(0,Number(read(()=>ctx.lyricTime.get(),0))||0),staticMode=ctx.staticMode===true||ctx.isPreview===true;
    const hint=staticMode?Number(ctx.staticLineIndex??read(()=>ctx.getLineIndex(),-1)):Number(read(()=>ctx.getLineIndex(),-1));
    const index=latestLine(lines,time,hint,staticMode),line=lines[index];
    const minFrameGap=quality===0?1/30:quality===1?1/45:1/60;
    const paused=read(()=>ctx.isPaused(),true)===true;
    const gap=lastTime===null?Infinity:time-lastTime;
    if(!dirty&&index===lastIndex&&Math.abs(gap)<minFrameGap&&gap>=0)return;
    if(!dirty&&index===lastIndex&&paused&&gap===0)return;
    const cleanTime=staticMode&&line?Math.max(time,(line.startTime+line.endTime)/2):time;
    const audio=read(()=>ctx.audio.getBands(),{}),power=clamp(Number(read(()=>ctx.audio.getPower(),0))||0,0,1);
    const beat=staticMode||paused?0:clamp(power*.7+(Number(audio.bass)||0)*.55+(Number(audio.treble)||0)*.1,0,1);
    const transparent=settings.transparentBackground||surface.transparent===true;
    const camera=viewCamera(settings,staticMode?0:time,line,index,lastBrush,beat,surface.target==='rear',staticMode);
    const brush=painter.render({lines,index,time:cleanTime,seed,settings,palette,camera,transparent,staticMode,
      compact:surface.target==='rear',showText:display.showText!==false,scale:clamp(Number(display.lyricsFontScale)||1,.7,2),w:bounds.width,h:bounds.height,dpr:textDpr,
      font:font.font,weight:font.weight,theme,white:hexRgb(theme?.primaryColor)||[.91,.94,.98]});
    if(brush){
      lastBrush=[(bounds.left+bounds.width*brush[0])/width,(height-bounds.top-bounds.height*(1-brush[1]))/height];
    }else lastBrush=[.5,.5];
    const frame={settings,seed,aspect:width/height,time:cleanTime,beat,brush:lastBrush,palette,camera,transparent,quality,reset};
    try{if(!engine.render(frame)){if(!failed){useReduced('webgl_did_not_paint');engine.render(frame);}}}
    catch(error){if(!failed){useReduced(error instanceof Error?error.message:'webgl_render_failed');engine.render(frame);}else throw error;}
    root.dataset.sandglintTime=String(time.toFixed(3));
    root.dataset.sandglintLine=String(index);root.dataset.sandglintQuality=String(quality);
    root.dataset.sandglintTransparent=String(transparent);
    lastTime=time;lastIndex=index;dirty=reset=false;
  }
  resize(container.clientWidth,container.clientHeight);
  refreshPalette(true);render();
  const offFrame=ctx.onFrame(()=>render());
  const offResize=ctx.onResize(s=>{resize(Number(s?.width)||container.clientWidth,Number(s?.height)||container.clientHeight);render();});
  const offChange=ctx.onChange(()=>{update();});
  const onFonts=()=>{if(!dead){painter.invalidate();dirty=true;ctx.requestFrame?.();}};
  doc.fonts?.addEventListener('loadingdone',onFonts);
  return ()=>{
    if(dead)return;dead=true;coverToken++;releaseCover();
    offFrame?.();offResize?.();offChange?.();doc.fonts?.removeEventListener('loadingdone',onFonts);
    background.removeEventListener('webglcontextlost',lost);
    engine?.dispose();painter.dispose();root.remove();
  };
}
export default function activate(folium){
  folium.registries.visualizers.register({id:'sandglint',label:{'zh-CN':'流麻闪粉',en:'Sandglint'},hostLayers:{background:true,subtitles:true},
    mount:(container,ctx)=>mountSandglint(folium,container,ctx)});
}
