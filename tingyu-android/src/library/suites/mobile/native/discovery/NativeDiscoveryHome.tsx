import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { NativeHomeProps } from '../NativeHomeOverview';
import { useNativePage } from '../../../../../hooks/useNativePage';
import { useDiscoveryFeed } from '../../../../../hooks/useDiscoveryFeed';
import { useHomeRecommendationPool } from '../../../../../hooks/useHomeRecommendationPool';
import { HOME_RECOMMENDATION_PREVIEW_SIZE } from '../../../../../services/discovery/homeRecommendationPool';
import { createHomeRecommendationSelection } from '../../../../../services/discovery/homeRecommendationSelection';
import {
    useDiscoverySettingsStore,
    useDiscoverySettingsHydrated,
    resolveEffectiveDiscoverySource,
} from '../../../../../stores/useDiscoverySettingsStore';
import { useDiscoveryPreferences } from '../../../../../services/discovery/preferences';
import {
    rankDiscovery,
    diagnoseTimeRadar,
    setLatestTimeRadarDiagnostics,
    type RadarKind,
    type TimeRadarContext,
} from '../../../../../services/discovery/ranking';
import { useLibraryInsightsData } from '../../../../core/bindings/useLibraryInsightsData';
import { getNativeIdentityFailCount } from '../../../../../hooks/useDiscoveryListening';
import { discoveryDay, discoveryOwner, isDiscoveryProviderExcluded, loadHomeRecommendationCandidates } from '../../../../../services/discovery/service';
import {
    ensurePlayableDiscoveryLead,
    isSongFromKnownUnauthenticatedProvider,
    isSongKnownStaticallyUnplayable,
} from '../../../../../services/discovery/accountFilter';
import { useDiscoveryRoaming, endDiscoveryRoaming, ensureDiscoveryRoamingNext, isRoamingSessionForScope, type RoamingFetchMore } from '../../../../../services/discovery/roaming';
import { useMobileLibraryStore } from '../../../../../stores/useMobileLibraryStore';
import { buildLocalQueue, LIST_ROW_COVER_SIZE } from '../../../../../services/playbackAdapters';
import { getPlaybackSongKey, getPlaybackSourceRef } from '../../../../../utils/appPlaybackGuards';
import { getSongArtistLabel, getSongCoverUrl } from '../../../../../services/onlineMusic/songMetadata';
import { absolutePageImage } from '../../../../../services/nativePages';
import { omni } from '../../../../../services/onlineMusic/omni';
import { supportsDiscoveryFeature } from '../../../../../services/discovery/platformCapabilities';
import { visibleDiscoverySection } from '../../../../../services/discovery/visibility';
import {
    formatDiscoveryCollectionSubtitle,
    getDiscoveryCollectionsMoreTitle,
    getDiscoveryCollectionsSectionTitle,
} from '../../../../../services/discovery/collectionPresentation';
import { catalogBadgePageFields } from '../../../../../utils/catalogAudioLabels';
import type { NativePageModel, PageActions, PageSection } from '../../../../../types/nativePages';
import type { SongResult } from '../../../../../types';
import OperationPanel from '../../../../../components/shared/OperationPanel';
import { songDetailOptions } from '../../../../../components/app/search/searchCollectionAdapters';
import { songActionBlocks, songPanelHeader } from '../../../../../components/shared/songOperationMenu';
import { useSettingsModalStore } from '../../../../../stores/useSettingsModalStore';
import { useLibraryHomeLocal } from '../../../../core/bindings/useLibraryHomeLocal';
import { LOCAL_MUSIC_UPDATED_EVENT } from '../../../../../services/localMusicService';
import {
    LOCAL_PLAY_HISTORY_UPDATED_EVENT,
    localDailySeed,
    pickDailyLocalSongs,
    pickLeastRecentlyPlayed,
    resolveLocalPlayHistory,
    type ResolvedLocalPlay,
} from '../../../../../services/localPlayHistory';
import { resolveDefaultChartPlatform } from '../../../../../services/onlineMusic/charts';
import { useChartsSheetController } from './useChartsSheetController';
import { buildChartsSheetPanel } from './chartsSheetPanel';
import DiscoveryHistoryPanel from './DiscoveryHistoryPanel';
import { useOwnedPlaylistSettings } from '../../../../../services/ownedPlaylistService';
import { songSourceId, songSourceLabel } from '../../../../../services/onlineMusic/songSourcePresentation';
import { useDiscoveryActions } from './useDiscoveryActions';
import { useUnifiedLibrary } from '../../../../core/bindings/useUnifiedLibrary';
import { useOnlineProviderAccountStore } from '../../../../../stores/useOnlineProviderAccountStore';
import { accountActionEpoch } from '../../../../../services/onlineMusic/accountActionScope';
import { providerSearchScopeKey } from '../../../../../services/onlineMusic/providerResourceScope';
import { chromeNative } from '../../../../../services/nativeChrome';
import { isAndroidNativeRuntime } from '../../../../../utils/platform';

// Niche is declared by the engine, but its card only appears when the source supplies trustworthy
// popularity; no such field exists in the current provider contract, so this UI does not show it.
const radarNames: Record<RadarKind, string> = { heart: '心动雷达', style: '风格雷达', time: '时光雷达', explore: '探索雷达', local: '本地雷达', niche: '小众雷达' };
export default function NativeDiscoveryHome({ root, props, sources, onReady, onSources }: NativeHomeProps) {
    const { t } = useTranslation();
    const storeSettings = useDiscoverySettingsStore(), preferences = useDiscoveryPreferences();
    const settingsHydrated = useDiscoverySettingsHydrated();
    const [committedSettings, setCommittedSettings] = useState(storeSettings);
    const wasInteractiveRef = useRef(props.isInteractive);
    const deferSettingsUntilRef = useRef(0);
    useEffect(() => {
        const wasInteractive = wasInteractiveRef.current;
        wasInteractiveRef.current = props.isInteractive;
        if (!props.isInteractive) {
            deferSettingsUntilRef.current = 0;
            return;
        }
        if (storeSettings === committedSettings) {
            deferSettingsUntilRef.current = 0;
            return;
        }
        if (!wasInteractive) {
            deferSettingsUntilRef.current = performance.now() + 300;
        }
        const remaining = deferSettingsUntilRef.current - performance.now();
        if (remaining > 0) {
            const timer = window.setTimeout(() => {
                deferSettingsUntilRef.current = 0;
                setCommittedSettings(useDiscoverySettingsStore.getState());
            }, Math.ceil(remaining));
            return () => window.clearTimeout(timer);
        }
        deferSettingsUntilRef.current = 0;
        setCommittedSettings(storeSettings);
    }, [props.isInteractive, storeSettings, committedSettings]);
    const settings = committedSettings;
    const effectiveSource = resolveEffectiveDiscoverySource(settings);
    const effectiveSettings = useMemo(
        () => effectiveSource === settings.source ? settings : { ...settings, source: effectiveSource },
        [settings, effectiveSource],
    );
    useEffect(() => {
        // committedSettings is a delayed presentation snapshot, never a write-back authority.
        // Normalizing it into the live store makes source changes oscillate between snapshots.
        const current = useDiscoverySettingsStore.getState();
        const currentSource = resolveEffectiveDiscoverySource(current);
        if (settingsHydrated && currentSource !== current.source) {
            current.patch({ source: currentSource });
        }
    }, [settingsHydrated, storeSettings]);
    const feed = useDiscoveryFeed(props.isInteractive, settings), controls = useDiscoveryActions(props);
    const unifiedPlaylists = useUnifiedLibrary(props.isInteractive && effectiveSource !== 'local', effectiveSource === 'local' ? 'all' : effectiveSource, 'playlists');
    const onlineAccounts = useOnlineProviderAccountStore(state => state.accounts);
    const discoveryCoverScope = useMemo(
        () => providerSearchScopeKey(['netease', 'qq', 'kugou', 'qishui', 'bodian'], onlineAccounts),
        [onlineAccounts],
    );
    useEffect(() => {
        if (!props.isInteractive || !isAndroidNativeRuntime()) return;
        void chromeNative.setDiscoveryCoverScope?.({ scope: discoveryCoverScope }).catch(() => {});
    }, [props.isInteractive, discoveryCoverScope]);
    const insightsData = useLibraryInsightsData(props, props.isInteractive, effectiveSource);
    const recent = useMobileLibraryStore(state => state.recentTracks);
    const roaming = useDiscoveryRoaming();
    const [batch, setBatch] = useState(0);
    const [shortcut, setShortcut] = useState<'daily' | 'fm' | null>(null);
    const chartsSheet = useChartsSheetController(effectiveSource);
    const closeChartsSheet = chartsSheet.closeSheet;
    useEffect(() => {
        setShortcut(null);
        closeChartsSheet();
    }, [feed.owner, effectiveSource, props.isInteractive, closeChartsSheet]);
    const openSettings = () => useSettingsModalStore.getState().openSettings('options','discovery');
    useEffect(() => {
        if (!props.isInteractive) return;
        const open = openSettings; document.addEventListener('tingyu-discovery-settings', open);
        return () => document.removeEventListener('tingyu-discovery-settings', open);
    }, [props.isInteractive]);
    const isLocalSource = effectiveSource === 'local';
    const appleSource = effectiveSource === 'appleMusic' && isAndroidNativeRuntime();
    const roamingScope = JSON.stringify([effectiveSource, feed.owner]);
    const roamingHere = isRoamingSessionForScope(roaming, roamingScope);
    const localHome = useLibraryHomeLocal({
        localSongs: props.localSongs,
        localPlaylists: props.localPlaylists,
        catalog: props.localLibraryCatalog,
        activeRow: props.localMusicState.activeRow,
    });
    const [localPlays, setLocalPlays] = useState<ResolvedLocalPlay[]>([]);
    useEffect(() => {
        if (!isLocalSource) {
            setLocalPlays(prev => prev.length ? [] : prev);
            return;
        }
        let cancelled = false;
        const reloadLocalPlays = () => {
            void resolveLocalPlayHistory(props.localSongs).then(items => {
                if (!cancelled) setLocalPlays(items);
            }).catch(() => {});
        };
        reloadLocalPlays();
        window.addEventListener(LOCAL_PLAY_HISTORY_UPDATED_EVENT, reloadLocalPlays);
        window.addEventListener(LOCAL_MUSIC_UPDATED_EVENT, reloadLocalPlays);
        return () => {
            cancelled = true;
            window.removeEventListener(LOCAL_PLAY_HISTORY_UPDATED_EVENT, reloadLocalPlays);
            window.removeEventListener(LOCAL_MUSIC_UPDATED_EVENT, reloadLocalPlays);
        };
    }, [props.localSongs, isLocalSource]);

    const includeLocalAllTracks = isLocalSource || (settings.includeLocal && effectiveSource === 'all' && settings.enabled.local !== false);
    const localAllTracks = useMemo(
        () => includeLocalAllTracks
            ? buildLocalQueue(props.localSongs.slice(0, 600), undefined, props.localLibraryCatalog, LIST_ROW_COVER_SIZE)
            : [],
        [includeLocalAllTracks, props.localSongs, props.localLibraryCatalog],
    );
    const localDailyTracks = useMemo(
        () => isLocalSource
            ? buildLocalQueue(pickDailyLocalSongs(props.localSongs, localDailySeed(), 30), undefined, props.localLibraryCatalog, LIST_ROW_COVER_SIZE)
            : [],
        [isLocalSource, props.localSongs, props.localLibraryCatalog],
    );
    const localMostPlayedTracks = useMemo(() => {
        if (!isLocalSource) return [];
        const ordered = [...localPlays].sort((a, b) => b.playCount - a.playCount || b.lastPlayedAt - a.lastPlayedAt).map(p => p.song);
        return buildLocalQueue(ordered.slice(0, 30), undefined, props.localLibraryCatalog, LIST_ROW_COVER_SIZE);
    }, [isLocalSource, localPlays, props.localLibraryCatalog]);
    const localRecentTracks = useMemo(
        () => isLocalSource
            ? buildLocalQueue(localPlays.filter(p => !p.hiddenFromRecent).slice(0, 24).map(p => p.song), undefined, props.localLibraryCatalog, LIST_ROW_COVER_SIZE)
            : [],
        [isLocalSource, localPlays, props.localLibraryCatalog],
    );
    const localForgottenTracks = useMemo(
        () => isLocalSource
            ? buildLocalQueue(pickLeastRecentlyPlayed(localPlays, 30).map(p => p.song), undefined, props.localLibraryCatalog, LIST_ROW_COVER_SIZE)
            : [],
        [isLocalSource, localPlays, props.localLibraryCatalog],
    );

    const local = useMemo(
        () => isLocalSource
            ? localAllTracks
            : (settings.includeLocal && effectiveSource === 'all' && settings.enabled.local !== false ? localAllTracks : []),
        [isLocalSource, localAllTracks, settings.includeLocal, effectiveSource, settings.enabled.local],
    );
    const requiresAccountOf = (providerId: string) => {
        try {
            return Boolean(omni.getProviderCapabilities(providerId).auth);
        } catch {
            return true;
        }
    };
    const isMixedMode = effectiveSource === 'all';
    const scopedResults = useMemo(() => feed.results.filter(result => {
        if (isLocalSource) return false;
        if (effectiveSource !== 'all') return result.providerId === effectiveSource;
        return settings.enabled[result.providerId] !== false && !isDiscoveryProviderExcluded(result.providerId, onlineAccounts);
    }), [isLocalSource, feed.results, effectiveSource, settings.enabled, onlineAccounts]);
    const filteredRecent = useMemo(() => recent.filter(song => {
        const source = getPlaybackSourceRef(song);
        if (source.kind !== 'online') return false;
        if (effectiveSource !== 'all') return source.providerId === effectiveSource;
        if (settings.enabled[source.providerId] === false) return false;
        return !isSongFromKnownUnauthenticatedProvider(song, onlineAccounts, requiresAccountOf);
    }), [recent, effectiveSource, settings.enabled, onlineAccounts]);
    const authenticatedBackfillCandidates = useMemo(() => {
        if (!isMixedMode) return [];
        const includeLocal = settings.includeLocal && settings.enabled.local !== false;
        return insightsData.candidates
            .map(item => item.song)
            .filter(song => {
                if (isSongKnownStaticallyUnplayable(song)) return false;
                const source = getPlaybackSourceRef(song);
                if (source.kind === 'local') return includeLocal;
                if (source.kind !== 'online') return false;
                if (settings.enabled[source.providerId] === false) return false;
                return onlineAccounts[source.providerId]?.status === 'authenticated';
            });
    }, [isMixedMode, insightsData.candidates, settings.includeLocal, settings.enabled, onlineAccounts]);
    const candidates = useMemo(() => {
        if (isLocalSource) {
            return [...localMostPlayedTracks, ...localDailyTracks, ...localAllTracks];
        }
        const primary = [
            ...scopedResults.flatMap(result => result.songs),
            ...filteredRecent,
            ...local,
        ];
        if (isMixedMode && primary.length < 12 && authenticatedBackfillCandidates.length > 0) {
            return [...primary, ...authenticatedBackfillCandidates];
        }
        return primary;
    }, [isLocalSource, isMixedMode, localMostPlayedTracks, localDailyTracks, localAllTracks, scopedResults, filteredRecent, local, authenticatedBackfillCandidates]);
    // Day and batch keep the snapshot stable; preference revision only re-ranks after a real
    // feedback event, so ordinary playback progress does not reshuffle the page.
    const seed = discoveryDay() + ':' + batch;
    const ranked = useMemo(() => rankDiscovery(candidates, preferences.values, effectiveSettings, 'heart', seed, Date.now(), 100), [candidates, preferences.values, effectiveSettings, seed]);
    const rankedReasonByKey = useMemo(() => {
        const map = new Map<string, string | undefined>();
        for (const item of ranked) {
            const key = getPlaybackSongKey(item.song);
            if (!map.has(key)) map.set(key, item.reason);
        }
        return map;
    }, [ranked]);
    const songs = ensurePlayableDiscoveryLead(controls.withoutHidden(ranked.map(item => item.song)));
    const recommendationSources = feed.visibleSources.filter(source => !isLocalSource
        && (isMixedMode ? !isDiscoveryProviderExcluded(source.providerId, onlineAccounts) : source.providerId === effectiveSource));
    const recommendationOwner = JSON.stringify([
        effectiveSource, feed.owner, isMixedMode && settings.includeLocal && settings.enabled.local !== false,
        (isMixedMode ? [...new Set([...Object.keys(onlineAccounts), ...recommendationSources.map(source => source.providerId)])]
            .filter(id => settings.enabled[id] !== false) : [effectiveSource])
            .sort().map(id => [id, accountActionEpoch(id)]),
    ]);
    const timeRadarContext = useMemo<TimeRadarContext>(() => {
        const likedKeys = new Set<string>();
        const platformLikedCounts: Record<string, number> = {};
        const sessionStats = new Map<string, { lastPlayed: number; plays: number }>();

        for (const candidate of insightsData.candidates) {
            const key = getPlaybackSongKey(candidate.song);
            if (candidate.liked) {
                likedKeys.add(key);
                const src = getPlaybackSourceRef(candidate.song);
                const label = src.kind === 'online' ? src.providerId : src.kind;
                platformLikedCounts[label] = (platformLikedCounts[label] ?? 0) + 1;
            }
            if (candidate.legacyLastPlayed) {
                const prev = sessionStats.get(key) ?? { lastPlayed: 0, plays: 0 };
                sessionStats.set(key, {
                    lastPlayed: Math.max(prev.lastPlayed, candidate.legacyLastPlayed),
                    plays: Math.max(prev.plays, 1),
                });
            }
        }
        for (const session of insightsData.sessions) {
            const prev = sessionStats.get(session.songKey) ?? { lastPlayed: 0, plays: 0 };
            sessionStats.set(session.songKey, {
                lastPlayed: Math.max(prev.lastPlayed, session.endedAt || session.startedAt || 0),
                plays: prev.plays + 1,
            });
        }
        return {
            likedKeys,
            sessionStats,
            preferencesReady: preferences.ready,
            nativeIdentityFailCount: getNativeIdentityFailCount(),
            platformLikedCounts,
        };
    }, [insightsData.candidates, insightsData.sessions, preferences.ready]);

    const recommendationEligible = useCallback((song: SongResult) => {
        const key = getPlaybackSongKey(song), source = getPlaybackSourceRef(song);
        if (preferences.values[key]?.blocked || controls.hidden.has(key) || isSongKnownStaticallyUnplayable(song)) return false;
        if (source.kind === 'local') return isLocalSource || isMixedMode && settings.includeLocal && settings.enabled.local !== false;
        if (source.kind !== 'online') return false;
        if (!isMixedMode) return source.providerId === effectiveSource;
        return settings.enabled[source.providerId] !== false && !isDiscoveryProviderExcluded(source.providerId, onlineAccounts);
    }, [preferences.values, controls.hidden, isLocalSource, isMixedMode, effectiveSource, settings.includeLocal, settings.enabled, onlineAccounts]);
    const recommendationHistory = useMemo(() => insightsData.candidates
        .filter(item => item.liked || timeRadarContext.sessionStats?.has(getPlaybackSongKey(item.song)))
        .map(item => item.song).filter(recommendationEligible), [insightsData.candidates, timeRadarContext, recommendationEligible]);
    const recommendationCandidates = useMemo(() => [...candidates, ...recommendationHistory.slice(0, 160)], [candidates, recommendationHistory]);
    const selectRecommendations = useMemo(() => createHomeRecommendationSelection(
        preferences.values, effectiveSettings, timeRadarContext, recommendationHistory,
    ), [preferences.values, effectiveSettings, timeRadarContext, recommendationHistory]);
    const recommendation = useHomeRecommendationPool(
        recommendationOwner,
        props.isInteractive && settingsHydrated && preferences.ready && sources.online.accountView !== 'resolving',
        recommendationCandidates, selectRecommendations, recommendationEligible, isLocalSource || !feed.busy,
        (round, signal) => loadHomeRecommendationCandidates(recommendationSources.map(source => source.providerId),
            isMixedMode, round, songs, signal),
        controls.setNotice,
    );
    const recommendationResult = recommendation.result;
    const recommendationDetailAction = 'allSongs:' + recommendationResult.version;

    const timeRadarPool = useMemo(
        () => [
            ...insightsData.candidates.map(item => item.song),
            ...candidates,
            ...filteredRecent,
        ].filter(song => appleSource ? recommendationEligible(song) : !isMixedMode || !isSongFromKnownUnauthenticatedProvider(song, onlineAccounts, requiresAccountOf)),
        [insightsData.candidates, candidates, filteredRecent, appleSource, recommendationEligible, isMixedMode, onlineAccounts],
    );

    useEffect(() => {
        const diag = diagnoseTimeRadar(timeRadarPool, preferences.values, effectiveSettings, Date.now(), 30, timeRadarContext);
        setLatestTimeRadarDiagnostics(diag);
    }, [timeRadarPool, preferences.values, effectiveSettings, timeRadarContext]);

    const localRadarPool = useMemo(
        () => isLocalSource
            ? buildLocalQueue(props.localSongs.slice(0, 600), undefined, props.localLibraryCatalog, LIST_ROW_COVER_SIZE)
            : [],
        [isLocalSource, props.localSongs, props.localLibraryCatalog],
    );
    const radarCardKinds: RadarKind[] = useMemo(
        () => isLocalSource ? ['local', 'time', 'style'] : ['style', 'time', 'explore'],
        [isLocalSource],
    );
    const radarAllowed = useCallback(
        (kind: RadarKind) => !appleSource || (kind !== 'local' && kind !== 'niche' && (kind === 'heart' || supportsDiscoveryFeature(effectiveSource, kind))),
        [appleSource, effectiveSource],
    );
    const radarResultsByKind = useMemo(() => {
        const out: Partial<Record<RadarKind, SongResult[]>> = {};
        for (const kind of ['heart', 'style', 'time', 'explore', 'local'] as const) {
            if (!radarAllowed(kind)) continue;
            if (kind === 'time') {
                out[kind] = rankDiscovery(timeRadarPool, preferences.values, effectiveSettings, 'time', seed, Date.now(), 30, timeRadarContext).map(item => item.song);
            } else {
                const pool = kind === 'local' ? localRadarPool : candidates;
                out[kind] = rankDiscovery(pool, preferences.values, effectiveSettings, kind, seed).map(item => item.song);
            }
        }
        return out;
    }, [radarAllowed, timeRadarPool, preferences.values, effectiveSettings, seed, timeRadarContext, localRadarPool, candidates]);
    const radar = (kind: RadarKind) => radarResultsByKind[kind] ?? [];
    const openRadar = (kind: RadarKind) => {
        const list = radar(kind);
        const emptyHint = kind === 'time'
            ? (insightsData.loading
                ? '正在同步你的收听历史与收藏歌曲…'
                : '等待与你的旧旋律重逢\n听屿会根据真实的收听历史与收藏歌曲，为你找回曾经喜欢的音乐。')
            : kind === 'local' ? '暂无本地音乐，可在资料库导入本地曲库。'
            : '当前平台候选数据不足，请先收听或收藏一些歌曲，或切换其他平台。';
        const desc = list.length ? (kind === 'style' ? '依据真实歌手关联；未推测音乐流派。' : '根据本机收听历史、收藏记录及当前筛选来源生成。') : emptyHint;
        const radarCoverMap: Partial<Record<RadarKind, string>> = {
            style: '/assets/discovery/radar-style.webp',
            time: '/assets/discovery/radar-time.webp',
            explore: '/assets/discovery/radar-explore.webp',
        };
        controls.openSongs(radarNames[kind], list, desc, true, radarCoverMap[kind]);
    };
    const fetchMoreRoamingCandidates: RoamingFetchMore = async ({ round, signal }) => {
        if (isLocalSource) return [];
        const providers = recommendationSources.map(source => source.providerId);
        const owners = providers.map(discoveryOwner);
        const controller = new AbortController();
        const cancel = () => controller.abort();
        signal.addEventListener('abort', cancel, { once: true });
        const timer = setTimeout(cancel, 8000);
        try {
            if (signal.aborted) return [];
            const result = await loadHomeRecommendationCandidates(providers, isMixedMode, round, songs, controller.signal);
            if (signal.aborted) return [];
            if (controller.signal.aborted || providers.some((provider, index) => discoveryOwner(provider) !== owners[index])) {
                throw new Error('Discovery source changed or timed out');
            }
            return result.filter(recommendationEligible);
        } finally {
            clearTimeout(timer);
            signal.removeEventListener('abort', cancel);
        }
    };
    const heartCandidates = [...songs, ...recommendationHistory, ...(isLocalSource ? localAllTracks : [])].filter(recommendationEligible);
    const roamCanRetry = roamingHere && (roaming.status === 'error' || roaming.exhausted);
    const roamNotice = !roamingHere ? '' : roaming.status === 'replenishing'
        ? '正在补充漫游歌曲…'
        : roaming.status === 'error'
            ? (roaming.notice || '暂时无法获取推荐歌曲，请稍后重试')
            : roaming.exhausted
                ? (roaming.notice || '当前来源暂无新的推荐歌曲')
                : '';
    const pullRefreshActiveRef = useRef(false);
    useEffect(() => {
        if (!pullRefreshActiveRef.current || feed.busy) return;
        pullRefreshActiveRef.current = false;
        if (!isLocalSource && scopedResults.length > 0 && scopedResults.every(result => result.status === 'error' || result.refreshFailed)) {
            controls.setNotice('推荐刷新失败，已保留当前内容，请稍后重试');
        }
    }, [feed.busy, isLocalSource, scopedResults, controls]);
    const actions: PageActions = { settings: openSettings, sources: onSources,
        refresh: () => {
            if (isLocalSource) {
                setBatch(value => value + 1);
                return;
            }
            if (feed.busy) return;
            pullRefreshActiveRef.current = true;
            feed.retry();
        },
        next: () => { controls.setNotice(''); void recommendation.next(); },
        roam: () => roamingHere ? endDiscoveryRoaming() : controls.roam(heartCandidates, 'balanced', fetchMoreRoamingCandidates, roamingScope),
        heart: () => controls.startHeart(heartCandidates, fetchMoreRoamingCandidates, roamingScope),
        retryRoam: () => { if (roamingHere) void ensureDiscoveryRoamingNext(true); },
        roamBalanced: () => controls.roam(heartCandidates, 'balanced', fetchMoreRoamingCandidates, roamingScope),
        roamFamiliar: () => controls.roam(heartCandidates, 'familiar', fetchMoreRoamingCandidates, roamingScope),
        roamExplore: () => controls.roam(heartCandidates, 'explore', fetchMoreRoamingCandidates, roamingScope),
        [recommendationDetailAction]: () => {
            recommendation.cancel();
            controls.openSongs(isLocalSource ? '常听精选与本地推荐' : '猜你想听', recommendationResult.songs,
                '', false, undefined, recommendationResult.version);
        },
        allRadar: () => setRadarOpen(true),
        history: () => setHistoryOpen(true), allCollections: () => setCollectionsOpen(true),
        recentAll: () => controls.openSongs('最近播放', isLocalSource ? localRecentTracks : appleSource ? filteredRecent : recent, '', true, undefined, undefined, true),
        library: () => {
            useMobileLibraryStore.getState().setPage('library');
            if (isLocalSource) useMobileLibraryStore.getState().setLocalMusicOpen(true);
        },
        openLocalSubpage: () => {
            useMobileLibraryStore.getState().setPage('library');
            useMobileLibraryStore.getState().setLocalMusicOpen(true);
        },
    };
    const [radarOpen, setRadarOpen] = useState(false);
    const [historyOpen, setHistoryOpen] = useState(false), [collectionsOpen, setCollectionsOpen] = useState(false);
    const sourceItems = [{ providerId: 'all', displayName: '综合推荐' }, ...feed.visibleSourceTabs].map(source => {
        const action = 'source:' + source.providerId; actions[action] = () => storeSettings.patch({ source: source.providerId });
        const title = source.providerId === 'all' ? '综合推荐' : source.providerId === 'local' ? '本地音乐' : omni.getProviderLabel(source.providerId);
        return { id: action, title, selected: effectiveSource === source.providerId, action };
    });
    const activePlatformLabel = effectiveSource === 'all' ? '' : effectiveSource === 'local' ? '本地音乐' : omni.getProviderLabel(effectiveSource);
    const discoveryCollections = useMemo(
        () => scopedResults.flatMap(result => result.collections).filter(collection => collection.id && collection.name && collection.trackCount !== 0),
        [scopedResults],
    );
    const homeCollectionLimit = effectiveSource === 'qishui' ? 12 : 24;
    const collectionsTitle = getDiscoveryCollectionsSectionTitle(effectiveSource, discoveryCollections);
    const collectionsMoreLabel = effectiveSource === 'qishui' || discoveryCollections.length > homeCollectionLimit ? '查看更多' : '全部';
    const ownedEnabled = useOwnedPlaylistSettings(state => state.enabled);
    const rows = (list: SongResult[], prefix: string, queue = list) => {
        const showSources = effectiveSource === 'all' || new Set(list.map(songSourceId)).size > 1;
        return list.map(song => {
            const songKey = getPlaybackSongKey(song);
            const key = prefix + songKey;
            const reason = rankedReasonByKey.get(songKey);
            actions[key] = () => props.onPlaySong(song, queue); actions[key + ':menu'] = () => controls.setMenu({ song, queue, reason, recent: prefix === 'recent:' });
            return { id: key, title: song.name, subtitle: getSongArtistLabel(song), ...(showSources ? { sourceLabel: songSourceLabel(song) } : {}),
                image: absolutePageImage(getSongCoverUrl(song)), action: key, secondary: key + ':menu', secondaryLabel: '⋮', ...catalogBadgePageFields(song, t) };
        });
    };
    const selectedSources = effectiveSource === 'all' ? feed.visibleSources : feed.visibleSources.filter(source => source.providerId === effectiveSource);
    const capableSources = (kind:'daily'|'fm') => selectedSources.filter(source => omni.getRecommendationCapabilities(source.providerId)[kind]);
    const appleChart = scopedResults.find(result => result.kind === 'charts');
    const shortcuts = isLocalSource
        ? [
            {
                id: 'quick:local-daily',
                title: '本地日推',
                image: 'calendar',
                disabled: localDailyTracks.length === 0,
                run: () => controls.openSongs('本地每日推荐', localDailyTracks, '依据本机曲库每日稳定精选30首，跨天自动更新。'),
            },
            {
                id: 'quick:local-heart',
                title: '心动模式',
                image: 'heart',
                disabled: songs.length === 0,
                run: () => actions.heart({}),
            },
            {
                id: 'quick:local-frequent',
                title: '常听精选',
                image: 'flame',
                disabled: localMostPlayedTracks.length === 0 && localDailyTracks.length === 0,
                run: () => controls.openSongs(
                    '常听精选',
                    localMostPlayedTracks.length > 0 ? localMostPlayedTracks : localDailyTracks,
                    localMostPlayedTracks.length > 0 ? '依据本机真实播放次数排序。' : '尚无常听记录，先为你展示今日精选本地歌曲。',
                ),
            },
            {
                id: 'quick:local-forgotten',
                title: '好久不见',
                image: 'clock',
                disabled: localForgottenTracks.length === 0 && songs.length === 0,
                run: () => controls.openSongs(
                    '好久不见',
                    localForgottenTracks.length > 0 ? localForgottenTracks : songs.slice(0, 30),
                    localForgottenTracks.length > 0 ? '曾经听过但近期未播的本机歌曲。' : '从本机曲库中为你探索更多歌曲。',
                ),
            },
        ].map(entry => {
            actions[entry.id] = entry.run;
            return { id: entry.id, title: entry.title, action: entry.id, image: entry.image, disabled: entry.disabled };
        })
        : (['daily','heart','fm','charts'] as const).filter(kind => (!appleSource || (kind !== 'daily' && supportsDiscoveryFeature(effectiveSource, kind))) && (kind === 'charts' ? true : kind === 'heart' ? songs.length > 0 : capableSources(kind).length > 0)).map(kind=>{
            const targets = kind==='daily'||kind==='fm' ? capableSources(kind) : [];
            const available = kind==='charts' ? true : kind==='heart' ? songs.length>0 : targets.length>0;
            const action='quick:'+kind;
            actions[action]=()=>{
                if (kind === 'charts') {
                    if (!appleSource) chartsSheet.openSheet(resolveDefaultChartPlatform(effectiveSource));
                    else if (appleChart?.status === 'login') void props.account.startLogin(effectiveSource);
                    else if (appleChart?.status === 'ready') controls.openSongs('Apple Music · 热门歌曲', appleChart.songs, '当前账号所在地区的 Apple Music 热门歌曲。');
                    else if (!feed.busy) feed.retry();
                    return;
                }
                if(kind==='heart'){actions.heart({});return;}
                if(!available){controls.setNotice((activePlatformLabel||'当前启用平台')+'暂不支持'+({daily:'每日推荐',fm:'私人 FM'}[kind])+'。');return;}
                if(effectiveSource!=='all' && targets.length===1 && kind!=='daily'){
                    void controls.load(targets[0].providerId, kind);
                    return;
                }
                setShortcut(kind);
            };
            return {id:action,title:{daily:'每日推荐',heart:'心动模式',fm:'私人 FM',charts:'排行榜'}[kind],action,
                image:{daily:'calendar',heart:'heart',fm:'radio',charts:'chart-no-axes-column'}[kind],disabled:controls.busy||!available||(appleSource && kind==='charts' && feed.busy && !appleChart)};
        });
    const roamIdleSubtitle = activePlatformLabel ? `听屿根据${activePlatformLabel}的可用曲库和听歌偏好推荐` : '根据你的听歌偏好，持续发现喜欢的音乐';
    const localAlbums = localHome.sections.find(s => s.key === 'albums')?.groups ?? [];
    const localPlaylists = localHome.sections.find(s => s.key === 'playlists')?.groups ?? [];
    const myOnlinePlaylists = useMemo(() => {
        if (isLocalSource) return [];
        const providerOrder = effectiveSource === 'all'
            ? [
                ...feed.visibleSources.map(source => source.providerId),
                ...(sources.online.providerId && settings.enabled[sources.online.providerId] !== false ? [sources.online.providerId] : []),
            ]
            : [effectiveSource];
        const orderedPids = [...new Set(providerOrder)];
        const pageByProvider = new Map(unifiedPlaylists.pages.map(page => [page.providerId, page.items]));
        const seen = new Set<string>();
        const merged = [];
        for (const pid of orderedPids) {
            const unifiedItems = pageByProvider.get(pid) ?? [];
            const accountItems = onlineAccounts[pid]?.collections ?? [];
            const activeItems = pid === sources.online.providerId ? sources.online.collections : [];
            // Prefer unified library's complete playlist list while preserving any account/snapshot extras.
            for (const collection of [...unifiedItems, ...accountItems, ...activeItems]) {
                const key = `${collection.providerId || pid}:${collection.type}:${String(collection.id)}`;
                if (seen.has(key)) continue;
                seen.add(key);
                merged.push(collection);
            }
        }
        return merged;
    }, [isLocalSource, effectiveSource, feed.visibleSources, sources.online.providerId, sources.online.collections, settings.enabled, unifiedPlaylists.pages, onlineAccounts]);
    const sections: Record<string, PageSection> = {
        roam: {
            id: 'discovery-brand', layout: 'discoveryHero', text: roamNotice,
            ...(roamCanRetry ? { footerLabel: '重试推荐', footerAction: 'retryRoam' } : {}),
            items: [
                { id: 'roam', title: '听屿漫游', subtitle: roamIdleSubtitle, action: 'roam', selected: roamingHere,
                    secondaryLabel: roamingHere ? '退出漫游' : '立即漫游', disabled: !roamingHere && !songs.length },
                ...(roamingHere ? [
                    { id: 'roam-balanced', title: '均衡推荐', subtitle: '在熟悉与新鲜之间漫游。', action: 'roamBalanced', selected: roaming.mode === 'balanced' },
                    { id: 'roam-familiar', title: '偏熟悉', subtitle: '多一些熟悉的旋律。', action: 'roamFamiliar', selected: roaming.mode === 'familiar' },
                    { id: 'roam-explore', title: '多探索', subtitle: '遇见更多未听过的音乐。', action: 'roamExplore', selected: roaming.mode === 'explore' },
                ] : []),
            ],
        },
        shortcuts: { id: 'shortcuts', layout: 'quickLinks', items: shortcuts },
        radars: { id: 'discovery-radars', title: '你的专属雷达', layout: 'radarCards', more: 'allRadar', moreLabel: '全部', items: radarCardKinds.filter(kind => radarAllowed(kind) && radar(kind).length > 0).map(kind => {
            const action = 'radar:' + kind, list = radar(kind);
            actions[action] = () => openRadar(kind);
            actions[action+':play'] = () => { if(list.length)props.onPlaySong(list[0],list); };
            return { id: kind, title: radarNames[kind], subtitle: kind === 'local' ? '离线本机曲库' : kind === 'style' ? '歌手与音乐的关联' : kind === 'time' ? (insightsData.loading && !list.length ? '正在整理收听记忆…' : '重逢旧日旋律') : '发现未听过的音乐', action, secondary:list.length?action+':play':'' };
        }) },
        songs: { id: 'discovery-songs', title: isLocalSource ? '常听精选' : '猜你想听', layout: 'rows', more: 'next', moreLabel: '换一换',
            footerAction: recommendationDetailAction, footerLabel: '全部推荐歌曲',
            items: rows(recommendationResult.songs.slice(0, HOME_RECOMMENDATION_PREVIEW_SIZE),
                'song:' + recommendationResult.version + ':', recommendationResult.songs) },
        collections: isLocalSource
            ? {
                id: 'discovery-collections',
                title: '本地专辑精选',
                layout: 'cards',
                items: localAlbums.slice(0, 24).map((group, idx) => {
                    const action = `local-album:${idx}:${group.id}`;
                    actions[action] = () => props.homeResources.actions.openLocalGroup(group, props.onOpenGridView);
                    return {
                        id: action,
                        title: group.name,
                        subtitle: `${group.description ? `${group.description} · ` : ''}${group.trackCount ?? group.songs.length}首`,
                        image: typeof group.coverUrl === 'string' ? absolutePageImage(group.coverUrl) : undefined,
                        action,
                    };
                }),
                more: 'openLocalSubpage',
                moreLabel: '全部',
            }
            : { id: 'discovery-collections', title: collectionsTitle, layout: 'cards', items: discoveryCollections.slice(0, homeCollectionLimit).map(collection => {
                const action = 'collection:' + collection.providerId + ':' + collection.id; actions[action] = () => controls.openCollection(collection);
                const subtitle = formatDiscoveryCollectionSubtitle(collection, omni.getProviderLabel(collection.providerId), effectiveSource);
                return { id: action, title: collection.name, ...(subtitle ? { subtitle } : {}), image: absolutePageImage(collection.coverUrl), action };
            }), more: 'allCollections', moreLabel: collectionsMoreLabel },
        recent: { id: 'recent', title: t('mobileLibrary.recent'), layout: 'cards', more: 'recentAll', moreLabel: '全部', items: rows((isLocalSource ? localRecentTracks : appleSource ? filteredRecent : recent).slice(0, 12), 'recent:') },
        playlists: isLocalSource
            ? {
                id: 'playlists',
                title: '本地歌单',
                layout: 'cards',
                more: 'openLocalSubpage',
                moreLabel: '全部',
                items: localPlaylists.slice(0, 24).map((group, idx) => {
                    const action = `local-pl:${idx}:${group.id}`;
                    actions[action] = () => props.homeResources.actions.openLocalGroup(group, props.onOpenGridView);
                    return {
                        id: action,
                        title: group.name,
                        subtitle: `${group.trackCount ?? group.songs.length}首`,
                        image: typeof group.coverUrl === 'string' ? absolutePageImage(group.coverUrl) : undefined,
                        action,
                    };
                }),
            }
            : {
                id: 'playlists',
                title: '我的歌单',
                layout: 'cards',
                more: 'library',
                moreLabel: '全部',
                items: myOnlinePlaylists.slice(0, 24).map(collection => {
                    const action = 'mine:' + collection.providerId + ':' + collection.id;
                    actions[action] = () => controls.openCollection(collection);
                    const subtitle = [
                        collection.providerId ? omni.getProviderLabel(collection.providerId) : '',
                        typeof collection.trackCount === 'number' && collection.trackCount >= 0 ? `${collection.trackCount}首` : '',
                    ].filter(Boolean).join(' · ');
                    return {
                        id: action,
                        title: collection.name,
                        ...(subtitle ? { subtitle } : {}),
                        image: absolutePageImage(collection.coverUrl),
                        action,
                    };
                }),
            },
    };
    const collectionsSupported = isLocalSource || selectedSources.some(source => omni.getRecommendationCapabilities(source.providerId).collections);
    const visible: PageSection[] = [
        { id: 'discovery-sources', layout: 'chips', items: sourceItems },
        ...settings.modules.filter(id => !settings.hidden.includes(id) && sections[id] && visibleDiscoverySection(id, sections[id], collectionsSupported)).map(id => sections[id]),
    ];
    if (feed.busy && !isLocalSource && !songs.length) visible.push({ id: 'discovery-loading', layout: 'message', text: '正在读取推荐，已有内容可继续使用…' });
    if (!feed.busy && !songs.length && !appleSource) {
        const hasExcludedUnauthenticated = isMixedMode && feed.visibleSources.some(source => isDiscoveryProviderExcluded(source.providerId, onlineAccounts));
        const emptyText = isLocalSource
            ? '暂无本地音乐，可进入「本地音乐」扫描或导入手机音频目录。'
            : feed.visibleSources.length === 0
                ? '已关闭所有在线推荐来源。可在推荐设置中开启平台来源，或导入本地音乐。'
                : hasExcludedUnauthenticated
                    ? '未登录的音源已从综合推荐中过滤，当前暂无可播推荐曲目。请先登录音乐平台账号，或将本地音乐纳入综合推荐。'
                    : '暂时没有可用推荐。可登录音乐平台账号，或将本地音乐纳入综合推荐。';
        const openAccounts = () => { useSettingsModalStore.getState().openSettings('options', 'accounts'); };
        actions.openAccounts = openAccounts;
        visible.push({
            id: 'discovery-empty',
            layout: 'message',
            text: emptyText,
            ...(isLocalSource
                ? { more: 'openLocalSubpage', moreLabel: '进入本地音乐' }
                : feed.visibleSources.length === 0
                    ? { more: 'settings', moreLabel: '推荐设置' }
                    : { more: 'openAccounts', moreLabel: '去登录' }),
        });
    }
    const hideUnloggedIn = settings.hideUnloggedInPrompts !== false && effectiveSource === 'all';
    scopedResults.filter(result => {
        if (result.status === 'login') return !hideUnloggedIn;
        return result.status === 'error' || result.refreshFailed;
    }).forEach(result => {
        if (result.status === 'login') {
            const loginAction = 'login:' + result.providerId;
            actions[loginAction] = () => {
                if (appleSource) void props.account.startLogin(effectiveSource);
                else useSettingsModalStore.getState().openSettings('options', 'accounts');
            };
            visible.push({ id: 'status:' + result.providerId + result.kind, layout: 'message', text: omni.getProviderLabel(result.providerId) + '：部分个性化内容需登录后获取。', more: loginAction, moreLabel: '去登录' });
        } else {
            visible.push({ id: 'status:' + result.providerId + result.kind, layout: 'message',
                text: appleSource ? 'Apple Music 暂时加载失败，请检查网络或订阅状态。' : omni.getProviderLabel(result.providerId) + '：暂时加载失败，其他来源仍可使用。',
                ...(appleSource ? { more: 'refresh', moreLabel: '重试' } : {}) });
        }
    });
    if (controls.notice) visible.push({ id: 'notice', layout: 'message', text: controls.notice });
    const orderTag = feed.visibleSourceTabs.map(s => s.providerId).join(',');
    const model: NativePageModel = { key: `home:discovery:${effectiveSource}:${orderTag}:${feed.owner}`, title: '推荐', subtitle: '发现属于你的下一首', trailing: 'settings', trailingLabel: '推荐设置', trailingIcon: 'settings', background: 'home', bottomClearance: 152, refreshAction: 'refresh', refreshing: !isLocalSource && feed.busy, sections: visible };
    // Keep the existing account/bootstrap gate: never replace a retained native page with a false empty state.
    useNativePage(root, 'home', props.isInteractive, sources.online.accountView === 'resolving' || !preferences.ready || !settingsHydrated ? null : model, actions, onReady);
    return <>
        <OperationPanel id="discovery-shortcut" panel={shortcut?{title:{daily:'每日推荐',fm:'私人 FM'}[shortcut],blocks:[
            {id:'providers',kind:'actions',items:capableSources(shortcut).map(source=>({id:source.providerId,label:omni.getProviderLabel(source.providerId,false),disabled:controls.busy}))},
            ...(shortcut==='daily'&&selectedSources.some(source=>omni.getRecommendationCapabilities(source.providerId).history)?[{id:'history',kind:'actions' as const,items:[{id:'history',label:'历史每日推荐',icon:'calendar'}]}]:[]),
        ]}:null} onClose={()=>setShortcut(null)} onAction={id=>{
            if(id==='history'){setShortcut(null);setHistoryOpen(true);return;}
            if(!shortcut||!capableSources(shortcut).some(source=>source.providerId===id))return;
            void controls.load(id,shortcut);setShortcut(null);
        }}/>
        <OperationPanel id="discovery-charts" panel={buildChartsSheetPanel(chartsSheet)} onClose={chartsSheet.closeSheet} onAction={(id, payload) => {
            if (id === 'charts:platform' && payload?.text) {
                chartsSheet.selectPlatform(payload.text as any);
                return;
            }
            if (id === 'charts:refresh' || id === 'charts:retry') {
                chartsSheet.refreshCurrent();
                return;
            }
            if (id.startsWith('chart:')) {
                const selectedChart = chartsSheet.findChart(id.slice('chart:'.length));
                if (selectedChart) {
                    chartsSheet.closeSheet();
                    controls.openCollection(selectedChart.collection);
                }
            }
        }}/>
        <OperationPanel id="discovery-radars" panel={radarOpen ? { title: '听屿雷达', blocks: [{ kind: 'actions', id: 'radars', items: (['heart','style','explore','time','local'] as RadarKind[]).filter(kind => radarAllowed(kind) && (!appleSource || radar(kind).length > 0)).map(kind => ({ id: kind, label: radarNames[kind], hint: kind === 'local' ? '离线曲库' : '最多30首 · 真实推荐依据' })) }] } : null} onClose={() => setRadarOpen(false)} onAction={id => { setRadarOpen(false); openRadar(id as RadarKind); }}/>
        <DiscoveryHistoryPanel open={historyOpen} sources={selectedSources} onClose={() => setHistoryOpen(false)} onSongs={(title, list) => { setHistoryOpen(false); controls.openSongs(title, list); }}/>
        <OperationPanel id="discovery-collections" panel={collectionsOpen ? { title: getDiscoveryCollectionsMoreTitle(effectiveSource), blocks: [{ kind: 'actions', id: 'collections', items: discoveryCollections.map(collection => {
            const hint = formatDiscoveryCollectionSubtitle(collection, omni.getProviderLabel(collection.providerId), effectiveSource);
            return { id: 'pick:' + collection.providerId + ':' + collection.id, label: collection.name, ...(hint ? { hint } : {}), image: absolutePageImage(collection.coverUrl) };
        }) }] } : null} onClose={() => setCollectionsOpen(false)} onAction={id => {
            const collection = discoveryCollections.find(item => id === 'pick:' + item.providerId + ':' + item.id);
            setCollectionsOpen(false); if (collection) controls.openCollection(collection);
        }}/>
        <OperationPanel id="discovery-track" panel={controls.menu && (() => {
            const { song, recent } = controls.menu;
            const ref = getPlaybackSourceRef(song);
            const canAdd = ownedEnabled || ref.kind === 'local' || ref.kind === 'navidrome' || (ref.kind === 'online' && omni.canAddSongToPlaylist(song));
            return { ...songPanelHeader(song), blocks: songActionBlocks([
                { id: 'play', label: '播放', icon: 'play' },
                { id: 'enqueue', label: '添加到队列', icon: 'plus' },
                ...(canAdd ? [{ id: 'playlist', label: '添加到歌单', icon: 'list-plus' }] : []),
                ...(ref.kind === 'online' ? [{ id: 'like', label: omni.isSongLiked(song) ? '取消收藏' : '收藏', icon: 'heart' }] : []),
                ...songDetailOptions(song).map(option => option.row),
                ...(recent ? [{ id: 'removeRecent', label: '移除播放记录', icon: 'trash2', tone: 'danger' as const }] : [{ id: 'dislike', label: '不感兴趣' }]),
            ]) };
        })()} onClose={() => controls.setMenu(null)} onAction={id => { void controls.menuAction(id); }}/>
    </>;
}
