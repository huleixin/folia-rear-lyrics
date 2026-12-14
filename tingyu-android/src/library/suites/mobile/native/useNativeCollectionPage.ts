import { useEffect,useMemo,useRef,useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import type { LibraryCollectionSurfaceProps } from '../../../core/contracts/suite';
import type { useMobileCollection } from '../useMobileCollection';
import type { SongResult } from '../../../../types';
import type { NativePageModel, PageActions, PageSection } from '../../../../types/nativePages';
import { useNativePage } from '../../../../hooks/useNativePage';
import { absolutePageImage } from '../../../../services/nativePages';
import { getSongArtistLabel, getSongCoverUrl, getSongDurationMs } from '../../../../services/onlineMusic/songMetadata';
import { formatTime } from '../../../../utils/appPlaybackHelpers';
import { isLocalPlaybackSong } from '../../../../utils/appPlaybackGuards';
import { omni } from '../../../../services/onlineMusic/omni';
import { getPlaybackSongKey } from '../../../../utils/appPlaybackGuards';
import { isSongUnavailable } from '../../../../services/onlineMusic/songAvailability';
import { pageRowActions } from '../../../../utils/nativePageActions';
import { NATIVE_FIRST } from '../../../../services/nativePages';
import { useCollectionNavigationStore } from '../../../../stores/useCollectionNavigationStore';
import { useSettingsModalStore } from '../../../../stores/useSettingsModalStore';
import { collectionKey } from '../../../core/model/collectionIdentity';
import { catalogBadgePageFields } from '../../../../utils/catalogAudioLabels';
import { useAudioSettingsStore } from '../../../../stores/useAudioSettingsStore';
import { useLxSourceStore } from '../../../../stores/useLxSourceStore';
import { songSourceLabel } from '../../../../services/onlineMusic/songSourcePresentation';
import type { OwnedPlaybackSong } from '../../../../services/ownedPlaylistService';
import { boundedNativeTrackKeys, NATIVE_TRACK_WINDOW, useNativeTrackLocator } from './useNativeTrackLocator';
import { detailNotice } from '../detailNotice';

const trackActionKey = (song: SongResult) =>
    (song as Partial<OwnedPlaybackSong>).ownedEntryId ?? getPlaybackSongKey(song);

// src/library/suites/mobile/native/useNativeCollectionPage.ts
export function useNativeCollectionPage(root:RefObject<HTMLElement|null>,props:LibraryCollectionSurfaceProps,model:ReturnType<typeof useMobileCollection>,
    name:string,count:number|undefined,onSongMenu:(song:SongResult,index:number)=>void,onCollectionMenu:()=>void,onSubscribe:()=>void) {
    const {t}=useTranslation();const [filterOpen,setFilterOpen]=useState(false);
    const cacheQuality=useAudioSettingsStore(state=>state.audioQuality),cacheRouteRevision=useLxSourceStore(state=>state.revision);
    const collectionIdentity=collectionKey(props.collection);
    const top=useCollectionNavigationStore(state=>state.snapshot?.stack.at(-1));
    const settings=useSettingsModalStore(state=>state.settingsModalState.isOpen);
    const interactive=NATIVE_FIRST?!settings&&!!top&&collectionKey(top)===collectionKey(props.collection):props.isInteractive;
    const indexes=model.view.matchIndexes;
    const dataKey=`${model.committedQuery}:${model.field}:${model.direction}:${model.sourceFilter}:${model.playlistSort.field}:${model.playlistSort.direction}`;
    const {total,offset,activeKey,activeIndex,playing,locateRevision,canLocate,locate,requestRange}=useNativeTrackLocator({
        tracks:model.view.displayTracks,matchIndexes:indexes??undefined,scope:collectionIdentity,dataKey,
        clearFilter:()=>{model.setQuery('');model.setSourceFilter('');setFilterOpen(false)},
    });
    const actions:PageActions={back:props.onBack,menu:onCollectionMenu,playAll:model.actions.playScope,shuffleAll:model.actions.shuffleScope,enqueueAll:model.actions.enqueueScope,
        reload:model.actions.reload,resume:model.actions.resumeSync,subscribe:onSubscribe,locateCurrent:locate,
        filterToggle:()=>setFilterOpen(true),filterClose:()=>setFilterOpen(false),filter:e=>model.setQuery(e.text??''),range:e=>requestRange(e.value??0)};
    const rowKeys = useMemo(() => boundedNativeTrackKeys(model.view.displayTracks, indexes, (song, index) =>
        (song as Partial<OwnedPlaybackSong>).ownedEntryId ?? model.view.entryKeyAt(index) ?? String(index)),
    [model.view.displayTracks, model.view.entryKeyAt, indexes]);
    const showSources = props.collection.type === 'discovery'
        || props.collection.source === 'online' && props.collection.providerId === 'discovery';
    const sourceCount = model.snapshot?.detail?.providerData?.sourceCount;
    const items=useMemo(()=>Array.from({length:Math.max(0,Math.min(NATIVE_TRACK_WINDOW,total-offset))},(_,local)=>{
        const index=indexes?.[offset+local]??offset+local,song=model.view.displayTracks[index],key=trackActionKey(song);
        // 统一详情契约（阶段 E）：所有非歌手集合的歌名都是原始名；序号由独立 number 字段承载，
        // 由公共行组件决定展示 —— 不再把序号拼进歌名（旧专辑/每日推荐行为）。
        return{id:rowKeys?.[offset + local] ?? `${index}:${key}`,title:song.name,number:String(index+1).padStart(2,'0'),duration:formatTime(getSongDurationMs(song)/1000),subtitle:getSongArtistLabel(song),sourceLabel:showSources ? songSourceLabel(song) : undefined,image:absolutePageImage(getSongCoverUrl(song)),
            ...catalogBadgePageFields(song,t,isLocalPlaybackSong(song)),
            action:`play:${index}:${key}`,secondary:`menu:${index}:${key}`,secondaryLabel:t('mobileLibrary.trackActions',{name:song.name}),disabled:isSongUnavailable(song),selected:offset+local===activeIndex};
    }),[model.view.displayTracks,indexes,total,offset,activeIndex,t,cacheQuality,cacheRouteRevision,showSources,rowKeys]);
    const controls: Array<{ id: string; title: string; action: string; disabled?: boolean }> = [];
    if (total > 0) {
        controls.push({ id: 'play', title: t('mobileLibrary.playAll'), action: 'playAll', disabled: !model.actions.capabilities.scope.enabled });
        controls.push({ id: 'shuffle', title: t('mobileLibrary.shufflePlay'), action: 'shuffleAll', disabled: !model.actions.capabilities.scope.enabled });
    }
    if(model.mutations.capabilities.subscribe.supported)controls.push({id:'subscribe',title:t(model.mutations.subscribed?'mobileLibrary.saved':'mobileLibrary.save'),action:'subscribe',disabled:!model.mutations.capabilities.subscribe.enabled});
    const creator=model.snapshot?.detail?.creator??props.collection.creator;
    // Discovery snapshots are generated on this device; they must not claim a platform name or
    // expose that platform's playlist actions.
    const source=props.collection.source==='online'?(props.collection.ownedPlaylistId?'我的歌单':props.collection.type==='discovery'?'听屿推荐':omni.getProviderLabel(props.collection.providerId)):t(props.collection.source==='local'?'search.sourceLocal':'search.sourceNavidrome');
    // 统一详情契约：所有非歌手集合（歌单/专辑/每日推荐/本地文件夹…）都发 toolbar + intro +
    // controls，由 Compose 侧同一 MediaDetailScaffold 渲染（NativePageView 按 page.id 路由，
    // 不再按 intro/playlistIntro 分流标记）。歌手页走 useNativeArtistPage 独立适配器。
    const sections:PageSection[]=[{id:'toolbar',layout:'chips' as const,items:[
        {id:'back',title:t('mobileLibrary.back'),action:'back'},
        ...(total > 0 ? [{id:'filterToggle',title:t('mobileLibrary.filter'),action:'filterToggle'}] : []),
        {id:'menu',title:t('mobileLibrary.playlistActions'),action:'menu'},
        ...(canLocate?[{id:'locateCurrent',title:t('mobileLibrary.locateCurrent'),action:'locateCurrent'}]:[])]},
        {id:'intro',layout:'rows' as const,description:model.snapshot?.detail?.description||props.collection.description,
        creator:creator?.nickname||source,creatorImage:absolutePageImage(creator?.avatarUrl),items:[{id:'cover',title:name,
        subtitle:props.collection.type==='radio'?t('mobileLibrary.radioStreamSubtitle','私人电台 · 持续发现'):count == null ? undefined : sourceCount != null ? `${count} 首歌曲 · ${sourceCount} 个音乐来源` : t('mobileLibrary.trackCount',{count}),
        image:absolutePageImage(model.snapshot?.detail?.coverUrl||props.collection.coverUrl),action:total > 0 ? 'playAll' : ''}]},
        {id:'controls',layout:'chips',items:controls.map(item=>({...item,selected:item.id==='subscribe'&&!!model.mutations.subscribed}))},
        ...(props.collection.source==='online'&&props.collection.providerId==='appleMusic'?[{id:'appleMusicPlaybackInfo',layout:'message' as const,text:'歌曲将通过其他音乐来源接力播放。'}]:[]),
        ...(props.collection.type==='playlist'&&total>0?[{id:'songHeading',layout:'message' as const,title:t('mobileLibrary.playlistSongs'),text:count == null ? undefined : String(count)}]:[]),
        // 筛选区只在展开/有词时下发：Compose 侧按 filterSection!=null 触发固定层展开，
        // 常驻下发会让搜索层在进页时自动弹开（旧行为里专辑页是常驻内联输入框）。
        ...(filterOpen||model.query?[{id:'filter',layout:'input' as const,value:model.query,placeholder:t('mobileLibrary.filter'),action:'filter',more:'filterClose',moreLabel:t('ui.cancel')}]:[]),
        {id:'tracks',key:dataKey,layout:'rows',total,offset,request:'range',items,rowKeys,
            activeKey,playing,activeIndex,locateRevision}];
    const notice=detailNotice(t,{status:model.snapshot?.status,loaded:model.view.displayTracks.length,visible:total,
        refreshFailed:model.snapshot?.status==='ready'&&!!model.snapshot.error,
        errorText:model.snapshot?.error?.kind==='not-public'?t('mobileLibrary.loadNotPublic'):undefined,
        retry:model.actions.capabilities.reload.supported?'reload':undefined});
    if(notice)sections.push(notice);
    if(model.snapshot?.sync.status==='interrupted')sections.push({id:'resume',layout:'message',more:'resume',moreLabel:t('mobileLibrary.resumeSync')});
    const nativeModel:NativePageModel={
        key:`collection:${model.sessionKey}`,
        title:name,
        leading:'back',
        trailing:'menu',
        trailingLabel:'⋯',
        bottomClearance:100,
        ...(model.actions.capabilities.reload?.supported ? {
            refreshAction: 'reload',
            refreshing: model.snapshot?.status === 'loading',
        } : {}),
        sections,
    };
    const loadedScope = useRef('');
    const scope = JSON.stringify([collectionIdentity, dataKey]);
    useEffect(() => { if (total > 0) loadedScope.current = scope; }, [scope, total]);
    const awaitingReplacement = !total && loadedScope.current === scope
        && (!model.snapshot || model.snapshot.status === 'idle' || model.snapshot.status === 'loading');
    return useNativePage(root,'collection',interactive,awaitingReplacement ? null : nativeModel,pageRowActions(actions,id=>{
        const match=/^(play|menu):(\d+):(.*)$/.exec(id);if(!match)return;
        const index=Number(match[2]),song=model.view.displayTracks[index];if(!song||trackActionKey(song)!==match[3])return;
        return()=>match[1]==='play'?model.playTrack(song):onSongMenu(song,index);
    }));
}
