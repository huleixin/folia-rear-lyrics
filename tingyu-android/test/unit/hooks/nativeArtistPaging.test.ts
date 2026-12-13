// @vitest-environment jsdom
import React, { act, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { useNativeArtistPage } from '@/library/suites/mobile/native/useNativeArtistPage';
import { usePlaybackStore } from '@/stores/usePlaybackStore';
import { PlayerState, type SongResult } from '@/types';

const capture = vi.hoisted(() => ({page:null as any, actions:null as any}));
vi.mock('react-i18next', async original => ({...await original<typeof import('react-i18next')>(),useTranslation:()=>({t:(key:string)=>key})}));
vi.mock('@/hooks/useNativePage', () => ({useNativePage:(_r:any,_id:any,_active:boolean,page:any,actions:any) => {
    Object.assign(capture,{page,actions}); return true;
}}));
vi.mock('@/services/nativePages',()=>({NATIVE_FIRST:true,absolutePageImage:(v:any)=>v??''}));
vi.mock('@/services/onlineMusic/omni',()=>({omni:{getProviderLabel:()=> 'QQ'}}));

it('dispatches continuation separately from range and resolves play/menu/locate after album and filter changes', async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
    const songs = Array.from({length:110}, (_,i) => ({
        id:String(i),name:'Song '+i,artists:[],album:{id:1,name:''},durationMs:1000,
        sourceRef:{kind:'online',providerId:'qq',mediaId:String(i)},
    } as SongResult));
    const before=usePlaybackStore.getState();
    usePlaybackStore.setState({currentSong:songs[101],playerState:PlayerState.PLAYING});
    const play=vi.fn(), menu=vi.fn(), loadMoreSongs=vi.fn();
    const root=createRoot(document.createElement('div'));
    function Probe(){
        const ref=useRef<HTMLElement>(null), [query,setQuery]=useState(''), [tab,select]=useState<'songs'|'albums'>('songs');
        const model:any={sessionKey:'qa-paged-artist',topSongs:songs,playableTopSongs:songs,shownAlbums:[],albums:[],
            isFilterActive:!!query,query,setQuery,actions:{}};
        const props:any={isInteractive:true,resource:{loadMoreSongs},collection:{source:'online',providerId:'qq'}};
        useNativeArtistPage(ref,props,model,{displayTracks:songs,matchIndexes:query?[10]:undefined} as any,tab,select,play,menu,
            {status:'ready',albumSync:{state:'none'},songSync:{state:'more',offset:113}} as any);
        return null;
    }
    const tracks=()=>capture.page.sections.find((s:any)=>s.id==='tracks');
    try {
        await act(async()=>root.render(React.createElement(Probe)));
        const firstAction=tracks().items[0].action;
        capture.actions[tracks().more]({});
        expect(loadMoreSongs).toHaveBeenCalledWith(113,false);
        capture.actions[tracks().items[10].action]({});
        expect(play).toHaveBeenCalledWith(songs[10]);
        await act(async()=>capture.actions.range({value:100}));
        expect(loadMoreSongs).toHaveBeenCalledTimes(1);
        const item=tracks().items[1];
        expect(item).toMatchObject({number:'102',title:'Song 101'});
        capture.actions[item.secondary]({});
        expect(menu).toHaveBeenCalledWith(songs[101]);
        await act(async()=>capture.actions.albums({}));
        expect(tracks().more).toBeUndefined();
        expect(capture.actions[item.action]).toBeUndefined();
        await act(async()=>capture.actions.songs({}));
        expect(tracks()).toMatchObject({activeIndex:101,offset:100,playing:true});
        await act(async()=>capture.actions.filter({text:'only 11'}));
        expect(tracks().more).toBe('');
        expect(capture.actions[item.action]).toBeUndefined(); // outside filtered list
        expect(capture.actions[firstAction]).toBeUndefined(); // same row index now points to another song
        expect(tracks().items[0].number).toBe('11');
        await act(async()=>capture.actions.locateCurrent({}));
        expect(tracks().locateRevision).toBeGreaterThan(0);
        capture.actions[tracks().items[1].action]({});
        expect(play).toHaveBeenLastCalledWith(songs[101]);
    } finally { act(()=>root.unmount()); usePlaybackStore.setState(before); }
});
