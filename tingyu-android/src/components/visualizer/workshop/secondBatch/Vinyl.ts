import type { Scalar, StageContext, StageFrame, ProjectedLine } from '../stageContext';
import type { StageSize } from '../stageRuntime';

// Original, host-owned Canvas implementation of the vinyl player concept.
// No Folium code, images, preview or music is included. Attribution and MIT
// reference are in third_party/workshop/vinyl-disc/NOTICE.md.
const TAU=Math.PI*2;
const clamp=(v:number,min:number,max:number)=>Math.min(max,Math.max(min,v));
const setting=(s:Readonly<Record<string,Scalar>>,key:string,fallback:number,min:number,max:number)=>
    typeof s[key]==='number'&&Number.isFinite(s[key])?clamp(s[key] as number,min,max):fallback;
const color=(v:unknown,fallback:string)=>typeof v==='string'&&/^#[a-f0-9]{6}$/i.test(v)?v:fallback;
function rgba(hex:string,a:number) {
    const n=Number.parseInt(hex.slice(1),16);
    return 'rgba('+((n>>16)&255)+','+((n>>8)&255)+','+(n&255)+','+a+')';
}
function mix(a:string,b:string,t:number):string {
    const x=Number.parseInt(a.slice(1),16),y=Number.parseInt(b.slice(1),16);
    const channels=[16,8,0].map(shift=>Math.round(((x>>shift)&255)*(1-t)+((y>>shift)&255)*t).toString(16).padStart(2,'0'));
    return '#'+channels.join('');
}
function luminance(hex:string):number {
    const n=Number.parseInt(hex.slice(1),16);
    const lin=(x:number)=>{const q=x/255;return q<=.04045?q/12.92:Math.pow((q+.055)/1.055,2.4)};
    return .2126*lin((n>>16)&255)+.7152*lin((n>>8)&255)+.0722*lin(n&255);
}
function contrast(a:string,b:string):number {const l=[luminance(a),luminance(b)].sort((x,y)=>x-y);return (l[1]+.05)/(l[0]+.05);}
const disk=(c:CanvasRenderingContext2D,x:number,y:number,r:number,fill:string|CanvasGradient)=>{
    c.beginPath();c.arc(x,y,Math.max(0,r),0,TAU);c.fillStyle=fill;c.fill();
};

interface Rect {left:number;top:number;width:number;height:number}
interface Layout {discX:number;discY:number;radius:number;lyrics:Rect;stacked:boolean;safe:Rect}
export function vinylLayout(size:StageSize,discScale:number):Layout|null {
    const left=clamp(size.safeArea.left,0,size.width),top=clamp(size.safeArea.top,0,size.height);
    const width=clamp(size.safeArea.width,0,size.width-left),height=clamp(size.safeArea.height,0,size.height-top);
    if(![left,top,width,height].every(Number.isFinite)||width<24||height<24)return null;
    const pad=clamp(Math.min(width,height)*.05,3,32),innerW=width-2*pad,innerH=height-2*pad;
    const stacked=innerW/innerH<1.18;
    const factor=clamp(discScale/100,.65,1.2);
    if(stacked){
        const discZoneH=innerH*.55;
        const radius=Math.max(3,Math.min(innerW*.36,discZoneH*.44,Math.min(innerW*.33,discZoneH*.39)*factor));
        return {discX:left+width*.5,discY:top+pad+discZoneH*.50,radius,stacked,safe:{left,top,width,height},
            lyrics:{left:left+pad,top:top+pad+discZoneH+pad*.35,width:innerW,height:Math.max(1,innerH-discZoneH-pad*.35)}};
    }
    const discZoneW=innerW*.49;
    const radius=Math.max(3,Math.min(discZoneW*.43,innerH*.42,Math.min(discZoneW*.39,innerH*.38)*factor));
    return {discX:left+pad+discZoneW*.45,discY:top+height*.51,radius,stacked,safe:{left,top,width,height},
        lyrics:{left:left+pad+discZoneW+pad*.2,top:top+pad,width:innerW-discZoneW-pad*.2,height:innerH}};
}
function clipRect(c:CanvasRenderingContext2D,r:Rect) {c.beginPath();c.rect(r.left,r.top,r.width,r.height);c.clip();}
function drawBackdrop(c:CanvasRenderingContext2D,w:number,h:number,base:string,accent:string) {
    c.fillStyle=base;c.fillRect(0,0,w,h);
    const glow=c.createRadialGradient(w*.24,h*.50,0,w*.24,h*.50,Math.hypot(w,h)*.65);
    glow.addColorStop(0,rgba(accent,.35));glow.addColorStop(.48,rgba(accent,.11));glow.addColorStop(1,rgba(accent,0));
    c.fillStyle=glow;c.fillRect(0,0,w,h);
}
function discLabel(c:CanvasRenderingContext2D,x:number,y:number,r:number,accent:string,base:string,cover:CanvasImageSource|null,context:StageContext,rotation:number) {
    c.save();
    try {
        c.translate(x,y);c.rotate(rotation);
        c.beginPath();c.arc(0,0,r,0,TAU);c.clip();
        const ink=contrast('#ffffff',accent)>=4.5?'#ffffff':'#171619';
        c.fillStyle=accent;c.fillRect(-r,-r,r*2,r*2);
        let didCover=false;
        if(cover){
            // The host already checked current-song generation. Never load or sample external data here.
            const src=cover as {naturalWidth?:number;naturalHeight?:number;videoWidth?:number;videoHeight?:number;width?:number;height?:number};
            const sw=src.naturalWidth||src.videoWidth||src.width||0,sh=src.naturalHeight||src.videoHeight||src.height||0;
            if(sw>0&&sh>0&&Number.isFinite(sw)&&Number.isFinite(sh)){
                const crop=Math.min(sw,sh);
                try {c.drawImage(cover,(sw-crop)/2,(sh-crop)/2,crop,crop,-r,-r,r*2,r*2);didCover=true;}catch{/* current cover unavailable */}
            }
        }
        if(!didCover){
            const tint=c.createLinearGradient(-r,-r,r,r);
            tint.addColorStop(0,rgba(base,.3));tint.addColorStop(1,rgba(base,.04));c.fillStyle=tint;c.fillRect(-r,-r,r*2,r*2);
            // Small circular paper-label detail; no invented album artwork or song metadata.
            c.textAlign='center';c.textBaseline='middle';c.fillStyle=ink;
            c.font=context.appearance.fontWeight+' '+clamp(r*.19,6,17)+'px '+context.appearance.fontFamily;
            c.fillText(context.track.title||'',0,-r*.25,r*1.42);
            c.globalAlpha=.76;c.font='400 '+clamp(r*.14,5,13)+'px '+context.appearance.fontFamily;
            c.fillText(context.track.artist||'',0,r*.32,r*1.35);c.globalAlpha=1;
        }
    } finally {c.restore();}
    disk(c,x,y,Math.max(.8,r*.055),'#17171a');
    c.beginPath();c.arc(x,y,Math.max(1,r*.062),0,TAU);c.strokeStyle='rgba(255,255,255,.34)';c.lineWidth=Math.max(.45,r*.012);c.stroke();
}
function record(c:CanvasRenderingContext2D,layout:Layout,context:StageContext,frame:StageFrame,accent:string,base:string,speed:number,cover:CanvasImageSource|null) {
    const {discX:x,discY:y,radius:r}=layout;
    const labelR=r*.47,rotation=((frame.lyricTime*speed/60)%1)*TAU;
    const shadow=c.createRadialGradient(x,y+r*.08,r*.67,x,y+r*.08,r*1.2);
    shadow.addColorStop(0,'rgba(0,0,0,.28)');shadow.addColorStop(1,'rgba(0,0,0,0)');
    disk(c,x,y+r*.08,r*1.2,shadow);
    const material=c.createRadialGradient(x-r*.3,y-r*.3,r*.12,x,y,r);
    material.addColorStop(0,'#38383a');material.addColorStop(.55,'#19191c');material.addColorStop(1,'#09090c');
    disk(c,x,y,r,material);
    c.save();
    try {
        c.beginPath();c.arc(x,y,r*.99,0,TAU);c.clip();
        // Two soft fixed specular bands emulate a directional light, not a rotating shadow.
        c.translate(x,y);c.rotate(-.55);
        const sheen=c.createLinearGradient(-r*.3,0,r*.3,0);
        sheen.addColorStop(0,'rgba(255,255,255,0)');sheen.addColorStop(.48,'rgba(255,255,255,.13)');sheen.addColorStop(1,'rgba(255,255,255,0)');
        c.fillStyle=sheen;c.fillRect(-r*.3,-r*1.1,r*.6,r*2.2);
    } finally {c.restore();}
    // Each concentric groove is a single bounded stroke; skip alternate grooves at low tier.
    const rings=context.appearance.quality==='low'?23:40;
    for(let i=1;i<=rings;i++){
        const radius=labelR+(r*.96-labelR)*i/rings;
        c.beginPath();c.arc(x,y,radius,0,TAU);c.lineWidth=Math.max(.42,r*.004);
        c.strokeStyle=i%4===0?'rgba(194,194,199,.22)':'rgba(220,220,230,.082)';c.stroke();
    }
    c.beginPath();c.arc(x,y,r*.984,0,TAU);c.strokeStyle='rgba(255,255,255,.15)';c.lineWidth=Math.max(.55,r*.006);c.stroke();
    discLabel(c,x,y,labelR,accent,base,cover,context,rotation);
    // Tonearm geometry relative to disc. Playing needle sits on grooves; paused needle
    // lifts and rests to one side without moving the record's timestamp-owned rotation.
    const pivotX=x+r*.8,pivotY=y-r*.83,paused=frame.paused||context.appearance.staticMode;
    const fraction=context.track.duration&&context.track.duration>0?clamp(frame.lyricTime/context.track.duration,0,1):0;
    const tipX=paused?x+r*.98:x-r*(.10+.21*fraction);
    const tipY=paused?y-r*.30:y-r*(.70-.25*fraction);
    const elbowX=pivotX-r*.04,elbowY=pivotY+r*.32;
    c.save();
    try {
        c.lineCap='round';c.lineJoin='round';
        const metal=c.createLinearGradient(pivotX-r*.07,pivotY,pivotX+r*.10,pivotY+r*.15);
        metal.addColorStop(0,'#77787c');metal.addColorStop(.42,'#fbfaf6');metal.addColorStop(1,'#a6a8ad');
        disk(c,pivotX,pivotY,r*.105,'rgba(0,0,0,.55)');
        disk(c,pivotX,pivotY,r*.092,metal);disk(c,pivotX,pivotY,r*.035,'#676971');
        c.beginPath();c.moveTo(pivotX+r*.01,pivotY);c.lineTo(elbowX,elbowY);
        c.lineTo(tipX,tipY);c.strokeStyle='rgba(0,0,0,.38)';c.lineWidth=Math.max(1,r*.05);c.stroke();
        c.beginPath();c.moveTo(pivotX,pivotY);c.lineTo(elbowX,elbowY);c.lineTo(tipX,tipY);
        c.strokeStyle=metal;c.lineWidth=Math.max(.9,r*.032);c.stroke();
        const heading=Math.atan2(tipY-elbowY,tipX-elbowX);
        c.translate(tipX,tipY);c.rotate(heading);c.fillStyle='#242329';c.fillRect(-r*.065,-r*.032,r*.11,r*.064);
        c.fillStyle='#dededf';c.fillRect(r*.038,-r*.012,r*.022,r*.024);
    } finally {c.restore();}
}

type Row={text:string;width:number;start:number;end:number};
type Measured={font:string;px:number;rows:Row[]};
const layoutCache=new WeakMap<CanvasRenderingContext2D,Map<string,Measured>>();
function wrap(c:CanvasRenderingContext2D,text:string,font:string,px:number,width:number):Measured {
    const key=font+'|'+Math.round(width*2)+'|'+text;
    let cache=layoutCache.get(c);if(!cache){cache=new Map();layoutCache.set(c,cache);}
    const old=cache.get(key);if(old)return old;
    c.font=font;const glyphs=Array.from(text).slice(0,512),rows:Row[]=[];
    let start=0,line='',used=0;
    for(let i=0;i<glyphs.length;i++){
        const ch=glyphs[i],next=ch==='\n'?Infinity:c.measureText(ch).width;
        if((next+used>width&&line)||ch==='\n'){
            rows.push({text:line,width:c.measureText(line).width,start,end:i});
            line='';used=0;start=ch==='\n'?i+1:i;
        }
        if(ch!=='\n'){line+=ch;used+=next;}
    }
    if(line)rows.push({text:line,width:c.measureText(line).width,start,end:glyphs.length});
    const result={font,px,rows};cache.set(key,result);
    if(cache.size>40){const first=cache.keys().next().value;if(first!==undefined)cache.delete(first);}
    return result;
}
function measured(c:CanvasRenderingContext2D,text:string,weight:number,face:string,px:number,width:number,maxRows:number):Measured {
    let result=wrap(c,text,weight+' '+px.toFixed(1)+'px '+face,px,width);
    // A near-fit CJK line should not strand one or two ideographs below the rest.
    // Keep a meaningful multi-line arrangement for truly long lyric lines.
    if(result.rows.length===2&&result.rows[1].width<width*.3&&!text.includes('\n')){
        c.font=result.font;const total=c.measureText(text).width;
        if(total>width&&total<width*1.32){
            px=Math.max(6,px*width/total*.965);result=wrap(c,text,weight+' '+px.toFixed(1)+'px '+face,px,width);
        }
    }
    for(let i=0;i<6&&result.rows.length>maxRows&&px>7;i++){
        px=Math.max(6,px*.86);result=wrap(c,text,weight+' '+px.toFixed(1)+'px '+face,px,width);
    }
    return result;
}
function highlightCount(line:ProjectedLine,frame:StageFrame):number {
    const chars=Array.from(line.text).length;
    if(!line.words.length)return chars; // line-timed lyric: whole-line emphasis (no invented syllable timing).
    if(frame.wordIndex<0)return 0;
    let total=0,done=0;
    for(let i=0;i<line.words.length;i++){
        const len=Array.from(line.words[i].text).length;total+=len;
        if(i<frame.wordIndex)done+=len;
        else if(i===frame.wordIndex)done+=len*frame.wordProgress;
    }
    return total?chars*clamp(done/total,0,1):0;
}
function drawMeasured(c:CanvasRenderingContext2D,m:Measured,x:number,center:number,base:string,accent:string,highlight:number|null,maxRows:number,align:'left'|'center') {
    const lineHeight=m.px*1.27;
    // Extremely long lines scroll the reading window to the active word instead of clipping its
    // text off-screen. Normal lines show every row. Character highlights never leave the canvas.
    let start=0;
    if(m.rows.length>maxRows&&highlight!==null){
        let active=m.rows.findIndex(row=>highlight<=row.end);if(active<0)active=m.rows.length-1;
        start=clamp(active-Math.floor(maxRows/2),0,m.rows.length-maxRows);
    }
    const rows=m.rows.slice(start,start+maxRows),top=center-(rows.length-1)*lineHeight*.5;
    c.textAlign='left';c.textBaseline='middle';c.font=m.font;
    for(let i=0;i<rows.length;i++){
        const row=rows[i],left=align==='center'?x-row.width/2:x,y=top+i*lineHeight;
        c.fillStyle=base;c.fillText(row.text,left,y);
        if(highlight===null||highlight<=row.start)continue;
        let pixels=row.width;
        if(highlight<row.end){const part=highlight-row.start,glyphs=Array.from(row.text),whole=Math.floor(part),prefix=glyphs.slice(0,whole).join('');
            pixels=c.measureText(prefix).width+c.measureText(glyphs[whole]||'').width*(part-whole);}
        c.save();
        try {c.beginPath();c.rect(left,y-m.px*.9,Math.max(0,pixels),m.px*1.8);c.clip();c.fillStyle=accent;c.fillText(row.text,left,y);}
        finally{c.restore();}
    }
}
function subtitle(line:ProjectedLine,context:StageContext):string {
    if(!context.appearance.showTranslation)return '';
    switch(context.appearance.subtitleContentMode){
        case 'romanization':return line.romanization;
        case 'both':return [line.translation,line.romanization].filter(Boolean).join('\n');
        case 'none':return '';
        default:return line.translation;
    }
}
function lyrics(c:CanvasRenderingContext2D,l:Layout,context:StageContext,frame:StageFrame,settings:Readonly<Record<string,Scalar>>,base:string,accent:string) {
    if(!context.appearance.showText)return;
    const area=l.lyrics,{fontFamily,fontWeight,lyricsScale,subtitleScale,theme}=context.appearance;
    const face=fontFamily||'sans-serif';
    const text=color(theme.primary,luminance(base)>.4?'#18181b':'#f9f9fb');
    const readable=contrast(text,base)>=4.5?text:luminance(base)>.4?'#18181b':'#f9f9fb';
    const vivid=contrast(accent,base)>=3?accent:mix(readable,accent,.4);
    const muted=mix(readable,base,.48);
    const basePx=Math.min(area.width*.13,area.height*(l.stacked?.23:.16),48)*lyricsScale*setting(settings,'lyricScale',100,70,140)/100;
    const px=clamp(basePx,7,50),middle=area.top+area.height*.50,x=l.stacked?area.left+area.width*.5:area.left,align=l.stacked?'center':'left';
    const line=frame.lineIndex>=0?context.lyrics[frame.lineIndex]:undefined;
    c.save();
    try {
        clipRect(c,area);
        if(!line){
            const title=measured(c,context.track.title||'',fontWeight,face,px,area.width,2);
            drawMeasured(c,title,x,middle-px*.42,readable,vivid,null,2,align);
            if(context.track.artist){const artist=measured(c,context.track.artist,400,face,px*.66,area.width,2);
                drawMeasured(c,artist,x,middle+Math.max(px*.9,title.rows.length*title.px*.63),muted,vivid,null,2,align);}
            return;
        }
        const trans=subtitle(line,context);
        const subtitlePx=clamp(px*.58*subtitleScale,6,22);
        const mainRowsCap=l.stacked&&trans?2:3;
        const main=measured(c,line.text,fontWeight,face,px,area.width,mainRowsCap);
        const shownRows=Math.min(main.rows.length,mainRowsCap);
        const sub=trans?measured(c,trans,400,face,subtitlePx,area.width,2):null;
        const subH=sub?Math.min(2,sub.rows.length)*sub.px*1.27:0;
        const mainH=shownRows*main.px*1.27;
        const center=middle-(subH?subH*.5+main.px*.13:0);
        const shift=mainH*.5+(subH?subH+main.px*.20:0);
        drawMeasured(c,main,x,center,readable,vivid,highlightCount(line,frame),mainRowsCap,align);
        if(sub)drawMeasured(c,sub,x,center+mainH*.5+main.px*.16+subH*.5,muted,vivid,null,2,align);
        // One adjacent line in either direction, only where there is room. The main text and
        // translations remain unclipped in compact portrait/rear reading boxes.
        const neighborPx=clamp(main.px*.66,6,25);
        const prev=context.lyrics[frame.lineIndex-1],next=context.lyrics[frame.lineIndex+1];
        if(prev&&center-mainH*.5-neighborPx*1.2>area.top+neighborPx*.65){
            const m=measured(c,prev.text,fontWeight,face,neighborPx,area.width,1);
            drawMeasured(c,m,x,center-mainH*.5-neighborPx*.9,muted,vivid,null,1,align);
        }
        if(next&&center+shift+neighborPx*1.2<area.top+area.height){
            const m=measured(c,next.text,fontWeight,face,neighborPx,area.width,1);
            drawMeasured(c,m,x,center+shift+neighborPx*.9,muted,vivid,null,1,align);
        }
    } finally {c.restore();}
}

export function drawVinyl(c:CanvasRenderingContext2D,context:StageContext,frame:StageFrame,size:StageSize,settings:Readonly<Record<string,Scalar>>,cover:CanvasImageSource|null):void {
    if(!Number.isFinite(size.width)||!Number.isFinite(size.height)||size.width<=0||size.height<=0)return;
    const base=color(context.appearance.theme.background,'#101018');
    const accent=color(settings.accentColor,color(context.appearance.theme.accent,'#C69B69'));
    c.save();
    try {
        if(!context.appearance.transparent&&settings.transparentBackground!==true) drawBackdrop(c,size.width,size.height,base,accent);
        const l=vinylLayout(size,setting(settings,'discScale',100,65,120));if(!l)return;
        clipRect(c,l.safe);
        record(c,l,context,frame,accent,base,setting(settings,'speed',35,20,60),cover);
        lyrics(c,l,context,frame,settings,base,accent);
    } finally {c.restore();}
}