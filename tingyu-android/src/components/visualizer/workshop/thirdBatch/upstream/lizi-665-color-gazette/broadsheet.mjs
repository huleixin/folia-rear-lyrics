// SPDX-License-Identifier: AGPL-3.0-or-later
// Original typesetter. Song lines occupy fixed addresses in a physical broadsheet.
// The camera reads the spread; highlights are ink laid on top of stationary type.
import {clamp,ease,ink,rgbMix,texture,setFont,fitFont,split,hash,lyricGlyphs,selectCaption} from '../lizi-663-spring-verse/runtime.mjs';
// [x, y, width, height, alignment, type scale, initial ratio, camera roll]
const templates=[
 [
  [.076,.225,.37,.17,0,1.22,1.82,-.061],[.124,.435,.34,.17,.72,.91,1,.041],[.079,.66,.365,.18,0,.99,1,-.037],
  [.545,.475,.395,.17,.22,1.18,1.56,.062],[.585,.745,.355,.16,.74,.88,1,-.053],
 ],[
  [.105,.217,.352,.17,.62,.94,1,.044],[.077,.43,.39,.17,0,1.18,1.78,-.060],[.106,.671,.36,.16,.45,1.02,1,.032],
  [.544,.47,.392,.16,0,1.10,1.45,-.039],[.565,.745,.375,.16,.54,.94,1,.057],
 ],[
  [.536,.205,.392,.17,0,1.19,1.74,-.051],[.558,.44,.38,.16,.46,.97,1,.058],[.54,.69,.396,.18,.15,1.08,1.15,-.038],
  [.075,.54,.39,.17,.52,.95,1,.043],[.085,.775,.375,.16,0,1.02,1.20,-.053],
 ],
];
export const editionSize=5;
export const slotAt=index=>templates[Math.floor(Math.max(0,index)/editionSize)%templates.length][Math.max(0,index)%editionSize];
// Exact printed line addresses are fixed per edition. Estimate optical center from
// actual grapheme length and alignment; layout & camera use the same slot metadata.
export function focusAt(index,lines){
 const a=slotAt(index),line=lines[Math.max(0,index)],len=split(line?.fullText||line?.text||'').length;
 const k=clamp((Math.min(14,len)+a[6]-1)*.026*a[5]/(a[2]*1.46),.15,1);
 return [a[0]+a[2]*(a[4]*(1-k)+k*.5),a[1]+a[3]*.33];
}
const rect=(g,x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h)};
function typography(g,value,x,y,size,max,weight,font,fill){fitFont(g,value,max,size,weight,font);g.fillStyle=fill;g.fillText(value,x,y)}
function rule(g,x,y,x2,y2,color,width=.7){g.strokeStyle=color;g.lineWidth=width;g.beginPath();g.moveTo(x,y);g.lineTo(x2,y2);g.stroke()}
export function colors(f){const accent=f.palette||f.theme.accent, dark=[77,67,61];if(f.cfg.palette==='cobalt')return {dark:[44,57,86],mark:[105,190,222],muted:[103,113,133],hero:[53,97,167],rose:[214,117,159],sand:[235,183,91]};if(f.cfg.palette==='editorial')return {dark:[67,42,45],mark:[237,152,153],muted:[133,98,96],hero:[178,64,78],rose:[228,118,137],sand:[238,186,100]};return {dark:rgbMix(accent,dark,.86),mark:[235,188,99],muted:rgbMix(accent,[129,125,119],.86),hero:rgbMix(accent,[104,142,139],.78),rose:[207,124,132],sand:[222,174,92]}}
export function sheetPaper(f){const {g,w,h,cfg,noise}=f,paper=cfg.paperTone==='white'?[254,254,252]:[250,248,240];const bg=g.createLinearGradient(0,0,w,h);bg.addColorStop(0,ink(rgbMix(paper,[255,255,254],.55)));bg.addColorStop(.65,ink(paper));bg.addColorStop(1,ink(rgbMix(paper,[234,226,211],.55)));g.fillStyle=bg;g.fillRect(0,0,w,h);const crease=g.createLinearGradient(w*.477,0,w*.522,0);crease.addColorStop(0,'rgba(65,49,39,0)');crease.addColorStop(.48,'rgba(65,49,39,.075)');crease.addColorStop(.56,'rgba(255,255,255,.60)');crease.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=crease;g.fillRect(w*.477,0,w*.045,h);texture(g,noise,w,h,clamp(cfg.grain)*.17)}
function renderLyrics(f,lines,start){const {g,w,h,theme,cfg,idx,time,lyricsScale,d}=f,p=colors(f);
 const maxScale=clamp(lyricsScale,.5,2);g.textBaseline='alphabetic';g.textAlign='left';
 for(let k=0;k<editionSize;k++){
  const row=lines[start+k];if(!row)continue;const i=start+k,live=i===idx,past=i<idx, a=slotAt(i),x=a[0]*w,y=a[1]*h,bw=a[2]*w,bh=a[3]*h;
  const glyphs=lyricGlyphs(row,i===idx?time:past?Number(row.endTime)+.01:-1);if(!glyphs.length)continue;
  for(const entry of (Array.isArray(theme.raw.wordColors)?theme.raw.wordColors:[]).slice(0,128)){const word=String(entry.word||'');if(!word||!/^#[0-9a-f]{6}$/i.test(entry.color||''))continue;const pos=String(row.fullText||row.text||'').indexOf(word);if(pos>=0){let off=0;for(const ch of glyphs){if(off>=pos&&off<pos+word.length)ch.color=entry.color;off+=ch.char.length}}}
  let fs=Math.min(h*.026*maxScale*a[5],bh*.30,bw*.18),weight=Math.max(a[6]>1.36?740:590,theme.weight-85+(a[6]>1.36?125:0)), widths=[];
  for(let trial=0;trial<18;trial++){widths=glyphs.map((ch,j)=>{let s=fs*(j===0?a[6]:1);setFont(g,s,weight,theme.font);return {ch,j,s,width:g.measureText(ch.char).width+s*.01}});let total=widths.reduce((a,b)=>a+b.width,0);if(total<bw*1.8)break;fs*=.91}
  const glyphWidth=widths.reduce((sum,ch)=>sum+ch.width,0);const startX=x+Math.max(0,(bw-glyphWidth)*a[4]);let rowX=startX,base=y+fs*1.58;
  for(const thing of widths){const {ch,s,width,j}=thing;if(rowX>startX&&rowX+width>x+bw){rowX=x;base+=fs*1.37}
   // Completed portions retain a subdued press mark, active characters progress left-to-right.
   const progress=live?ch.progress:0;
   if(live&&progress>0&&cfg.markStyle!=='none'){
    const mark=ch.color||ink(p.mark,cfg.markStyle==='stamp'?.45:.70);
    g.save();g.beginPath();g.rect(rowX,base-s*.86,width*progress,s*1.0);g.clip();
    if(cfg.markStyle==='stamp'){g.strokeStyle=mark;g.lineWidth=1.5;g.strokeRect(rowX,base-s*.80,width,s*.9)}else rect(g,rowX,base-s*.82,width,s*.91,mark);g.restore();
   }
   setFont(g,s,weight,theme.font);const retained=(!live&&past&&j===0&&a[6]>1.4)?rgbMix(p.sand,p.dark,.10):null;g.fillStyle=ink(retained||(live&&progress>0||past?p.dark:p.muted),retained?.94:live?(progress>0?.95:.49):past?.70:.43);g.fillText(ch.char,rowX,base);rowX+=width;
  }
  if(live){const caption=selectCaption(row,d);if(caption){typography(g,caption,startX,Math.min(y+bh,base+fs*.80),h*.013,bw,500,theme.font,ink(p.muted,.82))}}
 }
}
export function sheetInk(f){const {g,w,h,theme,cfg,song,showText,lines,start}=f,p=colors(f),edition=Math.floor(start/editionSize),leftArt=edition%templates.length===2,tx=(leftArt?.535:.075)*w,artX=(leftArt?.075:.535)*w;
 g.textBaseline='alphabetic';g.textAlign='left';
 // Original restrained newspaper masthead, issue number and tiny registration marks.
 typography(g,'Folio / Sound',tx,h*.087,h*.060,w*.40,500,'Georgia, Times New Roman, serif',ink(p.dark,.90));
 typography(g,'MUSIC IN PRINT',tx,h*.107,h*.012,w*.40,500,theme.font,ink(p.muted,.80));
 typography(g,String(song.title||'听屿')+' / '+String(song.artist||''),tx,h*.148,h*.025,w*.40,650,theme.font,ink(p.dark,.86));
 rule(g,tx,h*.158,tx+w*.39,h*.158,ink(p.dark,.58),1);rule(g,tx,h*.162,tx+w*.39,h*.162,ink(p.dark,.22),.55);
 typography(g,String(edition+1).padStart(2,'0')+'  /  LYRICS PRESS',artX,h*.065,h*.017,w*.41,600,theme.font,ink(p.muted,.88));
 rule(g,artX,h*.079,artX+w*.405,h*.079,ink(p.dark,.30));
 // The upper facing-page is our own feature illustration. Extracted actual
 // cover swatches drive the palette; no protected art is copied to this layout.
 const bx=artX,by=h*.092,bw=w*.405,bh=h*.307;
 const source=(Array.isArray(f.swatches)&&f.swatches.length?f.swatches:[p.hero,p.sand,p.rose]).slice(0,4),marks=[source[0]||p.hero,source[1]||p.sand,source[2]||p.rose,p.dark],issue=Math.floor(start/editionSize)+1;
 const seed=hash(String(song.id||song.title||'field-notes')+':'+issue),variant=seed%3;
 const paper=[245,239,222],bg=rgbMix(marks[0],paper,.45),tone=rgbMix(marks[1],paper,.12);
 rect(g,bx,by,bw,bh,ink(bg));
 g.save();g.beginPath();g.rect(bx,by,bw,bh);g.clip();
 // A bold modern-print collage: asymmetrical geometry, cropped type,
 // narrow ink bars, dot screening, image registration and original composition.
 const a=bx+bw*(variant===1?.50:.37),b=by+bh*.53,r=Math.min(bw,bh)*.46;
 g.fillStyle=ink(tone,.91);g.beginPath();g.moveTo(bx,by+bh);g.bezierCurveTo(bx+bw*.15,by+bh*.08,bx+bw*.68,by+bh*.35,bx+bw*.80,by);g.lineTo(bx+bw,by);g.lineTo(bx+bw,by+bh);g.closePath();g.fill();
 g.fillStyle=ink(marks[0],.86);g.beginPath();g.moveTo(a-r*.72,b+r*.53);g.lineTo(a+r*.17,b-r*.92);g.bezierCurveTo(a+r,b-r*.4,a+r*.81,b+r*.66,a+r*.1,b+r*.92);g.closePath();g.fill();
 g.fillStyle=ink(marks[2],.82);g.beginPath();g.ellipse(a+r*.76,b-r*.22,r*.42,r*.32,-.45,0,Math.PI*2);g.fill();
 const kern=split(String(song.title||'SOUND').trim())[0]||'S';g.save();g.translate(bx+bw*(variant===2?.73:.24),by+bh*.72);g.rotate((variant-1)*.11-.08);setFont(g,bh*.91,900,theme.font);g.fillStyle=ink(paper,.84);g.textAlign='center';g.fillText(kern,0,0);g.restore();
 const step=Math.max(4,bh*.024);g.fillStyle=ink(p.dark,.30);for(let y=by+bh*.65;y<by+bh*.95;y+=step)for(let x=bx+bw*.68;x<bx+bw*.98;x+=step){g.beginPath();g.arc(x,y,step*.13,0,Math.PI*2);g.fill()}
 rule(g,bx+bw*.055,by+bh*.89,bx+bw*.90,by+bh*.13,ink(p.dark,.40),1.3);
 rect(g,bx+bw*.049,by+bh*.046,bw*.39,bh*.075,ink(p.dark,.88));
 typography(g,'THE LISTENING ISSUE',bx+bw*.065,by+bh*.103,bh*.046,bw*.35,650,theme.font,ink(paper,.97));
 typography(g,String(issue).padStart(2,'0'),bx+bw*.86,by+bh*.86,bh*.12,bw*.12,780,theme.font,ink(p.dark,.87));
 g.restore();g.strokeStyle=ink(p.dark,.29);g.lineWidth=.8;g.strokeRect(bx,by,bw,bh);
 for(let j=0;j<4;j++)rect(g,bx+j*bw*.09,by+bh+h*.020,bw*.073,h*.016,ink(marks[j],.93));
 typography(g,'COLOUR STUDY  /  ARCHIVE NO. '+String(issue).padStart(2,'0'),bx+bw*.41,by+bh+h*.035,h*.012,bw*.57,500,theme.font,ink(p.muted,.80));
 // registration strip: small spot-colour plates rather than generic graph labels.
 const sx=bx+bw*.01,sy=by+bh+h*.043;for(let j=0;j<8;j++){rect(g,sx+j*bw*.029,sy,bw*.019,h*.004,ink(marks[j%4],.75))}
 rule(g,tx,h*.91,tx+w*.39,h*.91,ink(p.dark,.23));typography(g,'VOL. '+String(issue).padStart(2,'0')+' / TYPE REGISTER',tx,h*.93,h*.013,w*.38,550,theme.font,ink(p.muted,.75));
 for(let j=0;j<72;j++){const ht=h*(.009+(.5+.5*Math.sin(j*1.7+j*j*.013))*.024);rect(g,tx+j*w*.00535,h*.973-ht,w*.0028,ht,ink(marks[j%4],.48))}
 if(showText)renderLyrics(f,lines,start);
}
