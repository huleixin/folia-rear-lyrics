import type {WorkshopFrameDriver} from '@tingyu/components/visualizer/workshop/stageRuntime';
import {requestVisualizerAnimationFrame,cancelVisualizerAnimationFrame} from '@tingyu/utils/visualizerFrameChannel';
import {themePower} from './power';

/** The legitimate MAML host owns AOD frame requests. No timer or wake request is created here. */
export function createThemeWorkshopFrameDriver(allowed:()=>boolean):WorkshopFrameDriver&{dispose():void}{
    let live=true,next=1;
    const pending=new Map<number,{fn:(time:number)=>void;delegated?:number}>();
    const visible=()=>live&&allowed()&&!themePower().asleep&&(!document.hidden||themePower().aod);
    const manual=()=>themePower().aod&&themePower().hostDriven;
    const consume=(id:number,now:number)=>{const job=pending.get(id);if(!job)return;pending.delete(id);if(visible())job.fn(now);};
    const scheduleDelegated=(id:number,job:{fn:(time:number)=>void;delegated?:number})=>{
        if(!visible()||manual()||job.delegated!==undefined)return;
        job.delegated=requestVisualizerAnimationFrame(now=>consume(id,now));
    };
    const cancel=(id:number)=>{const job=pending.get(id);if(job?.delegated!==undefined)cancelVisualizerAnimationFrame(job.delegated);pending.delete(id);};
    const schedule=(fn:(now:number)=>void)=>{const id=next++;if(!live)return id;const job={fn};pending.set(id,job);scheduleDelegated(id,job);return id;};
    const cadence=()=>{for(const [id,job] of pending){if(job.delegated!==undefined){cancelVisualizerAnimationFrame(job.delegated);delete job.delegated;}scheduleDelegated(id,job);}};
    const flush=()=>{if(!visible()||!themePower().aod)return;
        // Snapshot prevents a continuous renderer or afterCommit from scheduling an endless same-tick loop.
        for(const [id,job] of [...pending]){if(job.delegated!==undefined)cancelVisualizerAnimationFrame(job.delegated);consume(id,performance.now());}
    };
    window.addEventListener('theme-aod-paint',flush);window.addEventListener('theme-power',cadence);window.addEventListener('theme-workshop-cadence',cadence);document.addEventListener('visibilitychange',cadence);
    return {visible,schedule,cancel,afterCommit(cb){if(manual()){const id=schedule(()=>cb());return()=>cancel(id);}const id=requestAnimationFrame(cb);return()=>cancelAnimationFrame(id);},dispose(){live=false;for(const id of [...pending.keys()])cancel(id);window.removeEventListener('theme-aod-paint',flush);window.removeEventListener('theme-power',cadence);window.removeEventListener('theme-workshop-cadence',cadence);document.removeEventListener('visibilitychange',cadence);}};
}
