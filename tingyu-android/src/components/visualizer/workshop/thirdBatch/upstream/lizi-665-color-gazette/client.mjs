// SPDX-License-Identifier: AGPL-3.0-or-later
// Original moving magazine artwork: cropped editorial spread, ink registers, paper folds,
// and a camera coupled to the lyric clock. The illustration is entirely procedural.
import {createOriginalStage,clamp,ease,cubic,mix,hash,ink,rgbMix,texture,glyphRows,setFont,fitFont,clip,rect} from '../lizi-663-spring-verse/runtime.mjs';
import {mountGazette3D} from './gazetteScene3d.mjs';
export const defaults=Object.freeze({transparentBackground:false,opacity:1,quality:'high',palette:'cover',paperTone:'ivory',camStyle:'cinema',markStyle:'highlight',grain:.65,shake:false});
function paletteOf(f){
 if(f.cfg.palette==='editorial')return {primary:[182,44,68],secondary:[217,72,108],dark:[59,43,68],warm:[239,150,91],mint:[36,157,158],ink:[60,76,92]};
 if(f.cfg.palette==='cobalt')return {primary:[24,82,166],secondary:[231,91,145],dark:[44,37,87],warm:[242,166,85],mint:[60,191,199],ink:[43,94,145]};
 const a=f.palette||f.theme.accent;return {primary:rgbMix(a,[25,109,139],.72),secondary:rgbMix(a,[238,88,173],.92),dark:rgbMix(a,[65,39,86],.92),warm:rgbMix(a,[246,154,98],.92),mint:rgbMix(a,[60,203,198],.86),ink:rgbMix(a,[53,74,102],.80)};
}
function halftone(g,x,y,w,h,color,step,alpha){
 if(w<=0||h<=0)return;g.save();g.beginPath();g.rect(x,y,w,h);g.clip();
 g.fillStyle=ink(color,alpha);
 for(let yy=y,row=0;yy<y+h+step;yy+=step,row++)for(let xx=x+(row%2?step/2:0),col=0;xx<x+w+step;xx+=step,col++){
  const radius=step*(.105+.195*(.5+.5*Math.sin(col*.16+row*.12)));g.beginPath();g.arc(xx,yy,radius,0,2*Math.PI);g.fill()
 }
 g.restore();
}
function camera(f,local=false){
 const {safe:r,w,h,cfg,time,still,age,bass,idx,glyphs}=f,min=Math.min(local?r.width:w,local?r.height:h);
 const cinematic=cfg.camStyle==='cinema',k=Math.max(0,idx)%3;
 const progress=glyphs.length?glyphs.reduce((sum,x)=>sum+x.progress,0)/glyphs.length:0;
 const angle=[-.057,.045,-.026][k]+(still?0:Math.sin(time*.31)* (cinematic?.019:.006));
 const zoom=1+(cinematic?.062:.023)*(still?.5:ease(progress));
 const drift=(still?0:Math.sin(time*.48)*(cinematic?.025:.008))*min+(k-1)*min*.008;
 const lift=(still?0:Math.cos(time*.35)*(cinematic?.018:.006))*min;
 const beat=cfg.shake&&!still?bass*min*.007*Math.sin(time*41):0;
 const cx=local?r.left+r.width/2:w/2,cy=local?r.top+r.height/2:h/2;
 f.g.translate(cx+drift+beat,cy+lift);f.g.rotate(angle);f.g.transform(zoom,-.013*(k-1),.024*(k-1),zoom,0,0);f.g.translate(-cx,-cy);
}
function drawPaper(f,p,paper){
 const {g,w,h,cfg,transparent,noise,idx}=f,min=Math.min(w,h),k=Math.max(0,idx)%3,dots=Math.max(3,min*.0128*(cfg.quality==='low'?1.70:cfg.quality==='mid'?1.25:1));
 const grain=clamp(cfg.grain,0,1);
 if(!transparent){
  // Full background stays opaque. Two very large sheets reach past the viewport so the
  // camera exposes real-looking paper margins, folds and subtle out-of-frame shadows.
  const bg=g.createLinearGradient(0,0,w,h);bg.addColorStop(0,ink(rgbMix(paper,[210,205,194],.11)));bg.addColorStop(.52,ink(paper));bg.addColorStop(1,ink(rgbMix(paper,[215,181,142],.23)));g.fillStyle=bg;g.fillRect(0,0,w,h);
  g.save();camera(f,false);
  g.fillStyle=ink(rgbMix(paper,[200,184,160],.27));g.fillRect(-w*.12,h*.035,w*1.20,h*1.10);
  g.shadowColor='rgba(68,48,57,.22)';g.shadowBlur=min*.033;g.shadowOffsetY=min*.015;
  g.fillStyle=ink(paper);g.fillRect(-w*.03,-h*.10,w*1.12,h*1.20);g.shadowBlur=0;g.shadowOffsetY=0;
  const split=k===1?w*.34:w*.68;const fold=g.createLinearGradient(split-w*.027,0,split+w*.036,0);
  fold.addColorStop(0,'rgba(102,77,48,0)');fold.addColorStop(.43,'rgba(106,91,69,.085)');fold.addColorStop(.50,'rgba(98,74,60,.15)');fold.addColorStop(.65,'rgba(255,255,252,.76)');fold.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle=fold;g.fillRect(split-w*.027,-h*.10,w*.063,h*1.25);
  // Paper columns, bleed-to-margin rules and crop marks are printed into the sheet.
  g.strokeStyle=ink(p.dark,.15);g.lineWidth=Math.max(.45,min*.0012);
  g.beginPath();g.moveTo(-w*.03,h*.074);g.lineTo(w*1.06,h*.074);g.moveTo(-w*.02,h*.915);g.lineTo(w*1.09,h*.915);g.stroke();
  const lineX=k===1?w*.54:w*.25;g.strokeStyle=ink(p.primary,.065);g.beginPath();g.moveTo(lineX,h*.12);g.lineTo(lineX,h*.88);g.stroke();
  // Faint marginal registers remain visible in the physical background even when the native safe area reserves camera space.
  g.strokeStyle=ink(p.primary,.075);g.lineWidth=.5;g.beginPath();for(let n=0;n<3;n++){const yy=h*(.26+n*.084);g.moveTo(w*.027,yy);g.lineTo(w*.18,yy)}g.stroke();
  g.restore();
  texture(g,noise,w,h,grain*.43);
 }
 // Large cropped printing objects move on the physical paper independently of reading
 // bounds. Their broad abstract ink shapes do not carry lyrics outside the safe area.
 g.save();camera(f,false);
 const right=k!==1,px=right?w*.80:-w*.22,py=k===2?-h*.20:h*.20;
 const pw=w*.57,ph=h*.75;
 g.fillStyle=ink(p.primary,.95);g.fillRect(px,py,pw,ph);
 g.fillStyle=ink(p.warm,.80);g.beginPath();g.arc(px+pw*.80,py+ph*.88,Math.min(pw,ph)*.45,0,2*Math.PI);g.fill();
 g.fillStyle=ink(p.mint,.63);g.beginPath();g.moveTo(px,py+ph*.76);g.lineTo(px+pw,py+ph*.51);g.lineTo(px+pw,py+ph);g.lineTo(px,py+ph);g.closePath();g.fill();
 g.strokeStyle=ink(paper,.72);g.lineWidth=Math.max(.7,min*.002);g.beginPath();g.arc(px+pw*.25,py+ph*.26,Math.min(pw,ph)*.36,0,2*Math.PI);g.stroke();
 halftone(g,px,py+ph*.58,pw,ph*.42,p.dark,dots,.22);g.restore();
}
function A(r,x,y,w,h){return {left:r.left+r.width*x,top:r.top+r.height*y,width:r.width*w,height:r.height*h}}
function glyphColor(ch,p,i,live){
 if(ch.keyword&&live)return ch.keyword;
 const inks=[p.warm,p.secondary,p.dark,p.mint,p.primary,p.dark,p.secondary];
 return live?inks[i%inks.length]:rgbMix(p.dark,[234,226,217],.65);
}
function textCall(g,char,x,y,size,weight,font,color,opacity=1){
 setFont(g,size,weight,font);g.fillStyle=ink(color,opacity);g.fillText(char,x,y);
}
function headline(f,p,paper,chars,box,style){
 if(!chars.length)return;
 const {g,theme,cfg,age,still,lyricsScale}=f,min=Math.min(box.width,box.height);
 // Each grapheme has its own press size. In a column the initial large type leads,
 // while highlighted live ink changes independently instead of scaling a uniform line.
 const active=chars.find(x=>x.progress>0&&x.progress<1);
 let fs=Math.max(7,Math.min(box.height*.68,box.width*.26)*lyricsScale);
 const factors=chars.map((ch,i)=>style===0?(i===0?1.38:(ch.index===active?.index?0.76:i%5===1?0.57:0.46)):(i===0?1.12:(ch.index===active?.index?1.04:0.82)));
 const weight=style===0?Math.max(820,theme.weight):Math.max(650,theme.weight-20),spacing=.018;
 let rows=[],row=[],used=0;const measure=(ch,size)=>{setFont(g,size,weight,theme.font);return g.measureText(ch).width+size*spacing};
 for(let pass=0;pass<20;pass++){
  rows=[];row=[];used=0;
  for(let i=0;i<chars.length;i++){const ch=chars[i],size=fs*factors[i],width=measure(ch.char,size);if(row.length&&used+width>box.width*.95){rows.push({items:row,width:used});row=[];used=0}row.push({ch,size,width,i});used+=width}
  if(row.length)rows.push({items:row,width:used});
  const needed=rows.reduce((sum,row)=>sum+Math.max(...row.items.map(t=>t.size))*1.05,0);
  if(rows.length<=3&&needed<=box.height*.90&&rows.every(row=>row.width<=box.width*.99))break;
  fs*=.89
 }
 const heights=rows.map(row=>Math.max(...row.items.map(t=>t.size))*1.12),height=heights.reduce((a,b)=>a+b,0);
 let y=box.top+(box.height-height)*.47;
 const shift=still?0:(1-cubic(age/(cfg.camStyle==='cinema'?.52:.31)))*min*.055;
 g.save();g.beginPath();g.rect(box.left,box.top,box.width,box.height);g.clip();g.textAlign='left';g.textBaseline='alphabetic';
 for(let ri=0;ri<rows.length;ri++){
  let x=box.left+box.width*(style===2?.025:0),base=y+heights[ri]*.78+shift;
  for(const it of rows[ri].items){
   const {ch,size,width,i}=it,lit=ch.progress>0,singing=ch.index===active?.index;
   const color=singing?ch.keyword||p.secondary:style===0&&lit?(ch.keyword||(i===0?p.warm:i%5===1?p.secondary:i%7===4?p.mint:p.dark)):glyphColor(ch,p,i,lit);
   if(lit&&cfg.markStyle==='highlight'&&(singing||i%4===2)){
    g.fillStyle=ink(singing?p.warm:p.mint,singing?.51:.23);g.fillRect(x,base-size*.34,width,size*.39)
   }
   if(lit&&cfg.markStyle==='stamp'){g.lineWidth=singing?1.3:.75;g.strokeStyle=ink(p.secondary,.65);g.strokeRect(x,base-size*.79,width,size*.70)}
   textCall(g,ch.char,x,base,size,weight,theme.font,color,.98);x+=width
  }
  y+=heights[ri]
 }
 g.restore();
}
function heroPrint(f,p,paper,hero,box,side){
 const {g,cfg,theme,still,age}=f,min=Math.min(box.width,box.height),dots=Math.max(3,min*.034*(cfg.quality==='low'?1.52:1));
 if(!hero)return;
 // The facing page enters the viewport halfway, and its giant colored type intentionally
 // extends across the visible paper edge. Actual text anchors remain inside reading bounds.
 g.save();g.beginPath();g.rect(box.left,box.top,box.width,box.height);g.clip();
 const xEdge=side==='left'?box.left-box.width*.21:box.left+box.width*.02,top=box.top-box.height*.07,pw=box.width*1.20,ph=box.height*1.12;
 g.fillStyle=ink(p.primary,.96);g.fillRect(xEdge,top,pw,ph);
 g.fillStyle=ink(p.warm,.91);g.beginPath();g.arc(box.left+box.width*.88,box.top+box.height*.84,min*.43,0,2*Math.PI);g.fill();
 g.fillStyle=ink(paper,.95);g.fillRect(box.left,box.top+box.height*.70,box.width,box.height*.30);
 halftone(g,box.left,box.top+box.height*.60,box.width,box.height*.40,p.dark,dots,.25);
 g.strokeStyle=ink(paper,.72);g.lineWidth=Math.max(.6,min*.006);g.beginPath();g.arc(box.left+box.width*.6,box.top+box.height*.30,min*.42,0,Math.PI*2);g.stroke();
 // Slab-scale title uses saturated ink, with the occasional crop through the facing edge.
 // No white contained icon or card appearance: the printer's letter almost fills this page.
 const desired=Math.min(box.width*1.46,box.height*.92),hs=Math.max(8,desired);
 const cx=box.left+box.width*(side==='left'?.36:.66),cy=box.top+box.height*.34;
 const osc=still?0:(1-cubic(age/.48))*min*.055;
 g.save();g.translate(cx,cy+osc);g.rotate(-.035);g.textAlign='center';g.textBaseline='middle';setFont(g,hs,Math.max(900,theme.weight),theme.font);
 g.fillStyle=ink(hero.keyword||p.secondary,.99);g.fillText(hero.char,0,0);g.restore();
 g.strokeStyle=ink(p.dark,.26);g.lineWidth=.7;g.beginPath();g.moveTo(box.left+box.width*.05,box.top+box.height*.81);g.lineTo(box.left+box.width*.97,box.top+box.height*.81);g.stroke();
 g.textAlign='left';g.textBaseline='middle';fitFont(g,'MUSIC / EDITION '+String(Math.max(0,f.idx)+1).padStart(2,'0'),box.width*.90,Math.max(5,min*.073),700,theme.font);g.fillStyle=ink(p.dark,.70);g.fillText('MUSIC / EDITION '+String(Math.max(0,f.idx)+1).padStart(2,'0'),box.left+box.width*.06,box.top+box.height*.90);
 g.restore();
}
function printNote(f,p,content,box,style){
 const {g,theme,safe}=f;if(!content)return;
 const size=Math.max(5,Math.min(box.height*.34,box.width*.14,Math.min(safe.width,safe.height)*.051));
 const weight=style===0?650:540;
 g.save();g.beginPath();g.rect(box.left,box.top,box.width,box.height);g.clip();g.textBaseline='top';g.textAlign='left';g.fillStyle=ink(style===0?p.dark:p.ink,style===0?.84:.67);
 // Editorial body copy is deliberately much smaller than the headline. Latin words
 // remain whole, rather than breaking an artist name into arbitrary single letters.
 if(/^[\x00-\x7f\s]+$/.test(content)&&/\s/.test(content)){
  let fs=size,rows=[];for(let pass=0;pass<12;pass++){
   setFont(g,fs,weight,theme.font);rows=[];let part='';
   for(const word of content.trim().split(/\s+/)){if(part&&g.measureText(part+' '+word).width>box.width*.97){rows.push(part);part=word}else part+=(part?' ':'')+word}
   if(part)rows.push(part);if(rows.length<=3&&rows.length*fs*1.16<=box.height*.90&&rows.every(x=>g.measureText(x).width<=box.width))break;fs*=.86;
  }
  setFont(g,fs,weight,theme.font);rows.forEach((line,i)=>g.fillText(line,box.left,box.top+i*fs*1.16));
 }else{
  const rows=glyphRows(g,Array.from(content).map((char,index)=>({char,index})),box.width*.97,box.height*.86,size,weight,theme.font,.0,3);
  setFont(g,rows.size,weight,theme.font);rows.rows.forEach((row,i)=>g.fillText(row.items.map(ch=>ch.char).join(''),box.left,box.top+i*rows.size*1.17));
 }
 g.restore()
}
function painter(f){
 const {g,w,h,safe:r,cfg,theme,showText,glyphs,part,age,still,idx,song,previous,next}=f;
 const p=paletteOf(f),paper=cfg.paperTone==='white'?[253,253,251]:[251,247,235];
 g.globalAlpha=clamp(cfg.opacity,.2,1);drawPaper(f,p,paper);if(!showText)return;
 const min=Math.min(r.width,r.height),pad=Math.max(3,min*.035),wide=r.width>r.height*1.18,k=Math.max(0,idx)%3;
 // The reading-plane inset absorbs the camera excursion, and a physical safe clip
 // protects even oversized typography on a rear display.
 const page={left:r.left+pad,top:r.top+pad,width:r.width-2*pad,height:r.height-2*pad};
 clip(g,r,()=>{
  g.save();camera(f,true);
  const left=k===1,poster=wide?(left?A(page,.018,.14,.31,.78):A(page,.70,.025,.29,.91)):(k===1?A(page,.08,.035,.85,.35):A(page,.43,.50,.56,.42));
  const main=wide?(left?A(page,.39,.12,.56,.27):A(page,.025,.14,.64,.31)):k===1?A(page,.03,.42,.91,.23):A(page,.015,.13,.91,.31);
  const c1=wide?(left?A(page,.41,.46,.25,.21):A(page,.04,.54,.30,.23)):k===1?A(page,.035,.67,.44,.18):A(page,.015,.46,.40,.24);
  const c2=wide?(left?A(page,.70,.49,.27,.20):A(page,.39,.50,.28,.25)):k===1?A(page,.52,.66,.44,.18):A(page,.015,.73,.40,.14);
  const footer=wide?(left?A(page,.39,.82,.56,.10):A(page,.04,.82,.63,.10)):A(page,.03,.91,.92,.07);
  const mast=wide?(left?A(page,.39,.03,.56,.09):A(page,.025,.028,.60,.085)):k===1?A(page,.02,.37,.95,.05):A(page,.025,.03,.93,.09);
  const title=String(song.title||'COLOR GAZETTE');
  g.textAlign='left';g.textBaseline='top';fitFont(g,title,mast.width*.92,Math.max(6,min*.036),720,theme.font);g.fillStyle=ink(p.dark,.68);g.fillText(title,mast.left,mast.top);
  const cap=String(song.artist||'');
  if(cap){fitFont(g,cap,mast.width*.90,Math.max(5,min*.022),520,theme.font);g.fillStyle=ink(p.ink,.60);g.fillText(cap,mast.left,mast.top+mast.height*.50)}
  g.strokeStyle=ink(p.dark,.36);g.lineWidth=.65;g.beginPath();g.moveTo(mast.left,mast.top+mast.height);g.lineTo(mast.left+mast.width,mast.top+mast.height);g.stroke();
  if(!glyphs.length){g.restore();return}
  const hero=glyphs.find(x=>x.progress>0&&x.progress<1)||glyphs.filter(x=>x.progress>=1).slice(-1)[0]||glyphs[0];
  // Print page first, then freely positioned typography on the facing page.
  heroPrint(f,p,paper,hero,poster,left?'left':'right');
  // Whole current phrase is printed as one headline with a single dominant initial.
  // The secondary columns carry actual preceding and following context at a true small-print scale.
  headline(f,p,paper,glyphs,main,0);
  printNote(f,p,previous||String(song.artist||''),c1,0);
  printNote(f,p,next||String(song.title||''),c2,1);
  // Fine typographical rails & staggered caption columns evoke actual printed hierarchy.
  for(const [i,b] of [main,c1,c2].entries()){g.strokeStyle=ink(i===0?p.secondary:p.primary,.27);g.lineWidth=.7;g.beginPath();g.moveTo(b.left,b.top+b.height*.96);g.lineTo(b.left+b.width*(i===0?.51:.34),b.top+b.height*.96);g.stroke()}

  if(part)printNote(f,p,part,footer,1);
  else if(!wide)printNote(f,p,next||previous,footer,1);
  g.restore();
 });
}
// Printable sheets rendered into independent local textures. In the 3D path they
// are projected on several real meshes; this function does not imitate the camera.
function drawPrintLayer(name,f){
 const {g,w,h,cfg,theme,noise,showText,glyphs,part,previous,next,song,wide,mirror}=f,p=paletteOf(f),paper=cfg.paperTone==='white'?[253,253,251]:[251,247,235],min=Math.min(w,h);
 if(name==='shadow'){
  const grad=g.createRadialGradient(w*.5,h*.5,min*.10,w*.5,h*.5,Math.max(w,h)*.62);grad.addColorStop(0,'rgba(39,29,50,.70)');grad.addColorStop(.62,'rgba(39,29,50,.33)');grad.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=grad;g.fillRect(0,0,w,h);return
 }
 if(name==='backing'){
  const bg=g.createLinearGradient(0,0,w,h);bg.addColorStop(0,ink(rgbMix(paper,[215,205,188],.18)));bg.addColorStop(.46,ink(paper));bg.addColorStop(1,ink(rgbMix(paper,[216,190,156],.27)));g.fillStyle=bg;g.fillRect(0,0,w,h);texture(g,noise,w,h,clamp(cfg.grain,0,1)*.40);
  g.strokeStyle=ink(p.dark,.14);g.lineWidth=.7;g.beginPath();
  for(const y of [h*.12,h*.31,h*.58,h*.88]){g.moveTo(w*.05,y);g.lineTo(w*.96,y)}
  for(const x of [w*.13,w*.47,w*.70,w*.93]){g.moveTo(x,h*.05);g.lineTo(x,h*.95)}g.stroke();
  const step=Math.max(5,min*.023*(cfg.quality==='low'?1.6:1));
  g.fillStyle=ink(p.primary,.89);g.fillRect(w*.84,h*.16,w*.19,h*.72);g.fillStyle=ink(p.warm,.79);g.beginPath();g.arc(w*.94,h*.71,min*.23,0,2*Math.PI);g.fill();
  halftone(g,w*.84,h*.57,w*.22,h*.31,p.dark,step,.23);return
 }
 if(name==='poster'){
  const hero=showText&&(glyphs.find(x=>x.progress>0&&x.progress<1)||glyphs.filter(x=>x.progress>=1).slice(-1)[0]||glyphs[0]);
  if(hero){heroPrint(f,p,paper,hero,{left:0,top:0,width:w,height:h},mirror?'left':'right');}
  else{g.fillStyle=ink(p.primary,.96);g.fillRect(0,0,w,h);g.fillStyle=ink(p.secondary,.84);g.beginPath();g.arc(w*.63,h*.34,min*.32,0,2*Math.PI);g.fill();g.fillStyle=ink(p.warm,.88);g.beginPath();g.arc(w*.87,h*.77,min*.30,0,2*Math.PI);g.fill();halftone(g,0,h*.67,w,h*.33,p.dark,Math.max(4,min*.027),.28)}
  return
 }
 const grad=g.createLinearGradient(0,0,w,h);grad.addColorStop(0,ink(rgbMix(paper,[255,255,253],.63)));grad.addColorStop(.68,ink(paper));grad.addColorStop(1,ink(rgbMix(paper,[215,194,166],.19)));g.fillStyle=grad;g.fillRect(0,0,w,h);
 texture(g,noise,w,h,clamp(cfg.grain,0,1)*.42);
 const crease=g.createLinearGradient(w*.91,0,w,0);crease.addColorStop(0,'rgba(255,255,255,0)');crease.addColorStop(.48,'rgba(101,78,55,.11)');crease.addColorStop(.60,'rgba(255,252,241,.73)');crease.addColorStop(1,'rgba(155,129,96,.18)');g.fillStyle=crease;g.fillRect(w*.91,0,w*.09,h);
 g.strokeStyle=ink(p.dark,.20);g.lineWidth=.8;g.beginPath();g.moveTo(w*.045,h*.025);g.lineTo(w*.045,h*.965);g.moveTo(w*.04,h*.91);g.lineTo(w*.91,h*.91);g.stroke();
 if(!showText)return;
 const page={left:w*.06,top:h*.055,width:w*.85,height:h*.88};
 const title=String(song.title||'COLOR GAZETTE'),artist=String(song.artist||'');
 const mast=wide?(mirror?A(page,.07,.01,.89,.10):A(page,0,.01,.90,.10)):mirror?A(page,.02,.23,.88,.10):A(page,.01,.01,.92,.10);
 g.textAlign='left';g.textBaseline='top';fitFont(g,title,mast.width*.95,Math.max(7,min*.039),720,theme.font);g.fillStyle=ink(p.dark,.70);g.fillText(title,mast.left,mast.top);
 if(artist){fitFont(g,artist,mast.width,.60*Math.max(7,min*.04),530,theme.font);g.fillStyle=ink(p.ink,.64);g.fillText(artist,mast.left,mast.top+mast.height*.44)}
 g.strokeStyle=ink(p.dark,.30);g.beginPath();g.moveTo(mast.left,mast.top+mast.height);g.lineTo(mast.left+mast.width,mast.top+mast.height);g.stroke();
 if(!glyphs.length)return;
 const main=wide?(mirror?A(page,.08,.17,.85,.29):A(page,.02,.16,.89,.29)):mirror?A(page,.02,.36,.91,.24):A(page,.01,.16,.95,.31);
 const c1=wide?(mirror?A(page,.08,.53,.38,.18):A(page,.04,.51,.38,.20)):mirror?A(page,.055,.65,.43,.19):A(page,.02,.50,.36,.16);
 const c2=wide?(mirror?A(page,.50,.58,.43,.18):A(page,.48,.54,.42,.20)):mirror?A(page,.51,.66,.42,.18):A(page,.025,.72,.34,.12);
 const footer=wide?A(page,.04,.83,.88,.10):A(page,.02,.91,.91,.08);
 headline(f,p,paper,glyphs,main,0);printNote(f,p,previous||artist,c1,0);printNote(f,p,next||title,c2,1);printNote(f,p,part||'',footer,1);
 for(const [i,b] of [main,c1,c2].entries()){g.strokeStyle=ink(i===0?p.secondary:p.primary,.24);g.lineWidth=.65;g.beginPath();g.moveTo(b.left,b.top+b.height*.96);g.lineTo(b.left+b.width*(i===0?.48:.33),b.top+b.height*.96);g.stroke()}
}
export default function activate(host){
 let fallback;createOriginalStage({registries:{visualizers:{register:entry=>{fallback=entry}}}},'lizi-665-color-gazette',defaults,painter,{cover:true});
 host.registries.visualizers.register({...fallback,mount(container,ctx){
  let clean3d=null,clean2d=null,stopped=false,usingFallback=false;
  const useFallback=reason=>{if(stopped||usingFallback)return;usingFallback=true;clean3d?.();clean3d=null;clean2d=fallback.mount(container,ctx);
   const canvas=container.querySelector('canvas');if(canvas){canvas.dataset.gazetteRenderer='canvas2d-fallback';canvas.dataset.gazetteFallbackReason=String(reason||'webgl2_unavailable')}
  };
  try{clean3d=mountGazette3D(container,ctx,defaults,drawPrintLayer,useFallback)}catch(error){useFallback(error?.message||'webgl2_unavailable')}
  return ()=>{stopped=true;clean3d?.();clean2d?.();clean3d=clean2d=null};
 }});
}
