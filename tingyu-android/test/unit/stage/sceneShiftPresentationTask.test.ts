import {expect,it,vi} from 'vitest';
import {createSceneShiftPresentationTask} from '@/components/visualizer/workshop/sceneShiftPresentationTask';
import {StageRuntime} from '@/components/visualizer/workshop/stageRuntime';
import {makeStageContext,NO_AUDIO} from '@/components/visualizer/workshop/stageContext';

const context=makeStageContext({
    target:'front',instance:'fixture-track',title:'Fixture',duration:160,lyrics:[
        {text:'Real line',startTime:89,endTime:94,words:[{text:'Real line',startTime:89,endTime:94}],translation:'',romanization:''},
    ],fontFamily:'sans-serif',transparent:false,showText:true,showTranslation:false,staticMode:false,quality:'normal',
    theme:{primary:'#ffffff',accent:'#c7362f',background:'#111111'},
});
const size={width:412,height:732,safeArea:{left:0,top:0,width:412,height:732},orientation:'portrait'} as const;
// Wait for the message task on a separate timer; the helper owns one slot, so no marker may overwrite it.
const drain=()=>new Promise<void>(resolve=>setTimeout(resolve,40));

it('presentation task executes once, distinguishes ownership, and makes cancellation idempotent',async()=>{
    const task=createSceneShiftPresentationTask();
    const draw=vi.fn(),canceled=vi.fn();
    try{
        const retired=task.schedule(canceled),active=task.schedule(draw);
        expect(Number.isSafeInteger(active)).toBe(true);
        expect(active).not.toBe(retired);
        expect(task.cancel(42)).toBe(false); // Ordinary graphic/RAF handle is not ours.
        expect(task.cancel(retired)).toBe(true);
        expect(task.cancel(retired)).toBe(true);
        await drain();
        expect(draw).toHaveBeenCalledTimes(1);
        expect(canceled).not.toHaveBeenCalled();
        expect(task.cancel(active)).toBe(true); // Late cancel cannot spill into another scheduler.
    }finally{task.dispose();}
});

it('rearms a dropped graphics callback only for a new readiness fence; new task draws once',async()=>{
    const task=createSceneShiftPresentationTask();
    let present=false,legacyCount=0;
    const legacyCancel=vi.fn(),draw=vi.fn();
    const runtime=new StageRuntime(context,{
        enabled:()=>true,continuous:()=>false,
        schedule:cb=>present?task.schedule(cb):++legacyCount, // old RAF handle never fires
        cancel:handle=>{if(!task.cancel(handle))legacyCancel(handle);},
        sample:()=>({time:90,paused:false,audio:NO_AUDIO}),
        onFrame:(_ctx,frame,dimensions)=>draw(frame,dimensions),
    });
    try{
        runtime.resize(size);
        runtime.update(context);
        runtime.reconcile();
        expect(legacyCount).toBe(1); // ordinary updates never duplicate a pending frame
        expect(draw).not.toHaveBeenCalled();
        present=true;
        runtime.reconcile(true);
        runtime.update(context);runtime.reconcile();runtime.invalidate();
        expect(legacyCancel).toHaveBeenCalledTimes(1);expect(legacyCancel).toHaveBeenCalledWith(1);
        await drain();
        expect(draw).toHaveBeenCalledTimes(1);
        expect(draw.mock.calls[0][0].lyricTime).toBe(90);
        expect(draw.mock.calls[0][1]).toEqual(size);
    }finally{runtime.dispose();task.dispose();}
});

it('hidden, disabled, and disposed runtimes never paint a queued presentation task',async()=>{
    const task=createSceneShiftPresentationTask();
    let enabled=true;
    const draw=vi.fn();
    const makeRuntime=()=>new StageRuntime(context,{
        enabled:()=>enabled,continuous:()=>false,schedule:cb=>task.schedule(cb),cancel:handle=>{task.cancel(handle);},
        sample:()=>({time:90,paused:false,audio:NO_AUDIO}),onFrame:draw,
    });
    const hidden=makeRuntime();
    const disposed=makeRuntime();
    try{
        hidden.resize(size);
        enabled=false;hidden.reconcile();
        await drain();
        expect(draw).not.toHaveBeenCalled();
        // Even an explicit readiness rearm while hidden schedules no new work.
        hidden.reconcile(true);
        await drain();
        expect(draw).not.toHaveBeenCalled();
        enabled=true;
        disposed.resize(size);disposed.dispose();
        await drain();
        expect(draw).not.toHaveBeenCalled();
        hidden.reconcile(true);
        await drain();
        expect(draw).toHaveBeenCalledTimes(1);
    }finally{hidden.dispose();disposed.dispose();task.dispose();}
});
