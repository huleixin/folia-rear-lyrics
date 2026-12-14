import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, MoreVertical, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { LibraryCollectionSurfaceProps } from '../../core/contracts/suite';
import type { SongResult } from '../../../types';
import { registerModalBack } from '../../../services/modalBackStack';
import { useMobileCollection } from './useMobileCollection';
import { useMobileCollectionAutoplay } from './useMobileCollectionAutoplay';
import MobileTrackList from './MobileTrackList';
import MobileCollectionMenu, { type MobileMenuTarget } from './MobileCollectionMenu';
import MobileSheet from '../../../components/shared/MobileSheet';
import LocalPlaylistManageSheet from './LocalPlaylistManageSheet';
import MobilePlaylistHeader from './MobilePlaylistHeader';
import MobilePlaylistBackdrop from './MobilePlaylistBackdrop';
import { buildLocalPlaylistImportSources, type PlaylistImportSource } from '../../../services/ownedPlaylistImport';
import type { OwnedPlaybackSong } from '../../../services/ownedPlaylistService';
import OwnedPlaylistManagePanel from './native/OwnedPlaylistManagePanel';
import OwnedPlaylistImportPanel from './native/OwnedPlaylistImportPanel';
import { useNativeCollectionPage } from './native/useNativeCollectionPage';
import { NATIVE_FIRST } from '../../../services/nativePages';
import { detailNotice } from './detailNotice';
import MobileDetailNotice from './MobileDetailNotice';
import './mobileLibrary.css';
import './mobilePlaylistDetail.css';

// src/library/suites/mobile/MobileCollection.tsx
function MobileCollection(props: LibraryCollectionSurfaceProps) {
    const { t } = useTranslation();
    const model = useMobileCollection(props);
    useMobileCollectionAutoplay(
        model.sessionKey,
        model.snapshot?.status,
        model.view.contextTracks.length,
        model.actions.playScope
    );
    const [target, setTarget] = useState<MobileMenuTarget | null>(null);
    const [manageOpen, setManageOpen] = useState(false);
    const [ownedPanel, setOwnedPanel] = useState<{ entryId?: string } | null>(null);
    const [importOpen, setImportOpen] = useState(false);
    const ownedId = props.collection.source === 'online' ? props.collection.ownedPlaylistId : undefined;
    const collection = props.collection;
    const copySeeds = React.useMemo<PlaylistImportSource[] | undefined>(() =>
        collection.source === 'online' && collection.type === 'playlist'
            ? [{ key: collection.providerId + ':' + collection.id, collection: { ...collection, ...(collection.raw ?? {}), type: 'playlist' } }]
            : undefined, [collection]);
    const [filterOpen, setFilterOpen] = useState(!!model.query);
    const [notice, setNotice] = useState('');
    const closeMenu = useCallback(() => setTarget(null), []);
    const openSongMenu = useCallback(
        (song: SongResult, index: number) => {
            const entryKey = model.view.entryKeyAt(index);
            if (entryKey) setTarget({ song, index, entryKey });
        },
        [model.view.entryKeyAt]
    );
    const reducedMotion = useReducedMotion();
    const detail = model.snapshot?.detail;
    const name = model.mutations.renamedTo ?? detail?.name ?? props.collection.name;
    const count = detail?.trackCount ?? props.collection.trackCount
        ?? (model.snapshot?.status === 'ready' ? model.snapshot.tracks.length : undefined);
    const shownNotice = !NATIVE_FIRST ? detailNotice(t, {
        status: model.snapshot?.status, loaded: model.view.displayTracks.length,
        visible: model.view.matchIndexes?.length ?? model.view.displayTracks.length,
        refreshFailed: model.snapshot?.status === 'ready' && !!model.snapshot.error,
        errorText: model.snapshot?.error?.kind === 'not-public' ? t('mobileLibrary.loadNotPublic') : undefined,
        retry: model.actions.capabilities.reload.supported ? 'reload' : undefined,
    }) : undefined;
    const toggleSubscribe = async () => {
        setNotice('');
        try {
            const result = await props.mutations?.toggleSubscribe();
            if (result && !result.ok) setNotice(result.message || t('mobileLibrary.actionFailed'));
        } catch {
            setNotice(t('mobileLibrary.actionFailed'));
        }
    };
    const root=React.useRef<HTMLElement>(null);
    const native=useNativeCollectionPage(root,props,model,name,count,openSongMenu,()=>setTarget('collection'),()=>{void toggleSubscribe()});
    // 歌单内搜索的返回语义与 Compose 侧对齐（NativePlaylistPage 的
    // BackHandler(enabled=searchExpanded)）：返回先收搜索再退页。只在 WebView
    // 实际接管页面时注册，避免与原生 BackHandler 抢同一次返回。
    const closeFilter = useCallback(() => { model.setQuery(''); setFilterOpen(false); }, [model.setQuery]);
    useEffect(() => {
        if (NATIVE_FIRST || native || !filterOpen) return;
        return registerModalBack(closeFilter);
    }, [native, filterOpen, closeFilter]);
    return (
        <motion.section
            ref={root}
            initial={NATIVE_FIRST?false:{ opacity: 0, x: reducedMotion ? 0 : 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: reducedMotion ? 0 : 24, pointerEvents: 'none' }}
            transition={{ duration: reducedMotion||NATIVE_FIRST ? 0 : 0.24, ease: [0.2, 0.8, 0.2, 1] }}
            className="mobile-library ml-page ml-collection ml-playlist-detail"
            inert={!props.isInteractive}
            data-testid="mobile-collection"
        >
            {!NATIVE_FIRST && !native && <>
            <MobilePlaylistBackdrop cover={detail?.coverUrl || props.collection.coverUrl} />
            <div className="ml-collection-top">
                <button className="ml-icon" aria-label={t('mobileLibrary.back')} onClick={props.onBack}>
                    <ArrowLeft size={23} />
                </button>
                <span className="ml-spacer" />
                <button
                    className="ml-icon"
                    aria-label={t('mobileLibrary.filter')}
                    aria-expanded={filterOpen}
                    onClick={() => setFilterOpen((value) => !value)}
                >
                    <Search size={21} />
                </button>
                <button
                    className="ml-icon"
                    aria-label={t('mobileLibrary.playlistActions')}
                    onClick={() => setTarget('collection')}
                >
                    <MoreVertical size={23} />
                </button>
            </div>
            <MobileTrackList
                sessionKey={model.sessionKey}
                query={model.query}
                view={model.view}
                onPlay={model.playTrack}
                onMenu={openSongMenu}
                revealHeader={filterOpen}
                onClearQuery={() => { model.setQuery(''); setFilterOpen(false); }}
                showArtwork
                showSources={props.collection.type === 'discovery' || (props.collection.source === 'online' && props.collection.providerId === 'discovery')}
                footer={<div className="ml-playlist-tail" />}
                header={
                    <>
                        <MobilePlaylistHeader
                            collection={props.collection} detail={detail} name={name} count={count}
                            actions={model.actions} scope={model.actions.capabilities.scope}
                            subscription={model.mutations.capabilities.subscribe.supported ? {
                                enabled: model.mutations.capabilities.subscribe.enabled,
                                selected: !!model.mutations.subscribed,
                                toggle: () => void toggleSubscribe(),
                            } : undefined}
                        />
                        {filterOpen && (
                            <div className="ml-filter">
                                <Search size={17} />
                                <input
                                    autoFocus
                                    placeholder={t('mobileLibrary.filter')}
                                    aria-label={t('mobileLibrary.filter')}
                                    value={model.query}
                                    onChange={(event) => model.setQuery(event.target.value)}
                                />
                <button
                    className="ml-icon"
                    aria-label={t('mobileLibrary.close')}
                    onClick={closeFilter}
                >
                    <X size={18} />
                </button>
                            </div>
                        )}
                        {notice && <div className="ml-error" role="alert">{notice}</div>}
                        <MobileDetailNotice notice={shownNotice} onRetry={model.actions.reload} />
                        {model.snapshot?.sync.status === 'interrupted' && (
                            <button className="ml-text-button" onClick={model.actions.resumeSync}>
                                {t('mobileLibrary.resumeSync')}
                            </button>
                        )}
                    </>
                }
            />
            </>}
            {target && <MobileCollectionMenu props={props} model={model} target={target} onClose={closeMenu}
                onOpenManage={() => { closeMenu(); setManageOpen(true); }}
                onOwnedAction={action => {
                    closeMenu();
                    if (action === 'copy') setImportOpen(true);
                    else setOwnedPanel({ entryId: action === 'track' && target !== 'collection' ? (target.song as OwnedPlaybackSong).ownedEntryId : undefined });
                }} />}
            {ownedPanel && ownedId && <OwnedPlaylistManagePanel id={ownedId} entryId={ownedPanel.entryId} onEnqueue={props.playback.enqueueAll}
                onClose={() => setOwnedPanel(null)} onDeleted={() => { setOwnedPanel(null); props.onBack(); }}
                onImport={() => { setOwnedPanel(null); setImportOpen(true); }} />}
            {importOpen && <OwnedPlaylistImportPanel target={ownedId ? { name, id: ownedId } : { name }} seeds={ownedId ? undefined : copySeeds}
                extra={ownedId ? buildLocalPlaylistImportSources([], props.localSongs) : []} onClose={() => setImportOpen(false)} />}
            <AnimatePresence>{manageOpen && (props.collection as { playlistId?: string }).playlistId && (
                <MobileSheet
                    title={model.mutations.renamedTo ?? props.collection.name}
                    onClose={() => setManageOpen(false)}
                >
                    <LocalPlaylistManageSheet
                        playlistId={(props.collection as { playlistId?: string }).playlistId!}
                        localSongs={props.localSongs}
                        onClose={() => setManageOpen(false)}
                        onReload={() => { model.actions.reload(); }}
                    />
                </MobileSheet>
            )}</AnimatePresence>
        </motion.section>
    );
}
export default React.memo(MobileCollection);
