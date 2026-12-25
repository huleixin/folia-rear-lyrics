import type {DeclarativeScene} from '../../../../shared/workshopDeclarativeScene.mjs';
import type {GeometryRuntimeDescriptor,StageContext,StageFrame} from './stageContext';
import type {StageSize} from './stageRuntime';

// drawDeclarativeScene.ts - finite host-owned primitives. No resources, code or expressions from packs.
const TAU=Math.PI*2;
const clamp=(v:number)=>Math.max(0,Math.min(1,Number.isFinite(v)?v:0));
const fract=(v:number)=>v-Math.floor(v);
const seed=(i:number)=>fract(Math.sin(i*91.731+2.192)*43758.5453);

export function drawDeclarativeScene(ctx:CanvasRenderingContext2D,context:StageContext,frame:StageFrame,size:StageSize,stage:DeclarativeScene,settings:GeometryRuntimeDescriptor['settings']){
    const {width:w,height:h}=size,m=Math.min(w,h);
    if(w<=0||h<=0)return;
    ctx.save();
    if(!context.appearance.transparent){
        const direction=stage.gradient.direction;
        const g=direction==='radial'?ctx.createRadialGradient(w*.5,h*.5,0,w*.5,h*.5,Math.hypot(w,h)/2):ctx.createLinearGradient(0,0,direction==='vertical'?0:w,direction==='horizontal'?0:h);
        g.addColorStop(0,stage.backgroundColor);g.addColorStop(1,stage.gradient.color);ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
    }
    const staticMode=context.appearance.staticMode;
    const phase=staticMode?0:(Number.isFinite(frame.lyricTime)?frame.lyricTime:0);
    const bass=settings.audioReactive&&!staticMode&&!frame.paused&&frame.audio.available?clamp(frame.audio.bands?.bass??0):0;
    for(let j=0;j<stage.layers.length;j++){
        const l=stage.layers[j],count=context.appearance.quality==='low'?Math.max(1,Math.ceil(l.count*.5)):l.count;
        const t=phase*l.speed,energy=bass*l.reactivity;
        ctx.globalAlpha=l.opacity;ctx.fillStyle=l.color;ctx.strokeStyle=l.color;
        for(let i=0;i<count;i++){
            const u=(i+.5)/count,a=u*TAU,idx=j*131+i*7,random=seed(idx),randomY=seed(idx+1);
            const r=l.size*m*settings.scale*(1+.25*energy);
            let x=l.x*w,y=l.y*h,scale=1;
            if(l.motion==='orbit'){x+=Math.cos(a+t)*l.spread*w*.35;y+=Math.sin(a+t)*l.spread*h*.35;}
            else if(l.motion==='wave')y+=Math.sin(a+t*2)*l.spread*h*.12;
            else if(l.motion==='rise')y-=fract(u+t*.12)*l.spread*h*.5;
            else if(l.motion==='pulse')scale=1+.16*Math.sin(t*2+a);
            const rr=r*scale;
            if(l.kind==='rings'){
                ctx.lineWidth=Math.max(.6,m*.0025*(1+energy));ctx.beginPath();ctx.arc(x,y,Math.max(.1,rr*(.2+u*l.spread)),0,TAU);ctx.stroke();
            }else if(l.kind==='bars'){
                const bw=Math.max(1,rr*.07),bh=rr*(.2+.8*random)*(1+.4*energy);
                ctx.fillRect(x+(u-.5)*l.spread*w-bw/2,y-bh/2,bw,bh);
            }else{
                x+=(random-.5)*l.spread*w;y+=(randomY-.5)*l.spread*h;
                const radius=Math.max(.5,rr*(l.kind==='particles'?.06:.15)*(.45+random));
                ctx.beginPath();
                if(l.kind==='particles'||settings.shape==='circle')ctx.arc(x,y,radius,0,TAU);
                else if(settings.shape==='square')ctx.rect(x-radius,y-radius,radius*2,radius*2);
                else {ctx.moveTo(x,y-radius);ctx.lineTo(x+radius,y);ctx.lineTo(x,y+radius);ctx.lineTo(x-radius,y);ctx.closePath();}
                ctx.fill();
            }
        }
    }
    ctx.restore();
}
