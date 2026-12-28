// SPDX-License-Identifier: AGPL-3.0-only
import {clamp,lerp,hashText,rgba,hexRgb} from './stageMath.mjs';
// Time-driven lyric typography. It never starts a separate animation loop.
// Each grapheme is matched to host word ranges; unmatched fragments use the containing line timing.
const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null;
function graphemes(text){
  if(segmenter)return Array.from(segmenter.segment(text),v=>({text:v.segment,offset:v.index}));
  let offset=0;return Array.from(text,v=>{const token={text:v,offset};offset+=v.length;return token;});
}
function keywordRanges(text,colors){
  const ranges=[];
  if(!Array.isArray(colors))return ranges;
  for(const entry of colors){
    const needle=String(entry?.word??'').trim(),rgb=hexRgb(entry?.color);
    if(!needle||!rgb)continue;
    const source=text.toLocaleLowerCase(),target=needle.toLocaleLowerCase();
    let at=0;
    while(at<text.length){
      const start=source.indexOf(target,at);if(start<0)break;
      const end=start+needle.length;at=end;
      if(/^[a-z0-9 ]+$/i.test(needle)&&(/[a-z0-9]/i.test(source[start-1]??'')||/[a-z0-9]/i.test(source[end]??'')))continue;
      ranges.push({start,end,rgb});
    }
  }
  // More specific overlapping phrases win.
  ranges.sort((a,b)=>(b.end-b.start)-(a.end-a.start));
  return ranges;
}
export function timedGlyphs(line,wordColors=[]){
  const text=String(line?.fullText??'').slice(0,1024);
  const glyphs=graphemes(text),ranges=[];
  let cursor=0;
  const start=Number.isFinite(line?.startTime)?line.startTime:0;
  const end=Math.max(start+0.02,Number.isFinite(line?.endTime)?line.endTime:start+1);
  for(const word of line?.words??[]){
    const raw=String(word?.text??'');
    if(!raw.trim())continue;
    let value=raw,position=text.indexOf(value,cursor);
    if(position<0){value=raw.trim();position=text.indexOf(value,cursor);}
    if(position<0)continue;
    const from=clamp(Number.isFinite(word.startTime)?word.startTime:start,start,end);
    const to=clamp(Number.isFinite(word.endTime)?word.endTime:end,from,end);
    ranges.push({left:position,right:position+value.length,from,to});
    cursor=position+value.length;
  }
  const keywords=keywordRanges(text,wordColors);
  return glyphs.map((glyph,index)=>{
    const match=ranges.find(r=>glyph.offset>=r.left&&glyph.offset<r.right);
    let from=start,to=end;
    if(match){
      const span=Math.max(1,match.right-match.left);
      from=lerp(match.from,match.to,(glyph.offset-match.left)/span);
      to=lerp(match.from,match.to,Math.min(1,(glyph.offset+glyph.text.length-match.left)/span));
    }else if(ranges.length){
      // Missing punctuation or spacing must not invent a second timeline.
      const nearest=ranges.reduce((a,b)=>Math.abs(a.right-glyph.offset)<Math.abs(b.left-glyph.offset)?a:b);
      from=to=clamp(glyph.offset<nearest.left?nearest.from:nearest.to,start,end);
    }
    return {...glyph,from,to:Math.max(from+0.02,to),index,tint:keywords.find(k=>glyph.offset>=k.start&&glyph.offset<k.end)?.rgb};
  });
}

// Finite line layout using actual host-font measurement; long lines wrap and shrink within reading safe area.
function createLayout(g,line,style){
  const {settings:s,w,h,font,weight,theme,scale,compact}=style;
  const glyphs=timedGlyphs(line,theme?.wordColors);
  if(!glyphs.length)return null;
  const maxW=Math.max(1,w*s.width/100),minDim=Math.min(w,h);
  let px=clamp(minDim*(compact?0.158:0.102)*s.size/100*scale,compact?12:10,104);
  let arranged,step,rows;
  for(let pass=0;pass<9;pass++){
    g.font=weight+' '+px+'px '+font;
    const tracking=px*s.tracking/100;
    const measured=glyphs.map(c=>({c,width:Math.max(px*0.09,g.measureText(c.text).width)*(/^\s+$/u.test(c.text)?s.spacing/100:1)+tracking}));
    const totalWidth=measured.reduce((sum,v)=>sum+v.width,0);
    const targetRows=Math.ceil(totalWidth/maxW),balanced=targetRows>1?Math.min(maxW,totalWidth/targetRows*1.12):maxW;
    let x=0,row=[],rowWidth=0;
    rows=[];
    const push=()=>{rows.push({glyphs:row,width:rowWidth});row=[];rowWidth=0;x=0;};
    for(const {c,width} of measured){
      const blank=/^\s+$/u.test(c.text);
      if(row.length&&x+width>balanced)push();
      if(blank&&!row.length)continue;
      row.push({...c,x:x+(width-tracking)*0.5,w:width});
      x+=width;rowWidth=x-tracking;
    }
    if(row.length)push();
    step=px*Math.max(0.8,s.rows/100)*1.18;
    // Keep line boxes readable even at compact LSP geometry. If absolutely necessary, shrink rather than crop.
    if(rows.length*step<=h*0.72||px<=8)break;
    px=Math.max(7,px*0.83);
  }
  if(!rows.length)return null;
  const total=rows.length*step,top=clamp(h*s.height/100-total/2,px*0.12,Math.max(px*0.12,h-total-px*0.12));
  arranged=rows.flatMap((row,rowIndex)=>{
    const shift=Number(s.placement)===2 ? w*0.055
      : Number(s.placement)===3 ? w-row.width-w*0.055
      : Number(s.placement)===0 ? clamp((w-row.width)/2+Math.sin(hashText(line.fullText)*13+rowIndex)*w*0.09,w*0.035,Math.max(w*0.035,w-row.width-w*0.035))
      : (w-row.width)/2;
    return row.glyphs.map(c=>({...c,x:shift+c.x,y:top+rowIndex*step+px*0.56}));
  });
  return {glyphs:arranged,px,step,rows:rows.length,centerY:top+total/2,start:line.startTime,end:line.endTime};
}

function entrance(p,kind,s){
  const motion=s.motion/100,elastic=s.elastic/100,soft=s.elasticSoft/100;
  if(motion<0.001||p>=1)return {dx:0,dy:0,sx:1,sy:1,roll:0};
  const remain=1-p;
  const settle=1+Math.sin(p*Math.PI*(2.4-soft*0.6))*Math.pow(remain,2.4)*0.14*elastic*motion;
  const stretch=s.stretch/100;
  switch(kind){
    case 1:return {dx:0,dy:-remain*0.8*motion,sx:settle+remain*0.2*stretch,sy:settle+remain*0.32*stretch,roll:0};
    case 2:return {dx:-remain*0.72*motion,dy:0,sx:settle-remain*0.48*stretch,sy:settle,roll:0};
    case 3:return {dx:0,dy:remain*0.78*motion,sx:settle,sy:settle+remain*0.26*stretch,roll:0};
    case 4:return {dx:0,dy:0,sx:settle-remain*0.50*motion,sy:settle-remain*0.50*motion,roll:0};
    case 5:return {dx:0,dy:0,sx:settle+remain*0.30*stretch,sy:settle-remain*0.70*motion,roll:0};
    case 6:return {dx:remain*0.5*motion,dy:remain*0.3*motion,sx:settle,sy:settle,roll:remain*0.43*motion};
    case 7:return {dx:remain*0.6*motion,dy:remain*0.50*motion,sx:settle-remain*0.35*motion,sy:settle-remain*0.35*motion,roll:-remain*0.7*motion};
    default:return {dx:0,dy:0,sx:settle,sy:settle,roll:0};
  }
}
const ease=p=>1-Math.pow(1-clamp(p,0,1),3);
function blend(a,b,x){return a.map((v,i)=>lerp(v,b[i],x));}

export function lyricPainter(canvas){
  const g=canvas.getContext('2d',{alpha:true});
  if(!g)throw Error('sandglint_text_layer_unavailable');
  const layouts=new Map();
  let stateKey='';
  function getLayout(line,index,style,key){
    if(key!==stateKey){layouts.clear();stateKey=key;}
    if(!layouts.has(index)){
      if(layouts.size>7)layouts.delete(layouts.keys().next().value);
      layouts.set(index,createLayout(g,line,style));
    }
    return layouts.get(index);
  }
  function draw(layout,time,frame,alpha){
    if(!layout||alpha<=0)return;
    const {settings:s,palette,white,transparent,staticMode,index,camera,w,h}=frame;
    const age=Math.max(0,time-layout.start);
    const songSeed=Math.floor(frame.seed*100000),lineProgress=clamp(age/Math.max(0.03,layout.end-layout.start),0,1);
    const enterTime=clamp(age/(s.sentenceTime/1000),0,1);
    const enter=s.sentence==='1'&&!staticMode?Math.pow(1-enterTime,2)*0.06*s.motion/100:0;
    const floating=s.cameraMode==='1'&&!staticMode?camera.roll*0.33:0;
    const tilt=(s.sentenceTilt*Math.PI/180)*(index%2===0?1:-1);
    const safeRot=clamp(tilt+floating+(Number(s.placement)===0?0.07*Math.sin(index*2.3):0),-0.20,0.20);
    // Perspective compensation: the reading plane gently follows the background, bounded to safe area.
    const pad=layout.px*(Math.abs(safeRot)*1.1+enter);
    g.save();
    g.translate(w/2,layout.centerY);
    g.rotate(safeRot);
    const perspective=1-0.05*Math.abs(Math.sin(camera.angle));
    const fit=Math.min(1,(w-2*Math.max(1,pad))/Math.max(1,w),(h-2*Math.max(1,pad))/Math.max(1,h));
    g.scale(Math.max(.68,fit)*perspective,Math.max(.68,fit)*(1-enter));
    g.translate(-w/2,-layout.centerY+enter*layout.px);
    g.font=frame.weight+' '+layout.px+'px '+frame.font;
    g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';
    const shade=[0.18,0.24,0.31],silver=[0.95,0.98,1.0];
    for(const c of layout.glyphs){
      if(/^\s+$/u.test(c.text))continue;
      const progress=staticMode?1:clamp((time-c.from)/Math.max(0.04,c.to-c.from),0,1);
      // Pre-sung ghosts stay readable; current grapheme receives the metallic tint and entry.
      const intro=s.fade===0?1:ease((time-c.from)/(s.fade/1000));
      const since=time>=c.from? (staticMode?1:ease((time-c.from)/Math.max(0.12,s.fade/1000))):0;
      const kind=Number(s.entry)||1+((c.index+songSeed+index*7)%7);
      const e=staticMode?entrance(1,kind,s):entrance(time<c.from?1:since,kind,s);
      const wordBase=c.tint??palette[(Math.floor(c.index/3)+index)%4];
      const color=blend(silver,wordBase,s.tint/100*0.6);
      const silent=blend(white,shade,0.36);
      const paintColor=blend(silent,color,0.15+0.85*progress);
      const tail=Math.max(0,time-(s.release==='0'?c.to:layout.end)-s.hold/1000);
      const release=clamp(tail/(s.dissolve/1000),0,1);
      const ageAlpha=1-0.30*release; // hold a readable last line through genuine instrumental gaps
      const reveal=time<c.from?0.47:0.62+0.38*intro;
      const glint=(0.06+0.17*release)*(s.fresh/100)*progress;
      let textAlpha=alpha*ageAlpha*reveal;
      if(staticMode)textAlpha=alpha;
      g.save();
      g.translate(c.x+e.dx*layout.px*0.5,c.y+e.dy*layout.px*0.5);
      g.rotate(e.roll);
      g.scale(clamp(e.sx,.52,1.18),clamp(e.sy,.46,1.30));
      g.globalAlpha=clamp(textAlpha,0,1);
      const border=transparent?Math.max(1.0,layout.px*0.065):Math.max(.55,layout.px*0.033);
      g.shadowColor='rgba(0,0,0,'+(0.15+0.70*s.shadow/100)+')';
      g.shadowBlur=layout.px*(0.04+0.36*s.shadow/100);
      g.shadowOffsetY=layout.px*(0.04+0.08*s.shadow/100);
      g.strokeStyle=transparent?'rgba(0,0,0,0.92)':'rgba(6,9,17,.72)';
      g.lineWidth=border;g.strokeText(c.text,0,0);
      g.shadowBlur=0;g.shadowOffsetY=0;
      if(s.bevel>0){
        g.fillStyle=rgba(blend(paintColor,[0.2,0.18,0.25],0.6),0.72);
        g.fillText(c.text,layout.px*0.035*s.bevel/100,layout.px*0.090*s.bevel/100);
      }
      const metal=g.createLinearGradient(0,-layout.px*.48,0,layout.px*.48);
      metal.addColorStop(0,rgba(blend(paintColor,[1,1,1],0.20+glint),1));
      metal.addColorStop(0.55,rgba(paintColor,1));
      metal.addColorStop(1,rgba(blend(paintColor,[0.37,0.39,0.50],0.15*s.bevel/100),1));
      g.fillStyle=metal;g.fillText(c.text,0,0);
      // A short, local light sweep follows the sung piece instead of painting an unrelated overlay.
      if(release>0&&release<1&&s.fresh>0){
        // The ended word sheds a few microfacets, without losing its held readable silhouette.
        const count=3;
        g.save();g.globalAlpha=alpha*(1-release)*0.65*s.fresh/180;g.fillStyle=rgba(color,1);
        for(let k=0;k<count;k++){
          const phase=hashText(c.text+c.index+k)*Math.PI*2;
          const rr=layout.px*(0.32+release*0.65),cx=Math.cos(phase+release*.4)*rr,cy=Math.sin(phase)*rr-release*layout.px*.23;
          const size=Math.max(.5,layout.px*(.014+.018*(1-release)));
          g.beginPath();g.moveTo(cx-size,cy);g.lineTo(cx,cy-size);g.lineTo(cx+size,cy);g.lineTo(cx,cy+size);g.closePath();g.fill();
        }
        g.restore();
      }
      if(progress>0&&progress<1){
        g.save();
        g.globalAlpha=alpha*(0.22+glint);
        g.beginPath();g.rect(-c.w/2,-layout.px*0.64,c.w*progress,layout.px*1.28);g.clip();
        g.fillStyle=rgba(blend(color,[1,1,1],0.37),1);g.fillText(c.text,0,0);g.restore();
      }
      g.restore();
    }
    g.restore();
  }
  return {render(frame){
    const {lines,time,index,settings:s,w,h,dpr,font,weight,theme,scale,showText,staticMode,compact}=frame;
    g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);
    if(!showText||s.showLyrics==='0'||index<0||!lines[index])return null;
    const style={settings:s,w,h,font,weight,theme,scale,compact};
    const key=JSON.stringify([w,h,font,weight,scale,compact,s.size,s.width,s.height,s.rows,s.tracking,s.spacing,s.placement,theme?.wordColors??null]);
    const now=getLayout(lines[index],index,style,key);
    if(!now)return null;
    // A bounded crossover never destroys the old frame before a new line is ready.
    const newAge=Math.max(0,time-(lines[index].startTime??time)),blendTime=Math.min(0.32,Math.max(0.12,s.fade/1000));
    if(index>0&&!staticMode&&newAge<blendTime){
      const old=getLayout(lines[index-1],index-1,style,key);
      draw(old,time,{...frame,index:index-1},(1-newAge/blendTime)*0.48);
    }
    draw(now,time,frame,1);
    const hit=now.glyphs.find(c=>time>=c.from&&time<c.to)??now.glyphs.at(-1);
    return hit?[hit.x/Math.max(1,w),1-hit.y/Math.max(1,h)]:[0.5,0.5];
  },invalidate(){layouts.clear();stateKey='';},dispose(){layouts.clear();}};
}
