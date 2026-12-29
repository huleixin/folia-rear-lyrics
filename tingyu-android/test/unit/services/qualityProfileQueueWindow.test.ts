import {expect,it,vi,beforeEach,afterEach} from 'vitest';
import {resolveNativeQueueWindow} from '@/services/nativeQueueWindow';
import {useAudioSettingsStore} from '@/stores/useAudioSettingsStore';
import {normalizeQualityProfiles} from '@/services/qualityProfiles';
import {getPlaybackSongKey} from '@/utils/appPlaybackGuards';

const bridge=vi.hoisted(()=>({resolve:vi.fn(async(song:any,quality:any)=>({audioUrl:`https://test.example/${song.id}-${quality}.mp3`}))}));
vi.mock('@/services/prefetchService',()=>({getPrefetchedData:()=>null,resolvePrefetchAudioUrl:bridge.resolve,updatePrefetchedAudioUrl:vi.fn()}));
vi.mock('@/services/nativeLocalMusic',()=>({nativeAudioUrlForRef:async()=>null}));
vi.mock('@/services/nativePlaybackBridge',()=>({buildNativePlaybackPayload:(song:any)=>({title:song.name,artist:'Artist',album:'Album',coverUrl:'',duration:song.durationMs})}));
vi.mock('@/services/shufflePlayback',()=>({shufflePlayback:{next:()=>null,observe:()=>{},setEnabled:()=>{},setSuspended:()=>{}}}));
const track=(id:number,providerId:string)=>({id,name:`Track ${id}`,artists:[],durationMs:12000,sourceRef:{kind:'online',providerId,mediaId:String(id)}} as any);
const queue=[track(1,'qq'),track(2,'netease'),track(3,'kugou')];
const windowFor=()=>resolveNativeQueueWindow({songKey:getPlaybackSongKey(queue[0]),queue,localSongs:[],quality:'high',loop:'off',shuffleActive:false,signal:new AbortController().signal,isCurrent:()=>true});
beforeEach(()=>{
    vi.stubGlobal('window',{Capacitor:{getPlatform:()=> 'android'}});
    useAudioSettingsStore.setState({
        qualityNetwork:'wifi',
        qualityProfiles:normalizeQualityProfiles({wifi:{default:'lossless',providers:{netease:'master',kugou:'hires'}},
            mobile:{default:'standard',providers:{netease:'high'}}},'lossless'),
    });
    bridge.resolve.mockClear();
});
afterEach(()=>vi.unstubAllGlobals());
it('requests only upcoming tracks using provider-specific preferences, then uses new network at next refill',async()=>{
    const wifi=await windowFor();
    expect(wifi.tracks.map(t=>t.qualityPreference)).toEqual(['master','hires']);
    expect(bridge.resolve.mock.calls.map(c=>[c[0].id,c[1]])).toEqual([[2,'master'],[3,'hires']]);
    bridge.resolve.mockClear();
    useAudioSettingsStore.setState({qualityNetwork:'mobile'});
    const mobile=await windowFor();
    expect(mobile.tracks.map(t=>t.qualityPreference)).toEqual(['high','standard']);
    expect(bridge.resolve.mock.calls.map(c=>[c[0].id,c[1]])).toEqual([[2,'high'],[3,'standard']]);
});
it('a network change during resolution cannot deliver obsolete quality or claim the queue ended',async()=>{
    bridge.resolve.mockImplementationOnce(async(song:any,quality:any)=>{
        useAudioSettingsStore.setState({qualityNetwork:'mobile'});
        return {audioUrl:`https://test.example/${song.id}-${quality}.mp3`};
    });
    const current=await windowFor();
    expect(current).toMatchObject({tracks:[],verdict:'unknown',continues:true});
});