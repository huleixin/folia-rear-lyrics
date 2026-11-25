import React, { useCallback, useState, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, MoreVertical, Play, Search, Shuffle } from 'lucide-react';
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
import MobileArtwork from './MobileArtwork';
import MobileDirectory from './MobileDirectory';
import MobileTrackList from './MobileTrackList';
import OperationPanel from '../../../components/shared/OperationPanel';
import type { NativePanelActionRow } from '../../../types/nativePanels';
import { NATIVE_FIRST } from '../../../services/nativePages';
import { useNativeArtistPage } from './native/useNativeArtistPage';
import './mobileLibrary.css';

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
    const [descriptionExpanded, setDescriptionExpanded] = useState(false);
    const [menu, setMenu] = useState<SongResult | 'artist' | null>(null);
    const closeMenu = useCallback(() => setMenu(null), []);
    const songMenu = useCallback((song: SongResult) => setMenu(song), []);
    const tracks = useCollectionView({ tracks: model.topSongs, committedQuery: useCommittedQuery(model.query) });
    const description = snapshot?.detail?.description || props.collection.description || '';
    const selectTrack = useLibraryTrackPlayback(props.playback.playTrack, props.playback.togglePlayback);
    const playSong = useCallback(
        (song: SongResult) => selectTrack(song, model.playableTopSongs),
        [selectTrack, model.playableTopSongs]
    );
    const albumLink = menu && menu !== 'artist' ? resolveTrackAlbumLink(menu, canResolveSongCatalogRef) : null;
    const artistLinks = menu && menu !== 'artist' ? resolveTrackArtistLinks(menu, canResolveSongCatalogRef) : [];
    const root=useRef<HTMLElement>(null);
    const native=useNativeArtistPage(root,props,model,tracks,tab,setTab,playSong,setMenu);
    return (
        <motion.section
            ref={root}
            initial={NATIVE_FIRST?false:{ opacity: 0, x: reducedMotion ? 0 : 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: reducedMotion ? 0 : 24, pointerEvents: 'none' }}
            transition={{ duration: NATIVE_FIRST||reducedMotion ? 0 : 0.24, ease: [0.2, 0.8, 0.2, 1] }}
            className="mobile-library ml-page ml-collection"
            inert={!props.isInteractive}
            data-testid="mobile-artist"
        >
            {!native&&<><div className="ml-collection-top">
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
            <header className="ml-collection-header">
                <h1>{snapshot?.detail?.name || props.collection.name}</h1>
                <div className="ml-collection-intro">
                    <MobileArtwork src={snapshot?.detail?.coverUrl || props.collection.coverUrl} priority />
                    <div className="ml-artist-description">
                        <p className={descriptionExpanded ? 'is-expanded' : undefined}>{description}</p>
                        {(description.length > 120 || description.includes('\n')) && <button type="button"
                            aria-expanded={descriptionExpanded}
                            onClick={() => setDescriptionExpanded(value => !value)}>
                            {descriptionExpanded ? '收起简介' : '展开简介'}
                        </button>}
                    </div>
                </div>
                <div className="ml-collection-actions">
                    <button
                        className="ml-play-all"
                        disabled={!model.playableTopSongs.length}
                        onClick={model.actions.playScope}
                    >
                        <span className="ml-play">
                            <Play size={18} fill="currentColor" />
                        </span>
                        {t('mobileLibrary.playAll')}
                    </button>
                    <button
                        className="ml-save"
                        disabled={!model.playableTopSongs.length}
                        onClick={model.actions.shuffleScope}
                        aria-label={t('mobileLibrary.shufflePlay')}
                    >
                        <Shuffle size={18} />
                        {t('mobileLibrary.shufflePlay')}
                    </button>
                </div>
            </header>
            <div className="ml-tabs">
                <button aria-pressed={tab === 'songs'} onClick={() => setTab('songs')}>
                    {t('mobileLibrary.topSongs')}
                </button>
                <button aria-pressed={tab === 'albums'} onClick={() => setTab('albums')}>
                    {t('mobileLibrary.albums', { count: model.albums.length })}
                </button>
            </div>
            <label className="ml-filter">
                <Search size={17} />
                <input
                    placeholder={t('mobileLibrary.filterArtist')}
                    aria-label={t('mobileLibrary.filterArtist')}
                    value={model.query}
                    onChange={(event) => model.setQuery(event.target.value)}
                />
            </label>
            {snapshot?.status === 'error' && (
                <div className="ml-error" role="alert">
                    {t('mobileLibrary.loadFailed')}
                    <button onClick={model.actions.reload}>{t('mobileLibrary.retry')}</button>
                </div>
            )}
            {snapshot?.albumSync.state === 'interrupted' && (
                <button className="ml-text-button" onClick={model.actions.retryAlbums}>
                    {t('mobileLibrary.resumeSync')}
                </button>
            )}
            {tab === 'songs' ? (
                <MobileTrackList
                    sessionKey={model.sessionKey}
                    query={model.query}
                    view={tracks}
                    onPlay={playSong}
                    onMenu={songMenu}
                />
            ) : (
                <MobileDirectory
                    cards={model.shownAlbums}
                    onOpen={(_, index) => model.actions.openAlbum(model.shownAlbums[index])}
                />
            )}
            {snapshot?.status === 'ready' &&
                (tab === 'songs'
                    ? !(tracks.matchIndexes?.length ?? tracks.displayTracks.length)
                    : !model.shownAlbums.length) && (
                    <p className="ml-empty">
                        {t(model.query ? 'mobileLibrary.noResults' : 'mobileLibrary.emptyCollection')}
                    </p>
                )}
            {(snapshot?.status === 'idle' || snapshot?.status === 'loading') && (
                <p className="ml-empty" role="status">
                    {t('mobileLibrary.loading')}
                </p>
            )}
            </>}
            {menu && (() => {
                // 歌手二级操作面板（原生化专项·第 21 轮）：声明式模型交给 OperationPanel。
                const handlers: Record<string, () => void> = {
                    enqueue: () => (menu === 'artist' ? model.actions.enqueueScope() : model.actions.enqueueSong(menu)),
                };
                const items: NativePanelActionRow[] = [{ id: 'enqueue', label: t('mobileLibrary.enqueue'), icon: 'plus' }];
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
                    panel={{
                        title: menu === 'artist' ? t('mobileLibrary.artistActions') : menu.name,
                        blocks: [{ kind: 'actions', id: 'artist-actions', items }],
                    }}
                    onAction={id => { const handler = handlers[id]; closeMenu(); handler?.(); }}
                    onClose={closeMenu}
                    id="artist-menu"
                />;
            })()}
        </motion.section>
    );
}
export default React.memo(MobileArtist);
