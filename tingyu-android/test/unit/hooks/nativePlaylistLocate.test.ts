// @vitest-environment jsdom
import React, { act, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { useNativeCollectionPage } from '@/library/suites/mobile/native/useNativeCollectionPage';
import NativeLocalMusicSubpage from '@/library/suites/mobile/native/NativeLocalMusicSubpage';
import { useLocalTrackSortStore } from '@/library/core/state/useLocalTrackSortStore';
import { usePlaybackStore } from '@/stores/usePlaybackStore';
import { entryKeyAt, buildDuplicateOccurrences } from '@/library/core/model/collectionEntries';
import { getPlaybackSongKey } from '@/utils/appPlaybackGuards';
import { PlayerState, type LocalSong, type SongResult } from '@/types';

// test/unit/hooks/nativePlaylistLocate.test.ts
const capture=vi.hoisted(()=>({active:false,model:null as any,actions:null as any,collection:{source:'local',type:'playlist',id:'qa'}}));
vi.mock('react-i18next',async original=>({...await original<typeof import('react-i18next')>(),useTranslation:()=>({t:(key:string)=>key})}));
vi.mock('@/hooks/useNativePage',()=>({useNativePage:(_r:any,_id:any,active:boolean,model:any,actions:any)=>{Object.assign(capture,{active,model,actions});return true;}}));
vi.mock('@/services/nativePages',()=>({NATIVE_FIRST:true,absolutePageImage:(v:any)=>v??''}));
vi.mock('@/services/onlineMusic/omni',()=>({omni:{getProviderLabel:()=> 'QQ音乐'}}));
vi.mock('@/services/onlineMusic/songAvailability',()=>({isSongUnavailable:()=>false}));
vi.mock('@/stores/useCollectionNavigationStore',()=>({useCollectionNavigationStore:(select:any)=>select({snapshot:{stack:[capture.collection]}})}));
vi.mock('@/stores/useAppViewStore',()=>({useAppViewStore:(select:any)=>select({view:'home'})}));
vi.mock('@/stores/useSettingsModalStore',()=>({useSettingsModalStore:(select:any)=>select({settingsModalState:{isOpen:false}})}));
vi.mock('@/library/core/bindings/useLibraryHomeActions',()=>({useLibraryHomeActions:()=>({importBusy:false})}));
vi.mock('@/services/localPlaylistService',async original=>({...await original<typeof import('@/services/localPlaylistService')>(),getFavoriteLocalPlaylist:async()=>({songIds:[]})}));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;

function pageView(tracks: SongResult[], matchIndexes: number[] | null) {
    const { occurrences } = buildDuplicateOccurrences(tracks, null);
    return { displayTracks: tracks, matchIndexes, entryKeyAt: (i:number) => entryKeyAt(tracks, occurrences, i) };
}

it('locates a far-away playing song, clears an excluding filter and publishes its stronger state immediately',async()=>{
    const songs=Array.from({length:400},(_,id)=>({id,name:`Track ${id}`,artists:[],album:{id:1,name:''},durationMs:1000}));
    const previous=usePlaybackStore.getState();
    usePlaybackStore.setState({currentSong:songs[250] as any,playerState:'PLAYING' as any});
    const root=createRoot(document.createElement('div'));
    function Probe(){
        const ref=useRef<HTMLElement>(null),[query,setQuery]=useState('');
        const model:any={view:pageView(songs as SongResult[],query?[1]:null),query,committedQuery:query,setQuery,field:'original',direction:'asc',playlistSort:{field:'original',direction:'asc'},sourceFilter:'',setSourceFilter:vi.fn(),sessionKey:'qa',
            actions:{capabilities:{reload:{supported:true},scope:{enabled:true,supported:true}},playScope:()=>{},enqueueScope:()=>{}},mutations:{capabilities:{subscribe:{supported:false}}}};
        useNativeCollectionPage(ref,{collection:{source:'local',type:'playlist',id:'qa'},isInteractive:false,onBack:()=>{}} as any,model,'Playlist',400,()=>{},()=>{},()=>{});
        return null;
    }
    const section=()=>capture.model.sections.find((s:any)=>s.id==='tracks');
    try{
        await act(async()=>root.render(React.createElement(Probe)));
        expect(capture.active).toBe(true); // Native input does not wait for an invisible HTML entry timer.
        expect(section()).toMatchObject({activeIndex:250,playing:true,offset:0});
        await act(async()=>capture.actions.locateCurrent({}));
        const firstRevision=section().locateRevision;
        expect(firstRevision).toBeGreaterThan(0);
        expect(section()).toMatchObject({offset:200});
        expect(section().items[50]).toMatchObject({selected:true,id:`${getPlaybackSongKey(songs[250] as any)}-0`});
        await act(async()=>capture.actions.filter({text:'excluding current'}));
        expect(section().activeIndex).toBe(-1);
        await act(async()=>capture.actions.locateCurrent({}));
        expect(section()).toMatchObject({activeIndex:250,offset:200});
        expect(section().locateRevision).toBeGreaterThan(firstRevision);
        await act(async()=>usePlaybackStore.setState({currentSong:songs[251] as any}));
        expect(section().items[50].selected).toBe(false);
        expect(section().items[51].selected).toBe(true);
    }finally{act(()=>root.unmount());usePlaybackStore.setState(previous);}
});

const localTrack = (id: string): SongResult => ({
    id, name: 'Same title', artists: [], album: { id: 1, name: 'Album' }, durationMs: 1000,
    sourceRef: { kind: 'local', mediaId: id },
});
const locateButton=()=>capture.model.sections.find((s:any)=>s.id==='toolbar')?.items.find((item:any)=>item.id==='locateCurrent');

it.each([['playlist','qa-favorites',396],['album','qa-album',500],['folder','folder-direct:qa',1101]] as const)(
    'publishes the paused locator contract for %s %s with %i songs',async(type,id,count)=>{
        const tracks=Array.from({length:count},(_,index)=>localTrack(`library-${index}`));
        const target=count-2;
        const previous=usePlaybackStore.getState(),previousCollection=capture.collection;
        capture.collection={source:'local',type,id};
        usePlaybackStore.setState({currentSong:{...tracks[target],sourceRef:undefined,localRef:{songId:`library-${target}`}} as SongResult,playerState:PlayerState.PAUSED});
        const root=createRoot(document.createElement('div'));
        function Probe(){
            const ref=useRef<HTMLElement>(null);
            const model:any={view:pageView(tracks,null),query:'',committedQuery:'',setQuery:()=>{},field:'original',direction:'asc',playlistSort:{field:'original',direction:'asc'},sourceFilter:'',setSourceFilter:vi.fn(),sessionKey:id,
                actions:{capabilities:{reload:{supported:true},scope:{enabled:true,supported:true}},playScope:()=>{},enqueueScope:()=>{}},mutations:{capabilities:{subscribe:{supported:false}}}};
            useNativeCollectionPage(ref,{collection:capture.collection,isInteractive:true,onBack:()=>{}} as any,model,'Local',count,()=>{},()=>{},()=>{});
            return null;
        }
        const section=()=>capture.model.sections.find((s:any)=>s.id==='tracks');
        try{
            await act(()=>root.render(React.createElement(Probe)));
            expect(locateButton()).toBeDefined();
            expect(section()).toMatchObject({total:count,activeIndex:target,playing:false,offset:0,locateRevision:0});
            await act(()=>capture.actions.locateCurrent({}));
            const expectedOffset=Math.floor(target/100)*100;
            expect(section().offset).toBe(expectedOffset);
            expect(section().items.filter((item:any)=>item.selected).map((item:any)=>item.id)).toEqual([`local:library-${target}-0`]);
            await act(()=>root.render(null));
            await act(()=>root.render(React.createElement(Probe)));
            expect(section()).toMatchObject({offset:expectedOffset,locateRevision:0});
            await act(()=>usePlaybackStore.setState({currentSong:{...tracks[target],sourceRef:{kind:'online',providerId:'qq',mediaId:`library-${target}`}}}));
            expect(locateButton()).toBeUndefined();
            expect(section()).toMatchObject({activeIndex:-1,locateRevision:0});
            await act(()=>usePlaybackStore.setState({currentSong:null}));
            expect(locateButton()).toBeUndefined();
        } finally {
            await act(()=>root.unmount());
            usePlaybackStore.setState(previous);
            capture.collection=previousCollection;
        }
    },
);

it('uses the real local music subpage for filtered, sorted and folder-scoped song windows',async()=>{
    const songs=Array.from({length:1102},(_,index)=>({
        id:`local-${index}`,title:index===5||index===1055?'Duplicate':`Track ${index}`,titleOrigin:'import',
        folderName:index===1101?'Other':'Library',fileName:`${index}.mp3`,filePath:`${index}.mp3`,duration:2000,
        importedMetadata:{artistNames:['Artist'],albumName:'Album'},
    })) as LocalSong[];
    const stateBefore=usePlaybackStore.getState(),sortBefore=useLocalTrackSortStore.getState();
    usePlaybackStore.setState({currentSong:localTrack('local-1055'),playerState:PlayerState.PAUSED});
    useLocalTrackSortStore.setState({field:'fileName',direction:'asc'});
    const root=createRoot(document.createElement('div'));
    const props:any={localSongs:songs,localPlaylists:[],localLibraryCatalog:{ready:false,entities:[],assignments:[]},localMusicState:{activeRow:0},homeResources:{actions:{}}};
    const section=()=>capture.model.sections.find((s:any)=>s.id==='local-songs');
    const send=(action:string,text?:string)=>act(()=>capture.actions[action]({text}));
    try {
        await act(()=>root.render(React.createElement(NativeLocalMusicSubpage,{props,open:true,onClose:()=>{}})));
        expect(section()).toMatchObject({total:1102,activeIndex:1055,playing:false,locateRevision:0});
        await send('locateCurrent');
        expect(section()).toMatchObject({offset:1000});
        expect(section().items[55]).toMatchObject({id:'local:local-1055',selected:true});
        await send('filter','Duplicate');
        expect(section()).toMatchObject({activeIndex:1,total:2,locateRevision:0});
        expect(section().items.map((item:any)=>item.selected)).toEqual([false,true]);
        await send('filter','excludes all');
        expect(section()).toMatchObject({activeIndex:-1,total:0});
        expect(locateButton()).toBeDefined();
        await send('locateCurrent');
        expect(capture.model.sections.find((s:any)=>s.id==='filter').value).toBe('');
        expect(section()).toMatchObject({activeIndex:1055,offset:1000});
        await send('toggle-sort-dir');
        expect(section()).toMatchObject({activeIndex:46,offset:0,locateRevision:0});
        await send('tab:folders');
        await send('open-folder:Library');
        expect(section()).toMatchObject({total:1101,activeIndex:45,locateRevision:0});
        await send('parent');
        await send('open-folder:Other');
        expect(section()).toMatchObject({total:1,activeIndex:-1,offset:0,locateRevision:0});
        expect(locateButton()).toBeUndefined();
        await act(()=>usePlaybackStore.setState({currentSong:localTrack('local-1101')}));
        expect(section()).toMatchObject({total:1,activeIndex:0,playing:false});
        expect(section().items[0].selected).toBe(true);
    } finally {
        await act(()=>root.unmount());
        usePlaybackStore.setState(stateBefore);
        useLocalTrackSortStore.setState(sortBefore);
        localStorage.removeItem('local_track_sort_direction');
    }
});
