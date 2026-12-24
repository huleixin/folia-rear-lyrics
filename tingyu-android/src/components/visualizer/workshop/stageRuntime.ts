import {sampleStageFrame,type StageContext,type StageFrame,type AudioFrame} from './stageContext';
/** Trusted host-only frame scheduling; no downloaded descriptor can provide functions. */
export interface WorkshopFrameDriver { visible():boolean; schedule(cb:(time:number)=>void):number; cancel(handle:number):void; afterCommit(cb:()=>void):()=>void; }
export interface StageSize {width:number;height:number;safeArea:Readonly<{left:number;top:number;width:number;height:number}>;orientation:'portrait'|'landscape'}
export interface StageRuntimeDriver {
    sample():{time:number;paused:boolean;audio:AudioFrame};
    enabled():boolean;
    continuous():boolean;
    /** Optional finite host-owned transition (e.g. vinyl tonearm lift), never a package callback. */
    needsPausedFrame?():boolean;
    schedule(cb:(time:number)=>void):number;
    cancel(handle:number):void;
    onFrame(context:StageContext,frame:StageFrame,size:StageSize):void;
    onResize?(size:StageSize):void;
    onChange?(context:StageContext):void;
    onFailure?(error:unknown):void;
    onDispose?():void;
}
/**
 * Trusted bundled code provides callbacks. Signed data packages never register functions.
 * Hidden/inactive hosts cancel pending callbacks; pause/static/size/seek still draw one invalidated frame.
 */
export class StageRuntime {
    private previous?:StageFrame;
    private pending:number|null=null;
    private disposed=false;
    private failed=false;
    private size:StageSize={width:0,height:0,safeArea:{left:0,top:0,width:0,height:0},orientation:'portrait'};
    constructor(private context:StageContext,private driver:StageRuntimeDriver){}
    lyricTime={get:()=>this.previous?.lyricTime??0};
    isPaused=()=>this.previous?.paused??true;
    getPower=()=>this.previous?.audio.power??null;
    getBands=()=>this.previous?.audio.bands??null;
    update(context:StageContext,rearmPending=false){
        if(this.disposed||this.failed)return;
        if(rearmPending)this.cancelPending();
        if(this.context.track.instance!==context.track.instance)this.previous=undefined;
        this.context=context;
        this.driver.onChange?.(context);
        this.invalidate();
    }
    resize(size:StageSize){
        if(this.disposed||this.failed)return;
        this.size=size;
        this.driver.onResize?.(size);
        this.invalidate();
    }
    reconcile(rearmPending=false){if(this.driver.enabled()){if(rearmPending)this.cancelPending();this.invalidate();}else this.cancelPending();}
    invalidate(){
        if(this.disposed||this.failed||this.pending!==null||!this.driver.enabled()||this.size.width<=0||this.size.height<=0)return;
        this.pending=this.driver.schedule(this.tick);
    }
    private tick=()=>{
        this.pending=null;
        if(this.disposed||this.failed||!this.driver.enabled())return;
        try {
            const {time,paused,audio}=this.driver.sample();
            const frame=sampleStageFrame(this.context,time,paused,audio,this.previous);
            this.previous=frame;
            this.driver.onFrame(this.context,frame,this.size);
            if(!this.context.appearance.staticMode&&(!paused&&this.driver.continuous()||this.driver.needsPausedFrame?.()===true))this.invalidate();
        }catch(error){
            this.failed=true;
            this.driver.onFailure?.(error);
        }
    };
    private cancelPending(){if(this.pending!==null){this.driver.cancel(this.pending);this.pending=null;}}
    dispose(){
        if(this.disposed)return;
        this.disposed=true;this.cancelPending();this.previous=undefined;this.driver.onDispose?.();
    }
}