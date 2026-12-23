/** One actual front-presentation paint task, independent of the graphics RAF queue.
 * Native WebView can discard a first-frame RAF during a route handoff. A message
 * task does not depend on that frame subscription and does not run continuously.
 * Subsequent animation frames and native/DOM presentation acknowledgments remain
 * owned by their existing schedulers. */
export function createSceneShiftPresentationTask() {
    // Own a separate numeric namespace from native RAF, positive graphics
    // handles, and ordinary rear low-power handles.
    let nextHandle=Number.MIN_SAFE_INTEGER;
    let pending:{handle:number;callback:FrameRequestCallback}|null=null;
    let fallback:number|null=null,disposed=false;
    let channel:MessageChannel|null=null;
    try{if(typeof MessageChannel==='function')channel=new MessageChannel();}catch{/* one compatible task below */}
    const dispatch=(handle:number)=>{
        if(disposed||pending?.handle!==handle)return;
        const callback=pending.callback;
        pending=null;fallback=null;
        callback(performance.now());
    };
    if(channel)channel.port1.onmessage=event=>dispatch(event.data);
    const cancel=(handle:number):boolean=>{
        if(!Number.isSafeInteger(handle)||handle<=Number.MIN_SAFE_INTEGER||handle>nextHandle)return false;
        if(pending?.handle===handle){
            pending=null;
            if(fallback!==null){window.clearTimeout(fallback);fallback=null;}
        }
        return true;
    };
    return {
        schedule(callback:FrameRequestCallback):number{
            if(disposed)throw new Error('scene-shift-presentation-disposed');
            if(pending)cancel(pending.handle);
            const handle=++nextHandle;
            pending={handle,callback};
            if(channel)channel.port2.postMessage(handle);
            else fallback=window.setTimeout(()=>dispatch(handle),0);
            return handle;
        },
        cancel,
        dispose(){
            if(disposed)return;
            if(pending)cancel(pending.handle);
            disposed=true;
            if(channel){channel.port1.onmessage=null;channel.port1.close();channel.port2.close();}
        },
    };
}
