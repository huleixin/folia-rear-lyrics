import {afterEach,expect,it,vi} from 'vitest';
import {createRearLyricsTransport} from '@/services/rearLyricsTransport';
import type {RearStateSnapshot} from '@/services/rearStateRelay';
import type {ObsBrowserSourceConfig} from '@/types/obsBrowserSource';
import {PlayerState} from '@/types';
const raw={manifest:{schemaVersion:1,id:'ext:qa.geometry',versionCode:1,hostApi:1,entryType:'declarative-v1',entryPath:'stage.json',targets:['front','rear'],backends:['web'],visual:{audioReactive:true}},stage:{renderer:'lyrics-geometry-v1',color:'#EEF2FF',accentColor:'#6E74C9',backgroundColor:'#101631',shape:'circle'},parameters:{scale:1.5,audioReactive:true},generation:7,scope:'manual'};
const owner={engine:'media3',songKey:'song-a',epoch:'epoch-a',outputSessionId:'output-a',sessionId:'native-process',eventRevision:1,playing:false,positionMs:3000,durationMs:50_000,title:'Fixture A'};
const base={activePlaybackContext:'main',stageSource:null,hasTrack:true,song:{id:'song-a',name:'Fixture A'},lyrics:{lines:[]},songArtist:'Fixture',visualizerMode:'classic',playbackSongKey:owner.songKey,playbackSessionId:owner.outputSessionId,playbackEpoch:owner.epoch} as unknown as ObsBrowserSourceConfig;
const first=()=>({revision:1,config:base,owner,track:owner,clock:{currentTime:3,duration:50,playerState:PlayerState.PAUSED,playbackRate:1,sentAtMs:Date.now(),playbackSongKey:owner.songKey,playbackSessionId:owner.outputSessionId,playbackEpoch:owner.epoch}} as RearStateSnapshot);
function install(origin='https://rear.folia.local'){
    vi.stubGlobal('window',Object.assign(new EventTarget(),{setTimeout,clearTimeout,location:{origin}}));
    vi.stubGlobal('Image',class {set src(_value:string){}});
    let incoming:(snapshot:RearStateSnapshot)=>void=()=>undefined;
    const config=vi.fn();const stop=createRearLyricsTransport(()=>undefined,()=>undefined,false,{receiveSnapshots:receive=>{incoming=receive;return ()=>undefined;}}).subscribe({config,clock:vi.fn(),audio:vi.fn(),connected:vi.fn()});
    return {config,stop,send:async(s:RearStateSnapshot)=>{incoming(s);for(let i=0;i<12;i++)await Promise.resolve();}};
}
afterEach(()=>vi.unstubAllGlobals());
it('workshop hydration is not a null selection; same-revision pending-to-valid is emitted and never inherits stale descriptor',async()=>{
    const v=install();const s=first();
    await v.send({...s,workshopRearPending:true,workshopRearStage:raw});
    expect(v.config.mock.lastCall?.[0].workshopRearPending).toBe(true);
    expect(v.config.mock.lastCall?.[0].rearWorkshopStage).toBeNull();
    await v.send({...s,config:undefined,workshopRearPending:false,workshopRearStage:raw});
    expect(v.config.mock.lastCall?.[0].workshopRearPending).toBe(false);
    expect(v.config.mock.lastCall?.[0].rearWorkshopStage.id).toBe('ext:qa.geometry');
    await v.send({...s,config:undefined,workshopRearPending:true,workshopRearStage:null});
    expect(v.config.mock.lastCall?.[0].workshopRearPending).toBe(true);expect(v.config.mock.lastCall?.[0].rearWorkshopStage).toBeNull();
    await v.send({...s,config:undefined,workshopRearPending:false,workshopRearStage:null});
    expect(v.config.mock.lastCall?.[0].workshopRearPending).toBe(false);expect(v.config.mock.lastCall?.[0].rearWorkshopStage).toBeNull();
    v.stop();
});
it('untrusted origin cannot set pending gate or supply a descriptor',async()=>{
    const v=install('https://external.invalid');await v.send({...first(),workshopRearPending:true,workshopRearStage:raw});
    expect(v.config.mock.lastCall?.[0].workshopRearPending).toBe(false);expect(v.config.mock.lastCall?.[0].rearWorkshopStage).toBeNull();v.stop();
});
