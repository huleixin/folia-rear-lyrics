import { useOwnedPlaylistSettings } from '../../../services/ownedPlaylistService';
import { openAddToPlaylistForSong, useAddToPlaylistStore } from '../../../stores/useAddToPlaylistStore';
import React, { useCallback, useState, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, MoreVertical, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { SongResult } from '../../../types';
import type { LibraryArtistSurfaceProps } from '../../core/contracts/suite';
import { useArtistResourceState } from '../../core/bindings/useArtistResourceState';
import { useArtistView } from '../../core/bindings/useArtistView';
import { useCollectionView } from '../../core/bindings/useCollectionView';
import { useCommittedQuery } from '../../core/bindings/useCommittedQuery';
import { useLibraryArtistSurfaceRegistration } from '../../core/bindings/useLibraryArtistSurfaceRegistration';
import { setStatusMessage } from '../../../stores/useStatusMessageStore';
import { resolveTrackAlbumLink, resolveTrackArtistLinks } from '../../core/model/trackLinks';
import { canResolveSongCatalogRef } from '../../../services/onlineMusic/catalogRefs';
import { useLibraryTrackPlayback } from '../../../hooks/useLibraryTrackPlayback';
import MobilePlaylistHeader from './MobilePlaylistHeader';
import MobilePlaylistBackdrop from './MobilePlaylistBackdrop';
import MobileDetailNotice from './MobileDetailNotice';
import { detailNotice } from './detailNotice';
import MobileDirectory from './MobileDirectory';
import MobileTrackList from './MobileTrackList';
import OperationPanel from '../../../components/shared/OperationPanel';
import { songActionBlocks, songPanelHeader } from '../../../components/shared/songOperationMenu';
import type { NativePanelActionRow } from '../../../types/nativePanels';
import { NATIVE_FIRST } from '../../../services/nativePages';
import { useNativeArtistPage } from './native/useNativeArtistPage';
import './mobileLibrary.css';
import './mobilePlaylistDetail.css';

// Mounted inside the virtual list's overscan, only on the existing web surface.
function ArtistSongTail({ resource, sync, filtered, active }: {
    resource: LibraryArtistSurfaceProps['resource'];
    sync: NonNullable<ReturnType<typeof useArtistResourceState>['snapshot']>['songSync'];
    filtered: boolean; active: boolean;
}) {
    const { t } = useTranslation();
    React.useEffect(() => {
        if (active && !filtered && sync?.state === 'more') resource?.loadMoreSongs(sync.offset);
    }, [active, filtered, resource, sync]);
    return <div className="ml-playlist-tail">
        {sync && (sync.state === 'failed' || filtered && sync.state === 'more'
            ? <button onClick={() => resource?.loadMoreSongs(sync.offset, sync.state === 'failed')}>
                {sync.state === 'failed' ? t('mobileLibrary.retry') : t('playlist.loadMore')}
            </button> : t('mobileLibrary.loading'))}
    </div>;
}

// src/library/suites/mobile/MobileArtist.tsx
function MobileArtist(props: LibraryArtistSurfaceProps) {
    const { t } = useTranslation();
    const { snapshot } = useArtistResourceState(props.resource);
    const model = useArtistView({ ...props, snapshot, setStatus: setStatusMessage });
    useLibraryArtistSurfaceRegistration({
        isInteractive: props.isInteractive,
        getState: model.surfaceState,
        run: model.runSurface,
    });
    const reducedMotion = useReducedMotion();
    const [tab, setTab] = useState<'songs' | 'albums'>('songs');
    const [menu, setMenu] = useState<SongResult | 'artist' | null>(null);
    const closeMenu = useCallback(() => setMenu(null), []);
    const songMenu = useCallback((song: SongResult) => setMenu(song), []);
    const tracks = useCollectionView({ tracks: model.topSongs, committedQuery: useCommittedQuery(model.query) });
    const selectTrack = useLibraryTrackPlayback(props.playback.playTrack, props.playback.togglePlayback);
    const playSong = useCallback(
        (song: SongResult) => selectTrack(song, model.playableTopSongs),
        [selectTrack, model.playableTopSongs]
    );
    const albumLink = menu && menu !== 'artist' ? resolveTrackAlbumLink(menu, canResolveSongCatalogRef) : null;
    const artistLinks = menu && menu !== 'artist' ? resolveTrackArtistLinks(menu, canResolveSongCatalogRef) : [];
    const root=useRef<HTMLElement>(null);
    const native=useNativeArtistPage(root,props,model,tracks,tab,setTab,playSong,setMenu,snapshot);
    const albumSync = snapshot?.albumSync;
    const albumFailed = tab === 'albums' && albumSync?.state === 'interrupted' && albumSync.reason === 'failed';
    const shownNotice = !NATIVE_FIRST ? detailNotice(t, {
        status: albumFailed ? 'error' : tab === 'albums' && snapshot?.status === 'ready' && albumSync?.state !== 'none' ? 'loading' : snapshot?.status,
        loaded: tab === 'albums' ? model.albums.length : model.topSongs.length,
        visible: tab === 'albums' ? model.shownAlbums.length : tracks.matchIndexes?.length ?? tracks.displayTracks.length,
        errorText: snapshot?.error === 'source-unavailable' ? '这个音乐平台暂不支持查看该歌手' : undefined,
        retry: snapshot?.status === 'error' && snapshot.error !== 'source-unavailable' ? 'reload' : albumFailed ? 'resume' : undefined,
    }) : undefined;
    const albumCount = snapshot?.detail?.albumCount ?? (snapshot?.status === 'ready' && albumSync?.state === 'none' ? model.albums.length : undefined);
    return (
        <motion.section
            ref={root}
            initial={NATIVE_FIRST?false:{ opacity: 0, x: reducedMotion ? 0 : 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: reducedMotion ? 0 : 24, pointerEvents: 'none' }}
            transition={{ duration: NATIVE_FIRST||reducedMotion ? 0 : 0.24, ease: [0.2, 0.8, 0.2, 1] }}
            className="mobile-library ml-page ml-collection ml-playlist-detail"
            inert={!props.isInteractive}
            data-testid="mobile-artist"
        >
            {!NATIVE_FIRST && !native && <>
            <MobilePlaylistBackdrop cover={snapshot?.detail?.coverUrl || props.collection.coverUrl} />
            <div className="ml-collection-top">
                <button className="ml-icon" aria-label={t('mobileLibrary.back')} onClick={props.onBack}>
                    <ArrowLeft />
                </button>
                <span className="ml-spacer" />
                <button
                    className="ml-icon"
                    aria-label={t('mobileLibrary.artistActions')}
                    onClick={() => setMenu('artist')}
                >
                    <MoreVertical />
                </button>
            </div>
            <MobilePlaylistHeader collection={props.collection} detail={snapshot?.detail}
                name={snapshot?.detail?.name || props.collection.name} count={snapshot?.detail?.trackCount}
                actions={model.actions} scope={model.capabilities['play-scope']} enqueueScope={model.capabilities['enqueue-scope']}>
                <div className="ml-tabs">
                    <button aria-pressed={tab === 'songs'} onClick={() => setTab('songs')}>
                        {props.collection.source === 'online' ? t('mobileLibrary.topSongs') : t('search.tabSong')}
                    </button>
                    <button aria-pressed={tab === 'albums'} onClick={() => setTab('albums')}>
                        {albumCount == null ? t('search.tabAlbum') : t('mobileLibrary.albums', { count: albumCount })}
                    </button>
                </div>
            </MobilePlaylistHeader>
            <label className="ml-filter">
                <Search size={17} />
                <input
                    placeholder={t('mobileLibrary.filterArtist')}
                    aria-label={t('mobileLibrary.filterArtist')}
                    value={model.query}
                    onChange={(event) => model.setQuery(event.target.value)}
                />
            </label>
            <MobileDetailNotice notice={shownNotice} onRetry={shownNotice?.more === 'resume' ? model.actions.retryAlbums : model.actions.reload} />
            {tab === 'songs' ? (
                <MobileTrackList
                    sessionKey={model.sessionKey}
                    query={model.query}
                    view={tracks}
                    onPlay={playSong}
                    onMenu={songMenu}
                    showArtwork
                    footer={<ArtistSongTail resource={props.resource} sync={snapshot?.songSync}
                        filtered={model.isFilterActive} active={props.isInteractive} />}
                />
            ) : model.shownAlbums.length > 0 ? (
                <MobileDirectory
                    cards={model.shownAlbums}
                    restoreKey={model.sessionKey}
                    onOpen={(_, index) => model.actions.openAlbum(model.shownAlbums[index])}
                />
            ) : null}
            </>}
            {menu && (() => {
                // 歌手二级操作面板（原生化专项·第 21 轮）：声明式模型交给 OperationPanel。
                const handlers: Record<string, () => void> = {
                    enqueue: () => (menu === 'artist' ? model.actions.enqueueScope() : model.actions.enqueueSong(menu)),
                };
                const items: NativePanelActionRow[] = [{ id: 'enqueue', label: t('mobileLibrary.enqueue'), icon: 'plus' }];
                if (useOwnedPlaylistSettings.getState().enabled) {
                    handlers.playlist = () => menu === 'artist' ? useAddToPlaylistStore.getState().openBatch(tracks.contextTracks) : openAddToPlaylistForSong(menu);
                    items.push({ id: 'playlist', label: menu === 'artist' ? '添加全部到我的歌单' : '添加到歌单', icon: 'list-plus' });
                }
                if (menu === 'artist') {
                    if (model.capabilities.reload.supported) {
                        handlers.reload = () => model.actions.reload();
                        items.push({ id: 'reload', label: t('mobileLibrary.refresh'), disabled: !model.capabilities.reload.enabled });
                    }
                    if (model.capabilities['edit-entity'].supported) {
                        handlers.editEntity = () => model.actions.editEntity();
                        items.push({ id: 'editEntity', label: t('mobileLibrary.editInfo'), icon: 'settings2', disabled: !model.capabilities['edit-entity'].enabled });
                    }
                } else {
                    if (albumLink) {
                        handlers.openAlbum = () => props.onOpenAlbum(albumLink.targetId, { ...albumLink.album }, menu);
                        items.push({ id: 'openAlbum', label: t('mobileLibrary.openAlbum'), icon: 'disc-2' });
                    }
                    artistLinks.filter(link => link.targetId != null).forEach(link => {
                        const id = `openArtist:${link.targetId}`;
                        handlers[id] = () => props.onOpenArtist(link.targetId!, { ...link.artist }, menu);
                        items.push({ id, label: `${t('mobileLibrary.openArtist')} · ${link.artist.name}`, icon: 'user-round' });
                    });
                }
                return <OperationPanel
                    panel={menu === 'artist'
                        ? { title: t('mobileLibrary.artistActions'), blocks: [{ kind: 'actions', id: 'artist-actions', items }] }
                        : { ...songPanelHeader(menu), blocks: songActionBlocks(items) }}
                    onAction={id => { const handler = handlers[id]; closeMenu(); handler?.(); }}
                    onClose={closeMenu}
                    id="artist-menu"
                />;
            })()}
        </motion.section>
    );
}
export default React.memo(MobileArtist);
