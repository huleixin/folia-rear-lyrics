import { catalogBadgePageFields } from '../../../../utils/catalogAudioLabels';
import { useMemo, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import type { SongResult } from '../../../../types';
import type { LibraryArtistSurfaceProps } from '../../../core/contracts/suite';
import type { useArtistView } from '../../../core/bindings/useArtistView';
import type { useCollectionView } from '../../../core/bindings/useCollectionView';
import { useNativePage } from '../../../../hooks/useNativePage';
import { absolutePageImage } from '../../../../services/nativePages';
import { getSongArtistLabel, getSongCoverUrl } from '../../../../services/onlineMusic/songMetadata';
import { isSongUnavailable } from '../../../../services/onlineMusic/songAvailability';
import { getSongDurationMs } from '../../../../services/onlineMusic/songMetadata';
import { formatTime } from '../../../../utils/appPlaybackHelpers';
import { omni } from '../../../../services/onlineMusic/omni';
import type { LibraryArtistSnapshot } from '../../../core/contracts/artist';
import { detailNotice } from '../detailNotice';
import { boundedNativeTrackKeys, useNativeTrackLocator } from './useNativeTrackLocator';
import { getPlaybackSongKey } from '../../../../utils/appPlaybackGuards';
import { pageRowActions } from '../../../../utils/nativePageActions';
import type { NativePageModel, PageActions, PageSection } from '../../../../types/nativePages';

// src/library/suites/mobile/native/useNativeArtistPage.ts
export function useNativeArtistPage(root:RefObject<HTMLElement|null>,props:LibraryArtistSurfaceProps,
    model:ReturnType<typeof useArtistView>,tracks:ReturnType<typeof useCollectionView>,tab:'songs'|'albums',
    selectTab:(tab:'songs'|'albums')=>void,play:(song:SongResult)=>void,menu:(song:SongResult|'artist')=>void,
    snapshot:LibraryArtistSnapshot|null) {
    const {t}=useTranslation();
    const [albumWindow,setAlbumWindow]=useState({query:'',offset:0});
    const [filterOpen,setFilterOpen]=useState(false);
    const albums=tab==='albums';
    const closeFilter=()=>{setFilterOpen(false);model.setQuery('')};
    const locator=useNativeTrackLocator({tracks:tracks.displayTracks, matchIndexes:tracks.matchIndexes??undefined,
        scope:model.sessionKey,dataKey:model.query,clearFilter:()=>{selectTab('songs');closeFilter()}});
    const total=albums?model.shownAlbums.length:locator.total;
    const offset=albums?Math.min(albumWindow.query===model.query?albumWindow.offset:0,Math.floor(Math.max(0,total-1)/100)*100):locator.offset;
    const actions:PageActions={back:props.onBack,menu:()=>menu('artist'),playAll:model.actions.playScope,shuffleAll:model.actions.shuffleScope,reload:model.actions.reload,
        resume:model.actions.retryAlbums,filter:e=>model.setQuery(e.text??''),filterToggle:()=>setFilterOpen(true),filterClose:closeFilter,
        locateCurrent:()=>{selectTab('songs');locator.locate()},songs:()=>selectTab('songs'),albums:()=>selectTab('albums'),
        range:e=>albums?setAlbumWindow({query:model.query,offset:Math.max(0,Math.floor((e.value??0)/100)*100)}):locator.requestRange(e.value??0)};
    const sync = !albums && props.isInteractive ? snapshot?.songSync : undefined;
    const append = sync && sync.state !== 'loading' ? 'artist-songs:' + sync.state + ':' + sync.offset : '';
    if (sync && append) actions[append] = () => props.resource?.loadMoreSongs(sync.offset, sync.state === 'failed');
    const rowKeys = useMemo(() => boundedNativeTrackKeys(tracks.displayTracks, tracks.matchIndexes,
        song => getPlaybackSongKey(song)), [tracks.displayTracks, tracks.matchIndexes]);
    const items=Array.from({length:Math.max(0,Math.min(100,total-offset))},(_,local)=>{
        const index=offset+local;
        if(tab==='albums') {const album=model.shownAlbums[index];return{id:String(album.id),title:album.name,image:absolutePageImage(album.coverUrl),action:`album:${index}:${album.id}`}}
        const song=tracks.displayTracks[tracks.matchIndexes?.[index]??index],key=getPlaybackSongKey(song);
        return{id:key,title:song.name,...catalogBadgePageFields(song,t),subtitle:getSongArtistLabel(song),image:absolutePageImage(getSongCoverUrl(song)),
            number:String((tracks.matchIndexes?.[index]??index)+1).padStart(2,'0'),duration:formatTime(getSongDurationMs(song)/1000),
            action:`play:${index}:${key}`,secondary:`menu:${index}:${key}`,secondaryLabel:t('mobileLibrary.trackActions',{name:song.name}),disabled:isSongUnavailable(song)};
    });
    const source=props.collection.source==='online'?omni.getProviderLabel(props.collection.providerId)
        :t(props.collection.source==='local'?'search.sourceLocal':'search.sourceNavidrome');
    const albumSync=snapshot?.albumSync;
    const albumsFailed=albumSync?.state==='interrupted'&&albumSync.reason==='failed';
    const albumCount=snapshot?.detail?.albumCount??(snapshot?.status==='ready'&&albumSync?.state==='none'?model.albums.length:undefined);
    const sections:PageSection[]=[{id:'toolbar',layout:'chips',items:[
        {id:'back',title:t('mobileLibrary.back'),action:'back'},
        {id:'filterToggle',title:t('mobileLibrary.filterArtist'),action:'filterToggle'},
        {id:'menu',title:t('mobileLibrary.artistActions'),action:'menu'},
        ...(locator.canLocate&&!albums?[{id:'locateCurrent',title:t('mobileLibrary.locateCurrent'),action:'locateCurrent'}]:[]),
    ]},{id:'intro',layout:'rows',creator:source,description:snapshot?.detail?.description||props.collection.description,
        items:[{id:'cover',title:snapshot?.detail?.name||props.collection.name,image:absolutePageImage(snapshot?.detail?.coverUrl||props.collection.coverUrl)}]},
        {id:'controls',layout:'chips',items:model.playableTopSongs.length?[
            {id:'play',title:t('mobileLibrary.playAll'),action:'playAll'},
            {id:'shuffle',title:t('mobileLibrary.shufflePlay'),action:'shuffleAll'},
        ]:[]},
        {id:'tabs',layout:'chips',items:[{id:'songs',title:props.collection.source==='online'?t('mobileLibrary.topSongs'):t('search.tabSong'),action:'songs',selected:!albums},
            {id:'albums',title:albumCount==null?'专辑':t('mobileLibrary.albums',{count:albumCount}),action:'albums',selected:albums}]},
        ...(filterOpen||model.query?[{id:'filter',layout:'input' as const,value:model.query,placeholder:t('mobileLibrary.filterArtist'),action:'filter',more:'filterClose',moreLabel:t('ui.cancel')}]:[]),
        {id:'tracks',key:`${tab}:${model.query}`,layout:'rows',value:tab,total,offset,items,request:'range',
            ...(!albums?{rowKeys,more:sync?.state==='more'&&!model.isFilterActive?append:'',activeKey:locator.activeKey,playing:locator.playing,activeIndex:locator.activeIndex,locateRevision:locator.locateRevision}:{})}];
    const notice=detailNotice(t,{status:albums&&albumsFailed?'error':albums&&snapshot?.status==='ready'&&albumSync?.state!=='none'?'loading':snapshot?.status,
        visible:total,loaded:albums?model.albums.length:model.topSongs.length,
        errorText:snapshot?.error==='source-unavailable'?'这个音乐平台暂不支持查看该歌手':undefined,
        retry:snapshot?.status==='error'?(snapshot.error==='source-unavailable'?undefined:'reload'):albumsFailed?'resume':undefined});
    if(notice)sections.push(notice);
    if (sync) {
        const failed = sync.state === 'failed';
        const manual = failed || model.isFilterActive && sync.state === 'more';
        sections.push({ id:'artist-song-tail', layout:'inlineNotice',
            text: failed ? t('mobileLibrary.loadFailed') : manual ? t('search.tabSong') : t('mobileLibrary.loading'),
            more: manual ? append : undefined,
            moreLabel: failed ? t('mobileLibrary.retry') : t('playlist.loadMore') });
    }
    const page:NativePageModel={key:`collection:artist:${model.sessionKey}`,title:snapshot?.detail?.name||props.collection.name,
        leading:'back',trailing:'menu',trailingLabel:'⋯',sections,bottomClearance:100};
    return useNativePage(root,'collection',props.isInteractive,page,pageRowActions(actions,id=>{
        const album=/^album:(\d+):(.+)$/.exec(id);
        if(album){if(!albums)return;const item=model.shownAlbums[Number(album[1])];if(item&&String(item.id)===album[2])return()=>model.actions.openAlbum(item);return;}
        const song=/^(play|menu):(\d+):(.+)$/.exec(id);if(!song || albums)return;
        const index=Number(song[2]);
        if(index>=total)return;
        const item=tracks.displayTracks[tracks.matchIndexes?.[index]??index];
        if(!item||getPlaybackSongKey(item)!==song[3])return;
        return()=>{if(song[1]==='menu')menu(item);else if(!isSongUnavailable(item))play(item)};
    }));
}
