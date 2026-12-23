// @vitest-environment jsdom
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { usePlaybackStore } from '@/stores/usePlaybackStore';
import { finishRecovery } from '@/services/playbackRecoverySnapshot';
import MobileMiniPlayer from '@/library/suites/mobile/MobileMiniPlayer';
import type { SongResult } from '@/types';

const mini=vi.hoisted(()=>({render:vi.fn(()=>false),queue:vi.fn(async()=>true)}));
vi.mock('@/hooks/useComposeChrome',()=>({useComposeChrome:mini.render}));
vi.mock('@/hooks/useNativeChromeCover',()=>({useNativeChromeCover:()=>''}));
vi.mock('@/hooks/useMobileGlass',()=>({useMobileGlass:()=>{}}));
vi.mock('@/hooks/useReducedMotionFor',()=>({useReducedMotionFor:()=>false}));
vi.mock('@/services/nativeMinimalQueue',()=>({openNativeQueueSheet:mini.queue}));
vi.mock('@/services/playingAudioFormat',()=>({usePlayingAudioFormat:()=>''}));
vi.mock('@/services/nativeChrome',()=>({PREHIDE_COMPOSE_CHROME:false}));
vi.mock('@/platform/runtime',async(importOriginal)=>({...await importOriginal<object>(),isCapacitorAndroid:()=>true}));
vi.mock('@/library/suites/mobile/MobileArtwork',()=>({default:()=>null}));
vi.mock('@/library/suites/mobile/MiniPlayerProgress',()=>({default:()=>null}));
vi.mock('@/components/audio-tools/AudioToolButtons',()=>({QualityButton:()=>null}));
vi.mock('@/services/onlineMusic/omni',()=>({omni:{}}));
vi.mock('react-i18next',async(importOriginal)=>({...await importOriginal<object>(),useTranslation:()=>({t:(s:string)=>s})}));

it('keeps an empty queue accessible, releases the recovery hold, and revalidates stale actions',async()=>{
    Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});
    const host=document.createElement('div'),root=createRoot(host);
    const show=vi.fn(),toggle=vi.fn();
    const song={id:44,name:'Example',artists:[]} as unknown as SongResult;
    const frame=()=>mini.render.mock.calls.at(-1) as unknown as [unknown,string,boolean,{trackKey:string;disabled:boolean},{openStage:()=>boolean;toggle:()=>void},unknown,boolean];
    const button=(suffix:string)=>host.querySelector<HTMLButtonElement>('.ml-mini-'+suffix)!;
    usePlaybackStore.setState({currentSong:null,playQueue:[],transitionDisplay:null});
    try {
        await act(async()=>root.render(h(MobileMiniPlayer,{onBackToPlayer:show,onTogglePlayback:toggle})));
        expect(frame()[6]).toBe(true);
        act(()=>finishRecovery({status:'cleared',revision:2}));
        expect(frame()[6]).toBe(false);
        act(()=>usePlaybackStore.setState({transitionDisplay:{song,coverUrl:'cached'} as NonNullable<ReturnType<typeof usePlaybackStore.getState>['transitionDisplay']>}));
        expect(frame()[3]).toMatchObject({trackKey:'',disabled:true});
        expect(frame()[4].openStage()).toBe(false);
        expect(host.querySelector('.ml-mini')?.getAttribute('data-empty')).toBe('true');
        act(()=>usePlaybackStore.setState({currentSong:{name:'placeholder'} as SongResult}));
        expect(frame()[3].trackKey).toBe('');
        await act(async()=>{button('track').click();button('toggle').click();button('queue').click();});
        expect(mini.queue).toHaveBeenCalledTimes(1);
        expect(show).not.toHaveBeenCalled();expect(toggle).not.toHaveBeenCalled();
        act(()=>usePlaybackStore.setState({currentSong:song,transitionDisplay:null}));
        const valid=frame()[4];
        const node=host.querySelector('.ml-mini');
        expect(node?.hasAttribute('data-empty')).toBe(false);
        act(()=>usePlaybackStore.setState({playQueue:[]}));
        expect(frame()[3].trackKey).toBe('online:netease:44');
        expect(frame()[3].disabled).toBe(false);
        act(()=>{button('track').click();button('toggle').click()});
        act(()=>usePlaybackStore.setState({currentSong:{...song,id:45}}));
        expect(host.querySelector('.ml-mini')).toBe(node);
        expect(frame()[3].trackKey).toBe('online:netease:45');
        expect(valid.openStage()).toBe(false);valid.toggle();
        act(()=>usePlaybackStore.setState({currentSong:null}));
        expect(node?.getAttribute('data-empty')).toBe('true');
        expect(frame()[3].trackKey).toBe('');
        expect(show).toHaveBeenCalledTimes(1);expect(toggle).toHaveBeenCalledTimes(1);
    } finally {act(()=>root.unmount());}
});
