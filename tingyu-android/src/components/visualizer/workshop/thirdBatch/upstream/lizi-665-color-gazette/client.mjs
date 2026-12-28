// SPDX-License-Identifier: AGPL-3.0-or-later
// Original moving magazine artwork: cropped editorial spread, ink registers, paper folds,
// and a camera coupled to the lyric clock. The illustration is entirely procedural.
import {createOriginalStage,clamp,ease,ink,clip} from '../lizi-663-spring-verse/runtime.mjs';
import {sheetInk,sheetPaper,slotAt,focusAt,editionSize} from './broadsheet.mjs';
import {pageTurn} from './pageTurn.mjs';
import {mountGazette3D} from './gazetteScene3d.mjs';
export const defaults=Object.freeze({transparentBackground:false,opacity:1,quality:'high',palette:'cover',paperTone:'ivory',camStyle:'cinema',markStyle:'highlight',grain:.65,shake:false});
function painter(f){
 const {g,w,h,safe,cfg,theme,idx,time,age,still,ctx,transparent,showText}=f;
 const lines=Array.isArray(ctx.lines)?ctx.lines:[],start=Math.max(0,Math.floor(Math.max(0,idx)/editionSize)*editionSize),slot=slotAt(Math.max(0,idx)),prior=slotAt(Math.max(0,idx-1));
 const pageW=Math.min(w*.90,h*.88*1.46),pageH=pageW/1.46,center=([x,y])=>[(x-.5)*pageW,(y-.5)*pageH];
 const curr=center(focusAt(Math.max(0,idx),lines)),first=idx<0||idx%editionSize===0,prev=first?[0,0]:center(focusAt(idx-1,lines)),cinema=cfg.camStyle==='cinema';
 const earlier=first&&idx>0?pageTurn(lines,idx,Number(lines[idx]?.startTime)||0,false):null,pushDelay=earlier?Math.max(0,earlier.end-(Number(lines[idx]?.startTime)||0))+.10:0;const enter=idx<0?0:still?1:ease(Math.max(0,age-pushDelay)/Math.min(first?(cinema?.94:.70):(cinema?.66:.48),Math.max(.55,Number(lines[idx]?.endTime||0)-Number(lines[idx]?.startTime||0))*.68));
 const turn=pageTurn(lines,idx,time,still),turning=turn?turn.pull:0,phase=turn?.phase||0;g.canvas.dataset.gazettePageTurn=JSON.stringify(turn?{phase,active:phase>0&&phase<1,boundary:turn.boundary}:null);
 const focus=Math.max(1.24,Math.min(cinema?3.20:2.65,safe.width/(pageW*.405)*.91,safe.height/(pageH*.19)*.85));
 const zoom=1+((first?enter:1)*(focus-1))*(1-turning),tx=(prev[0]+(curr[0]-prev[0])*enter)*(1-turning),ty=(prev[1]+(curr[1]-prev[1])*enter)*(1-turning);
 if(!transparent&&!ctx.getSurface?.()?.hostBackground){g.fillStyle=ink(theme.bg);g.fillRect(0,0,w,h)}
 const scene={...f,w:pageW,h:pageH,lines,start,showText};
 const transform=()=>{g.translate((safe.left+safe.width/2)*(1-turning)+w*.5*turning,(safe.top+safe.height/2)*(1-turning)+h*.5*turning);g.rotate(((first?0:prior[7])+((slot[7]||0)-(first?0:prior[7]))*enter)*(cinema?1:.45)*(1-turning)-.010);const scale=zoom/(1+Math.sin(Math.PI*phase)*.18);g.scale(scale,scale);g.translate(-pageW/2-tx,-pageH/2-ty)};
 g.globalAlpha=clamp(cfg.opacity,.2,1);g.save();transform();g.fillStyle='rgba(24,20,16,.23)';g.fillRect(2,4,pageW,pageH);sheetPaper(scene);g.restore();
 if(!turn||phase===0){clip(g,safe,()=>{g.save();transform();sheetInk(scene);g.restore()});return}
 const nextScene={...scene,start:turn.boundary,idx:idx>=turn.boundary?idx:turn.boundary-1},oldScene={...scene,start:turn.boundary-editionSize,idx:Math.min(idx,turn.boundary-1)};
 if(phase>=1){clip(g,safe,()=>{g.save();transform();sheetInk(nextScene);g.restore()});return}
 // Same stationary base spread, with the moving leaf represented by projected
 // columns rather than falsely claiming GPU perspective. Safe ink clip applies
 // to base ink and both sides of the curled leaf independently.
 clip(g,safe,()=>{g.save();transform();
  clip(g,{left:0,top:0,width:pageW*.5,height:pageH},()=>sheetInk(oldScene));
  clip(g,{left:pageW*.5,top:0,width:pageW*.5,height:pageH},()=>sheetInk(nextScene));g.restore()});
 const cache=f.pageCache;
 function image(which,whichScene,paper){
  const key=which+':'+Math.round(pageW)+':'+Math.round(pageH)+':'+whichScene.song.id+':'+whichScene.start+':'+whichScene.idx+':'+whichScene.theme.accent+':'+whichScene.cfg.palette+':'+whichScene.cfg.paperTone+':'+whichScene.showText+':'+whichScene.lyricsScale;
  let item=cache.get(which);if(!item){const c=document.createElement('canvas');item={canvas:c,key:''};cache.set(which,item)}
  if(item.key===key)return item.canvas;
  const c=item.canvas;c.width=Math.max(110,Math.round(pageW));c.height=Math.max(80,Math.round(pageH));const g=c.getContext('2d');g.clearRect(0,0,c.width,c.height);
  const data={...whichScene,g,w:c.width,h:c.height};if(paper)sheetPaper(data);else sheetInk(data);item.key=key;return c;
 }
 const paper=image('paper',scene,true),oldInk=image('oldInk',oldScene,false),newInk=image('newInk',nextScene,false);
 const p=ease(phase),wave=Math.sin(Math.PI*p),n=24,strip=pageW/2/n,segments=[];let dx=0;
 for(let i=0;i<n;i++){const u=(i+.5)/n,ang=Math.PI*p+wave*(u-.42)*1.36,c=Math.cos(ang),end=dx+c*strip;
  segments.push({i,x:Math.min(dx,end)+pageW*.5,w:Math.max(.1,Math.abs(end-dx)),back:c<0,shade:.78+.20*Math.abs(c),lift:Math.sin(ang)*wave*pageH*.025});dx=end;}
 function strips(oldImage,newImage,paintShadow){g.save();transform();for(const b of segments){const image=b.back?newImage:oldImage,sw=image.width/(2*n),sx=b.back?image.width*.5-(b.i+1)*sw:image.width*.5+b.i*sw;
  g.drawImage(image,sx,0,sw,image.height,b.x,-b.lift,b.w+.6,pageH+b.lift);
  if(paintShadow){g.fillStyle='rgba(37,29,24,'+(1-b.shade)*.46+')';g.fillRect(b.x,-b.lift,b.w+.6,pageH+b.lift)}}g.restore()}
 g.save();transform();const gradient=g.createLinearGradient(pageW*.22,0,pageW*.78,0);gradient.addColorStop(0,'rgba(42,25,19,0)');gradient.addColorStop(.5,'rgba(42,25,19,'+wave*.24+')');gradient.addColorStop(1,'rgba(42,25,19,0)');g.fillStyle=gradient;g.fillRect(pageW*.22,0,pageW*.56,pageH);g.restore();
 strips(paper,paper,true);clip(g,safe,()=>strips(oldInk,newInk,false));
}
export default function activate(host){
 const makeFallback=ctx=>{let entry;const pageCache=new Map();createOriginalStage({registries:{visualizers:{register:v=>{entry=v}}}},'lizi-665-color-gazette',defaults,f=>painter({...f,ctx,pageCache}),{cover:true});return entry};const fallback=makeFallback(null);
 host.registries.visualizers.register({...fallback,mount(container,ctx){
  let clean3d=null,clean2d=null,stopped=false,usingFallback=false;
  const useFallback=reason=>{if(stopped||usingFallback)return;usingFallback=true;clean3d?.();clean3d=null;clean2d=makeFallback(ctx).mount(container,ctx);
   const canvas=container.querySelector('canvas');if(canvas){canvas.dataset.gazetteRenderer='canvas2d-fallback';canvas.dataset.gazetteFallbackReason=String(reason||'webgl2_unavailable')}
  };
  try{clean3d=mountGazette3D(container,ctx,defaults,useFallback)}catch(error){useFallback(error?.message||'webgl2_unavailable')}
  return ()=>{stopped=true;clean3d?.();clean2d?.();clean3d=clean2d=null};
 }});
}
