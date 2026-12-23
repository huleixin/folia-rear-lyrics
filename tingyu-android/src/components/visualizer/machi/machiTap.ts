/** Recognize an actual primary short tap independently of a synthetic click. */
type TapPointer={pointerId:number;isPrimary:boolean;button:number;clientX:number;clientY:number};
export type MachiTap={id:number;x:number;y:number;time:number;valid:boolean};

export function beginMachiTap(previous:MachiTap|null,p:TapPointer,now:number):MachiTap|null {
    if(!p.isPrimary || p.button!==0){if(previous)previous.valid=false;return previous;}
    return {id:p.pointerId,x:p.clientX,y:p.clientY,time:now,valid:true};
}
export function moveMachiTap(tap:MachiTap|null,p:TapPointer) {
    if(tap && (tap.id!==p.pointerId || !p.isPrimary || Math.hypot(p.clientX-tap.x,p.clientY-tap.y)>7))tap.valid=false;
}
export function finishMachiTap(tap:MachiTap|null,p:TapPointer,now:number):boolean{
    moveMachiTap(tap,p);
    return !!tap?.valid && now>=tap.time && now-tap.time<550 && p.button===0;
}