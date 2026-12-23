import { shufflePlayback } from '../services/shufflePlayback';
import { noteLyricsDiagnostic } from '../utils/lyricsDiagnostics';
import { capturePlaybackRequest } from '../utils/playbackRequestGuard';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { MotionValue } from 'framer-motion';
import { LyricParserFactory } from '../utils/lyrics/LyricParserFactory';
import { getFromCacheWithMigration, getLocalSong, getLocalSongs, removeFromCache, saveLocalSong, saveToCache } from '../services/db';
import { getCachedCoverUrl, loadCachedOrFetchCover } from '../services/coverCache';
import { ensureLocalSongCoverAsset, getAudioFromLocalSong } from '../services/localMusicService';
import { addSongsToLocalPlaylist, buildCanonicalLocalSongIdIndex, createLocalPlaylist, getLocalPlaylists, setLocalSongFavorite } from '../services/localPlaylistService';
import { applyLocalLibraryEntityDisplay, buildLocalQueue, buildNavidromeQueue, buildUnifiedLocalSong, buildUnifiedNavidromeSong, resolveLocalSongMetadata } from '../services/playbackAdapters';
import { getPrefetchedData } from '../services/prefetchService';
import { retireBlobUrl } from '../services/playbackBlobUrls';
import type { ThemeCacheSongKey } from '../services/themeCache';
import { hasRenderableLyrics } from '../utils/appPlaybackHelpers';
import {
    isLocalPlaybackSong,
    isNavidromePlaybackSong,
    isSamePlaybackSong,
    isStagePlaybackSong,
    getPlaybackSongKey,
    hasMixedPlaybackSources,
    replacePlaybackSongInQueue,
    resolveNavidromePlaybackCarrier,
    getPlaybackSourceRef,
} from '../utils/appPlaybackGuards';
import { hydrateNavidromeLyricPayload, resolvePreferredNavidromeLyrics } from '../utils/appNavidromeLyrics';
import { migrateLyricDataRenderHints } from '../utils/lyrics/renderHints';
import { migrateMatchedLyricsCarrierRenderHints } from '../utils/lyrics/storageMigration';
import { autoMatchBestLyric, hasOwnLyricAnswer } from '../utils/lyrics/autoMatchBestLyric';
import { resolveExplicitFileTimedLyricFormat } from '../utils/lyrics/formatDetection';
import { applyUploadedLocalLyrics } from '../utils/lyrics/localLyricsUpload';
import { omni } from '../services/onlineMusic/omni';
import { getProviderSongMetadata } from '../services/onlineMusic/songMetadata';
import { getSongResourceCacheKey } from '../services/onlineMusic/resourceKeys';
import { getSongCacheWithLegacyMigration } from '../services/onlineMusic/resourceCache';
import { buildLocalSourceRevision, buildNavidromeSourceRevision } from '../services/playbackRecovery/sourceRevision';
import { getPlaybackRepresentationForRevision } from '../services/playbackRecovery/representationRegistry';
import { getProviderCacheKey } from '../services/onlineMusic/providerStorage';
import { getNavidromeConfig, navidromeApi } from '../services/navidromeService';
import { notifyPlaybackFailed } from '../services/hostExtensionHooks';
import { PlayerState } from '../types';
import { appDatabase } from '../services/appDatabase';
import { createLocalPlaybackReconciler } from '../utils/localPlaybackReconciliation';
import type { LyricData, LocalPlaylist, LocalSong, OnlineLyricsState, QueueAddBehavior, SongResult, StatusMessage } from '../types';
import type { AudioQualityPreference, MediaId, ProviderCollection } from '../types/onlineMusic';
import type { LibraryPlayOptions, PlaybackSnapshot } from '../types/appPlayback';
import type { NavidromeSong } from '../types/navidrome';
import type { NavidromeMatchData } from '../components/modal/NaviLyricMatchModal';
import { applyQueueAddBehavior } from '../utils/queueAddBehavior';
import { loadOnlineLyricsState, resolveOnlineLyrics, saveOnlineLyricsState, getOnlineLyricsStateCacheKey } from '../utils/onlineLyricsState';
import { commitUserLyricChoice } from '../platform/foliaColorOsLyrics';
import { hasLocalSongCover } from '../utils/localSongCover';
import { isSameLocalSongRecord } from '../utils/localSongRecordEquality';
import { loadLocalPlaybackArtwork, resolveLocalPlaybackArtwork } from '../services/localAlbumArtworkService';
import { applyMatchedMetadata } from '../services/localLibraryCatalogService';
import { setLocalSongPureMusicMark } from '../services/localSongMatchSelectionService';
import { buildLocalSongLyricMatchContext, shouldRefreshLocalSongLyricsFromMetadata, shouldRunLocalSongAutomaticMatch } from '../utils/lyrics/localSongMatchContext';
import { needsLocalSongCoverMatch, noteLocalSongCoverMatchRun } from '../utils/lyrics/localSongCoverMatch';
import { getLocalLibraryCatalogSnapshot } from '../services/localLibraryEntityRepository';
import { markLocalLibraryHydrated } from '../services/localLibraryHydration';
import { setStatusMessage as setStatusMsg } from '../stores/useStatusMessageStore';
import { filterVisibleLocalSongs, isLocalSongVisibleInLibrary } from '../services/localMusicScanFilter';
import { useLocalMusicScanSettingsStore } from '../stores/useLocalMusicScanSettingsStore';
import { useLyricSettingsStore } from '../stores/useLyricSettingsStore';
import { setActiveLocalLyricsSource, setAudioSrc, setCachedCoverUrl, setCurrentLineIndex, setCurrentSong, setPlayQueue, setPlayerState } from '../stores/usePlaybackStore';
import { useStableActionSurface } from './useStableCallbacks';
import { useTranslation } from 'react-i18next';
import { usePlaybackStore } from '../stores/usePlaybackStore';
import { useAudioSettingsStore } from '../stores/useAudioSettingsStore';
import { useLibraryStore } from '../stores/useLibraryStore';
import {
    beginOptimisticFavorite,
    finishOptimisticFavorite,
    getFavoriteTrackKey,
    isLatestOptimisticFavorite,
    resolveOptimisticFavorite,
    runSerializedFavoriteMutation,
} from '../services/library/optimisticFavorites';
import { resolveSongLiked } from '../utils/resolveSongLiked';
import { setIsPanelOpen } from '../stores/useAppViewStore';
import { currentTime } from '../stores/motionSignals';
import { resolveLocalSongLyrics } from '../utils/lyrics/localSongLyrics';
import { detectLyricFileIssues } from '../utils/lyrics/lyricFileIssues';

// src/hooks/useLibraryPlaybackController.ts

type SetState<T> = Dispatch<SetStateAction<T>>;

// 报告本地歌曲放不了（hostExtensionHooks.notifyPlaybackFailed）时用的歌曲。记录残缺、构造不出统一歌曲时报 null：
// 报告本身不能在失败路径上再抛错。
const toReportedLocalSong = (localSong: LocalSong): SongResult | null => {
    try {
        return buildUnifiedLocalSong({ localSong, matchedSong: null, coverUrl: null, preferOnlineMetadata: false });
    } catch {
        return null;
    }
};

// A broken sidecar lyric file is reported once per song per session; the Folder tab keeps the details.
const reportedLyricFileIssueSongIds = new Set<string>();

const shouldReportShiftedLyricFile = (localSong: LocalSong, lyricsSource: string | null): boolean => {
    if (lyricsSource !== 'local' || reportedLyricFileIssueSongIds.has(localSong.id)) return false;
    const issues = detectLyricFileIssues(localSong.localLyricsContent, localSong.localLyricsFormat);
    if (!issues.includes('translation-shifted-to-end-time')) return false;
    reportedLyricFileIssueSongIds.add(localSong.id);
    return true;
};

const isBlobObjectUrl = (url: string | null | undefined): url is string => (
    typeof url === 'string' && url.startsWith('blob:')
);

type UseLibraryPlaybackControllerParams = {
    likedSongIds: Set<MediaId>;
    userId?: MediaId;
    setLyrics: (nextLyrics: LyricData | null) => void;
    setIsLyricsLoading: SetState<boolean>;
    setLikedSongIds: Dispatch<SetStateAction<Set<MediaId>>>;
    navigateToPlaybackView: () => void;
    persistLastPlaybackCache: (song: SongResult | null, queue: SongResult[]) => Promise<void>;
    restoreCachedThemeForSong: (songOrId: ThemeCacheSongKey | SongResult, options?: {
        allowLastUsedFallback?: boolean;
        preserveCurrentOnMiss?: boolean;
    }) => Promise<unknown>;
    interruptStagePlaybackForMainTransition: () => PlaybackSnapshot | null;
    blobUrlRef: MutableRefObject<string | null>;
    shouldAutoPlayRef: MutableRefObject<boolean>;
    currentSongRef: MutableRefObject<string | number | null>;
    playbackGenerationRef: MutableRefObject<number>;
    currentOnlineAudioUrlFetchedAtRef: MutableRefObject<number | null>;
};

// Owns local and Navidrome playback helpers so App.tsx can stay focused on assembly.
export function useLibraryPlaybackController({
    likedSongIds,
    userId,
    setLyrics,
    setIsLyricsLoading,
    setLikedSongIds,
    navigateToPlaybackView,
    persistLastPlaybackCache,
    restoreCachedThemeForSong,
    interruptStagePlaybackForMainTransition,
    blobUrlRef,
    shouldAutoPlayRef,
    currentSongRef,
    playbackGenerationRef,
    currentOnlineAudioUrlFetchedAtRef,
}: UseLibraryPlaybackControllerParams) {
    // Read here rather than passed in: all store fields, a module-level signal, or i18n.
    const { t } = useTranslation();
    const audioQuality = useAudioSettingsStore(state => state.audioQuality);
    const currentSong = usePlaybackStore(state => state.currentSong);
    const lyrics = usePlaybackStore(state => state.lyrics);
    const playQueue = usePlaybackStore(state => state.playQueue);
    const starredNavidromeSongIds = useLibraryStore(state => state.starredNavidromeSongIds);
    const setStarredNavidromeSongIds = useLibraryStore(state => state.setStarredNavidromeSongIds);

    const [localSongs, setLocalSongs] = useState<LocalSong[]>([]);
    const [localPlaylists, setLocalPlaylists] = useState<LocalPlaylist[]>([]);
    const [showLyricMatchModal, setShowLyricMatchModal] = useState(false);
    const [showNaviLyricMatchModal, setShowNaviLyricMatchModal] = useState(false);
    const [showOnlineLyricMatchModal, setShowOnlineLyricMatchModal] = useState(false);
    const managedCachedCoverObjectUrlRef = useRef<string | null>(null);
    /** 库内播放（onPlayLocalSong / onPlayNavidromeSong）的递增请求 id：更新的库内播放取代还在等待的旧请求。 */
    const libraryPlayRequestIdRef = useRef(0);
    const lyricEditRequestRef = useRef(0);
    const captureLyricEdit = useCallback(() => {
        lyricEditRequestRef.current++;
        return capturePlaybackRequest(currentSong ? getPlaybackSongKey(currentSong) : null, () => ({
            songKey: currentSongRef.current, generation: playbackGenerationRef.current,
            request: lyricEditRequestRef.current, sourceRevision: libraryPlayRequestIdRef.current,
        }), reason => noteLyricsDiagnostic('edit:discard', currentSong, {reason}));
    }, [currentSong, currentSongRef, playbackGenerationRef]);

    const resolveLocalSongRecord = useCallback((song: SongResult | null | undefined): LocalSong | undefined => {
        const songId = (song as SongResult & { localRef?: { songId: string } } | null | undefined)?.localRef?.songId;
        return songId ? localSongs.find(localSong => localSong.id === songId) : undefined;
    }, [localSongs]);

    // `localSongs` only refreshes on explicit reloads, so a panel action can otherwise spread a
    // record that predates the last write and persist it back over the newer fields.
    const resolveLatestLocalSongRecord = useCallback(async (song: SongResult | null | undefined): Promise<LocalSong | undefined> => {
        const songId = (song as SongResult & { localRef?: { songId: string } } | null | undefined)?.localRef?.songId;
        if (!songId) return undefined;
        try {
            const songs = await getLocalSongs();
            return songs.find(localSong => localSong.id === songId) ?? resolveLocalSongRecord(song);
        } catch (error) {
            console.error('Failed to reload local song record:', error);
            return resolveLocalSongRecord(song);
        }
    }, [resolveLocalSongRecord]);

    const revokeManagedCachedCoverObjectUrl = useCallback(() => {
        if (managedCachedCoverObjectUrlRef.current) {
            URL.revokeObjectURL(managedCachedCoverObjectUrlRef.current);
            managedCachedCoverObjectUrlRef.current = null;
        }
    }, []);

    const setManagedCachedCoverUrl = useCallback((nextUrl: string | null) => {
        const previousUrl = managedCachedCoverObjectUrlRef.current;
        if (previousUrl && previousUrl !== nextUrl) {
            URL.revokeObjectURL(previousUrl);
            managedCachedCoverObjectUrlRef.current = null;
        }

        if (isBlobObjectUrl(nextUrl)) {
            managedCachedCoverObjectUrlRef.current = nextUrl;
        }

        setCachedCoverUrl(nextUrl);
    }, [setCachedCoverUrl]);

    useEffect(() => {
        return () => {
            revokeManagedCachedCoverObjectUrl();
        };
    }, [revokeManagedCachedCoverObjectUrl]);

    useEffect(() => {
        if (!isLocalPlaybackSong(currentSong)) {
            revokeManagedCachedCoverObjectUrl();
        }
    }, [currentSong, revokeManagedCachedCoverObjectUrl]);

    const loadLocalSongs = useCallback(async () => {
        try {
            const songs = await getLocalSongs();
            setLocalSongs(filterVisibleLocalSongs(songs));
            void useLocalMusicScanSettingsStore.getState().initialize();
        } catch (error) {
            console.error('Failed to load local songs:', error);
        } finally {
            // 首次读取 settle（成功或失败）才算曲库水合完成：失败时也放行发布，
            // 宁可显示空态页也不把上一会话的缓存首页永久钉在屏上。
            markLocalLibraryHydrated();
        }
    }, []);

    // 按 id 把给定的最新记录换进 localSongs，不重读整张 local_music 表。
    // 内容与状态里那条相同的记录不换（库里读回的总是新对象，只比引用会每次都换），没有实际替换时保持原数组：
    // localSongs 的引用一变，useLocalLibraryCatalog 就要整表重读目录，曲库视图也跟着重算。
    const patchLocalSongsInState = useCallback((records: LocalSong[]) => {
        if (records.length === 0) return;
        const recordsById = new Map(records.map(record => [record.id, record]));
        setLocalSongs(previous => {
            let changed = false;
            const next: LocalSong[] = [];
            for (const song of previous) {
                const record = recordsById.get(song.id);
                if (!record) {
                    next.push(song);
                    continue;
                }
                if (!isLocalSongVisibleInLibrary(record)) {
                    changed = true;
                    continue;
                }
                if (!isSameLocalSongRecord(record, song)) {
                    changed = true;
                    next.push(record);
                } else {
                    next.push(song);
                }
            }
            return changed ? next : previous;
        });
    }, []);

    const loadLocalPlaylists = useCallback(async () => {
        try {
            const playlists = await getLocalPlaylists();
            setLocalPlaylists(playlists);
        } catch (error) {
            console.error('Failed to load local playlists:', error);
        }
    }, []);

    const onRefreshLocalSongs = useCallback(async () => {
        const [songs, catalog] = await Promise.all([
            getLocalSongs(),
            getLocalLibraryCatalogSnapshot(),
            loadLocalPlaylists(),
        ]);
        // Only expose scan-visible songs in the library view, while keeping scanHidden songs
        // in songsById so active playback and the current queue are never interrupted.
        setLocalSongs(filterVisibleLocalSongs(songs));
        const redirects = await appDatabase.local_song_redirects.toArray();
        const { rebuild, record: resolveRecord, queue: rebuildQueue } = createLocalPlaybackReconciler(songs, redirects, catalog);
        const playingBefore = usePlaybackStore.getState().currentSong;
        setCurrentSong(previous => previous ? rebuild(previous) : null);
        setPlayQueue(rebuildQueue);
        if (isLocalPlaybackSong(playingBefore) && !rebuild(playingBefore)) {
            libraryPlayRequestIdRef.current += 1;
            playbackGenerationRef.current += 1;
            shouldAutoPlayRef.current = false;
            currentSongRef.current = null;
            document.querySelectorAll<HTMLAudioElement>('audio[data-main-playback-deck]').forEach(audio => audio.pause());
            setAudioSrc(null);
            setPlayerState(PlayerState.PAUSED);
            setLyrics(null);
            setActiveLocalLyricsSource(null);
            setCurrentLineIndex(-1);
            void persistLastPlaybackCache(null, usePlaybackStore.getState().playQueue);
            return;
        }

        // 正在播放的这首被标成 / 取消纯音乐（窗口、资料库或命令面板）时，就地换歌词，不重新播放。
        if (!isLocalPlaybackSong(playingBefore)) return;
        const record = resolveRecord(playingBefore);
        const rebuilt = rebuild(playingBefore);
        if (!record || !rebuilt || Boolean(rebuilt.isPureMusic) === Boolean(playingBefore.isPureMusic)) return;
        const resolvedLyrics = await resolveLocalSongLyrics(record, useLyricSettingsStore.getState().localLyricsPriority);
        const shown = usePlaybackStore.getState();
        if (!isSamePlaybackSong(shown.currentSong, playingBefore)) return;
        // 屏幕上已经是这份来源与有无歌词（例如快照标志过期造成的「翻转」），就不换，免得清掉当前行。
        if (resolvedLyrics.source === shown.activeLocalLyricsSource
            && Boolean(resolvedLyrics.lyrics?.lines.length) === Boolean(shown.lyrics?.lines.length)) return;
        setLyrics(resolvedLyrics.lyrics);
        setActiveLocalLyricsSource(resolvedLyrics.source);
        setCurrentLineIndex(-1);
    }, [loadLocalPlaylists, setCurrentSong, setLyrics, setPlayQueue, setAudioSrc, setPlayerState, setActiveLocalLyricsSource, setCurrentLineIndex, shouldAutoPlayRef, currentSongRef, playbackGenerationRef, persistLastPlaybackCache]);

    const getFavoriteLocalPlaylist = useMemo(
        () => localPlaylists.find(playlist => playlist.isFavorite) ?? null,
        [localPlaylists],
    );

    const loadBaseOnlineLyrics = useCallback(async (
        onlineSong: SongResult,
        fallbackLyrics: LyricData | null = lyrics
    ): Promise<LyricData | null> => {
        const cachedLyrics = await getSongCacheWithLegacyMigration<LyricData>('lyric', onlineSong, migrateLyricDataRenderHints);
        if (cachedLyrics) return cachedLyrics;

        const prefetched = getPrefetchedData(onlineSong, audioQuality);
        if (prefetched?.lyrics) return prefetched.lyrics;

        return (await omni.getLyrics(onlineSong, { userId })).lyrics ?? fallbackLyrics;
    }, [audioQuality, lyrics, userId]);

    const resolveOnlineSongLyricsState = useCallback(async (
        onlineSong: SongResult,
        fallbackLyrics: LyricData | null = lyrics
    ): Promise<{ state: OnlineLyricsState | null; lyrics: LyricData | null; }> => {
        const state = await loadOnlineLyricsState(onlineSong);
        const baseLyrics = await loadBaseOnlineLyrics(onlineSong, fallbackLyrics);
        return {
            state,
            lyrics: resolveOnlineLyrics(state, baseLyrics),
        };
    }, [loadBaseOnlineLyrics, lyrics]);

    // 同一文件被导入两次时，歌单里留下的是 canonical 那一份的 id，而播放中的可能是另一份副本。
    const canonicalLocalSongIds = useMemo(() => buildCanonicalLocalSongIdIndex(localSongs), [localSongs]);

    const isLocalSongLiked = useCallback((song: SongResult | null) => {
        if (!song || !isLocalPlaybackSong(song) || !getFavoriteLocalPlaylist) {
            return false;
        }

        const songId = song.localRef.songId;
        return getFavoriteLocalPlaylist.songIds.includes(canonicalLocalSongIds.get(songId) ?? songId);
    }, [canonicalLocalSongIds, getFavoriteLocalPlaylist]);

    const saveCurrentQueueAsLocalPlaylist = useCallback(async (name: string) => {
        const trimmedName = name.trim();
        if (!trimmedName) {
            throw new Error('Playlist name is empty');
        }

        // TODO: Define cross-source playlist export before allowing mixed queues to be saved.
        if (hasMixedPlaybackSources(playQueue)) {
            throw new Error('Mixed-source queues cannot be saved as playlists yet');
        }

        const queueSongs = playQueue
            .map(resolveLocalSongRecord)
            .filter((song): song is LocalSong => Boolean(song?.id));

        if (!queueSongs.length) {
            throw new Error('No local songs in queue');
        }

        await createLocalPlaylist(trimmedName, queueSongs);
        await loadLocalPlaylists();
    }, [loadLocalPlaylists, playQueue, resolveLocalSongRecord]);

    const addCurrentSongToLocalPlaylist = useCallback(async (playlistId: string) => {
        const localSong = resolveLocalSongRecord(currentSong);
        if (!isLocalPlaybackSong(currentSong) || !localSong) {
            throw new Error('Current song is not local');
        }

        await addSongsToLocalPlaylist(playlistId, [localSong]);
        await loadLocalPlaylists();
    }, [currentSong, loadLocalPlaylists, resolveLocalSongRecord]);

    const createCurrentLocalPlaylist = useCallback(async (name: string) => {
        const trimmedName = name.trim();
        if (!trimmedName) {
            throw new Error('Playlist name is empty');
        }

        const localSong = resolveLocalSongRecord(currentSong);
        if (!isLocalPlaybackSong(currentSong) || !localSong) {
            throw new Error('Current song is not local');
        }

        await createLocalPlaylist(trimmedName, [localSong]);
        await loadLocalPlaylists();
        setStatusMsg({ type: 'success', text: t('status.playlistUpdated') || '' });
    }, [currentSong, loadLocalPlaylists, resolveLocalSongRecord, setStatusMsg, t]);

    const addCurrentSongToOnlinePlaylist = useCallback(async (playlist: ProviderCollection) => {
        if (!currentSong) throw new Error('No current song');
        if (!omni.canAddSongToPlaylist(currentSong)) {
            const source = getPlaybackSourceRef(currentSong);
            const provider = source.kind === 'online' ? omni.getProviderLabel(source.providerId) : '';
            setStatusMsg({
                type: 'info',
                text: t('status.providerPlaylistMutationUnavailable').replace('{{provider}}', provider),
            });
            return;
        }
        await omni.addSongToPlaylist(currentSong, playlist);
        await removeFromCache(getProviderCacheKey(playlist.providerId, `playlist_tracks_${playlist.id}`));
        await removeFromCache(getProviderCacheKey(playlist.providerId, `playlist_detail_${playlist.id}`));
        setStatusMsg({ type: 'success', text: t('status.playlistUpdated') || '' });
    }, [currentSong, setStatusMsg, t]);

    const addCurrentSongToNavidromePlaylist = useCallback(async (playlistId: string) => {
        if (!isNavidromePlaybackSong(currentSong)) {
            throw new Error('Current song is not a Navidrome song');
        }

        const config = getNavidromeConfig();
        const navidromeSong = resolveNavidromePlaybackCarrier(currentSong);
        if (!config || !navidromeSong?.navidromeData?.id) {
            throw new Error('Navidrome is not configured');
        }

        await navidromeApi.updatePlaylist(config, playlistId, {
            songIdsToAdd: [navidromeSong.navidromeData.id],
        });
        setStatusMsg({ type: 'success', text: t('status.playlistUpdated') || '' });
    }, [currentSong, setStatusMsg, t]);

    const createCurrentNavidromePlaylist = useCallback(async (name: string) => {
        if (!isNavidromePlaybackSong(currentSong)) {
            throw new Error('Current song is not a Navidrome song');
        }

        const config = getNavidromeConfig();
        const navidromeSong = resolveNavidromePlaybackCarrier(currentSong);
        if (!config || !navidromeSong?.navidromeData?.id) {
            throw new Error('Navidrome is not configured');
        }

        await navidromeApi.createPlaylist(config, name, [navidromeSong.navidromeData.id]);
        setStatusMsg({ type: 'success', text: t('status.playlistUpdated') || '' });
    }, [currentSong, setStatusMsg, t]);

    const handleLocalSongMatch = useCallback(async (localSong: LocalSong): Promise<{ updatedLocalSong: LocalSong; matchedSongResult: SongResult | null; }> => {
        let updatedLocalSong = localSong;
        let matchedSongResult: SongResult | null = null;
        const onlineFirst = useLyricSettingsStore.getState().localLyricsPriority === 'online';
        const needsLyricsMatch = (
            !localSong.hasManualLyricSelection
            && (onlineFirst || (!localSong.hasLocalLyrics && !localSong.hasEmbeddedLyrics))
            && (!localSong.matchedLyrics && !localSong.matchedIsPureMusic
                || shouldRefreshLocalSongLyricsFromMetadata(localSong))
        );
        const needsCoverMatch = needsLocalSongCoverMatch(localSong);

        // 标记为纯音乐的歌 matchLyrics 整个不做（封面也是），这里就别提示「正在匹配歌词和封面」。
        if (!localSong.markedPureMusic && (needsLyricsMatch || needsCoverMatch) && shouldRunLocalSongAutomaticMatch(localSong)) {
            setStatusMsg({ type: 'info', text: t('status.matchingLyricsAndCover') || '' });
            try {
                const { matchLyrics } = await import('../services/localMusicService');
                await matchLyrics(localSong);
            } catch (error) {
                console.warn('Auto-match failed:', error);
            }
            // 只把这一首的最新记录换进 localSongs。以前这里整表 loadLocalSongs，换掉了预热正在写的那批对象，
            // 预热结果因此到不了下一次切歌；整表替换还会让依赖 localSongs 的曲库视图跟着全量重算。
            const found = await getLocalSong(localSong.id);
            if (found) {
                updatedLocalSong = found;
                patchLocalSongsInState([found]);
            }
            noteLocalSongCoverMatchRun(updatedLocalSong);
        }

        return { updatedLocalSong, matchedSongResult };
    }, [patchLocalSongsInState, setStatusMsg]);

    const resolveLocalMetadataUI = useCallback(async (localData: LocalSong, matchedSong: SongResult | null) => {
        const albumArtwork = getLocalLibraryCatalogSnapshot().then(async catalog => ({
            catalog,
            artwork: await resolveLocalPlaybackArtwork(localData, catalog),
        }));
        const [{ catalog, artwork }, resolvedLyrics] = await Promise.all([
            albumArtwork,
            resolveLocalSongLyrics(localData, useLyricSettingsStore.getState().localLyricsPriority),
        ]);
        let coverUrl = artwork;

        let unifiedSong = applyLocalLibraryEntityDisplay(buildUnifiedLocalSong({
            localSong: localData,
            matchedSong,
            coverUrl,
            preferOnlineMetadata: false,
        }), catalog);

        if ((!resolvedLyrics.lyrics && !localData.lyricsSource && !localData.markedPureMusic) || !coverUrl) {
            const { resolveLxLocalResources } = await import('../services/lxSource/localResources');
            const extra = await resolveLxLocalResources(unifiedSong, {lyric:!resolvedLyrics.lyrics && !localData.lyricsSource && !localData.markedPureMusic,pic:!coverUrl});
            if (extra.lyrics) { resolvedLyrics.lyrics=extra.lyrics; resolvedLyrics.source='online'; }
            if (extra.coverUrl) { coverUrl=extra.coverUrl; unifiedSong={...unifiedSong,album:{...unifiedSong.album,coverUrl}}; }
        }
        return { lyrics: resolvedLyrics.lyrics, lyricsSource: resolvedLyrics.source, coverUrl, unifiedSong, catalog };
    }, []);

    const loadCurrentSongLyricPreview = useCallback(async (): Promise<LyricData | null> => {
        if (!currentSong) {
            return null;
        }

        if (isLocalPlaybackSong(currentSong)) {
            const localData = resolveLocalSongRecord(currentSong);
            if (!localData) return lyrics;
            const resolved = await resolveLocalSongLyrics(
                localData,
                useLyricSettingsStore.getState().localLyricsPriority,
            );
            return resolved.source ? resolved.lyrics : lyrics;
        }

        if (isNavidromePlaybackSong(currentSong)) {
            const navidromeSong = resolveNavidromePlaybackCarrier(currentSong);
            if (!navidromeSong) {
                return lyrics;
            }

            if ((navidromeSong as NavidromeSong & { lyricsSource?: string; matchedLyrics?: LyricData; }).lyricsSource === 'online' && (navidromeSong as NavidromeSong & { matchedLyrics?: LyricData; }).matchedLyrics) {
                return (navidromeSong as NavidromeSong & { matchedLyrics?: LyricData; }).matchedLyrics ?? null;
            }

            const config = getNavidromeConfig();
            if (config) {
                await hydrateNavidromeLyricPayload(config, navidromeSong);
            }

            const resolved = await resolvePreferredNavidromeLyrics(navidromeSong);
            if (resolved) return resolved;

            return lyrics;
        }

        const onlineSong = currentSong;
        const resolved = await resolveOnlineSongLyricsState(onlineSong, lyrics);
        return resolved.lyrics;
    }, [currentSong, lyrics, resolveLocalSongRecord, resolveOnlineSongLyricsState]);

    const handleLocalQueueAdd = useCallback(async (localSong: LocalSong) => {
        const preparedLocalSong = await ensureLocalSongCoverAsset(localSong);
        const { unifiedSong } = await resolveLocalMetadataUI(preparedLocalSong, null);
        const live = usePlaybackStore.getState();
        const baseQueue = live.playQueue.length > 0 ? live.playQueue : (live.currentSong ? [live.currentSong] : []);
        const { nextQueue, affectedSongs, changed } = applyQueueAddBehavior({
            queue: baseQueue,
            songs: [unifiedSong],
            currentSong: live.currentSong,
            behavior: 'next',
        });

        if (!changed || affectedSongs.length === 0) {
            return;
        }

        if (affectedSongs.length > 0 && shufflePlayback.active()) {
            for (let i = affectedSongs.length - 1; i >= 0; i--) {
                shufflePlayback.insertNext(getPlaybackSongKey(affectedSongs[i]));
            }
        }
        setPlayQueue(nextQueue);
        void persistLastPlaybackCache(live.currentSong, nextQueue);
        setStatusMsg({
            type: 'success',
            text: t('status.insertedToNext') || '',
            nonce: Date.now(),
            durationMs: 1200,
        });
    }, [persistLastPlaybackCache, resolveLocalMetadataUI, setPlayQueue, setStatusMsg, t]);

    // 预热一首本地歌曲的封面与在线匹配；可能写过库（提取了封面或跑过匹配）时返回 true，供调用方回写到 localSongs。
    const prewarmLocalSongMetadata = useCallback(async (localSong: LocalSong): Promise<boolean> => {
        const preparedLocalSong = await ensureLocalSongCoverAsset(localSong);
        const coverExtracted = preparedLocalSong !== localSong;
        Object.assign(localSong, preparedLocalSong);

        const onlineFirst = useLyricSettingsStore.getState().localLyricsPriority === 'online';
        const needsLyricsMatch = (
            !localSong.hasManualLyricSelection
            && (onlineFirst || (!localSong.hasLocalLyrics && !localSong.hasEmbeddedLyrics))
            && (!localSong.matchedLyrics && !localSong.matchedIsPureMusic
                || shouldRefreshLocalSongLyricsFromMetadata(localSong))
        );
        const needsCoverMatch = needsLocalSongCoverMatch(localSong);
        if (!localSong.markedPureMusic && (needsLyricsMatch || needsCoverMatch) && shouldRunLocalSongAutomaticMatch(localSong)) {
            try {
                const { matchLyrics } = await import('../services/localMusicService');
                await matchLyrics(localSong);
            } catch (error) {
                console.warn('[LocalPrewarm] Failed to prewarm local song metadata:', error);
            }
            const refreshed = await getLocalSong(localSong.id);
            noteLocalSongCoverMatchRun(refreshed ?? localSong);
            return true;
        }
        return coverExtracted;
    }, []);

    const prewarmNearbyLocalSongs = useCallback((currentLocalSong: LocalSong, queue: LocalSong[] = []) => {
        if (queue.length === 0) {
            return;
        }

        const currentIndex = queue.findIndex(song => song.id === currentLocalSong.id);
        if (currentIndex === -1) {
            return;
        }

        const nearbySongs = [-1, 1, 2]
            .map(offset => queue[currentIndex + offset])
            .filter((song): song is LocalSong => Boolean(song));

        if (nearbySongs.length === 0) {
            return;
        }

        window.setTimeout(() => {
            void (async () => {
                const touchedSongIds: string[] = [];
                for (const nearbySong of nearbySongs) {
                    if (await prewarmLocalSongMetadata(nearbySong)) touchedSongIds.push(nearbySong.id);
                }
                // 预热结果必须回到 localSongs：队列与预热都从这里取记录，拿到旧快照就会重新提取封面、重新联网匹配。
                // 等三首都做完才回写，此时才从库里读：每首做完就读的话，等后面几首联网匹配的这几秒里，
                // 用户的改动或切到这首后的匹配写回会被这份更早的读覆盖回去。攒齐一次性回写，曲库视图只重算一次。
                const records = await Promise.all(touchedSongIds.map(songId => getLocalSong(songId)));
                patchLocalSongsInState(records.filter((record): record is LocalSong => Boolean(record)));
            })();
        }, 1000);
    }, [patchLocalSongsInState, prewarmLocalSongMetadata]);

    const onPlayLocalSong = useCallback(async (localSong: LocalSong, queue: LocalSong[] = [], options: LibraryPlayOptions = {}) => {
        const requestId = ++libraryPlayRequestIdRef.current;
        const isCurrent = () => libraryPlayRequestIdRef.current === requestId && options.isCurrent?.() !== false;
        const latest = await getLocalSong(localSong.id);
        if (!isCurrent()) return;
        if (!latest || latest.removedAt || latest.excludedFolderPaths?.length) {
            setStatusMsg({ type: 'info', text: '该歌曲已移除，请先在本地资料库管理中恢复' });
            return;
        }
        localSong = latest;
        interruptStagePlaybackForMainTransition();

        const blobUrl = await getAudioFromLocalSong(localSong);
        if (!isCurrent()) { if (blobUrl) retireBlobUrl(blobUrl); return; }
        if (!blobUrl) {
            // 读文件期间用户换了歌：这次失败已不是用户眼前的事，不提示也不报告（见 LibraryPlayOptions.isCurrent）。
            if (libraryPlayRequestIdRef.current !== requestId || options.isCurrent?.() === false) return;
            setStatusMsg({ type: 'error', text: t('status.localFileAccessError') || '' });
            notifyPlaybackFailed({ song: toReportedLocalSong(localSong), reason: null, phase: 'play', willAutoSkip: false });
            return;
        }

        const preparedLocalSong = await ensureLocalSongCoverAsset(localSong);
        const initialMeta = await resolveLocalMetadataUI(preparedLocalSong, null);
        const initialSongKey = getPlaybackSongKey(initialMeta.unifiedSong);
        const recoveredRepresentation = getPlaybackRepresentationForRevision(
            initialSongKey,
            buildLocalSourceRevision(preparedLocalSong),
        );
        const playbackUrl = recoveredRepresentation?.url ?? blobUrl;
        // File/cover/metadata IO may finish after an online or another local selection.
        if (!isCurrent()) { retireBlobUrl(blobUrl); return; }

        // Handed over, not revoked here: a blend is still playing the song this replaces on the
        // other deck, and a revoked URL is a deck that can no longer be seeked. See `retireBlobUrl`.
        retireBlobUrl(blobUrlRef.current);
        blobUrlRef.current = recoveredRepresentation ? null : blobUrl;
        if (recoveredRepresentation) {
            retireBlobUrl(blobUrl);
            retireBlobUrl(null);
        }

        const [beforePlay, queueRecords, queueRedirects] = await Promise.all([getLocalSong(localSong.id), getLocalSongs(), appDatabase.local_song_redirects.toArray()]);
        const queueReconciler = createLocalPlaybackReconciler(queueRecords, queueRedirects, initialMeta.catalog);
        if (!isCurrent() || !beforePlay || beforePlay.removedAt || beforePlay.excludedFolderPaths?.length) { retireBlobUrl(blobUrl); return; }
        shouldAutoPlayRef.current = true;
        currentSongRef.current = initialSongKey;
        setLyrics(initialMeta.lyrics);
        setActiveLocalLyricsSource(initialMeta.lyricsSource);
        setCurrentLineIndex(-1);
        currentTime.set(0);
        setCurrentSong(initialMeta.unifiedSong);
        setAudioSrc(playbackUrl);

        if (initialMeta.coverUrl) {
            loadLocalPlaybackArtwork(preparedLocalSong.id, initialMeta.coverUrl).then((resolvedCoverUrl) => {
                if (isCurrent() && currentSongRef.current === initialSongKey) {
                    setManagedCachedCoverUrl(resolvedCoverUrl);
                }
            });
        } else {
            setManagedCachedCoverUrl(null);
        }

        setIsLyricsLoading(true);

        const finalQueue = queueReconciler.queue(options.unifiedQueue
            ? replacePlaybackSongInQueue(options.unifiedQueue, initialMeta.unifiedSong)
            : queue.length > 0
                ? buildLocalQueue(queue, initialMeta.unifiedSong, initialMeta.catalog)
                : [initialMeta.unifiedSong]);
        setPlayQueue(finalQueue);
        void persistLastPlaybackCache(initialMeta.unifiedSong, finalQueue);

        if (options.shouldNavigateToPlayer ?? true) {
            navigateToPlaybackView();
        }
        setPlayerState(PlayerState.IDLE);
        if (shouldReportShiftedLyricFile(preparedLocalSong, initialMeta.lyricsSource)) {
            setStatusMsg({
                type: 'info',
                text: t('status.lyricFileIssueShifted', { title: initialMeta.unifiedSong.name }),
                durationMs: 8000,
            });
        } else {
            setStatusMsg({ type: 'success', text: t('status.localMusicLoaded')});
        }
        void restoreCachedThemeForSong(initialMeta.unifiedSong).catch((error) => {
            console.warn('Theme load error', error);
        });

        void (async () => {
            let prewarmBaseSong = preparedLocalSong;

            try {
                const { updatedLocalSong, matchedSongResult } = await handleLocalSongMatch(preparedLocalSong);
                prewarmBaseSong = updatedLocalSong;
                if (!isCurrent() || currentSongRef.current !== initialSongKey) return;

                const updatedMeta = await resolveLocalMetadataUI(updatedLocalSong, matchedSongResult);
                if (!isCurrent() || currentSongRef.current !== initialSongKey) return;
                setCurrentSong(updatedMeta.unifiedSong);
                setLyrics(updatedMeta.lyrics);
                setActiveLocalLyricsSource(updatedMeta.lyricsSource);
                setIsLyricsLoading(false);

                if (updatedMeta.coverUrl && updatedMeta.coverUrl !== initialMeta.coverUrl) {
                    loadLocalPlaybackArtwork(updatedLocalSong.id, updatedMeta.coverUrl).then((resolvedCoverUrl) => {
                        if (isCurrent() && currentSongRef.current === initialSongKey) {
                            setManagedCachedCoverUrl(resolvedCoverUrl);
                        }
                    });
                } else if (!updatedMeta.coverUrl) {
                    setManagedCachedCoverUrl(null);
                }

                void restoreCachedThemeForSong(updatedMeta.unifiedSong).catch((error) => {
                    console.warn('Theme load error', error);
                });
            } catch (error) {
                console.warn('Local song match pipeline failed:', error);
                if (isCurrent() && currentSongRef.current === initialSongKey) {
                    setIsLyricsLoading(false);
                }
            } finally {
                if (isCurrent() && currentSongRef.current === initialSongKey) {
                    prewarmNearbyLocalSongs(prewarmBaseSong, queue);
                }
            }
        })();
    }, [
        blobUrlRef,
        currentSongRef,
        currentTime,
        handleLocalSongMatch,
        interruptStagePlaybackForMainTransition,
        navigateToPlaybackView,
        persistLastPlaybackCache,
        prewarmNearbyLocalSongs,
        restoreCachedThemeForSong,
        resolveLocalMetadataUI,
        setAudioSrc,
        setManagedCachedCoverUrl,
        setCurrentLineIndex,
        setCurrentSong,
        setIsLyricsLoading,
        setLyrics,
        setPlayQueue,
        setPlayerState,
        setStatusMsg,
        shouldAutoPlayRef,
    ]);

    const onPlayNavidromeSong = useCallback(async (
        navidromeSong: NavidromeSong,
        queue: NavidromeSong[] = [],
        options: LibraryPlayOptions = {},
    ) => {
        const requestId = ++libraryPlayRequestIdRef.current;
        const isCurrent = () => libraryPlayRequestIdRef.current === requestId && options.isCurrent?.() !== false;
        interruptStagePlaybackForMainTransition();

        const shouldNavigateToPlayer = options.shouldNavigateToPlayer ?? true;
        const config = getNavidromeConfig();
        if (!config) {
            setStatusMsg({ type: 'error', text: 'Navidrome not configured' });
            notifyPlaybackFailed({ song: navidromeSong, reason: null, phase: 'play', willAutoSkip: false });
            return;
        }

        setIsLyricsLoading(true);

        try {
            const navidromeId = navidromeSong.navidromeData.id;
            const streamUrl = navidromeApi.getStreamUrl(config, navidromeId);
            const serverSongPromise = navidromeApi.getSong(config, navidromeId);
            const matchData = await getFromCacheWithMigration<NavidromeMatchData>(
                `navidrome_match_${navidromeId}`,
                migrateMatchedLyricsCarrierRenderHints,
            );
            if (!isCurrent()) return;

            let nextLyrics: LyricData | null = null;
            let coverUrl: string | undefined;
            let showedLoadingToast = false;
            if (matchData) {
                if (matchData.lyricsSource === 'online' && matchData.matchedLyrics) {
                    nextLyrics = matchData.matchedLyrics;
                }
                if (matchData.useOnlineCover && matchData.matchedCoverUrl) {
                    coverUrl = matchData.matchedCoverUrl;
                }
            }

            if (!nextLyrics) {
                await hydrateNavidromeLyricPayload(config, navidromeSong);
                nextLyrics = await resolvePreferredNavidromeLyrics(navidromeSong);
            }

            let isAutoMatched = false;
            let autoMatchedLyrics: LyricData | null = null;
            let matchedLyricsSource: SongResult['matchedLyricsSource'] | undefined;
            let matchedLyricsProviderPlatform: SongResult['matchedLyricsProviderPlatform'] | undefined;

            if (!nextLyrics && !matchData?.noAutoMatch && !matchData?.matchedIsPureMusic) {
                try {
                    if (!showedLoadingToast) {
                        setStatusMsg({ type: 'info', text: t('status.loadingSong') || '' });
                        showedLoadingToast = true;
                    }
                    const navidromeMetadata = getProviderSongMetadata(navidromeSong);
                    const artistName = navidromeMetadata.artists.map(artist => artist.name).filter(Boolean).join(', ');
                    const albumName = navidromeMetadata.album?.name || '';
  const settingsLyricSettings = useLyricSettingsStore.getState();

                    if (settingsLyricSettings.autoUseBestLyric) {
                        const bestMatch = await autoMatchBestLyric(navidromeSong.name, artistName, navidromeMetadata.durationMs, {
                            album: albumName,
                            preferredSource: settingsLyricSettings.preferredAlternativeLyricSource,
                            songHasLyrics: Boolean(nextLyrics),
                            retryWithoutAlbum: true,
                        });
                        if (!isCurrent()) return;
                        if (bestMatch?.isPureMusic) {
                            isAutoMatched = true;
                            autoMatchedLyrics = null;
                            (navidromeSong as NavidromeSong & { matchedIsPureMusic?: boolean; }).matchedIsPureMusic = true;
                        } else if (bestMatch && 'lyrics' in bestMatch) {
                            nextLyrics = bestMatch.lyrics;
                            autoMatchedLyrics = bestMatch.lyrics;
                            isAutoMatched = true;
                            matchedLyricsSource = bestMatch.source;
                            matchedLyricsProviderPlatform = bestMatch.matchedLyricsProviderPlatform;

                            const newMatchData: NavidromeMatchData = {
                                matchedLyrics: bestMatch.lyrics,
                                matchedLyricsSource: bestMatch.source,
                                matchedLyricsProviderPlatform: bestMatch.matchedLyricsProviderPlatform,
                                lyricsSource: 'online',
                                useOnlineLyrics: true,
                            };

                            if (!bestMatch.coverTimingOnly && (bestMatch.source === 'netease' || (bestMatch.source === 'amll' && bestMatch.matchedLyricsProviderPlatform === 'ncm'))) {
                                newMatchData.matchedSongId = bestMatch.id as number;
                                try {
                                    const nSong = await omni.getSongDetail('netease', bestMatch.id);
                                    if (!isCurrent()) return;
                                    if (nSong) {
                                        const metadata = getProviderSongMetadata(nSong, 'netease');
                                        newMatchData.matchedArtists = metadata.artists.map(artist => artist.name).join(', ');
                                        newMatchData.matchedAlbumName = metadata.album?.name;
                                        const coverUrl = metadata.coverUrl;
                                        if (coverUrl) {
                                            newMatchData.matchedCoverUrl = coverUrl.replace('http:', 'https:');
                                            newMatchData.useOnlineCover = true;
                                        }
                                    }
                                } catch (err) {
                                    console.error('[NaviPlay] Failed to fetch NetEase song detail for metadata:', err);
                                }
                            }

                            if (!isCurrent()) return;
                            await saveToCache(`navidrome_match_${navidromeId}`, newMatchData);
                        }
                    }

                    if (!isAutoMatched) {
                        const searchQuery = `${navidromeSong.name} ${artistName}`.trim();
                        const searchPage = await omni.searchProviderSongs('netease', searchQuery, { limit: 1, offset: 0 });

                        if (searchPage?.items?.length) {
                            const matchedSong = searchPage.items[0];
                            const lyricResult = await omni.getLyrics(matchedSong);
                            nextLyrics = lyricResult?.lyrics || null;
                            (navidromeSong as NavidromeSong & { matchedIsPureMusic?: boolean; }).matchedIsPureMusic = lyricResult?.isPureMusic || false;
                            if (nextLyrics || lyricResult?.isPureMusic) {
                                autoMatchedLyrics = nextLyrics;
                                isAutoMatched = true;
                                matchedLyricsSource = 'netease';

                            const newMatchData: NavidromeMatchData = {
                                matchedSongId: matchedSong.id,
                                matchedLyrics: nextLyrics || undefined,
                                matchedIsPureMusic: lyricResult?.isPureMusic || false,
                                matchedLyricsSource: 'netease',
                                    lyricsSource: 'online',
                                    useOnlineLyrics: true,
                                };
                                await saveToCache(`navidrome_match_${navidromeId}`, newMatchData);
                            }
                        }
                    }
                } catch (error) {
                    console.warn('[App] Failed to fetch Netease lyrics for Navidrome song:', error);
                }
            }

            const mutableSong = navidromeSong as NavidromeSong & {
                matchedLyrics?: LyricData;
                matchedIsPureMusic?: boolean;
                useOnlineLyrics?: boolean;
                lyricsSource?: string;
                matchedLyricsSource?: SongResult['matchedLyricsSource'];
                matchedLyricsProviderPlatform?: SongResult['matchedLyricsProviderPlatform'];
            };
            if (isAutoMatched) {
                mutableSong.matchedLyrics = autoMatchedLyrics ?? undefined;
                mutableSong.useOnlineLyrics = true;
                mutableSong.lyricsSource = 'online';
                mutableSong.matchedLyricsSource = matchedLyricsSource;
                mutableSong.matchedLyricsProviderPlatform = matchedLyricsProviderPlatform;
            } else {
                mutableSong.matchedLyrics = matchData?.matchedLyrics;
                mutableSong.matchedIsPureMusic = matchData?.matchedIsPureMusic;
                mutableSong.useOnlineLyrics = matchData?.useOnlineLyrics;
                mutableSong.lyricsSource = matchData?.lyricsSource === 'online'
                    ? 'online'
                    : (hasRenderableLyrics(nextLyrics) ? 'navi' : matchData?.lyricsSource);
                mutableSong.matchedLyricsSource = matchData?.matchedLyricsSource;
                mutableSong.matchedLyricsProviderPlatform = matchData?.matchedLyricsProviderPlatform;
            }

            if (!coverUrl) {
                coverUrl = getProviderSongMetadata(navidromeSong).coverUrl || navidromeApi.getCoverArtUrl(config, navidromeId, 600);
            }

            const serverSong = await serverSongPromise;
            if (serverSong?.replayGain) {
                navidromeSong.navidromeData.replayGain = serverSong.replayGain;
            }

            const unifiedSong = buildUnifiedNavidromeSong(navidromeSong, {
                coverUrl,
                useOnlineMetadata: matchData?.useOnlineMetadata,
                matchedArtists: matchData?.matchedArtists,
                matchedAlbumName: matchData?.matchedAlbumName,
                matchedLyricsSource: mutableSong.matchedLyricsSource || matchData?.matchedLyricsSource,
                matchedLyricsProviderPlatform: mutableSong.matchedLyricsProviderPlatform || matchData?.matchedLyricsProviderPlatform,
            });
            const unifiedSongKey = getPlaybackSongKey(unifiedSong);
            const recoveredRepresentation = getPlaybackRepresentationForRevision(
                unifiedSongKey,
                buildNavidromeSourceRevision(unifiedSong, streamUrl),
            );

            if (!isCurrent()) return;
            shouldAutoPlayRef.current = true;
            currentSongRef.current = unifiedSongKey;
            setLyrics(nextLyrics);
            setCurrentLineIndex(-1);
            currentTime.set(0);
            setCurrentSong(unifiedSong);
            setManagedCachedCoverUrl(coverUrl ?? null);
            setAudioSrc(recoveredRepresentation?.url ?? streamUrl);
            setIsLyricsLoading(false);

            const finalQueue = options.unifiedQueue
                ? replacePlaybackSongInQueue(options.unifiedQueue, unifiedSong)
                : queue.length > 0
                    ? buildNavidromeQueue(queue, unifiedSong)
                    : [unifiedSong];
            setPlayQueue(finalQueue);
            void persistLastPlaybackCache(unifiedSong, finalQueue);

            if (shouldNavigateToPlayer) {
                navigateToPlaybackView();
            }
            setPlayerState(PlayerState.IDLE);
            setStatusMsg({ type: 'success', text: t('status.navidromeSongLoaded')});
            void restoreCachedThemeForSong(unifiedSong).catch((error) => {
                console.warn('Theme load error', error);
            });
        } catch (error) {
            console.error('[App] Failed to play Navidrome song:', error);
            // 前面有好几次网络等待（匹配缓存、歌词、歌曲详情）：期间用户换了歌，这次失败就不提示也不报告（见 LibraryPlayOptions.isCurrent）。
            if (libraryPlayRequestIdRef.current !== requestId || options.isCurrent?.() === false) return;
            setIsLyricsLoading(false);
            setStatusMsg({ type: 'error', text: t('status.playbackFailed')});
            // 报告的是 Navidrome 载体本身（它就是 playSong 认得的 SongResult）：在这里重新构造统一歌曲可能因同一份残缺记录再抛错。
            notifyPlaybackFailed({ song: navidromeSong, reason: null, phase: 'play', willAutoSkip: false });
        }
    }, [
        currentSongRef,
        currentTime,
        interruptStagePlaybackForMainTransition,
        navigateToPlaybackView,
        persistLastPlaybackCache,
        restoreCachedThemeForSong,
        setAudioSrc,
        setManagedCachedCoverUrl,
        setCurrentLineIndex,
        setCurrentSong,
        setIsLyricsLoading,
        setLyrics,
        setPlayQueue,
        setPlayerState,
        setStatusMsg,
        shouldAutoPlayRef,
        t,
    ]);

    const onMatchNavidromeSong = useCallback(async () => {
        setStatusMsg({ type: 'info', text: t('navidrome.fetchingLyrics')});
    }, [setStatusMsg, t]);

    const handleUpdateLocalLyrics = useCallback(async (content: string, isTranslation: boolean, fileName?: string) => {
        const isCurrentLyricEdit = captureLyricEdit();
        if (!isLocalPlaybackSong(currentSong)) return;

        const localData = await resolveLatestLocalSongRecord(currentSong);
        if (!localData) return;

        const updatedLocalSong = applyUploadedLocalLyrics(localData, { content, isTranslation, fileName });

        try {
            const { saveLocalSong } = await import('../services/db');
            if (!isCurrentLyricEdit()) return;
            await saveLocalSong(updatedLocalSong);
            await loadLocalSongs();
            if (!isCurrentLyricEdit()) return;
            void onPlayLocalSong(updatedLocalSong, localSongs, { unifiedQueue: playQueue });
            setStatusMsg({ type: 'success', text: isTranslation ? 'Translation lyrics updated' : 'Lyrics updated' });
        } catch (error) {
            console.error('Failed to save local lyrics', error);
            setStatusMsg({ type: 'error', text: 'Failed to save lyrics' });
        }
    }, [captureLyricEdit, currentSong, loadLocalSongs, localSongs, onPlayLocalSong, playQueue, resolveLatestLocalSongRecord, setStatusMsg]);

    const handleChangeLyricsSource = useCallback(async (source: 'local' | 'embedded' | 'online') => {
        const isCurrentLyricEdit = captureLyricEdit();
        if (!isLocalPlaybackSong(currentSong)) return;

        const localData = await resolveLatestLocalSongRecord(currentSong);
        if (!localData) return;

        const updatedLocalSong = { ...localData, lyricsSource: source };
        try {
            const { saveLocalSong } = await import('../services/db');
            if (!isCurrentLyricEdit()) return;
            await saveLocalSong(updatedLocalSong);

            const resolvedLyrics = await resolveLocalSongLyrics(
                updatedLocalSong,
                useLyricSettingsStore.getState().localLyricsPriority,
            );

            if (!isCurrentLyricEdit()) return;
            setLyrics(resolvedLyrics.lyrics);
            setActiveLocalLyricsSource(resolvedLyrics.source);
            setCurrentLineIndex(-1);
            if (!isCurrentLyricEdit()) return;
            setCurrentSong(prev => {
                if (!prev || !isSamePlaybackSong(prev, currentSong)) return prev;
                // 显式来源下 isPureMusic 只在选 online 时取在线判定（与 buildUnifiedLocalSong 一致），
                // 否则之后一次无关的 onRefreshLocalSongs 会把它当成纯音乐标记的切换。
                return { ...prev, isPureMusic: source === 'online' ? Boolean(updatedLocalSong.matchedIsPureMusic) : false };
            });
            await loadLocalSongs();
            setStatusMsg({ type: 'success', text: t('status.lyricsSourceSwitched')});
        } catch (error) {
            console.error('Failed to save lyrics source', error);
            setStatusMsg({ type: 'error', text: 'Failed to save lyrics source' });
        }
    }, [captureLyricEdit, currentSong, loadLocalSongs, resolveLatestLocalSongRecord, setCurrentLineIndex, setCurrentSong, setLyrics, setStatusMsg]);

    const handleManualMatchOnline = useCallback(() => {
        setIsPanelOpen(false);
        if (currentSong && (currentSong as SongResult & { isNavidrome?: boolean; }).isNavidrome) {
            setShowNaviLyricMatchModal(true);
            return;
        }
        if (isLocalPlaybackSong(currentSong)) {
            setShowLyricMatchModal(true);
        }
    }, [currentSong, setIsPanelOpen]);

    const handleMatchOnlineLyrics = useCallback(() => {
        if (!currentSong || isStagePlaybackSong(currentSong) || isLocalPlaybackSong(currentSong) || isNavidromePlaybackSong(currentSong)) {
            return;
        }

        setIsPanelOpen(false);
        setShowOnlineLyricMatchModal(true);
    }, [currentSong, setIsPanelOpen]);

    const handleLyricMatchComplete = useCallback(async () => {
        const isCurrentLyricEdit = captureLyricEdit();
        setShowLyricMatchModal(false);
        if (!isLocalPlaybackSong(currentSong)) return;

        await loadLocalSongs();
        const updatedList = await getLocalSongs();
        const found = updatedList.find(song => song.id === currentSong.localRef.songId);
        if (found) {
            if (!isCurrentLyricEdit()) return;
            await onPlayLocalSong(found, localSongs, { unifiedQueue: playQueue });
            setStatusMsg({ type: 'success', text: t('status.matchSuccessful') || 'Match successful' });
        }
    }, [captureLyricEdit, currentSong, loadLocalSongs, localSongs, onPlayLocalSong, playQueue, setStatusMsg]);

    // 播放页的匹配窗口里切换了纯音乐标记：关窗、刷新记录与当前歌词（onRefreshLocalSongs 就地换），不重新播放。
    const handleLyricMatchPureMusicMarkChanged = useCallback(async (marked: boolean) => {
        setShowLyricMatchModal(false);
        await onRefreshLocalSongs();
        setStatusMsg({ type: 'success', text: t(marked ? 'status.markedPureMusic' : 'status.unmarkedPureMusic') });
    }, [onRefreshLocalSongs, setStatusMsg]);

    // 命令面板：切换当前本地歌曲的纯音乐标记。
    const handleToggleCurrentSongPureMusicMark = useCallback(async (): Promise<boolean> => {
        if (!isLocalPlaybackSong(currentSong)) return false;
        const localData = await resolveLatestLocalSongRecord(currentSong);
        if (!localData) return false;
        const marked = !localData.markedPureMusic;
        try {
            await setLocalSongPureMusicMark(localData.id, marked);
            await onRefreshLocalSongs();
            setStatusMsg({ type: 'success', text: t(marked ? 'status.markedPureMusic' : 'status.unmarkedPureMusic') });
            return true;
        } catch (error) {
            console.error('Failed to toggle the instrumental mark', error);
            setStatusMsg({ type: 'error', text: t('localMusic.pureMusicMarkFailed') });
            return false;
        }
    }, [currentSong, onRefreshLocalSongs, resolveLatestLocalSongRecord, setStatusMsg]);

    const handleNaviLyricMatchComplete = useCallback(async () => {
        setShowNaviLyricMatchModal(false);
        if (currentSong && (currentSong as SongResult & { isNavidrome?: boolean; }).isNavidrome) {
            const navidromeQueue = playQueue
                .map(song => (song as SongResult & { navidromeData?: NavidromeSong; }).navidromeData)
                .filter((song): song is NavidromeSong => Boolean(song?.isNavidrome));
            await onPlayNavidromeSong(
                (currentSong as SongResult & { navidromeData: NavidromeSong; }).navidromeData,
                navidromeQueue,
                { unifiedQueue: playQueue },
            );
            setStatusMsg({ type: 'success', text: t('status.matchSuccessful') || 'Match successful' });
        }
    }, [currentSong, onPlayNavidromeSong, playQueue, setStatusMsg]);

    const handleImportOnlineLyrics = useCallback(async (content: string, fileName: string) => {
        const isCurrentLyricEdit = captureLyricEdit();
        if (!currentSong || isStagePlaybackSong(currentSong) || isLocalPlaybackSong(currentSong) || isNavidromePlaybackSong(currentSong)) {
            return;
        }

        try {
            const importedLyrics = fileName.toLowerCase().endsWith('.txt')
                ? await LyricParserFactory.parse({ type: 'embedded', textContent: content })
                : await LyricParserFactory.parse({
                    type: 'local',
                    lrcContent: content,
                    formatHint: resolveExplicitFileTimedLyricFormat(fileName),
                });
            const previousState = await loadOnlineLyricsState(currentSong);
            const nextState: OnlineLyricsState = {
                lyricsSource: 'imported',
                importedLyrics,
                importedLyricsName: fileName,
                hasOnlineOverride: previousState?.hasOnlineOverride ?? false,
                onlineOverrideLyrics: previousState?.onlineOverrideLyrics ?? null,
                matchedSongId: previousState?.matchedSongId,
                matchedIsPureMusic: previousState?.matchedIsPureMusic,
                matchedLyricsSource: previousState?.matchedLyricsSource,
                matchedLyricsProviderPlatform: previousState?.matchedLyricsProviderPlatform,
            };
            if (!isCurrentLyricEdit()) return;
            await saveOnlineLyricsState(currentSong, nextState);
            if (!isCurrentLyricEdit()) return;
            await commitUserLyricChoice(currentSong, importedLyrics);

            const updatedSong = { ...currentSong, onlineLyricsState: nextState };
            if (!isCurrentLyricEdit()) return;
            setCurrentSong(prev => isSamePlaybackSong(prev, currentSong) ? updatedSong : prev);
            if (!isCurrentLyricEdit()) return;
            setLyrics(importedLyrics);
            setCurrentLineIndex(-1);
            await persistLastPlaybackCache(updatedSong, playQueue);
            setStatusMsg({ type: 'success', text: 'Lyrics updated' });
        } catch (error) {
            console.error('Failed to import online lyrics', error);
            setStatusMsg({ type: 'error', text: 'Failed to save lyrics' });
        }
    }, [captureLyricEdit, currentSong, persistLastPlaybackCache, playQueue, setCurrentLineIndex, setCurrentSong, setLyrics, setStatusMsg]);

    const handleChangeOnlineLyricsSource = useCallback(async (source: 'online' | 'imported') => {
        const isCurrentLyricEdit = captureLyricEdit();
        if (!currentSong || isStagePlaybackSong(currentSong) || isLocalPlaybackSong(currentSong) || isNavidromePlaybackSong(currentSong)) {
            return;
        }

        const previousState = await loadOnlineLyricsState(currentSong);
        const nextState: OnlineLyricsState = {
            lyricsSource: source,
            importedLyrics: previousState?.importedLyrics ?? null,
            importedLyricsName: previousState?.importedLyricsName ?? null,
            hasOnlineOverride: previousState?.hasOnlineOverride ?? false,
            onlineOverrideLyrics: previousState?.onlineOverrideLyrics ?? null,
            matchedSongId: previousState?.matchedSongId,
            matchedIsPureMusic: previousState?.matchedIsPureMusic,
            matchedLyricsSource: previousState?.matchedLyricsSource,
            matchedLyricsProviderPlatform: previousState?.matchedLyricsProviderPlatform,
        };

        if (source === 'imported' && !nextState.importedLyrics) {
            return;
        }

        try {
            if (!isCurrentLyricEdit()) return;
            await saveOnlineLyricsState(currentSong, nextState);

            const baseLyrics = await loadBaseOnlineLyrics(currentSong, lyrics);
            const nextLyrics = resolveOnlineLyrics(nextState, baseLyrics);
            if (!isCurrentLyricEdit()) return;
            if(nextLyrics)await commitUserLyricChoice(currentSong,nextLyrics);
            const updatedSong = { ...currentSong, onlineLyricsState: nextState };
            if (!isCurrentLyricEdit()) return;
            setCurrentSong(prev => isSamePlaybackSong(prev, currentSong) ? updatedSong : prev);
            if (!isCurrentLyricEdit()) return;
            setLyrics(nextLyrics);
            setCurrentLineIndex(-1);
            await persistLastPlaybackCache(updatedSong, playQueue);
            setStatusMsg({ type: 'success', text: t('status.lyricsSourceSwitched') || '' });
        } catch (error) {
            console.error('Failed to switch online lyrics source', error);
            setStatusMsg({ type: 'error', text: 'Failed to save lyrics source' });
        }
    }, [captureLyricEdit, currentSong, loadBaseOnlineLyrics, lyrics, persistLastPlaybackCache, playQueue, setCurrentLineIndex, setCurrentSong, setLyrics, setStatusMsg]);

    const handleOnlineLyricMatchComplete = useCallback(async () => {
        const isCurrentLyricEdit = captureLyricEdit();
        setShowOnlineLyricMatchModal(false);
        if (!currentSong || isStagePlaybackSong(currentSong) || isLocalPlaybackSong(currentSong) || isNavidromePlaybackSong(currentSong)) {
            return;
        }

        const resolved = await resolveOnlineSongLyricsState(currentSong, lyrics);
        const updatedSong = {
            ...currentSong,
            onlineLyricsState: resolved.state ?? undefined,
            isPureMusic: resolved.state?.lyricsSource === 'online' && typeof resolved.state.matchedIsPureMusic === 'boolean'
                ? resolved.state.matchedIsPureMusic
                : currentSong.isPureMusic,
        };
        if (!isCurrentLyricEdit()) return;
        setCurrentSong(prev => isSamePlaybackSong(prev, currentSong) ? updatedSong : prev);
        if (!isCurrentLyricEdit()) return;
        setLyrics(resolved.lyrics);
        setCurrentLineIndex(-1);
        await persistLastPlaybackCache(updatedSong, playQueue);
        setStatusMsg({ type: 'success', text: t('status.matchSuccessful') || 'Match successful' });
    }, [captureLyricEdit, currentSong, lyrics, persistLastPlaybackCache, playQueue, resolveOnlineSongLyricsState, setCurrentLineIndex, setCurrentSong, setLyrics, setStatusMsg]);

    const handleClearOnlineLyricsState = useCallback(async () => {
        const isCurrentLyricEdit = captureLyricEdit();
        if (!currentSong || isStagePlaybackSong(currentSong) || isLocalPlaybackSong(currentSong) || isNavidromePlaybackSong(currentSong)) {
            return;
        }

        try {
            const key = getOnlineLyricsStateCacheKey(currentSong);
            if (!isCurrentLyricEdit()) return;
            await removeFromCache(key);

            const resolved = await resolveOnlineSongLyricsState(currentSong, null);
            const updatedSong = {
                ...currentSong,
                onlineLyricsState: undefined,
            };
            if (!isCurrentLyricEdit()) return;
            setCurrentSong(prev => isSamePlaybackSong(prev, currentSong) ? updatedSong : prev);
            if (!isCurrentLyricEdit()) return;
            setLyrics(resolved.lyrics);
            setCurrentLineIndex(-1);
            await persistLastPlaybackCache(updatedSong, playQueue);
            setStatusMsg({ type: 'success', text: t('status.clearedManualLyrics') || '' });
        } catch (error) {
            console.error('Failed to clear online lyrics state', error);
            setStatusMsg({ type: 'error', text: t('status.clearFailed') || '' });
        }
    }, [captureLyricEdit, currentSong, persistLastPlaybackCache, playQueue, resolveOnlineSongLyricsState, setCurrentLineIndex, setCurrentSong, setLyrics, setStatusMsg]);

    const handleHomeMatchSong = useCallback(async (song: LocalSong) => {
        const isCurrentLyricEdit = captureLyricEdit();
        await loadLocalSongs();

        if (isLocalPlaybackSong(currentSong)) {
            const currentLocalData = resolveLocalSongRecord(currentSong);
            if (currentLocalData && currentLocalData.id === song.id) {
                const updatedSongs = await getLocalSongs();
                const updatedSong = updatedSongs.find(item => item.id === song.id);

                if (updatedSong) {
                    const resolvedUi = await resolveLocalMetadataUI(updatedSong, null);
                    if (!isCurrentLyricEdit()) return;
                    setCurrentSong(resolvedUi.unifiedSong);

                    if (updatedSong.useOnlineCover && updatedSong.onlineMetadata?.coverUrl) {
                        try {
                            const resolvedCoverUrl = await loadCachedOrFetchCover(`cover_local_${updatedSong.id}`, updatedSong.onlineMetadata.coverUrl);
                            if (!isCurrentLyricEdit()) {
                                if (isBlobObjectUrl(resolvedCoverUrl)) URL.revokeObjectURL(resolvedCoverUrl);
                                return;
                            }
                            setManagedCachedCoverUrl(resolvedCoverUrl || updatedSong.onlineMetadata.coverUrl);
                        } catch (error) {
                            if (!isCurrentLyricEdit()) return;
                            console.warn('Failed to cache updated cover:', error);
                            setManagedCachedCoverUrl(updatedSong.onlineMetadata.coverUrl);
                        }
                    } else {
                        setManagedCachedCoverUrl(resolvedUi.coverUrl);
                    }

                    if (!isCurrentLyricEdit()) return;
                    setLyrics(resolvedUi.lyrics);
                    setActiveLocalLyricsSource(resolvedUi.lyricsSource);
                }
            }
        }
    }, [captureLyricEdit, currentSong, loadLocalSongs, resolveLocalMetadataUI, resolveLocalSongRecord, setCurrentSong, setLyrics, setManagedCachedCoverUrl]);

    const handleAutoMatchBestLyricForCurrentSong = useCallback(async (): Promise<boolean> => {
        const isCurrentLyricEdit = captureLyricEdit();
        if (!currentSong) {
            setStatusMsg({ type: 'info', text: t('status.noSongPlaying') || '' });
            return false;
        }

        if (isStagePlaybackSong(currentSong)) {
            setStatusMsg({ type: 'info', text: t('status.stageActionUnavailable') || '' });
            return false;
        }

  const settingsLyricSettings = useLyricSettingsStore.getState();
        setStatusMsg({ type: 'info', text: t('status.matchingBestLyrics') || '' });

        try {
            if (isLocalPlaybackSong(currentSong)) {
                // 读库里的最新记录：下面整条写回，不能带着 localSongs 里过期的字段（例如刚打的纯音乐标记）。
                const localData = await resolveLatestLocalSongRecord(currentSong);
                if (!localData) return false;
                const catalog = await getLocalLibraryCatalogSnapshot();
                const resolvedMetadata = resolveLocalSongMetadata(localData.id, catalog);
                const matchContext = buildLocalSongLyricMatchContext(localData, {
                    artistNames: resolvedMetadata.artists.map(artist => artist.name),
                    albumName: resolvedMetadata.album?.name,
                });
                const bestMatch = await autoMatchBestLyric(matchContext.title, matchContext.artist, matchContext.durationMs, {
                    album: matchContext.album,
                    preferredSource: settingsLyricSettings.preferredAlternativeLyricSource,
                    metadataCandidate: matchContext.metadataCandidate,
                    retryWithoutAlbum: true,
                    songHasLyrics: Boolean((localData.hasLocalLyrics && localData.localLyricsContent)
                        || (localData.hasEmbeddedLyrics && localData.embeddedLyricsContent)),
                });

                if (!bestMatch) {
                    setStatusMsg({ type: 'info', text: t('status.bestLyricsNotFound') || '' });
                    return false;
                }
                if ('isPureMusic' in bestMatch) {
                    setStatusMsg({ type: 'info', text: t('status.bestLyricsPureMusic') || '' });
                    return false;
                }

                const updatedLocalSong: LocalSong = {
                    ...localData,
                    matchedLyrics: bestMatch.lyrics,
                    matchedLyricsSongId: bestMatch.id,
                    matchedLyricsSource: bestMatch.source,
                    matchedLyricsProviderPlatform: bestMatch.matchedLyricsProviderPlatform,
                    matchedIsPureMusic: false,
                    // 用户主动要了最佳歌词，纯音乐标记随之取消。
                    markedPureMusic: undefined,
                    lyricsSource: 'online',
                };
                if (!isCurrentLyricEdit()) return false;
                await applyMatchedMetadata(localData.id, {}, {
                    lyricsOnly: true,
                    songPatch: updatedLocalSong,
                });
                // 快照的 isPureMusic 跟记录走（标记被清掉了），localSongs 也刷新，匹配窗口才不会还显示已标记。
                const updatedSong = { ...currentSong, isPureMusic: false };
                if (!isCurrentLyricEdit()) return false;
                setCurrentSong(prev => isSamePlaybackSong(prev, currentSong) ? updatedSong : prev);
                if (!isCurrentLyricEdit()) return false;
                setLyrics(bestMatch.lyrics);
                setActiveLocalLyricsSource('online');
                setCurrentLineIndex(-1);
                await loadLocalSongs();
                await persistLastPlaybackCache(updatedSong, playQueue);
                setStatusMsg({ type: 'success', text: t('status.bestLyricsMatched') || '' });
                return true;
            }

            if (isNavidromePlaybackSong(currentSong)) {
                const navidromeSong = resolveNavidromePlaybackCarrier(currentSong);
                if (!navidromeSong) {                        setStatusMsg({ type: 'error', text: t('status.bestLyricsMatchFailed') || '' });
                    return false;
                }

                const navidromeMetadata = getProviderSongMetadata(navidromeSong);
                const artistName = navidromeMetadata.artists.map(artist => artist.name).filter(Boolean).join(', ');
                const albumName = navidromeMetadata.album?.name || '';
                const bestMatch = await autoMatchBestLyric(navidromeSong.name, artistName, navidromeMetadata.durationMs, {
                    album: albumName,
                    preferredSource: settingsLyricSettings.preferredAlternativeLyricSource,
                    retryWithoutAlbum: true,
                    songHasLyrics: await hasRenderableLyrics(await resolvePreferredNavidromeLyrics(navidromeSong)),
                });

                if (!bestMatch) {
                    setStatusMsg({ type: 'info', text: t('status.bestLyricsNotFound') || '' });
                    return false;
                }
                if ('isPureMusic' in bestMatch) {
                    setStatusMsg({ type: 'info', text: t('status.bestLyricsPureMusic') || '' });
                    return false;
                }

                const matchData: NavidromeMatchData = {
                    matchedLyrics: bestMatch.lyrics,
                    matchedLyricsSource: bestMatch.source,
                    matchedLyricsProviderPlatform: bestMatch.matchedLyricsProviderPlatform,
                    lyricsSource: 'online',
                    useOnlineLyrics: true,
                    matchedSongId: !bestMatch.coverTimingOnly && (bestMatch.source === 'netease' || (bestMatch.source === 'amll' && bestMatch.matchedLyricsProviderPlatform === 'ncm'))
                        ? bestMatch.id as number
                        : undefined,
                    matchedIsPureMusic: false,
                };
                if (!isCurrentLyricEdit()) return false;
                await saveToCache(`navidrome_match_${navidromeSong.navidromeData.id}`, matchData);

                const updatedSong = {
                    ...currentSong,
                    matchedLyrics: bestMatch.lyrics,
                    matchedLyricsSource: bestMatch.source,
                    matchedLyricsProviderPlatform: bestMatch.matchedLyricsProviderPlatform,
                    matchedIsPureMusic: false,
                    lyricsSource: 'online' as const,
                    useOnlineLyrics: true,
                };
                if (!isCurrentLyricEdit()) return false;
                setCurrentSong(prev => isSamePlaybackSong(prev, currentSong) ? updatedSong : prev);
                if (!isCurrentLyricEdit()) return false;
                setLyrics(bestMatch.lyrics);
                setCurrentLineIndex(-1);
                await persistLastPlaybackCache(updatedSong, playQueue);
                setStatusMsg({ type: 'success', text: t('status.bestLyricsMatched') || '' });
                return true;
            }

            const currentSongMetadata = getProviderSongMetadata(currentSong);
            const artistName = currentSongMetadata.artists.map(artist => artist.name).filter(Boolean).join(', ');
            const albumName = currentSongMetadata.album?.name || '';
            const sourceRef = getPlaybackSourceRef(currentSong);
            const ownLyricsResult = await omni.getLyrics(currentSong);
            const bestMatch = await autoMatchBestLyric(currentSong.name, artistName, currentSongMetadata.durationMs, {
                album: albumName,
                preferredSource: settingsLyricSettings.preferredAlternativeLyricSource,
                songHasLyrics: hasOwnLyricAnswer(ownLyricsResult.lyrics, ownLyricsResult.isPureMusic),
                providerCandidate: sourceRef.kind === 'online'
                    && (sourceRef.providerId === 'netease' || sourceRef.providerId === 'kugou')
                    ? { providerId: sourceRef.providerId as 'netease' | 'kugou', song: currentSong, lyricsResult: ownLyricsResult }
                    : undefined,
            });

            if (!bestMatch) {
                setStatusMsg({ type: 'info', text: t('status.bestLyricsNotFound') || '' });
                return false;
            }
            if ('isPureMusic' in bestMatch) {                    setStatusMsg({ type: 'info', text: t('status.bestLyricsPureMusic') });
                return false;
            }

            const previousState = await loadOnlineLyricsState(currentSong);
            const usesOwnProviderLyrics = sourceRef.kind === 'online' && bestMatch.source === sourceRef.providerId;
            const nextState: OnlineLyricsState = {
                lyricsSource: 'online',
                importedLyrics: previousState?.importedLyrics ?? null,
                importedLyricsName: previousState?.importedLyricsName ?? null,
                hasOnlineOverride: !usesOwnProviderLyrics,
                onlineOverrideLyrics: usesOwnProviderLyrics ? null : bestMatch.lyrics,
                matchedSongId: bestMatch.id,
                matchedIsPureMusic: false,
                matchedLyricsSource: bestMatch.source,
                matchedLyricsProviderPlatform: bestMatch.matchedLyricsProviderPlatform,
            };
            if (!isCurrentLyricEdit()) return false;
            await saveOnlineLyricsState(currentSong, nextState);
            if (!isCurrentLyricEdit()) return false;
            await commitUserLyricChoice(currentSong,bestMatch.lyrics);

            const updatedSong = { ...currentSong, onlineLyricsState: nextState, isPureMusic: false };
            if (!isCurrentLyricEdit()) return false;
            setCurrentSong(prev => isSamePlaybackSong(prev, currentSong) ? updatedSong : prev);
            if (!isCurrentLyricEdit()) return false;
            setLyrics(bestMatch.lyrics);
            setCurrentLineIndex(-1);
            await persistLastPlaybackCache(updatedSong, playQueue);
            setStatusMsg({ type: 'success', text: t('status.bestLyricsMatched') || '' });
            return true;
        } catch (error) {
            console.error('[CommandPalette] Failed to auto-match best lyric:', error);
            setStatusMsg({ type: 'error', text: t('status.bestLyricsMatchFailed') || '' });
            return false;
        }
    }, [captureLyricEdit,
        currentSong,
        loadLocalSongs,
        persistLastPlaybackCache,
        playQueue,
        resolveLatestLocalSongRecord,
        resolveLocalSongRecord,
        setCurrentLineIndex,
        setCurrentSong,
        setLyrics,
        setStatusMsg,
        t,
    ]);

    const handleLike = useCallback(async () => {
        if (!currentSong) return;

        if (isStagePlaybackSong(currentSong)) {
            setStatusMsg({ type: 'info', text: t('status.stageLikeUnavailable') || '' });
            return;
        }

        const currentLiked = resolveSongLiked(currentSong, {
            isLocalSongLiked,
            starredNavidromeSongIds,
            likedSongIds,
        });
        const nextLiked = !currentLiked;
        const favKey = getFavoriteTrackKey(currentSong);

        const localSong = resolveLocalSongRecord(currentSong);
        if (isLocalPlaybackSong(currentSong) && localSong) {
            const token = beginOptimisticFavorite(favKey, nextLiked);
            setStatusMsg({ type: 'success', feedback: 'favorite', text: nextLiked ? t('status.liked') : (t('status.unliked') || '') });
            await runSerializedFavoriteMutation(favKey, async () => {
                try {
                    await setLocalSongFavorite(localSong, nextLiked);
                    await loadLocalPlaylists();
                    finishOptimisticFavorite(favKey, token);
                } catch (error) {
                    console.error('Failed to update local favorite playlist', error);
                    const isLatest = isLatestOptimisticFavorite(favKey, token);
                    finishOptimisticFavorite(favKey, token);
                    if (isLatest) {
                        setStatusMsg({ type: 'error', text: t('status.likeFailed') });
                    }
                }
            });
            return;
        }

        if (isNavidromePlaybackSong(currentSong)) {
            const navidromeSong = resolveNavidromePlaybackCarrier(currentSong);
            if (!navidromeSong) return;

            const config = getNavidromeConfig();
            if (!config) {
                setStatusMsg({ type: 'error', text: t('navidrome.notConfigured') || '' });
                return;
            }

            const songId = navidromeSong.navidromeData.id;
            const token = beginOptimisticFavorite(favKey, nextLiked);
            setStatusMsg({
                type: 'success', feedback: 'favorite',
                text: nextLiked ? t('status.liked') : (t('status.unliked') || ''),
            });

            await runSerializedFavoriteMutation(favKey, async () => {
                try {
                    const success = nextLiked
                        ? await navidromeApi.star(config, songId)
                        : await navidromeApi.unstar(config, songId);

                    if (success) {
                        setStarredNavidromeSongIds(prev => {
                            const next = new Set(prev);
                            if (nextLiked) next.add(songId);
                            else next.delete(songId);
                            return next;
                        });
                        finishOptimisticFavorite(favKey, token);
                    } else {
                        const isLatest = isLatestOptimisticFavorite(favKey, token);
                        finishOptimisticFavorite(favKey, token);
                        if (isLatest) {
                            setStatusMsg({ type: 'error', text: t('status.likeFailed') || '' });
                        }
                    }
                } catch (error) {
                    console.error('[Navidrome Favorite] Failed to toggle favorite:', error);
                    const isLatest = isLatestOptimisticFavorite(favKey, token);
                    finishOptimisticFavorite(favKey, token);
                    if (isLatest) {
                        setStatusMsg({ type: 'error', text: t('status.likeFailed') || '' });
                    }
                }
            });
            return;
        }

        const sourceRef = getPlaybackSourceRef(currentSong);
        if (sourceRef.kind !== 'online') {
            setStatusMsg({ type: 'error', text: t('status.likeFailed') });
            return;
        }
        if (!omni.canLikeSong(currentSong)) {
            setStatusMsg({
                type: 'info',
                text: t('status.providerLikeUnavailable')
                    .replace('{{provider}}', omni.getProviderLabel(sourceRef.providerId)),
            });
            return;
        }

        const token = beginOptimisticFavorite(favKey, nextLiked);
        setStatusMsg({ type: 'success', feedback: 'favorite', text: nextLiked ? t('status.liked') : t('status.unliked') || 'Removed from Liked' });

        await runSerializedFavoriteMutation(favKey, async () => {
            try {
                await omni.likeSong(currentSong, nextLiked);
                if (sourceRef.providerId === 'netease') {
                    setLikedSongIds(prev => {
                        const next = new Set(prev);
                        for (const id of next) {
                            if (String(id) === String(sourceRef.mediaId)) next.delete(id);
                        }
                        if (nextLiked) next.add(sourceRef.mediaId);
                        return next;
                    });
                }
                finishOptimisticFavorite(favKey, token);
            } catch (error) {
                console.error('Like failed', error);
                const isLatest = isLatestOptimisticFavorite(favKey, token);
                finishOptimisticFavorite(favKey, token);
                if (isLatest) {
                    // 只显示「收藏失败」时用户和排查都看不出原因（provider 被上游业务码拒收就是一例），
                    // 把 provider 给的说明接在后面 —— 它不含凭据，只有失败原因。
                    const detail = error instanceof Error && error.message ? error.message : '';
                    setStatusMsg({
                        type: 'error',
                        text: detail ? `${t('status.likeFailed')} (${detail})` : t('status.likeFailed'),
                    });
                }
            }
        });
    }, [
        currentSong,
        isLocalSongLiked,
        likedSongIds,
        starredNavidromeSongIds,
        loadLocalPlaylists,
        setLikedSongIds,
        setStarredNavidromeSongIds,
        setStatusMsg,
        t,
    ]);

    // Wrapped so the callbacks this hook hands back keep one identity for the app's lifetime. They
    // are all invoked from events or effects, and their churn was what kept every build*Model memo
    // in App.tsx from ever holding - see useStableCallbacks.ts.
    return useStableActionSurface({
        localSongs,
        localPlaylists,
        showLyricMatchModal,
        setShowLyricMatchModal,
        showNaviLyricMatchModal,
        setShowNaviLyricMatchModal,
        showOnlineLyricMatchModal,
        setShowOnlineLyricMatchModal,
        loadLocalSongs,
        loadLocalPlaylists,
        onRefreshLocalSongs,
        getFavoriteLocalPlaylist,
        isLocalSongLiked,
        saveCurrentQueueAsLocalPlaylist,
        addCurrentSongToLocalPlaylist,
        createCurrentLocalPlaylist,
        addCurrentSongToOnlinePlaylist,
        addCurrentSongToNavidromePlaylist,
        createCurrentNavidromePlaylist,
        resolveLocalMetadataUI,
        loadCurrentSongLyricPreview,
        handleLocalQueueAdd,
        onPlayLocalSong,
        onPlayNavidromeSong,
        onMatchNavidromeSong,
        handleUpdateLocalLyrics,
        handleChangeLyricsSource,
        handleManualMatchOnline,
        handleImportOnlineLyrics,
        handleChangeOnlineLyricsSource,
        handleMatchOnlineLyrics,
        handleLyricMatchComplete,
        handleLyricMatchPureMusicMarkChanged,
        handleToggleCurrentSongPureMusicMark,
        handleNaviLyricMatchComplete,
        handleOnlineLyricMatchComplete,
        handleClearOnlineLyricsState,
        handleHomeMatchSong,
        handleAutoMatchBestLyricForCurrentSong,
        handleLike,
    });
}
