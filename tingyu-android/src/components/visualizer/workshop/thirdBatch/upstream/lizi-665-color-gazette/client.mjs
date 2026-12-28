// SPDX-License-Identifier: AGPL-3.0-or-later
// Original moving magazine artwork: cropped editorial spread, ink registers, paper folds,
// and a camera coupled to the lyric clock. The illustration is entirely procedural.
import {createOriginalStage,clamp,ease,ink,clip} from '../lizi-663-spring-verse/runtime.mjs';
import {sheetInk,sheetPaper,slotAt,focusAt,editionSize} from './broadsheet.mjs';
import {mountGazette3D} from './gazetteScene3d.mjs';
export const defaults=Object.freeze({transparentBackground:false,opacity:1,quality:'high',palette:'cover',paperTone:'ivory',camStyle:'cinema',markStyle:'highlight',grain:.65,shake:false});
function painter(f){
 const {g,w,h,safe,cfg,theme,idx,time,age,still,ctx,transparent,showText}=f;
 const lines=Array.isArray(ctx.lines)?ctx.lines:[],start=Math.max(0,Math.floor(Math.max(0,idx)/editionSize)*editionSize),slot=slotAt(Math.max(0,idx)),prior=slotAt(Math.max(0,idx-1));
 const pageW=Math.min(w*.90,h*.88*1.46),pageH=pageW/1.46,center=([x,y])=>[(x-.5)*pageW,(y-.5)*pageH];
 const curr=center(focusAt(Math.max(0,idx),lines)),first=idx<0||idx%editionSize===0,prev=first?[0,0]:center(focusAt(idx-1,lines)),cinema=cfg.camStyle==='cinema';
 const enter=still?1:ease(age/Math.min(cinema?1.26:.88,Math.max(.55,Number(lines[idx]?.endTime||0)-Number(lines[idx]?.startTime||0))*.68));
 const next=Number(lines[idx+1]?.startTime),turning=!still&&idx>=0&&(idx+1)%editionSize===0&&Number.isFinite(next)?ease((time-(next-.92))/.92):0;
 const focus=Math.max(1.24,Math.min(cinema?3.20:2.65,safe.width/(pageW*.405)*.91,safe.height/(pageH*.19)*.85));
 const zoom=1+((first?enter:1)*(focus-1))*(1-turning),tx=(prev[0]+(curr[0]-prev[0])*enter)*(1-turning),ty=(prev[1]+(curr[1]-prev[1])*enter)*(1-turning);
 if(!transparent&&!ctx.getSurface?.()?.hostBackground){g.fillStyle=ink(theme.bg);g.fillRect(0,0,w,h)}
 const scene={...f,w:pageW,h:pageH,lines,start,showText};
 const transform=()=>{g.translate(safe.left+safe.width/2,safe.top+safe.height/2);g.rotate(((first?0:prior[7])+((slot[7]||0)-(first?0:prior[7]))*enter)*(cinema?1:.45)*(1-turning)-.010);g.scale(zoom,zoom);g.translate(-pageW/2-tx,-pageH/2-ty)};
 g.globalAlpha=clamp(cfg.opacity,.2,1);g.save();transform();g.fillStyle='rgba(24,20,16,.23)';g.fillRect(2,4,pageW,pageH);sheetPaper(scene);g.restore();
 clip(g,safe,()=>{g.save();transform();sheetInk(scene);g.restore()});
}
export default function activate(host){
 const makeFallback=ctx=>{let entry;createOriginalStage({registries:{visualizers:{register:v=>{entry=v}}}},'lizi-665-color-gazette',defaults,f=>painter({...f,ctx}),{cover:true});return entry};const fallback=makeFallback(null);
 host.registries.visualizers.register({...fallback,mount(container,ctx){
  let clean3d=null,clean2d=null,stopped=false,usingFallback=false;
  const useFallback=reason=>{if(stopped||usingFallback)return;usingFallback=true;clean3d?.();clean3d=null;clean2d=makeFallback(ctx).mount(container,ctx);
   const canvas=container.querySelector('canvas');if(canvas){canvas.dataset.gazetteRenderer='canvas2d-fallback';canvas.dataset.gazetteFallbackReason=String(reason||'webgl2_unavailable')}
  };
  try{clean3d=mountGazette3D(container,ctx,defaults,useFallback)}catch(error){useFallback(error?.message||'webgl2_unavailable')}
  return ()=>{stopped=true;clean3d?.();clean2d?.();clean3d=clean2d=null};
 }});
}
