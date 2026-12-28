// SPDX-License-Identifier: AGPL-3.0-or-later
import {clamp,ease,ink,rgbMix,setFont,lyricGlyphs,clip} from '../lizi-663-spring-verse/runtime.mjs';
// Deterministic per-line compositions: actual song time controls highlight and entry.
// The changing reading compositions never alter the host's independent physical background.
const modes=['strip','vertical','center','lower'];
export function layoutFor(index){
  if(index<0)return {kind:'none',side:'left',cycle:0};
  const cycle=Math.floor(index/4),kind=modes[index%4];
  return {kind,side:kind==='vertical'&&cycle%2===0?'right':'left',cycle};
}
function measure(g,items,size,font,weight,gap,maxW,maxRows,maxH){
  const source=items.map(x=>x.char);
  let px=Math.max(1,size),rows=[],step=px*1.19;
  for(let pass=0;pass<20;pass++){
    setFont(g,px,weight,font);step=px*1.23;
    const widths=source.map(char=>Math.max(px*.15,g.measureText(char).width)+px*gap);
    const total=widths.reduce((a,b)=>a+b,0);
    const count=Math.max(1,Math.ceil(total/maxW)),limit=count>1?Math.min(maxW,total/count*1.14):maxW;
    rows=[];let current=[],used=0;
    for(let i=0;i<source.length;i++){
      const width=widths[i];if(current.length&&used+width>limit){rows.push({items:current,width:used-px*gap});current=[];used=0;}
      if(!current.length&&/^\s+$/.test(source[i]))continue;
      current.push({index:i,x:used+(width-px*gap)*.5,width:width-px*gap});used+=width;
    }
    if(current.length)rows.push({items:current,width:used-px*gap});
    if((rows.length<=maxRows&&rows.length*step<=maxH)||px<=7)break;
    px*=.87;
  }
  return {rows,px,step};
}
function geometry(g,glyphs,r,font,weight,scale,descriptor,rear){
  const {kind,side,cycle}=descriptor,min=Math.min(r.width,r.height),w=r.width,h=r.height;
  const x0=r.left,y0=r.top,compact=w<280||h<220;
  if(kind==='vertical'){
    const chars=glyphs.map((x,i)=>({char:x.char,index:i})).filter(x=>!/^\s+$/u.test(x.char)),maxH=h*.66;
    let slot=Math.max(9,min*(compact?.10:rear?.067:.046)*scale);
    let columns=Math.max(1,Math.ceil(chars.length*slot/maxH));
    columns=Math.min(compact?3:4,columns);
    const rows=Math.ceil(chars.length/columns);slot=Math.min(slot,maxH/Math.max(1,rows));
    const px=slot*.81,cell=Math.max(px*1.16,slot),pad=Math.max(2,px*.20),boxW=columns*cell+pad*2,boxH=rows*slot+pad*2;
    const x=side==='right'?x0+w-w*.053-boxW:x0+w*.053;
    const y=clamp(y0+h*.49-boxH*.5,y0+h*.14,y0+h*.84-boxH);
    const slots=chars.map((c,i)=>{
      const col=Math.floor(i/rows),row=i%rows;
      return {index:c.index,x:x+pad+cell*(columns-col-.5),y:y+pad+slot*(row+.5),width:px};
    });
    return {kind,side,px,slots,box:{x,y,w:boxW,h:boxH},vertical:true};
  }
  const isStrip=kind==='strip',isCenter=kind==='center';
  const preferred=isStrip?min*(compact?.090:rear?.055:.027):isCenter?min*(compact?.17:rear?.158:(cycle%2===0?.141:.105)):min*(compact?.118:rear?.095:.070);
  const maxW=w*(isStrip?.75:isCenter?.94:.88),maxH=h*(isStrip?.21:isCenter?.55:.32);
  const letterGap=isCenter?.005:isStrip?.025:.16,maxRows=compact?3:isCenter?(rear?2:w/h>1.12?1:2):2;
  const result=measure(g,glyphs,Math.max(isStrip?10:12,preferred*scale),font,weight,letterGap,maxW,maxRows,maxH);
  const maxLineWidth=Math.max(0,...result.rows.map(row=>row.width)),pad=isCenter?0:Math.max(2,result.px*(isStrip?.27:.22));
  const boxW=Math.min(w*.95,maxLineWidth+pad*2),boxH=result.rows.length*result.step+pad*2;
  const x=isCenter?x0+(w-boxW)/2:x0+w*(isStrip?.055:.060);
  const centerY=y0+h*(isStrip?.57:isCenter?.51:.715);
  const y=clamp(centerY-boxH/2,y0+h*.10,y0+h*.87-boxH);
  const slots=result.rows.flatMap((row,i)=>row.items.map(item=>({...item,x:x+pad+item.x+(isCenter?(maxLineWidth-row.width)*.5:0),y:y+pad+result.step*(i+.5)})));
  return {kind,side,px:result.px,slots,box:{x,y,w:boxW,h:boxH},vertical:false};
}
export function lyricCompositor(){
  let key='',cache=new Map();
  function geom(g,glyphs,r,font,weight,scale,index,rear){
    const base=JSON.stringify([r,font,weight,scale,rear]);
    if(base!==key){key=base;cache.clear();}
    const descriptor=layoutFor(index),id=index+':'+glyphs.map(x=>x.char).join('');
    if(!cache.has(id)){
      if(cache.size>12)cache.delete(cache.keys().next().value);
      cache.set(id,geometry(g,glyphs,r,font,weight,scale,descriptor,rear));
    }
    return cache.get(id);
  }
  function draw(g,glyphs,layout,theme,accent,alpha,enter,isLight){
    if(!layout||!layout.slots.length)return;
    const {box,kind,px,vertical}=layout,strip=kind==='strip',panel=kind==='vertical'||kind==='lower';
    const fg=isLight?[42,31,31]:[250,246,241],base=isLight?[46,39,38]:[242,226,206];
    g.save();g.globalAlpha*=clamp(alpha);const baseAlpha=g.globalAlpha;
    // Calm typographic arrival: the outgoing line isn't removed before this frame exists.
    if(enter>0){const dy=enter*px*(strip?.25:kind==='center'?.30:.18);g.translate(kind==='vertical'?(layout.side==='right'?1:-1)*enter*px*.24:0,kind==='vertical'?0:dy);}
    if(strip){
      g.fillStyle=ink([252,249,244],.97);g.fillRect(box.x,box.y,box.w,box.h);
      g.fillStyle=ink(accent,.76);g.fillRect(box.x-3,box.y,2,Math.max(2,px*.20));
    }else if(panel){
      g.strokeStyle=ink(fg,.42);g.lineWidth=Math.max(.6,Math.min(1,px*.03));
      g.strokeRect(box.x+.5,box.y+.5,Math.max(1,box.w-1),Math.max(1,box.h-1));
    }
    setFont(g,px,theme.weight,theme.font);g.textAlign='center';g.textBaseline='middle';
    g.shadowColor=strip?'transparent':isLight?'rgba(245,238,222,0.18)':'rgba(10,7,5,.30)';
    g.shadowBlur=strip?0:Math.max(.5,px*.035);
    for(const pos of layout.slots){
      const ch=glyphs[pos.index];if(!ch||/^\s+$/u.test(ch.char))continue;
      const progress=clamp(ch.progress);
      const current=strip?[34,27,23]:(ch.keyword?rgbMix(fg,ch.keyword,.72):fg);
      // Resting text is low-contrast but legible. The current glyph is filled only as its time advances.
      g.globalAlpha=baseAlpha*(strip?.28:(isLight?.25:.25));
      g.fillStyle=ink(strip?[89,80,76]:base,1);g.fillText(ch.char,pos.x,pos.y);
      if(progress>0){
        g.save();g.globalAlpha=baseAlpha;
        if(progress<1){
          g.beginPath();
          if(vertical)g.rect(pos.x-px*.83,pos.y-px*.68,px*1.66,px*1.36*progress);
          else g.rect(pos.x-pos.width*.52-px*.025,pos.y-px*.72,(pos.width+px*.05)*progress,px*1.44);
          g.clip();
        }
        g.fillStyle=ink(current,1);g.fillText(ch.char,pos.x,pos.y);g.restore();
      }
    }
    g.restore();
  }
  function paint(g,frame){
    const {safe:r,line,lines,index,time,staticMode,theme,scale,accent,isLight,wordColors,rear}=frame;
    if(index<0||!line)return layoutFor(index);
    const glyphs=decorate(lyricGlyphs(line,time),line,wordColors);
    // The host owns clock/source and sends document changes; layout only consumes projected text.
    if(!glyphs.length)return layoutFor(-1);
    const current=geom(g,glyphs,r,theme.font,theme.weight,scale,index,rear);
    const age=Math.max(0,time-(+line.startTime||0)),arrival=staticMode?1:ease(age/.22),previous=index>0?lines[index-1]:null;
    clip(g,r,()=>{
      if(previous&&!staticMode&&age<.22){
        const outgoing=decorate(lyricGlyphs(previous,time),previous,wordColors);
        const old=geom(g,outgoing,r,theme.font,theme.weight,scale,index-1,rear);
        if(old?.kind!==current?.kind)draw(g,outgoing,old,theme,accent,(1-arrival)*.62,0,isLight);
      }
      // No transparent blank at a new line boundary; a ghost baseline remains intentionally readable.
      draw(g,glyphs,current,theme,accent,.42+.58*arrival,1-arrival,isLight);
    });
    return {kind:current.kind,side:current.side,box:current.box,px:current.px};
  }
  return {paint,clear(){key='';cache.clear();}};
}
function decorate(glyphs,line,colors){
  const text=String(line.fullText??line.text??'').trim(),ranges=[];
  if(Array.isArray(colors))for(const value of colors.slice(0,128)){
    const needle=String(value?.word??'').trim(),h=String(value?.color??'');
    if(!needle||!/^#[\da-f]{3}(?:[\da-f]{3})?$/i.test(h))continue;
    const hex=h.length===4?h.slice(1).split('').map(s=>s+s).join(''):h.slice(1),rgb=[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16));
    let pos=0;while(pos<text.length&&ranges.length<256){const at=text.indexOf(needle,pos);if(at<0)break;ranges.push({start:at,end:at+needle.length,rgb});pos=at+needle.length;}
  }
  ranges.sort((a,b)=>(b.end-b.start)-(a.end-a.start));
  let offset=0;
  for(const ch of glyphs){const match=ranges.find(r=>offset<r.end&&offset+ch.char.length>r.start);if(match)ch.keyword=match.rgb;offset+=ch.char.length;}
  return glyphs;
}
