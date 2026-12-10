// @vitest-environment jsdom
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { expect,it,vi } from 'vitest';
import { useNativeQueuedPlayback } from '@/hooks/useNativeQueuedPlayback';
import { usePlaybackStore } from '@/stores/usePlaybackStore';
import { useLxSourceStore } from '@/stores/useLxSourceStore';
import { useAudioSettingsStore } from '@/stores/useAudioSettingsStore';

// test/unit/hooks/nativeQueuedPlayback.test.ts
const bridge=vi.hoisted(()=>({stage:vi.fn(async(_element:HTMLMediaElement,_tracks:any[])=>{}),resolve:vi.fn(async(s:any)=>({audioUrl:`https://test.example/${s.id}.mp3`})),hook:false}));
vi.mock('@/services/nativeAudioElement',()=>({setNativeAudioQueue:bridge.stage}));
vi.mock('@/services/prefetchService',()=>({getPrefetchedData:()=>null,resolvePrefetchAudioUrl:bridge.resolve,updatePrefetchedAudioUrl:vi.fn()}));
vi.mock('@/services/nativeLocalMusic',()=>({nativeAudioUrlForRef:async(ref:string)=>`http://127.0.0.1/audio/${ref}`}));
vi.mock('@/services/nativePlaybackBridge',()=>({buildNativePlaybackPayload:(s:any)=>({title:s.name,artist:'Artist',album:'Album',coverUrl:'',duration:s.durationMs})}));
vi.mock('@/services/hostExtensionHooks',()=>({hasBeforePlayHook:()=>bridge.hook}));
vi.mock('@/services/shufflePlayback',()=>({shufflePlayback:{active:()=>false,setEnabled:()=>{},setSuspended:()=>{}}}));
it('adopts a native auto-transition without browser resource resolution or reopening the stage',async()=>{
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
    const old=usePlaybackStore.getState(),settings=useAudioSettingsStore.getState(),root=createRoot(document.createElement('div'));
    const queue=[1,2,3,4].map(id=>({id,name:`Song ${id}`,sourceRef:{kind:'online',providerId:'qq',mediaId:id},artists:[],durationMs:200000} as any));
    const audio={current:document.createElement('audio')},play=vi.fn(async()=>{});
    function Probe(){useNativeQueuedPlayback(audio,true,[],play);return null}
    try{
        usePlaybackStore.setState({currentSong:queue[0],playQueue:queue,audioSrc:'https://test.example/1.mp3',activePlaybackContext:'main',isFmMode:false});
        useAudioSettingsStore.setState({loopMode:'off',shuffleEnabled:false});
        await act(async()=>{root.render(h(Probe));});
        expect(bridge.stage).not.toHaveBeenCalled();
        expect(bridge.resolve).not.toHaveBeenCalled();
        const key='online:qq:2';
        bridge.stage.mockClear();
        await act(async()=>{useLxSourceStore.setState(state=>({revision:state.revision+1,extensionEnabled:false}));});
        expect(bridge.stage.mock.calls.some(call=>call[1].length===0&&(call as unknown as [unknown,unknown,{invalidateResolved?:boolean}])[2]?.invalidateResolved===true)).toBe(true);

        window.dispatchEvent(new CustomEvent('tingyu-native-queue-track',{detail:{songKey:key,uri:'https://test.example/2.mp3',position:17,paused:false,playing:true}}));
        expect(play).toHaveBeenCalledWith(queue[1],queue,false,{shouldNavigateToPlayer:false,nativeHandoff:{uri:'https://test.example/2.mp3',position:17,playing:true}});
        // Store replacement and the media callback can land in the same native turn, before React rerenders.
        const fresh=[...queue,{...queue[0],id:5,name:'New',sourceRef:{kind:'online',providerId:'qq',mediaId:5}}];
        await act(async()=>{
            usePlaybackStore.setState({playQueue:fresh});
            window.dispatchEvent(new CustomEvent('tingyu-native-queue-track',{detail:{songKey:'online:qq:5',uri:'https://test.example/5.mp3',position:11,playing:true}}));
        });
        expect(play.mock.lastCall).toEqual([fresh[4],fresh,false,{shouldNavigateToPlayer:false,nativeHandoff:{uri:'https://test.example/5.mp3',position:11,playing:true}}]);
    }finally{await act(()=>root.unmount());usePlaybackStore.setState(old);useAudioSettingsStore.setState(settings)}
});
