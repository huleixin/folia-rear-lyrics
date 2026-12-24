// SPDX-License-Identifier: AGPL-3.0-only
// Canvas2D adaptation of the publicly documented 52Hz concept (Folia Mod Samples).
// Provenance and differences from the AGPL-licensed upstream are in third_party/workshop/hz52/README.md.
// No source/vendor image/shader is downloaded or executed by this renderer.
import type {ProjectedLine, Scalar, StageContext, StageFrame} from '../stageContext';
import type {StageSize} from '../stageRuntime';

type Glyph = {text:string; x:number; y:number; width:number; word:number; charStart:number; charEnd:number};
type Field = {dist:Float32Array;cols:number;rows:number;cell:number};
type Ripple = {at:number;energy:number;field:Field};
type State = {
    key:string; line:ProjectedLine|undefined; pith:number; font:string; fontSize:number;
    glyphs:Glyph[]; field:Field; surface:HTMLCanvasElement; paint:CanvasRenderingContext2D; pixels:ImageData;
    rings:Ripple[]; last:number; lastBeat:number; low:number; riseMean:number; riseDeviation:number;
    energy:number; audioTracked:boolean; audioStamp:number; textEnd:number;
};
const states=new WeakMap<CanvasRenderingContext2D,State>();
const clamp=(x:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,x));
const readNumber=(s:Readonly<Record<string,Scalar>>,id:string,otherwise:number,min:number,max:number)=>
    typeof s[id]==='number'&&Number.isFinite(s[id])?clamp(s[id] as number,min,max):otherwise;
const safeHex=(v:Scalar|undefined,fallback:string)=>typeof v==='string'&&/^#[\da-f]{6}$/i.test(v)?v:fallback;
const asRgb=(s:string)=>[parseInt(s.slice(1,3),16),parseInt(s.slice(3,5),16),parseInt(s.slice(5,7),16)] as const;
const TAU=Math.PI*2;
function textHash(s:string):number{let h=0x9E3779B9;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),0x85ebca6b);return h>>>0;}
function rnd(seed:number){let x=seed||0x74cc3b09;return ()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296;};}
const graphemes=(s:string):{segment:string;index:number}[]=>{
    if(typeof Intl.Segmenter==='function')return Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(s),v=>({segment:v.segment,index:v.index}));
    let i=0;return Array.from(s,segment=>{const index=i;i+=segment.length;return {segment,index};});
};
/** Assign grapheme timing only where the original projected word maps to the original line. */
export function hz52GlyphTiming(line:ProjectedLine):{text:string;word:number;charStart:number;charEnd:number}[]{
    const spans:{start:number;end:number;word:number}[]=[];let cursor=0;
    for(let i=0;i<line.words.length;i++){
        const w=line.words[i],start=line.text.indexOf(w.text,cursor);if(start<0)continue;
        spans.push({start,end:start+w.text.length,word:i});cursor=start+w.text.length;
    }
    return graphemes(line.text).map(g=>{
        const span=spans.find(s=>s.start<=g.index&&g.index<s.end);
        return {text:g.segment,word:span?.word??-1,charStart:span?(g.index-span.start)/(span.end-span.start):0,
            charEnd:span?clamp((g.index+g.segment.length-span.start)/(span.end-span.start),0,1):0};
    });
}
const visibleCaptions=(c:StageContext,line?:ProjectedLine):string[]=>{
    if(!c.appearance.showTranslation||!line)return [];
    switch(c.appearance.subtitleContentMode){
        case 'both':return [line.translation,line.romanization].filter(Boolean);
        case 'translation':return [line.translation].filter(Boolean);
        case 'romanization':return [line.romanization].filter(Boolean);
        default:return [];
    }
};
function layout(ctx:CanvasRenderingContext2D,c:StageContext,size:StageSize,line:ProjectedLine|undefined,scale:number){
    const a=size.safeArea, w=a.width,h=a.height;
    const tokens=line&&c.appearance.showText?hz52GlyphTiming(line):[];
    let fontSize=clamp(Math.min(w*.079,h*.115)*c.appearance.lyricsScale*scale,10,100);
    let font='',rows:Glyph[][]=[],widths:number[]=[];
    const captions=visibleCaptions(c,line), captionCount=captions.length;
    const availableHeight=h*(captionCount?.65:.80);
    const maxWidth=w*.82;
    for(let pass=0;pass<12;pass++){
        font=c.appearance.fontWeight+' '+fontSize.toFixed(2)+'px '+c.appearance.fontFamily;
        ctx.font=font;rows=[[]];widths=[0];
        for(const token of tokens){
            const width=ctx.measureText(token.text).width;
            const last=rows.length-1;
            if(widths[last]+width>maxWidth&&rows[last].length>0){rows.push([]);widths.push(0);}
            const k=rows.length-1,x=widths[k];rows[k].push({...token,x,y:0,width});widths[k]+=width;
        }
        if(rows.length*fontSize*1.22<=availableHeight||fontSize<=5.5||pass===11)break;
        fontSize=Math.max(5.5,fontSize*.83);
    }
    const total=fontSize*1.22*Math.max(1,rows.length);
    const cy=a.top+h*(captionCount?.43:.5),startY=cy-total*.5+fontSize*.61;
    const glyphs:Glyph[]=[];
    for(let i=0;i<rows.length;i++)for(const g of rows[i])glyphs.push({...g,x:a.left+(w-widths[i])/2+g.x,y:startY+i*fontSize*1.22});
    return {font,fontSize,glyphs,textEnd:startY+(rows.length-1)*fontSize*1.22+fontSize*.5};
}
/** Exact separable squared-distance transform, bounded linear work per row/column. */
export function hz52Distance(alpha:Uint8Array,cols:number,rows:number):Float32Array{
    const far=cols+rows,farSquared=far*far,side=Math.max(cols,rows);
    const grid=new Float32Array(cols*rows),output=new Float32Array(cols*rows);
    const f=new Float64Array(side),d=new Float64Array(side),v=new Int32Array(side),z=new Float64Array(side+1);
    // Lower envelope of the one-dimensional distance parabolas.
    function transform(n:number){
        let k=0;v[0]=0;z[0]=-Infinity;z[1]=Infinity;
        for(let q=1;q<n;q++){
            let s:number;
            do {
                const p=v[k];s=((f[q]+q*q)-(f[p]+p*p))/(2*(q-p));
                if(s>z[k]||k===0)break;
                k--;
            }while(true);
            k++;v[k]=q;z[k]=s;z[k+1]=Infinity;
        }
        k=0;
        for(let q=0;q<n;q++){
            while(z[k+1]<q)k++;
            const p=v[k],delta=q-p;
            d[q]=f[p]+delta*delta;
        }
    }
    for(let y=0;y<rows;y++){
        for(let x=0;x<cols;x++)f[x]=alpha[y*cols+x]>96?0:farSquared;
        transform(cols);for(let x=0;x<cols;x++)grid[y*cols+x]=d[x];
    }
    for(let x=0;x<cols;x++){
        for(let y=0;y<rows;y++)f[y]=grid[y*cols+x];
        transform(rows);for(let y=0;y<rows;y++)output[y*cols+x]=Math.sqrt(Math.min(farSquared,d[y]));
    }
    return output;
}
function shapeField(ctx:CanvasRenderingContext2D,size:StageSize,cols:number,rows:number,cell:number,glyphs:Glyph[],font:string,pithSeed:number){
    ctx.setTransform(1/cell,0,0,1/cell,0,0);ctx.clearRect(0,0,cols*cell,rows*cell);
    ctx.fillStyle='#fff';
    if(glyphs.some(g=>g.text.trim())){
        ctx.font=font;ctx.textBaseline='middle';ctx.textAlign='left';
        ctx.save();const a=size.safeArea;ctx.beginPath();ctx.rect(a.left,a.top,a.width,a.height);ctx.clip();
        for(const g of glyphs)ctx.fillText(g.text,g.x,g.y);
        ctx.restore();
    } else {
        // Instrumental growth starts from a deterministic, organic pith, not a fake audio signal.
        const r=rnd(pithSeed),a=size.safeArea,w=a.width,h=a.height;
        const x=a.left+w*(.36+r()*.28),y=a.top+h*(.35+r()*.30);
        const radius=Math.max(cell*2,Math.min(w,h)*(.04+r()*.025));
        const p0=r()*TAU,p1=r()*TAU,p2=r()*TAU,stretch=.8+r()*.4;
        ctx.beginPath();
        for(let k=0;k<=64;k++){
            const t=k/64*TAU,rad=radius*(1+.17*Math.sin(3*t+p0)+.13*Math.sin(5*t+p1)+.05*Math.cos(7*t+p2));
            const px=x+rad*Math.cos(t)*stretch,py=y+rad*Math.sin(t);
            if(k===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);
        }
        ctx.closePath();ctx.fill();
    }
    const image=ctx.getImageData(0,0,cols,rows),alpha=new Uint8Array(cols*rows);
    for(let i=0;i<alpha.length;i++)alpha[i]=image.data[i*4+3];
    const dist=hz52Distance(alpha,cols,rows);
    ctx.setTransform(1,0,0,1,0,0);
    return {dist,cols,rows,cell};
}
function stateFor(ctx:CanvasRenderingContext2D,c:StageContext,frame:StageFrame,size:StageSize,scale:number):State{
    const {width:w,height:h,safeArea:a}=size;
    const grid=c.appearance.quality==='low'?132:240;
    const cell=Math.max(1,Math.max(w,h)/grid);
    const cols=Math.max(1,Math.ceil(w/cell)),rows=Math.max(1,Math.ceil(h/cell));
    const line=c.lyrics[frame.lineIndex],pith=line&&c.appearance.showText?-1:Math.floor(frame.lyricTime/11);
    const key=JSON.stringify([c.track.instance,w,h,a.left,a.top,a.width,a.height,cols,rows,scale,c.appearance.lyricsScale,c.appearance.fontFamily,c.appearance.fontWeight,ctx.canvas.ownerDocument.fonts?.status,c.appearance.subtitleContentMode,c.appearance.showTranslation,c.appearance.showText]);
    const prior=states.get(ctx);
    if(prior&&prior.key===key&&prior.line===line&&prior.pith===pith)return prior;
    const measured=layout(ctx,c,size,line,scale);
    const surface=prior?.key===key?prior.surface:ctx.canvas.ownerDocument.createElement('canvas');
    surface.width=cols;surface.height=rows;
    const paint=surface.getContext('2d',{willReadFrequently:true})!;
    const field=shapeField(paint,size,cols,rows,cell,measured.glyphs,measured.font,textHash(c.track.instance+':'+pith));
    const history=prior?.key===key&&!frame.discontinuity?prior:undefined;
    const value:State={key,line,pith,field,surface,paint,pixels:paint.createImageData(cols,rows),...measured,
        rings:history?.rings??[],last:history?.last??frame.lyricTime,lastBeat:history?.lastBeat??-Infinity,
        low:history?.low??0,riseMean:history?.riseMean??0,riseDeviation:history?.riseDeviation??0,
        energy:history?.energy??0,audioTracked:history?.audioTracked??false,audioStamp:history?.audioStamp??-Infinity};
    states.set(ctx,value);return value;
}
function resetAudio(state:State){
    state.rings.length=0;state.lastBeat=-Infinity;state.low=0;state.riseMean=0;state.riseDeviation=0;
    state.energy=0;state.audioTracked=false;state.audioStamp=-Infinity;
}
function updateRippleHistory(state:State,c:StageContext,frame:StageFrame,maxRings:number,sensitivity:number,reach:number){
    const t=frame.lyricTime,dt=clamp(t-state.last,0,.25);
    if(frame.discontinuity||t<state.last){resetAudio(state);}
    state.last=t;
    const lifespan=clamp(3.1/reach,1.5,6.2);
    state.rings=state.rings.filter(b=>t-b.at>=0&&t-b.at<lifespan).slice(-maxRings);
    if(frame.paused||c.appearance.staticMode)return lifespan;
    if(!frame.audio.available||!frame.audio.bands||frame.audio.power===null){state.audioTracked=false;return lifespan;}
    const bass=.70*frame.audio.bands.bass+.30*frame.audio.bands.lowMid;
    const energy=clamp(.53*frame.audio.power+.47*bass,0,1);
    // Ignore duplicate song-time samples; no synthetic cadence or fabricated amplitude.
    if(t<=state.audioStamp+.001)return lifespan;
    state.audioStamp=t;
    if(!state.audioTracked){
        state.low=bass;state.energy=energy;state.audioTracked=true;return lifespan;
    }
    const rise=Math.max(0,bass-state.low);state.low=bass;
    const target=Math.max(.025,state.riseMean+state.riseDeviation*1.65/sensitivity);
    const a=1-Math.exp(-Math.max(.012,dt)/.65);
    state.riseMean+=(rise-state.riseMean)*a;
    state.riseDeviation+=(Math.abs(rise-state.riseMean)-state.riseDeviation)*a;
    state.energy+=(energy-state.energy)*(energy>state.energy?.56:.12);
    if(rise>target&&energy>.035&&t-state.lastBeat>=.26){
        state.lastBeat=t;state.rings.push({at:t,energy:clamp(energy*.65+rise*.35,0,1),field:state.field});
        if(state.rings.length>maxRings)state.rings.shift();
    }
    return lifespan;
}
function paintRings(ctx:CanvasRenderingContext2D,state:State,size:StageSize,frame:StageFrame,maxRings:number,lifespan:number,color:string,intensity:number,opacity:number){
    if(intensity<=0||opacity<=0)return;
    const pixels=state.pixels.data,{cols,rows,cell}=state.field;
    const reach=Math.hypot(size.width,size.height)/cell*.75;
    const minSide=Math.min(size.width,size.height)/cell;
    const gap=Math.max(1.2,state.fontSize*.32/cell);
    const rgb=asRgb(color);
    // Precompute ring profile outside the per-pixel loop. Ring list is always bounded.
    const waves=state.rings.map(r=>{
        const u=clamp((frame.lyricTime-r.at)/lifespan,0,1),energy=r.energy;
        return {field:r.field,center:gap+reach*u,half:Math.max(.8,minSide*(.002+.011*energy)*intensity),
            strength:opacity*intensity*(.15+.7*energy)*Math.pow(1-u,1.6)};
    });
    if(waves.length===0){
        // Explicitly a stationary contour motif while audio is missing; not claimed as beats.
        const count=Math.min(maxRings,3);
        for(let n=0;n<count;n++)waves.push({field:state.field,center:gap+minSide*(.035+.047*n),half:Math.max(.7,minSide*.003),
            strength:opacity*intensity*(.14-.025*n)});
    }
    for(let i=0,at=0;i<cols*rows;i++,at+=4){
        let alpha=0;
        for(const wave of waves){
            const d=wave.field.dist[i]; if(d<=0)continue;
            const v=Math.abs(d-wave.center)/wave.half;
            if(v<=1.5)alpha=Math.max(alpha,Math.max(0,1-v/1.5)*wave.strength);
        }
        pixels[at]=rgb[0];pixels[at+1]=rgb[1];pixels[at+2]=rgb[2];pixels[at+3]=Math.round(clamp(alpha,0,1)*255);
    }
    state.paint.putImageData(state.pixels,0,0);
    ctx.save();ctx.imageSmoothingEnabled=true;
    ctx.drawImage(state.surface,0,0,cols,rows,0,0,cols*cell,rows*cell);
    ctx.restore();
}
function drawLyrics(ctx:CanvasRenderingContext2D,c:StageContext,frame:StageFrame,size:StageSize,state:State,accent:string){
    if(!c.appearance.showText)return;
    const a=size.safeArea,{primary}=c.appearance.theme;
    const cx=a.left+a.width*.5,cy=a.top+a.height*.5;
    ctx.save();ctx.beginPath();ctx.rect(a.left,a.top,a.width,a.height);ctx.clip();
    ctx.textBaseline='middle';ctx.textAlign='left';ctx.font=state.font;
    if(state.glyphs.length){
        for(const g of state.glyphs){
            if(!g.text.trim())continue;
            const progress=g.word<0?(state.line?.words.length?0:1):g.word<frame.wordIndex?1:g.word===frame.wordIndex?clamp((frame.wordProgress-g.charStart)/Math.max(.001,g.charEnd-g.charStart),0,1):0;
            ctx.fillStyle=primary;ctx.globalAlpha=.64;ctx.fillText(g.text,g.x,g.y);
            if(progress>0){
                ctx.save();ctx.beginPath();ctx.rect(g.x-state.fontSize*.1,g.y-state.fontSize,Math.max(.01,g.width*progress+state.fontSize*.12),state.fontSize*2);ctx.clip();
                ctx.globalAlpha=1;ctx.fillStyle=primary;ctx.fillText(g.text,g.x,g.y);
                ctx.restore();
            }
        }
        const captions=visibleCaptions(c,state.line);
        const sub=clamp(state.fontSize*.46*c.appearance.subtitleScale,9,26);
        const y=Math.min(state.textEnd+sub*1.0,a.top+a.height*.88-(captions.length-1)*sub*1.2);
        ctx.font=Math.max(300,Math.min(500,c.appearance.fontWeight))+' '+sub+'px '+c.appearance.fontFamily;
        ctx.textAlign='center';ctx.globalAlpha=.77;ctx.fillStyle=primary;
        captions.forEach((value,i)=>ctx.fillText(value,cx,y+i*sub*1.2,a.width*.83));
    }else{
        // No line: truthful metadata, never invent a lyric.
        const fontSize=clamp(Math.min(a.width*.055,a.height*.075)*c.appearance.lyricsScale,12,44);
        ctx.textAlign='center';ctx.fillStyle=primary;ctx.globalAlpha=.9;
        ctx.font=c.appearance.fontWeight+' '+fontSize+'px '+c.appearance.fontFamily;
        if(c.track.title)ctx.fillText(c.track.title,cx,cy+fontSize*.65,a.width*.82);
        ctx.font=Math.max(300,Math.min(500,c.appearance.fontWeight))+' '+clamp(fontSize*.57,9,23)+'px '+c.appearance.fontFamily;
        ctx.globalAlpha=.68;ctx.fillStyle=primary;
        if(c.track.artist)ctx.fillText(c.track.artist,cx,cy+fontSize*1.75,a.width*.82);
    }
    ctx.restore();
}
/**
 * 52Hz mobile Canvas2D adaptation. Every drawn event is synchronized to projected
 * lyric/audio time; the host alone owns frame scheduling and lifecycle.
 */
export function drawHz52(ctx:CanvasRenderingContext2D,context:StageContext,frame:StageFrame,size:StageSize,settings:Readonly<Record<string,Scalar>>,_cover:CanvasImageSource|null):void{
    const {width:w,height:h,safeArea:a}=size;
    if(w<=0||h<=0||a.width<=0||a.height<=0)return;
    const scale=readNumber(settings,'lyricScale',100,70,140)/100*readNumber(settings,'fontScale',1,.6,1.6);
    const intensity=readNumber(settings,'intensity',100,0,150)/100*readNumber(settings,'sensitivity',1,.2,3);
    const maxRings=Math.min(context.appearance.quality==='low'?4:8,Math.round(readNumber(settings,'rings',4,1,8)));
    const accent=safeHex(settings.accentColor,context.appearance.theme.accent);
    const reach=readNumber(settings,'reach',1,.4,2);
    const sensitivity=readNumber(settings,'beatSensitivity',1,.4,2.5);
    const opacity=readNumber(settings,'opacity',.8,.1,1);
    ctx.clearRect(0,0,w,h);
    if(!context.appearance.transparent&&settings.transparentBackground!==true){
        ctx.fillStyle=context.appearance.theme.background;ctx.fillRect(0,0,w,h);
        // Barely visible full-panel tonal depth, distinct from the actual lyric contour rings.
        const glow=ctx.createRadialGradient(w*.53,h*.44,0,w*.53,h*.44,Math.max(w,h)*.76);
        const [r,g,b]=asRgb(accent);glow.addColorStop(0,'rgba('+r+','+g+','+b+',0.09)');glow.addColorStop(1,'rgba('+r+','+g+','+b+',0)');
        ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
    }
    const state=stateFor(ctx,context,frame,size,scale);
    const lifespan=updateRippleHistory(state,context,frame,maxRings,sensitivity,reach);
    paintRings(ctx,state,size,frame,maxRings,lifespan,accent,intensity,opacity);
    drawLyrics(ctx,context,frame,size,state,accent);
}
