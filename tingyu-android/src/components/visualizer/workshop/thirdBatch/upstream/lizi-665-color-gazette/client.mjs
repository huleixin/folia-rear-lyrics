// SPDX-License-Identifier: AGPL-3.0-or-later
// Independently designed moving editorial spread. Three responsive compositions rotate
// with the lyric clock, and typesetting changes scale and color by sung word.
import {createOriginalStage,clamp,ease,cubic,mix,hash,rng,ink,rgbMix,texture,glyphRows,setFont,fitFont,clip,rect} from '../lizi-663-spring-verse/runtime.mjs';
export const defaults=Object.freeze({transparentBackground:false,opacity:1,quality:'high',palette:'cover',paperTone:'ivory',camStyle:'cinema',markStyle:'highlight',grain:.65,shake:false});
function paletteOf(f){
 if(f.cfg.palette==='editorial')return {primary:[181,37,67],secondary:[221,115,66],dark:[41,37,49],warm:[241,183,104],mint:[29,147,138]};
 if(f.cfg.palette==='cobalt')return {primary:[43,81,163],secondary:[226,110,100],dark:[30,47,88],warm:[235,195,98],mint:[37,151,163]};
 const a=f.palette||f.theme.accent;return {primary:rgbMix(a,[33,105,138],.53),secondary:rgbMix(a,[225,79,153],.80),dark:rgbMix(a,[40,29,63],.82),warm:rgbMix(a,[244,175,92],.81),mint:rgbMix(a,[40,178,176],.64)};
}
function halftone(g,x,y,w,h,color,step,alpha){
 g.fillStyle=ink(color,alpha);for(let row=0;row*step<h;row++)for(let col=0;col*step<w;col++){
 const xx=x+col*step+(row%2?step*.5:0),yy=y+row*step;if(xx>=x+w)continue;
 const radius=step*(.12+.15*(.5+.5*Math.sin(col*.18+row*.14)));g.beginPath();g.arc(xx,yy,radius,0,2*Math.PI);g.fill()}
}
function artwork(f,p,paper){
 const {g,w,h,cfg,transparent,time,still,bass,noise}=f,min=Math.min(w,h),t=still?0:time;
 if(!transparent){
  const grad=g.createLinearGradient(0,0,w,h);grad.addColorStop(0,ink(paper));grad.addColorStop(.65,ink(rgbMix(paper,[226,219,194],.13)));grad.addColorStop(1,ink(rgbMix(paper,[215,174,112],.19)));g.fillStyle=grad;g.fillRect(0,0,w,h);texture(g,noise,w,h,clamp(cfg.grain,0,1)*.56);
 }
 const k=Math.max(0,f.idx)%3,wide=w>=h,step=(cfg.quality==='low'?1.6:cfg.quality==='mid'?1.22:1)*Math.max(5,min*.022);
 // Abstract corner collages live on the entire visual surface and need not avoid cameras.
 const a=k===1?.14:.86,cy=k===2?.14:.88,amp=cfg.camStyle==='cinema'?.04:.012;
 g.save();g.translate(w*a+(cfg.shake&&!still?bass*min*.009:0),h*cy);g.rotate(-.21+(still?0:amp*Math.sin(t*.40)));
 const cw=w*(wide?.30:.40),ch=h*(wide?.58:.33);
 g.fillStyle=ink(p.primary,.84);g.fillRect(-cw/2,-ch/2,cw,ch);
 g.fillStyle=ink(p.secondary,.76);g.beginPath();g.arc(cw*.08,ch*.10,cw*.32,0,2*Math.PI);g.fill();
 g.strokeStyle=ink(paper,.75);g.lineWidth=1.3;g.beginPath();g.arc(-cw*.13,-ch*.1,cw*.34,0,2*Math.PI);g.stroke();
 halftone(g,-cw/2,ch*.05,cw,ch*.44,p.dark,step,.23);g.restore();
 if(!transparent){
  g.strokeStyle=ink(p.dark,.16);g.lineWidth=.85;g.beginPath();g.moveTo(w*.50,0);g.lineTo(w*.50,h);g.stroke();
  // Printing registration crop marks in the negative space, not a static card perimeter.
  g.strokeStyle=ink(p.dark,.40);const marks=[[min*.03,min*.04],[w-min*.03,h-min*.04]];
  for(const [xx,yy] of marks){g.beginPath();g.moveTo(xx-min*.02,yy);g.lineTo(xx+min*.02,yy);g.moveTo(xx,yy-min*.02);g.lineTo(xx,yy+min*.02);g.stroke()}
 }
}
const layoutWide=[
 {blocks:[[.05,.18,.54,.24],[.09,.50,.34,.18],[.40,.63,.31,.16]],hero:[.68,.12,.32,.65],cue:[.05,.86,.60,.10]},
 {blocks:[[.44,.19,.51,.20],[.49,.44,.36,.17],[.56,.65,.38,.15]],hero:[.01,.18,.37,.65],cue:[.42,.86,.52,.10]},
 {blocks:[[.05,.17,.51,.22],[.11,.44,.34,.20],[.25,.66,.50,.16]],hero:[.57,.13,.40,.48],cue:[.05,.86,.62,.10]},
];
const layoutNarrow=[
 {blocks:[[.05,.15,.87,.19],[.09,.40,.64,.14],[.30,.55,.64,.12]],hero:[.01,.69,.85,.21],cue:[.02,.93,.93,.07]},
 {blocks:[[.04,.38,.91,.17],[.12,.59,.70,.13],[.24,.76,.72,.12]],hero:[.30,.04,.66,.31],cue:[.04,.93,.92,.07]},
 {blocks:[[.03,.18,.86,.17],[.07,.45,.49,.20],[.12,.71,.84,.15]],hero:[.55,.38,.44,.29],cue:[.02,.91,.94,.09]},
];
function area(r,b){return {left:r.left+r.width*b[0],top:r.top+r.height*b[1],width:r.width*b[2],height:r.height*b[3]}}
function painter(f){
 const {g,safe:r,cfg,theme,showText,glyphs,part,age,still,bass,previous,next,idx,song,lyricsScale}=f;
 const p=paletteOf(f),paper=cfg.paperTone==='white'?[253,252,249]:[248,241,221];g.globalAlpha=clamp(cfg.opacity,.2,1);
 artwork(f,p,paper);if(!showText)return;
 const min=Math.min(r.width,r.height),pd=Math.max(4,min*.031),wide=r.width>r.height*1.20,k=Math.max(0,idx)%3;
 const frame={left:r.left+pd,top:r.top+pd,width:r.width-2*pd,height:r.height-2*pd};
 const layout=(wide?layoutWide:layoutNarrow)[k],heroBox=area(frame,layout.hero);
 clip(g,r,()=>{
  const m=still?0:(1-ease(age/(cfg.camStyle==='cinema'?.6:.36)))*min*.04;
  g.textBaseline='top';g.textAlign='left';let tiny=Math.max(5,min*.026);setFont(g,tiny,620,theme.font);g.fillStyle=ink(p.dark,.68);
  const title=String(song.title||'COLOR GAZETTE');
  fitFont(g,title,frame.width*.64,tiny,620,theme.font);g.fillText(title,frame.left+frame.width*.025,frame.top+frame.height*.022);
  g.strokeStyle=ink(p.dark,.24);g.lineWidth=.7;g.beginPath();g.moveTo(frame.left+frame.width*.025,frame.top+frame.height*.075);g.lineTo(frame.left+frame.width*.65,frame.top+frame.height*.075);g.stroke();
  if(!glyphs.length)return;
  const heroGlyph=glyphs.find(x=>x.progress>0&&x.progress<1)||glyphs.filter(x=>x.progress>=1).slice(-1)[0]||glyphs[0];
  // The colored printed feature is an independent layer; word changes drive its main character.
  const H=heroBox;g.save();rect(g,H.left,H.top,H.width,H.height,1);g.clip();
  g.fillStyle=ink(k===1?p.secondary:p.primary,.96);g.fillRect(H.left,H.top,H.width,H.height);
  g.fillStyle=ink(p.warm,.91);g.beginPath();g.arc(H.left+H.width*.92,H.top+H.height*.80,Math.min(H.width,H.height)*.49,0,2*Math.PI);g.fill();
  g.fillStyle=ink(k===2?p.mint:p.secondary,.77);g.beginPath();g.moveTo(H.left,H.top+H.height*.62);g.lineTo(H.left+H.width,H.top+H.height*.40);g.lineTo(H.left+H.width,H.top+H.height);g.lineTo(H.left,H.top+H.height);g.closePath();g.fill();
  const step=Math.max(3,min*.022*(cfg.quality==='low'?1.52:1));halftone(g,H.left+H.width*.48,H.top+H.height*.52,H.width*.51,H.height*.48,p.dark,step,.22);
  g.strokeStyle=ink(paper,.80);g.lineWidth=1;g.beginPath();g.arc(H.left+H.width*.28,H.top+H.height*.42,Math.min(H.width,H.height)*.41,0,2*Math.PI);g.stroke();
  const hs=Math.min(H.height*.88,H.width*.84),osc=still?0:Math.sin(clamp(heroGlyph.progress)*Math.PI)*hs*.065;
  fitFont(g,heroGlyph.char,H.width*.85,hs,Math.max(840,theme.weight),theme.font);g.textAlign='center';g.textBaseline='middle';g.fillStyle=ink([251,246,231],.98);
  g.fillText(heroGlyph.char,H.left+H.width*.46,H.top+H.height*.47+osc-m*.4);
  setFont(g,Math.max(5,Math.min(min*.029,H.height*.12)),600,'monospace');g.textAlign='left';g.textBaseline='bottom';g.fillStyle=ink(paper,.76);g.fillText('EDITION '+String(Math.max(0,idx)+1).padStart(2,'0'),H.left+H.width*.07,H.top+H.height*.94);g.restore();
  // Editorial groups deliberately vary in scale, offset, amount of whitespace, and alignment.
  // Their geometry rotates by phrase and responsive ratio rather than reusing one fixed template.
  const n=glyphs.length,cut=Math.max(1,Math.ceil(n*.36)),cut2=Math.max(cut+1,Math.ceil(n*.70));
  const chunks=[glyphs.slice(0,cut),glyphs.slice(cut,cut2),glyphs.slice(cut2)];
  for(let i=0;i<3;i++){
   const group=chunks[i];if(group.length===0)continue;const b=area(frame,layout.blocks[i]);
   const inset=Math.max(1,min*.013),sz=Math.min(b.height*(i===0?.82:i===1?.69:.62),b.width*(i===0?.30:.23))*lyricsScale;
   const meta=glyphRows(g,group,b.width-2*inset,b.height*.88,Math.max(6,sz),i===0?Math.max(theme.weight,780):Math.max(560,theme.weight-70),theme.font,.005,3);
   const rowH=meta.size*1.10,y0=b.top+b.height*.50-rowH*(meta.rows.length-1)/2;
   g.save();rect(g,b.left,b.top,b.width,b.height,1);g.clip();
   // Soft opaque paper scraps make the text readable with any host background.
   if(i===0){g.fillStyle=ink(paper,.94);g.fillRect(b.left,b.top,b.width,b.height)}
   else if((i+k)%2===0){g.fillStyle=ink(rgbMix(paper,p.warm,.17),.94);g.fillRect(b.left,b.top+b.height*.15,b.width*.94,b.height*.70)}
   const weight=i===0?Math.max(theme.weight,780):Math.max(560,theme.weight-70);
   meta.rows.forEach((row,ri)=>{
    let x=b.left+inset+(i===2?Math.min(b.width*.1,(b.width-row.width)/2):0);
    for(const ch of row.items){
     const current=ch.index===heroGlyph.index,lit=ch.progress>0,dy=still?0:Math.min(meta.size*.11,m*.24)*(i%2?-1:1);
     g.save();g.textBaseline='middle';g.textAlign='left';setFont(g,meta.size,weight,theme.font);
     if(lit&&cfg.markStyle==='highlight'){g.fillStyle=ink(current?p.warm:i===0?p.secondary:p.mint,current?.83:.30);g.fillRect(x-1,y0+ri*rowH+dy-meta.size*.08,ch.width+1,meta.size*.39)}
     if(cfg.markStyle==='stamp'&&lit){g.strokeStyle=ink(current?p.secondary:p.primary,.77);g.lineWidth=current?1.8:.8;g.beginPath();g.moveTo(x,y0+ri*rowH+meta.size*.43+dy);g.lineTo(x+ch.width-1,y0+ri*rowH+meta.size*.43+dy);g.stroke();}
     g.fillStyle=ink(lit&&ch.keyword?ch.keyword:current?p.secondary:lit?i===0?p.dark:p.primary:rgbMix(p.dark,paper,.48),.98);
     g.fillText(ch.char,x,y0+ri*rowH+dy);g.restore();x+=ch.width;
    }
   });g.restore();
   // Each group has a separate fine print register mark.
   g.strokeStyle=ink(i%2?p.secondary:p.primary,.52);g.lineWidth=.65;g.beginPath();g.moveTo(b.left,b.top+b.height*.94);g.lineTo(b.left+b.width*.15,b.top+b.height*.94);g.stroke();
  }
  const cue=part||next||previous,footer=area(frame,layout.cue);
  if(cue){g.fillStyle=ink(p.dark,.77);g.textBaseline='middle';g.textAlign='left';fitFont(g,cue,footer.width,Math.min(min*.035,footer.height*.52)*(part?(f.d.subtitleFontScale??1):1),580,theme.font);g.fillText(cue,footer.left,footer.top+footer.height*.46);}
 });
}
export default function activate(host){createOriginalStage(host,'lizi-665-color-gazette',defaults,painter,{cover:true})}
