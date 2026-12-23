import {afterEach,expect,it,vi} from 'vitest';

const native=vi.hoisted(()=>({
    snapshot:vi.fn(),
    activeStage:vi.fn(),
    addListener:vi.fn(),
    unsubscribe:undefined as (()=>void)|undefined,
    changed:undefined as ((snapshot:unknown)=>void)|undefined,
}));
vi.mock('@capacitor/core',()=>({Capacitor:{getPlatform:()=> 'android'},registerPlugin:()=>native}));
vi.mock('react',()=>({
    useSyncExternalStore(subscribe:(listener:()=>void)=>()=>void, snapshot:()=>unknown){
        native.unsubscribe??=subscribe(()=>{});
        return snapshot();
    },
}));
import {useWorkshopActive} from '@/services/stageWorkshopBridge';

const id='ext:test.geometry';
const manifest={id,name:'Fixture',versionCode:1,targets:['front'],access:'free',backends:['web'],
    entryPath:'stage.json',schemaVersion:1,hostApi:1,entryType:'declarative-v1'};
const snapshot=(generation:number,selection:string|null=id)=>({
    generation,supportedTargets:['front'],selections:{front:selection,rear:null},
    installed:[{manifest,available:true}],
});
const active=(generation:number)=>({active:{generation,manifest,parameters:{},stage:{
    renderer:'lyrics-geometry-v1',color:'#ffffff',accentColor:'#ff8888',backgroundColor:'#000000',shape:'circle',
}}});
function setup(generation:number){
    vi.useFakeTimers();
    native.snapshot.mockResolvedValue(snapshot(generation));
    native.addListener.mockImplementation(async(_event,callback)=>{native.changed=callback;return {remove:async()=>{}};});
}
afterEach(()=>{
    native.unsubscribe?.();
    native.unsubscribe=undefined;
    native.changed=undefined;
    vi.resetAllMocks();
    vi.useRealTimers();
});

it('retries a null reply without requiring a changed selection generation',async()=>{
    setup(17);
    native.activeStage.mockResolvedValueOnce({active:null}).mockResolvedValueOnce(active(17));
    expect(useWorkshopActive()).toBeNull();
    await vi.advanceTimersByTimeAsync(0);
    native.changed?.(snapshot(17));
    expect(native.activeStage).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(80);
    expect(useWorkshopActive()?.generation).toBe(17);
    expect(native.activeStage).toHaveBeenCalledTimes(2);
});

it('cancels a queued retry when the selection is cleared',async()=>{
    setup(18);
    native.activeStage.mockResolvedValueOnce({active:null});
    expect(useWorkshopActive()).toBeNull();
    await vi.advanceTimersByTimeAsync(0);
    native.changed?.(snapshot(19,null));
    await vi.advanceTimersByTimeAsync(250);
    expect(native.activeStage).toHaveBeenCalledTimes(1);
    expect(useWorkshopActive()).toBeNull();
});

it('uses the native snapshot descriptor without a second bridge request',async()=>{
    setup(20);
    native.snapshot.mockResolvedValue({...snapshot(20),frontActive:active(20).active});
    expect(useWorkshopActive()).toBeNull();
    await vi.advanceTimersByTimeAsync(0);
    expect(useWorkshopActive()?.id).toBe(id);
    expect(native.activeStage).not.toHaveBeenCalled();
});
