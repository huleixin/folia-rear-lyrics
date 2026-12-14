import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
    AlertCircle, AlertTriangle, ArrowLeft, Check, CheckCircle2,
    ChevronDown, ChevronRight, FolderPlus, ListMusic, Loader2, Search, X,
} from 'lucide-react';
import OperationPanel from '../../../../components/shared/OperationPanel';
import { useModalBackHandler } from '../../../../hooks/useModalBackHandler';
import { useOwnedPlaylists } from '../../../../hooks/useOwnedPlaylists';
import { captureAccountAction } from '../../../../services/onlineMusic/accountActionScope';
import { omni } from '../../../../services/onlineMusic/omni';
import { getSongCoverUrl } from '../../../../services/onlineMusic/songMetadata';
import {
    commitOwnedPlaylistImportSession,
    discoverPlaylistImportProviders,
    listUnloggedImportProviders,
    prepareOwnedPlaylistImport,
    readImportableNavidromePlaylists,
    readImportablePlaylistPage,
    type PlaylistImportProgressDetail,
    type PlaylistImportSession,
    type PlaylistImportSource,
} from '../../../../services/ownedPlaylistImport';
import { useOwnedPlaylistSettings } from '../../../../services/ownedPlaylistService';
import type { PlaylistAddResult } from '../../../../types/ownedPlaylists';
import { useSettingsModalStore } from '../../../../stores/useSettingsModalStore';
import OwnedPlaylistSelectionPage from './OwnedPlaylistSelectionPage';
import { useSheetThemeTokens } from './sheetThemeTokens';

type ImportTargetState =
    | { kind: 'existing'; id: string; name: string }
    | { kind: 'new'; name: string; description: string; coverUrl?: string };

type ImportTab = {
    id: string;
    label: string;
    kind: 'provider' | 'navidrome' | 'static';
    provider?: ReturnType<typeof discoverPlaylistImportProviders>[number];
};

type TabFeedState = {
    items: PlaylistImportSource[];
    loading: boolean;
    loadedOnce: boolean;
    hasMore: boolean;
    nextOffset: number;
    error: string;
};

type ImportPhase = 'select' | 'running' | 'confirm' | 'result';

type ImportOutcome = {
    savedId?: string;
    targetName: string;
    result: PlaylistAddResult;
    failures: { key: string; name: string; reason: string; count?: number }[];
    cancelled?: boolean;
    cancelReason?: string;
};

const EMPTY_FEED: TabFeedState = {
    items: [],
    loading: false,
    loadedOnce: false,
    hasMore: false,
    nextOffset: 0,
    error: '',
};

function importSourceTitle(source: PlaylistImportSource): string {
    return 'collection' in source ? source.collection.name : source.name;
}

function importSourceCover(source: PlaylistImportSource): string | undefined {
    if ('collection' in source) return source.collection.coverUrl || undefined;
    if ('coverUrl' in source && source.coverUrl) return source.coverUrl;
    if ('tracks' in source) {
        for (const item of source.tracks) {
            const cover = getSongCoverUrl(item.song);
            if (cover) return cover;
        }
    }
    return undefined;
}

function PlaylistSourceThumb({ cover, mutedColor, cardBg }: { cover?: string; mutedColor: string; cardBg: string }) {
    const [failed, setFailed] = useState(false);
    useEffect(() => { setFailed(false); }, [cover]);
    return (
        <div
            className="shrink-0 overflow-hidden flex items-center justify-center"
            style={{
                width: 48,
                height: 48,
                borderRadius: 10,
                background: cardBg,
            }}
        >
            {cover && !failed ? (
                <img
                    src={cover}
                    alt=""
                    className="w-full h-full object-cover"
                    loading="lazy"
                    onError={() => setFailed(true)}
                />
            ) : (
                <ListMusic size={22} style={{ color: mutedColor }} />
            )}
        </div>
    );
}

function importSourceTrackCount(source: PlaylistImportSource): number | undefined {
    if ('collection' in source) return typeof source.collection.trackCount === 'number' ? source.collection.trackCount : undefined;
    if ('tracks' in source) return source.tracks.length;
    return typeof source.trackCount === 'number' ? source.trackCount : undefined;
}

function importSourceProviderLabel(source: PlaylistImportSource): string {
    if ('collection' in source) return omni.getProviderLabel(source.collection.providerId, false);
    if (source.source === 'local') return '本地音乐';
    if (source.source === 'navidrome') return 'Navidrome';
    if (source.source === 'smart') return '智能歌单';
    return omni.getProviderLabel(source.source, false);
}

function tabSearchPlaceholder(label: string): string {
    return label.endsWith('歌单') ? `搜索${label}` : `搜索${label}歌单`;
}

function tabLoadingText(label: string): string {
    return label.endsWith('歌单') ? `正在加载${label}…` : `正在加载${label}歌单…`;
}

function tabIdOfSource(source: PlaylistImportSource): string {
    if ('collection' in source) return 'provider:' + source.collection.providerId;
    if (source.source === 'navidrome') return 'navidrome';
    if (source.source === 'local') return 'local';
    return 'smart';
}

function parseFormPayload(text?: string): { name: string; description: string } {
    if (!text) return { name: '', description: '' };
    try {
        const parsed = JSON.parse(text) as { name?: string; description?: string };
        return {
            name: typeof parsed.name === 'string' ? parsed.name : '',
            description: typeof parsed.description === 'string' ? parsed.description : '',
        };
    } catch {
        return { name: text, description: '' };
    }
}

export default function OwnedPlaylistImportPanel({
    target,
    seeds,
    extra,
    onClose,
    onOpenPlaylist,
}: {
    target: { id: string; name: string } | { name: string; description?: string; coverUrl?: string };
    seeds?: PlaylistImportSource[];
    extra: PlaylistImportSource[];
    onClose: () => void;
    onOpenPlaylist?: (id: string) => void;
}) {
    const tokens = useSheetThemeTokens();
    const owned = useOwnedPlaylists(true);
    const smart = useOwnedPlaylistSettings(state => state.smart);
    const setSmart = useOwnedPlaylistSettings(state => state.setSmart);

    const [targetState, setTargetState] = useState<ImportTargetState>(() => (
        'id' in target
            ? { kind: 'existing', id: target.id, name: target.name }
            : { kind: 'new', name: target.name, description: target.description ?? '', coverUrl: target.coverUrl }
    ));
    const [targetSheet, setTargetSheet] = useState<'pick' | 'form' | null>(null);

    const [phase, setPhase] = useState<ImportPhase>('select');
    const [activeTabId, setActiveTabId] = useState<string>(() => (seeds?.[0] ? tabIdOfSource(seeds[0]) : ''));
    const [queries, setQueries] = useState<Record<string, string>>({});
    const [feeds, setFeeds] = useState<Record<string, TabFeedState>>({});
    const [selectedMap, setSelectedMap] = useState<Map<string, PlaylistImportSource>>(() => {
        const map = new Map<string, PlaylistImportSource>();
        for (const seed of seeds ?? []) map.set(seed.key, seed);
        return map;
    });
    const [unloggedOpen, setUnloggedOpen] = useState(false);

    const [progressDetail, setProgressDetail] = useState<PlaylistImportProgressDetail | null>(null);
    const [progressText, setProgressText] = useState('');
    const [importSession, setImportSession] = useState<PlaylistImportSession | null>(null);
    const [outcome, setOutcome] = useState<ImportOutcome | null>(null);
    const [detailsExpanded, setDetailsExpanded] = useState(false);

    const taskRef = useRef<AbortController | null>(null);
    const committingRef = useRef(false);
    const loadControllersRef = useRef<Map<string, AbortController>>(new Map());
    const sentinelRef = useRef<HTMLDivElement | null>(null);
    const tabScrollRef = useRef<HTMLDivElement | null>(null);
    const [tabFade, setTabFade] = useState<{ left: boolean; right: boolean }>({ left: false, right: false });

    const syncTabFade = useCallback(() => {
        const el = tabScrollRef.current;
        if (!el) return;
        const left = el.scrollLeft > 2;
        const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
        setTabFade(prev => (prev.left === left && prev.right === right ? prev : { left, right }));
    }, []);

    const configuredProviders = useMemo(() => discoverPlaylistImportProviders(), []);
    const readyProviders = useMemo(
        () => configuredProviders.filter(p => !p.requiresAccount || (p.user && p.status === 'authenticated')),
        [configuredProviders],
    );
    const unloggedProviders = useMemo(() => listUnloggedImportProviders(), []);

    const staticBuckets = useMemo(() => {
        const merged = new Map<string, PlaylistImportSource>();
        for (const item of [...extra, ...(seeds ?? [])]) {
            if (!merged.has(item.key)) merged.set(item.key, item);
        }
        const smartItems: PlaylistImportSource[] = [];
        const localItems: PlaylistImportSource[] = [];
        const navSeedItems: PlaylistImportSource[] = [];
        const providerSeedItems = new Map<string, PlaylistImportSource[]>();
        for (const item of merged.values()) {
            if ('collection' in item) {
                const pid = item.collection.providerId;
                providerSeedItems.set(pid, [...(providerSeedItems.get(pid) ?? []), item]);
            } else if (item.source === 'smart') {
                smartItems.push(item);
            } else if (item.source === 'local') {
                localItems.push(item);
            } else if (item.source === 'navidrome') {
                navSeedItems.push(item);
            }
        }
        return { smartItems, localItems, navSeedItems, providerSeedItems };
    }, [extra, seeds]);

    const tabs = useMemo<ImportTab[]>(() => {
        const list: ImportTab[] = [];
        for (const provider of readyProviders) {
            list.push({
                id: 'provider:' + provider.providerId,
                label: omni.getProviderLabel(provider.providerId, false),
                kind: 'provider',
                provider,
            });
        }
        for (const [providerId] of staticBuckets.providerSeedItems) {
            if (!list.some(t => t.id === 'provider:' + providerId)) {
                list.push({
                    id: 'provider:' + providerId,
                    label: omni.getProviderLabel(providerId, false),
                    kind: 'static',
                });
            }
        }
        if (staticBuckets.navSeedItems.length > 0 || readyProviders.length >= 0) {
            // Navidrome tab loads lazily; include if seeded or readImportableNavidromePlaylists finds items
            if (staticBuckets.navSeedItems.length > 0 || (feeds.navidrome?.items.length ?? 0) > 0) {
                list.push({ id: 'navidrome', label: 'Navidrome', kind: 'navidrome' });
            }
        }
        if (staticBuckets.smartItems.length > 0) {
            list.push({ id: 'smart', label: '智能歌单', kind: 'static' });
        }
        if (staticBuckets.localItems.length > 0) {
            list.push({ id: 'local', label: '本地音乐', kind: 'static' });
        }
        return list;
    }, [readyProviders, staticBuckets, feeds.navidrome?.items.length]);

    // Eagerly probe Navidrome playlist count once on mount so configured Navidrome appears as a tab.
    useEffect(() => {
        const controller = new AbortController();
        void readImportableNavidromePlaylists(controller.signal).then(items => {
            if (controller.signal.aborted || !items.length) return;
            setFeeds(prev => ({
                ...prev,
                navidrome: { items, loading: false, loadedOnce: true, hasMore: false, nextOffset: items.length, error: '' },
            }));
        }).catch(() => { /* Navidrome optional; ignore if unconfigured */ });
        return () => controller.abort();
    }, []);

    useEffect(() => {
        if (!activeTabId && tabs.length > 0) {
            setActiveTabId(tabs[0].id);
        }
    }, [activeTabId, tabs]);

    useEffect(() => {
        syncTabFade();
        window.addEventListener('resize', syncTabFade);
        return () => window.removeEventListener('resize', syncTabFade);
    }, [tabs.length, syncTabFade]);

    const activeTab = useMemo(
        () => tabs.find(tab => tab.id === activeTabId) ?? tabs[0],
        [tabs, activeTabId],
    );

    const loadTabPage = useCallback(async (tab: ImportTab, offset: number, append: boolean) => {
        if (tab.kind !== 'provider' || !tab.provider) return;
        loadControllersRef.current.get(tab.id)?.abort();
        const controller = new AbortController();
        loadControllersRef.current.set(tab.id, controller);

        setFeeds(prev => {
            const current = prev[tab.id] ?? EMPTY_FEED;
            return {
                ...prev,
                [tab.id]: { ...current, loading: true, error: '' },
            };
        });

        try {
            const provider = tab.provider;
            const assertAccount = captureAccountAction(provider.providerId);
            const page = await readImportablePlaylistPage(provider, offset, controller.signal);
            if (controller.signal.aborted) return;
            const incoming: PlaylistImportSource[] = page.items.map(collection => ({
                key: provider.providerId + ':' + collection.id,
                collection,
                assertAccount,
            }));
            setFeeds(prev => {
                const current = prev[tab.id] ?? EMPTY_FEED;
                const base = append ? current.items : [];
                const seen = new Set(base.map(item => item.key));
                const merged = [...base, ...incoming.filter(item => !seen.has(item.key))];
                return {
                    ...prev,
                    [tab.id]: {
                        items: merged,
                        loading: false,
                        loadedOnce: true,
                        hasMore: page.hasMore,
                        nextOffset: page.nextOffset,
                        error: '',
                    },
                };
            });
        } catch (error) {
            if (controller.signal.aborted) return;
            setFeeds(prev => {
                const current = prev[tab.id] ?? EMPTY_FEED;
                return {
                    ...prev,
                    [tab.id]: {
                        ...current,
                        loading: false,
                        loadedOnce: true,
                        error: error instanceof Error ? error.message : '读取歌单失败',
                    },
                };
            });
        }
    }, []);

    useEffect(() => {
        if (!activeTab || activeTab.kind !== 'provider') return;
        const current = feeds[activeTab.id];
        if (!current?.loadedOnce && !current?.loading) {
            void loadTabPage(activeTab, 0, false);
        }
    }, [activeTab, feeds, loadTabPage]);

    useEffect(() => () => {
        taskRef.current?.abort();
        for (const controller of loadControllersRef.current.values()) controller.abort();
        loadControllersRef.current.clear();
    }, []);

    const currentItems = useMemo<PlaylistImportSource[]>(() => {
        if (!activeTab) return [];
        if (activeTab.id === 'smart') return staticBuckets.smartItems;
        if (activeTab.id === 'local') return staticBuckets.localItems;
        if (activeTab.id === 'navidrome') return feeds.navidrome?.items ?? staticBuckets.navSeedItems;
        const dynamic = feeds[activeTab.id]?.items ?? [];
        const seeded = activeTab.provider ? (staticBuckets.providerSeedItems.get(activeTab.provider.providerId) ?? []) : [];
        if (!seeded.length) return dynamic;
        const seen = new Set(dynamic.map(i => i.key));
        return [...seeded.filter(i => !seen.has(i.key)), ...dynamic];
    }, [activeTab, feeds, staticBuckets]);

    const currentFeedState = activeTab ? (feeds[activeTab.id] ?? EMPTY_FEED) : EMPTY_FEED;
    const currentQuery = activeTab ? (queries[activeTab.id] ?? '') : '';

    const filteredItems = useMemo(() => {
        const q = currentQuery.trim().toLocaleLowerCase();
        if (!q) return currentItems;
        return currentItems.filter(source => importSourceTitle(source).toLocaleLowerCase().includes(q));
    }, [currentItems, currentQuery]);

    // Scroll pagination trigger
    useEffect(() => {
        const node = sentinelRef.current;
        if (!node || !activeTab || activeTab.kind !== 'provider' || !currentFeedState.hasMore || currentFeedState.loading || currentFeedState.error || phase !== 'select') {
            return;
        }
        if (typeof IntersectionObserver === 'undefined') return;
        const observer = new IntersectionObserver(entries => {
            if (entries.some(entry => entry.isIntersecting)) {
                void loadTabPage(activeTab, currentFeedState.nextOffset, true);
            }
        }, { rootMargin: '120px' });
        observer.observe(node);
        return () => observer.disconnect();
    }, [activeTab, currentFeedState.hasMore, currentFeedState.loading, currentFeedState.nextOffset, currentFeedState.error, loadTabPage, phase]);

    const tabSelectedCounts = useMemo(() => {
        const counts: Record<string, number> = {};
        for (const source of selectedMap.values()) {
            const tabId = tabIdOfSource(source);
            counts[tabId] = (counts[tabId] ?? 0) + 1;
        }
        return counts;
    }, [selectedMap]);

    const selectedList = useMemo(() => [...selectedMap.values()], [selectedMap]);
    const estimatedStats = useMemo(() => {
        let known = 0;
        let unknown = 0;
        for (const source of selectedList) {
            const count = importSourceTrackCount(source);
            if (typeof count === 'number') known += count;
            else unknown += 1;
        }
        return { known, unknown };
    }, [selectedList]);

    const allFilteredSelected = filteredItems.length > 0 && filteredItems.every(item => selectedMap.has(item.key));

    const toggleSource = (source: PlaylistImportSource) => {
        setSelectedMap(prev => {
            const next = new Map(prev);
            if (next.has(source.key)) next.delete(source.key);
            else next.set(source.key, source);
            return next;
        });
    };

    const toggleSelectAllLoaded = () => {
        if (!filteredItems.length) return;
        setSelectedMap(prev => {
            const next = new Map(prev);
            if (allFilteredSelected) {
                for (const item of filteredItems) next.delete(item.key);
            } else {
                for (const item of filteredItems) next.set(item.key, item);
            }
            return next;
        });
    };

    const targetValid = targetState.kind === 'existing' ? Boolean(targetState.id) : targetState.name.trim().length > 0;
    const targetDisplayName = targetState.kind === 'existing'
        ? targetState.name
        : targetState.name.trim() || '新建自建歌单（待设置名称）';

    const startImport = async (overrideSources?: PlaylistImportSource[]) => {
        const list = overrideSources ?? selectedList;
        if (taskRef.current || committingRef.current || phase === 'running' || phase === 'confirm' || !list.length || !targetValid) return;
        const controller = new AbortController();
        taskRef.current = controller;
        setPhase('running');
        setImportSession(null);
        setOutcome(null);
        setDetailsExpanded(false);
        setProgressDetail({
            platformName: importSourceProviderLabel(list[0]),
            playlistName: importSourceTitle(list[0]),
            playlistIndex: 1,
            playlistTotal: list.length,
            playlistRead: 0,
            playlistExpectedTotal: importSourceTrackCount(list[0]),
            totalRead: 0,
            committing: false,
        });
        setProgressText('准备读取所选歌单…');

        const targetNameSnapshot = targetState.kind === 'existing' ? targetState.name : targetState.name.trim();
        try {
            const prepared = await prepareOwnedPlaylistImport({
                sources: list,
                target: targetState.kind === 'existing'
                    ? { id: targetState.id }
                    : {
                        name: targetState.name.trim(),
                        description: targetState.description.trim() || undefined,
                        coverUrl: targetState.coverUrl,
                    },
                smart,
                signal: controller.signal,
                progress(text, _writing, detail) {
                    setProgressText(text);
                    if (detail) setProgressDetail(detail);
                },
            });
            if (prepared.kind === 'confirm') {
                setImportSession(prepared.session);
                setPhase('confirm');
                return;
            }
            if (prepared.id && targetState.kind === 'new') {
                setTargetState({ kind: 'existing', id: prepared.id, name: targetNameSnapshot });
            }
            setOutcome({
                savedId: prepared.id ?? (targetState.kind === 'existing' ? targetState.id : undefined),
                targetName: targetNameSnapshot,
                result: prepared.result,
                failures: prepared.failures,
            });
            setPhase('result');
        } catch (error) {
            const cancelled = controller.signal.aborted;
            setOutcome({
                savedId: targetState.kind === 'existing' ? targetState.id : undefined,
                targetName: targetNameSnapshot,
                result: { read: progressDetail?.totalRead ?? 0, added: 0, skipped: 0, merged: 0, userMerged: 0, linked: 0, suspected: 0, failed: 0 },
                failures: cancelled ? [] : [{ key: 'import', name: targetNameSnapshot, reason: error instanceof Error ? error.message : '导入失败' }],
                cancelled,
                cancelReason: cancelled
                    ? (targetState.kind === 'existing'
                        ? '已中止读取，未向歌单写入新歌曲，原有歌单内容保持不变'
                        : '已中止读取，未向歌单写入歌曲，也不会保留空歌单')
                    : undefined,
            });
            setPhase('result');
        } finally {
            taskRef.current = null;
        }
    };

    const confirmImportSession = async (selectedGroupIds: ReadonlySet<string>) => {
        if (!importSession || committingRef.current) return;
        committingRef.current = true;
        const targetNameSnapshot = targetState.kind === 'existing' ? targetState.name : targetState.name.trim();
        try {
            const result = await commitOwnedPlaylistImportSession(importSession, selectedGroupIds);
            if (result.id && targetState.kind === 'new') {
                setTargetState({ kind: 'existing', id: result.id, name: targetNameSnapshot });
            }
            setImportSession(null);
            setOutcome({
                savedId: result.id ?? (targetState.kind === 'existing' ? targetState.id : undefined),
                targetName: targetNameSnapshot,
                result: result.result,
                failures: result.failures,
            });
            setPhase('result');
        } finally {
            committingRef.current = false;
        }
    };

    const abortImportSession = () => {
        if (committingRef.current || !importSession) return;
        const targetNameSnapshot = targetState.kind === 'existing' ? targetState.name : targetState.name.trim();
        const readCount = importSession.read;
        setImportSession(null);
        setOutcome({
            savedId: targetState.kind === 'existing' ? targetState.id : undefined,
            targetName: targetNameSnapshot,
            result: { read: readCount, added: 0, skipped: 0, merged: 0, userMerged: 0, linked: 0, suspected: 0, failed: 0 },
            failures: [],
            cancelled: true,
            cancelReason: targetState.kind === 'existing'
                ? '已取消本次导入，未向歌单写入新歌曲，原有歌单内容保持不变'
                : '已取消本次导入，未写入任何歌曲，也不会创建空歌单',
        });
        setPhase('result');
    };

    const handleBack = () => {
        if (targetSheet) {
            setTargetSheet(null);
            return;
        }
        if (phase === 'running') {
            if (!progressDetail?.committing) taskRef.current?.abort();
            return;
        }
        if (phase === 'confirm') return;
        onClose();
    };

    useModalBackHandler(!targetSheet && phase !== 'confirm', handleBack);

    const progressPercentage = useMemo(() => {
        if (!progressDetail || progressDetail.committing) return null;
        const expected = progressDetail.playlistExpectedTotal;
        if (typeof expected === 'number' && expected > 0 && progressDetail.playlistTotal === 1) {
            return Math.min(100, Math.round((progressDetail.playlistRead / expected) * 100));
        }
        if (progressDetail.playlistTotal > 1) {
            const completed = progressDetail.playlistIndex - 1;
            const inCurrent = typeof expected === 'number' && expected > 0
                ? Math.min(1, progressDetail.playlistRead / expected)
                : 0;
            return Math.min(99, Math.round(((completed + inCurrent) / progressDetail.playlistTotal) * 100));
        }
        return null;
    }, [progressDetail]);

    const outcomeKind = !outcome ? 'success'
        : outcome.cancelled ? 'cancelled'
            : outcome.failures.length > 0 || outcome.result.failed > 0
                ? (outcome.result.added + outcome.result.merged + outcome.result.skipped > 0 ? 'partial' : 'error')
                : 'success';

    const page = (
        <div
            data-folia-keyboard-window="true"
            className="fixed inset-0 z-[138] flex items-center justify-center lg:p-6"
            style={{ background: 'rgba(0, 0, 0, 0.36)' }}
            role="dialog"
            aria-modal="true"
            aria-label="导入歌单"
        >
            <div
                className="flex flex-col w-full h-full lg:max-w-[720px] lg:max-h-[88dvh] lg:rounded-[22px] lg:shadow-2xl overflow-hidden"
                style={{
                    background: tokens.pageBg,
                    color: tokens.text,
                    border: `1px solid ${tokens.border}`,
                }}
            >
                {/* 1. Fixed Top Zone */}
                <header
                    className="shrink-0 px-5 pb-3 border-b"
                    style={{
                        paddingTop: 'max(14px, var(--folia-main-inset-top, env(safe-area-inset-top, 14px)))',
                        borderColor: tokens.border,
                    }}
                >
                    {/* Top Nav Bar */}
                    <div className="flex items-center gap-1" style={{ minHeight: 48 }}>
                        <button
                            type="button"
                            onClick={handleBack}
                            aria-label="返回"
                            className="flex items-center justify-center -ml-3 rounded-xl"
                            style={{ minWidth: 48, minHeight: 48, color: tokens.text }}
                        >
                            <ArrowLeft size={22} />
                        </button>
                        <h1 className="m-0 truncate" style={{ fontSize: 22, fontWeight: 600, lineHeight: '28px', color: tokens.text }}>
                            导入歌单
                        </h1>
                    </div>

                    {phase === 'select' && (
                        <div className="flex flex-col gap-3 mt-1">
                            {/* Target Card */}
                            <button
                                type="button"
                                onClick={() => setTargetSheet('pick')}
                                className="w-full text-left flex items-center justify-between gap-3 px-4 py-3 rounded-[14px] transition-colors"
                                style={{
                                    background: targetValid ? tokens.cardBg : 'var(--ty-ui-warning-surface, rgba(235, 203, 139, 0.14))',
                                    border: `1px solid ${targetValid ? tokens.border : 'var(--ty-ui-warning, rgba(235, 203, 139, 0.45))'}`,
                                }}
                            >
                                <div className="min-w-0 flex-1">
                                    <div style={{ fontSize: 12, color: tokens.muted, lineHeight: '16px' }}>
                                        导入目标{targetState.kind === 'new' ? ' · 将创建新歌单' : ' · 合并到已有歌单'}
                                    </div>
                                    <div className="flex items-center gap-2 mt-1 min-w-0">
                                        {targetState.kind === 'new'
                                            ? <FolderPlus size={18} style={{ color: tokens.accent, flexShrink: 0 }} />
                                            : <ListMusic size={18} style={{ color: tokens.accent, flexShrink: 0 }} />}
                                        <span
                                            className="truncate"
                                            style={{
                                                fontSize: 15,
                                                fontWeight: 600,
                                                color: targetValid ? tokens.text : 'var(--ty-ui-warning, #866018)',
                                            }}
                                        >
                                            {targetDisplayName}
                                        </span>
                                    </div>
                                </div>
                                <ChevronRight size={18} style={{ color: tokens.muted, flexShrink: 0 }} />
                            </button>

                            {/* Horizontal Platform Switcher */}
                            {tabs.length > 0 && (
                                <div className="relative">
                                    <div
                                        ref={tabScrollRef}
                                        onScroll={syncTabFade}
                                        className="flex items-center gap-1.5 overflow-x-auto hide-scrollbar mobile-hide-scrollbar py-0.5"
                                        style={{ scrollbarWidth: 'none' }}
                                        role="tablist"
                                    >
                                        {tabs.map(tab => {
                                            const active = activeTab?.id === tab.id;
                                            const selCount = tabSelectedCounts[tab.id] ?? 0;
                                            return (
                                                <button
                                                    key={tab.id}
                                                    type="button"
                                                    role="tab"
                                                    aria-selected={active}
                                                    onClick={() => setActiveTabId(tab.id)}
                                                    className="shrink-0 flex items-center gap-1.5 rounded-full px-4 transition-colors"
                                                    style={{
                                                        height: 36,
                                                        fontSize: 14,
                                                        fontWeight: active ? 600 : 400,
                                                        background: active ? tokens.accentSoft : 'transparent',
                                                        color: active ? tokens.text : tokens.muted,
                                                    }}
                                                >
                                                    <span>{tab.label}</span>
                                                    {selCount > 0 && (
                                                        <span
                                                            className="px-1.5 rounded-full"
                                                            style={{
                                                                fontSize: 11,
                                                                fontWeight: 600,
                                                                background: tokens.accent,
                                                                color: tokens.primaryBtnText,
                                                            }}
                                                        >
                                                            {selCount}
                                                        </span>
                                                    )}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    {tabFade.left && (
                                        <div
                                            aria-hidden="true"
                                            className="pointer-events-none absolute left-0 top-0 bottom-0 w-5"
                                            style={{ background: `linear-gradient(to right, ${tokens.pageBg}, transparent)` }}
                                        />
                                    )}
                                    {tabFade.right && (
                                        <div
                                            aria-hidden="true"
                                            className="pointer-events-none absolute right-0 top-0 bottom-0 w-5"
                                            style={{ background: `linear-gradient(to left, ${tokens.pageBg}, transparent)` }}
                                        />
                                    )}
                                </div>
                            )}

                            {/* Search Bar for Current Platform */}
                            {activeTab && (
                                <div
                                    className="flex items-center gap-2.5 px-3.5"
                                    style={{
                                        height: 48,
                                        borderRadius: 14,
                                        background: tokens.cardBg,
                                        border: `1px solid ${tokens.border}`,
                                    }}
                                >
                                    <Search size={18} style={{ color: tokens.muted, flexShrink: 0 }} />
                                    <input
                                        type="text"
                                        value={currentQuery}
                                        onChange={e => setQueries(prev => ({ ...prev, [activeTab.id]: e.target.value }))}
                                        placeholder={tabSearchPlaceholder(activeTab.label)}
                                        aria-label={tabSearchPlaceholder(activeTab.label)}
                                        className="flex-1 min-w-0 bg-transparent outline-none"
                                        style={{ fontSize: 15, color: tokens.text }}
                                    />
                                    {currentQuery.length > 0 && (
                                        <button
                                            type="button"
                                            aria-label="清空搜索"
                                            onClick={() => setQueries(prev => ({ ...prev, [activeTab.id]: '' }))}
                                            className="flex items-center justify-center rounded-full"
                                            style={{ minWidth: 36, minHeight: 36, color: tokens.muted }}
                                        >
                                            <X size={16} />
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </header>

                {/* 2. Middle Independently Scrollable Zone */}
                <main className="flex-1 min-h-0 overflow-y-auto px-5">
                    {phase === 'select' && (
                        <div className="pt-3 pb-6 flex flex-col gap-2">
                            {activeTab ? (
                                <>
                                    {/* Platform List Header */}
                                    <div className="flex items-center justify-between gap-2 py-1">
                                        <span className="truncate" style={{ fontSize: 13, fontWeight: 500, color: tokens.muted }}>
                                            {activeTab.label} · {currentFeedState.loading && !currentItems.length
                                                ? '读取中…'
                                                : currentQuery.trim()
                                                    ? `匹配 ${filteredItems.length} 个已加载歌单`
                                                    : `已加载 ${filteredItems.length} 个歌单${currentFeedState.hasMore ? '（下滑可加载更多）' : ''}`}
                                        </span>
                                        {filteredItems.length > 0 && (
                                            <button
                                                type="button"
                                                onClick={toggleSelectAllLoaded}
                                                className="shrink-0 px-2.5 py-1 rounded-lg"
                                                style={{ fontSize: 13, fontWeight: 600, color: tokens.accent }}
                                            >
                                                {currentQuery.trim()
                                                    ? (allFilteredSelected ? '取消全选结果' : '全选当前结果')
                                                    : (allFilteredSelected ? '取消全选已加载' : '全选已加载')}
                                            </button>
                                        )}
                                    </div>

                                    {/* Playlist Rows */}
                                    {filteredItems.map(source => {
                                        const selected = selectedMap.has(source.key);
                                        const cover = importSourceCover(source);
                                        const count = importSourceTrackCount(source);
                                        const sourceLabel = importSourceProviderLabel(source);
                                        const countLabel = typeof count === 'number' ? `${count} 首` : '数量未知';
                                        return (
                                            <button
                                                key={source.key}
                                                type="button"
                                                onClick={() => toggleSource(source)}
                                                aria-pressed={selected}
                                                className="w-full flex items-center gap-3 px-2.5 py-2 rounded-[14px] text-left transition-colors"
                                                style={{
                                                    minHeight: 62,
                                                    background: selected ? tokens.accentSoft : 'transparent',
                                                }}
                                            >
                                                <PlaylistSourceThumb
                                                    cover={cover}
                                                    mutedColor={tokens.muted}
                                                    cardBg={tokens.cardBg}
                                                />
                                                <div className="min-w-0 flex-1">
                                                    <div
                                                        className="truncate"
                                                        style={{
                                                            fontSize: 15,
                                                            fontWeight: selected ? 600 : 500,
                                                            lineHeight: '20px',
                                                            color: tokens.text,
                                                        }}
                                                    >
                                                        {importSourceTitle(source)}
                                                    </div>
                                                    <div
                                                        className="truncate mt-0.5"
                                                        style={{ fontSize: 12, lineHeight: '16px', color: tokens.muted }}
                                                    >
                                                        {`${countLabel} · ${sourceLabel}`}
                                                    </div>
                                                </div>
                                                <div
                                                    className="shrink-0 flex items-center justify-center"
                                                    style={{ width: 32, height: 48 }}
                                                    aria-hidden="true"
                                                >
                                                    <div
                                                        className="flex items-center justify-center rounded-full transition-colors"
                                                        style={{
                                                            width: 22,
                                                            height: 22,
                                                            background: selected ? tokens.accent : 'transparent',
                                                            border: selected ? 'none' : `1.5px solid ${tokens.muted}`,
                                                        }}
                                                    >
                                                        {selected && <Check size={14} strokeWidth={2.5} color={tokens.primaryBtnText} />}
                                                    </div>
                                                </div>
                                            </button>
                                        );
                                    })}

                                    {/* Empty / Loading / Error / Load More */}
                                    {!currentFeedState.loading && !currentFeedState.error && filteredItems.length === 0 && (
                                        <div
                                            className="rounded-[14px] px-4 py-6 text-center"
                                            style={{ background: tokens.cardBg, color: tokens.muted, fontSize: 13 }}
                                        >
                                            {currentQuery.trim() ? '未找到匹配的歌单' : `${activeTab.label}暂无可导入歌单`}
                                        </div>
                                    )}

                                    {currentFeedState.loading && (
                                        <div className="flex items-center justify-center gap-2 py-4" style={{ color: tokens.muted, fontSize: 13 }}>
                                            <Loader2 size={16} className="animate-spin" />
                                            <span>{tabLoadingText(activeTab.label)}</span>
                                        </div>
                                    )}

                                    {currentFeedState.error && (
                                        <div
                                            className="flex items-center justify-between gap-3 rounded-[14px] px-4 py-3 mt-1"
                                            style={{
                                                background: 'var(--ty-ui-danger-surface, rgba(255,138,128,0.12))',
                                                color: 'var(--ty-ui-danger, #AC343D)',
                                            }}
                                        >
                                            <span style={{ fontSize: 13 }}>{currentFeedState.error}</span>
                                            <button
                                                type="button"
                                                onClick={() => void loadTabPage(activeTab, currentFeedState.nextOffset, currentFeedState.items.length > 0)}
                                                className="shrink-0 px-3 py-1.5 rounded-lg"
                                                style={{ fontSize: 12, fontWeight: 600, background: tokens.cardBg, color: tokens.text }}
                                            >
                                                重试
                                            </button>
                                        </div>
                                    )}

                                    {activeTab.kind === 'provider' && currentFeedState.hasMore && !currentFeedState.loading && !currentFeedState.error && (
                                        <div ref={sentinelRef} className="flex justify-center py-2">
                                            <button
                                                type="button"
                                                onClick={() => void loadTabPage(activeTab, currentFeedState.nextOffset, true)}
                                                className="px-4 py-2 rounded-full"
                                                style={{ fontSize: 13, fontWeight: 500, background: tokens.secondaryBtnBg, color: tokens.accent }}
                                            >
                                                加载更多
                                            </button>
                                        </div>
                                    )}
                                </>
                            ) : (
                                <div
                                    className="rounded-[14px] px-4 py-6 text-center mt-2"
                                    style={{ background: tokens.cardBg, color: tokens.muted, fontSize: 13 }}
                                >
                                    暂无已登录的可导入音乐平台，可在下方展开「其他平台」登录账号。
                                </div>
                            )}

                            {/* Compact Collapsible Unlogged Platforms Section */}
                            {unloggedProviders.length > 0 && !currentQuery.trim() && (
                                <div
                                    className="mt-2 rounded-[14px] overflow-hidden"
                                    style={{ background: tokens.cardBg, border: `1px solid ${tokens.border}` }}
                                >
                                    <button
                                        type="button"
                                        onClick={() => setUnloggedOpen(v => !v)}
                                        className="w-full flex items-center justify-between px-4 py-3 text-left"
                                        style={{ minHeight: 48 }}
                                    >
                                        <span style={{ fontSize: 13, fontWeight: 500, color: tokens.muted }}>
                                            其他平台（未登录 · {unloggedProviders.length} 个）
                                        </span>
                                        {unloggedOpen
                                            ? <ChevronDown size={16} style={{ color: tokens.muted }} />
                                            : <ChevronRight size={16} style={{ color: tokens.muted }} />}
                                    </button>
                                    {unloggedOpen && (
                                        <div className="border-t divide-y" style={{ borderColor: tokens.border }}>
                                            {unloggedProviders.map(provider => (
                                                <div
                                                    key={provider.providerId}
                                                    className="flex items-center justify-between px-4 py-2.5"
                                                    style={{ minHeight: 48, borderColor: tokens.border }}
                                                >
                                                    <span style={{ fontSize: 14, color: tokens.text }}>{omni.getProviderLabel(provider.providerId, false)}</span>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            onClose();
                                                            useSettingsModalStore.getState().openSettings('options', 'accounts');
                                                        }}
                                                        className="px-3 py-1.5 rounded-full"
                                                        style={{ fontSize: 12, fontWeight: 600, background: tokens.accentSoft, color: tokens.accent }}
                                                    >
                                                        去登录
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {(phase === 'running' || phase === 'confirm') && (
                        <div className="py-10 flex flex-col items-center text-center gap-4">
                            <div
                                className="flex items-center justify-center rounded-2xl"
                                style={{ width: 56, height: 56, background: tokens.accentSoft, color: tokens.accent }}
                            >
                                <Loader2 size={28} className="animate-spin" />
                            </div>
                            <div className="space-y-1 max-w-md">
                                <div style={{ fontSize: 18, fontWeight: 600, color: tokens.text }}>
                                    {phase === 'confirm'
                                        ? '等待确认重复歌曲'
                                        : progressDetail?.committing ? '正在写入本地歌单库' : '正在导入'}
                                </div>
                                <div style={{ fontSize: 14, color: tokens.accent, fontWeight: 500 }}>
                                    {phase === 'confirm'
                                        ? targetDisplayName
                                        : progressDetail ? `${progressDetail.platformName} · ${progressDetail.playlistName}` : targetDisplayName}
                                </div>
                                <div style={{ fontSize: 13, color: tokens.muted }}>
                                    {phase === 'confirm'
                                        ? `已读取 ${importSession?.read ?? 0} 首 · 请在确认页面处理疑似重复后完成保存`
                                        : progressText || `已读取 ${progressDetail?.totalRead ?? 0} 首`}
                                </div>
                            </div>
                            {phase === 'running' && (
                                <>
                                    <div className="w-full max-w-sm mt-2">
                                        <div className="w-full h-2 rounded-full overflow-hidden" style={{ background: tokens.cardBg }}>
                                            {progressPercentage != null ? (
                                                <div
                                                    className="h-full rounded-full transition-all duration-200"
                                                    style={{ width: `${progressPercentage}%`, background: tokens.accent }}
                                                />
                                            ) : (
                                                <div
                                                    className="h-full w-1/2 rounded-full animate-pulse"
                                                    style={{ background: tokens.accent }}
                                                />
                                            )}
                                        </div>
                                        <div className="flex justify-between mt-1.5" style={{ fontSize: 12, color: tokens.muted }}>
                                            <span>
                                                {progressDetail
                                                    ? `第 ${progressDetail.playlistIndex}/${progressDetail.playlistTotal} 个歌单 · 已读取 ${progressDetail.totalRead} 首`
                                                    : '读取中…'}
                                            </span>
                                            <span>{progressPercentage != null ? `${progressPercentage}%` : '处理中'}</span>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        disabled={Boolean(progressDetail?.committing)}
                                        onClick={() => taskRef.current?.abort()}
                                        className="mt-4 px-6 rounded-[14px] disabled:opacity-45"
                                        style={{
                                            height: 44,
                                            fontSize: 14,
                                            fontWeight: 500,
                                            background: tokens.secondaryBtnBg,
                                            color: tokens.secondaryBtnText,
                                        }}
                                    >
                                        {progressDetail?.committing ? '正在保存，请稍候…' : '取消导入'}
                                    </button>
                                </>
                            )}
                        </div>
                    )}

                    {phase === 'result' && outcome && (() => {
                        const duplicateHandled = outcome.result.skipped + outcome.result.merged + (outcome.result.userMerged ?? 0);
                        const reportedFailureCount = outcome.failures.reduce((sum, item) => sum + (item.count ?? 0), 0);
                        const snapshotFailureCount = Math.max(0, outcome.result.failed - reportedFailureCount);
                        return (
                        <div className="py-6 flex flex-col gap-5">
                            {/* 1. Status Icon + Title */}
                            <div className="flex flex-col items-center text-center gap-2">
                                <div
                                    className="flex items-center justify-center rounded-2xl"
                                    style={{
                                        width: 56,
                                        height: 56,
                                        background: outcomeKind === 'success'
                                            ? 'var(--ty-ui-success-surface, rgba(160,223,192,0.16))'
                                            : outcomeKind === 'partial' || outcomeKind === 'cancelled'
                                                ? 'var(--ty-ui-warning-surface, rgba(243,202,137,0.16))'
                                                : 'var(--ty-ui-danger-surface, rgba(255,138,128,0.16))',
                                        color: outcomeKind === 'success'
                                            ? 'var(--ty-ui-success, #286348)'
                                            : outcomeKind === 'partial' || outcomeKind === 'cancelled'
                                                ? 'var(--ty-ui-warning, #885113)'
                                                : 'var(--ty-ui-danger, #B3261E)',
                                    }}
                                >
                                    {outcomeKind === 'success'
                                        ? <CheckCircle2 size={30} />
                                        : outcomeKind === 'error'
                                            ? <AlertCircle size={30} />
                                            : <AlertTriangle size={30} />}
                                </div>
                                <h2 className="m-0" style={{ fontSize: 20, fontWeight: 600, color: tokens.text }}>
                                    {outcome.cancelled
                                        ? '导入已取消'
                                        : outcomeKind === 'partial'
                                            ? '部分导入完成'
                                            : outcomeKind === 'error'
                                                ? '导入失败'
                                                : '导入完成'}
                                </h2>
                                <p className="m-0" style={{ fontSize: 13, color: tokens.muted }}>
                                    {outcome.cancelled
                                        ? (outcome.cancelReason || '已中止读取，未向歌单写入歌曲，也不会保留空歌单')
                                        : `目标歌单：${outcome.targetName}`}
                                </p>
                            </div>

                            {/* 2. 2×2 Semantic Stats Grid */}
                            <div className="grid grid-cols-2 gap-3">
                                <div
                                    className="rounded-[14px] p-3.5"
                                    style={{ background: 'var(--ty-ui-info-surface, rgba(100,168,232,0.12))' }}
                                >
                                    <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--ty-ui-info, #286695)', fontVariantNumeric: 'tabular-nums' }}>
                                        {outcome.result.read}
                                    </div>
                                    <div style={{ fontSize: 12, color: tokens.muted, marginTop: 2 }}>读取歌曲</div>
                                </div>
                                <div
                                    className="rounded-[14px] p-3.5"
                                    style={{ background: 'var(--ty-ui-success-surface, rgba(51,114,102,0.12))' }}
                                >
                                    <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--ty-ui-success, #337266)', fontVariantNumeric: 'tabular-nums' }}>
                                        {outcome.result.added}
                                    </div>
                                    <div style={{ fontSize: 12, color: tokens.muted, marginTop: 2 }}>新增歌曲</div>
                                </div>
                                <div
                                    className="rounded-[14px] p-3.5"
                                    style={{ background: 'var(--ty-ui-warning-surface, rgba(134,96,24,0.12))' }}
                                >
                                    <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--ty-ui-warning, #866018)', fontVariantNumeric: 'tabular-nums' }}>
                                        {duplicateHandled}
                                    </div>
                                    <div style={{ fontSize: 12, color: tokens.muted, marginTop: 2 }}>重复处理</div>
                                </div>
                                <div
                                    className="rounded-[14px] p-3.5"
                                    style={{ background: 'var(--ty-ui-danger-surface, rgba(172,52,61,0.12))' }}
                                >
                                    <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--ty-ui-danger, #AC343D)', fontVariantNumeric: 'tabular-nums' }}>
                                        {outcome.result.failed}
                                    </div>
                                    <div style={{ fontSize: 12, color: tokens.muted, marginTop: 2 }}>导入失败</div>
                                </div>
                            </div>

                            {/* 3. Expandable Detailed Breakdown */}
                            <div
                                className="rounded-[14px] overflow-hidden"
                                style={{ background: tokens.cardBg, border: `1px solid ${tokens.border}` }}
                            >
                                <button
                                    type="button"
                                    onClick={() => setDetailsExpanded(v => !v)}
                                    className="w-full flex items-center justify-between px-4 py-3 text-left"
                                    style={{ minHeight: 48 }}
                                >
                                    <span style={{ fontSize: 14, fontWeight: 500, color: tokens.text }}>查看详细结果</span>
                                    {detailsExpanded
                                        ? <ChevronDown size={18} style={{ color: tokens.muted }} />
                                        : <ChevronRight size={18} style={{ color: tokens.muted }} />}
                                </button>
                                {detailsExpanded && (
                                    <div className="px-4 pb-3 pt-1 border-t flex flex-col gap-2" style={{ borderColor: tokens.border, fontSize: 13 }}>
                                        <div className="flex justify-between">
                                            <span style={{ color: tokens.muted }}>同来源精确重复跳过</span>
                                            <span style={{ color: tokens.text, fontWeight: 500 }}>{outcome.result.skipped} 首</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span style={{ color: tokens.muted }}>高置信度自动合并</span>
                                            <span style={{ color: tokens.text, fontWeight: 500 }}>{outcome.result.merged} 首</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span style={{ color: tokens.muted }}>用户确认合并</span>
                                            <span style={{ color: tokens.text, fontWeight: 500 }}>{outcome.result.userMerged ?? 0} 首</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span style={{ color: tokens.muted }}>新增关联来源</span>
                                            <span style={{ color: tokens.text, fontWeight: 500 }}>{outcome.result.linked} 个来源</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span style={{ color: tokens.muted }}>保留疑似重复</span>
                                            <span style={{ color: tokens.text, fontWeight: 500 }}>{outcome.result.suspected} 首</span>
                                        </div>
                                        {(outcome.failures.length > 0 || snapshotFailureCount > 0) && (
                                            <div className="pt-2 border-t flex flex-col gap-1.5" style={{ borderColor: tokens.border }}>
                                                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ty-ui-danger, #AC343D)' }}>
                                                    失败明细
                                                </div>
                                                {outcome.failures.map(item => (
                                                    <div key={item.key + item.reason} style={{ fontSize: 12, color: tokens.muted }}>
                                                        {item.name} · {item.reason}{item.count != null ? `（${item.count} 首）` : ''}
                                                    </div>
                                                ))}
                                                {snapshotFailureCount > 0 && (
                                                    <div style={{ fontSize: 12, color: tokens.muted }}>
                                                        部分歌曲缺少有效曲目或来源信息，未能写入（{snapshotFailureCount} 首）
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                        );
                    })()}
                </main>

                {/* 3. Fixed Bottom Operation Bar */}
                {phase === 'select' && (
                    <footer
                        className="shrink-0 px-5 pt-3 border-t"
                        style={{
                            borderColor: tokens.border,
                            background: tokens.elevatedBg,
                            paddingBottom: 'max(16px, var(--folia-main-inset-bottom, env(safe-area-inset-bottom, 16px)))',
                        }}
                    >
                        <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                                <div style={{ fontSize: 15, fontWeight: 500, color: tokens.text }}>智能去重</div>
                                <div style={{ fontSize: 12, color: tokens.muted, marginTop: 2 }}>
                                    相同录音合并，保留不同版本及音乐来源
                                </div>
                            </div>
                            <button
                                type="button"
                                role="switch"
                                aria-checked={smart}
                                aria-label="智能去重"
                                onClick={() => setSmart(!smart)}
                                className="shrink-0 rounded-full p-0.5 transition-colors"
                                style={{
                                    width: 46,
                                    height: 28,
                                    background: smart ? tokens.accent : tokens.border,
                                }}
                            >
                                <div
                                    className="rounded-full bg-white shadow-sm transition-transform"
                                    style={{
                                        width: 24,
                                        height: 24,
                                        transform: smart ? 'translateX(18px)' : 'translateX(0px)',
                                    }}
                                />
                            </button>
                        </div>

                        <div className="flex items-center justify-between mt-3" style={{ fontSize: 12, color: tokens.muted }}>
                            <span>已选 {selectedList.length} 个歌单</span>
                            <span>
                                {selectedList.length === 0
                                    ? '预计 0 首（去重前）'
                                    : `预计 ${estimatedStats.known} 首（去重前）${estimatedStats.unknown > 0 ? ` · ${estimatedStats.unknown} 个数量未知` : ''}`}
                            </span>
                        </div>

                        {selectedList.length > 0 && !targetValid && (
                            <button
                                type="button"
                                onClick={() => setTargetSheet('form')}
                                className="w-full text-left mt-2 px-3 py-2 rounded-xl"
                                style={{
                                    fontSize: 12,
                                    background: 'var(--ty-ui-warning-surface, rgba(235, 203, 139, 0.14))',
                                    color: 'var(--ty-ui-warning, #866018)',
                                }}
                            >
                                请点击此处设置新歌单名称后再开始导入
                            </button>
                        )}

                        <button
                            type="button"
                            disabled={!selectedList.length || !targetValid}
                            onClick={() => void startImport()}
                            className="w-full mt-2.5 flex items-center justify-center rounded-[14px] disabled:opacity-40 transition-opacity"
                            style={{
                                height: 48,
                                fontSize: 15,
                                fontWeight: 600,
                                background: tokens.primaryBtnBg,
                                color: tokens.primaryBtnText,
                            }}
                        >
                            开始导入
                        </button>
                    </footer>
                )}

                {phase === 'result' && outcome && (
                    <footer
                        className="shrink-0 px-5 pt-3 border-t flex flex-col gap-2"
                        style={{
                            borderColor: tokens.border,
                            background: tokens.elevatedBg,
                            paddingBottom: 'max(16px, var(--folia-main-inset-bottom, env(safe-area-inset-bottom, 16px)))',
                        }}
                    >
                        {outcome.failures.some(f => selectedMap.has(f.key)) && (
                            <button
                                type="button"
                                onClick={() => {
                                    const retrySources = outcome.failures.flatMap(f => {
                                        const found = selectedMap.get(f.key);
                                        return found ? [found] : [];
                                    });
                                    if (retrySources.length) void startImport(retrySources);
                                }}
                                className="w-full flex items-center justify-center rounded-[14px]"
                                style={{
                                    height: 44,
                                    fontSize: 14,
                                    fontWeight: 600,
                                    background: 'var(--ty-ui-warning-surface, rgba(235, 203, 139, 0.16))',
                                    color: 'var(--ty-ui-warning, #866018)',
                                }}
                            >
                                重试失败歌单
                            </button>
                        )}
                        {outcome.savedId && (
                            <button
                                type="button"
                                onClick={() => {
                                    const id = outcome.savedId!;
                                    onClose();
                                    onOpenPlaylist?.(id);
                                }}
                                className="w-full flex items-center justify-center rounded-[14px]"
                                style={{
                                    height: 48,
                                    fontSize: 15,
                                    fontWeight: 600,
                                    background: tokens.primaryBtnBg,
                                    color: tokens.primaryBtnText,
                                }}
                            >
                                查看歌单
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={onClose}
                            className="w-full flex items-center justify-center rounded-[14px]"
                            style={{
                                height: 44,
                                fontSize: 14,
                                fontWeight: 500,
                                background: tokens.secondaryBtnBg,
                                color: tokens.secondaryBtnText,
                            }}
                        >
                            完成
                        </button>
                    </footer>
                )}
            </div>

            {/* Target Picker & New Playlist Form Sheet */}
            <OperationPanel
                id="owned-import-target"
                panel={targetSheet === 'pick' ? {
                    title: '选择导入目标',
                    dragHandle: true,
                    blocks: [{
                        id: 'targets',
                        kind: 'actions',
                        items: [
                            { id: 'create-new', label: '新建自建歌单', icon: 'plus', disclosure: true },
                            ...owned.map(playlist => ({
                                id: 'existing:' + playlist.id,
                                label: playlist.name,
                                hint: `${playlist.trackCount} 首`,
                                icon: 'list-music',
                                selected: targetState.kind === 'existing' && targetState.id === playlist.id,
                            })),
                        ],
                    }],
                } : targetSheet === 'form' ? {
                    title: '新建自建歌单',
                    subtitle: '完成选择后随导入一并创建，不会提前生成空歌单',
                    dragHandle: true,
                    blocks: [{
                        id: 'target-form',
                        kind: 'form',
                        fields: [
                            {
                                id: 'name',
                                label: '歌单名称',
                                value: targetState.kind === 'new' ? targetState.name : '',
                                placeholder: '输入歌单名称',
                                required: true,
                            },
                            {
                                id: 'description',
                                label: '简介（选填）',
                                value: targetState.kind === 'new' ? targetState.description : '',
                                placeholder: '添加歌单简介',
                                multiline: true,
                            },
                        ],
                        submitLabel: '确定',
                    }],
                } : null}
                onClose={() => setTargetSheet(null)}
                onAction={(actionId, payload) => {
                    if (actionId === 'create-new') {
                        setTargetSheet('form');
                        return;
                    }
                    if (actionId.startsWith('existing:')) {
                        const playlistId = actionId.slice(9);
                        const match = owned.find(item => item.id === playlistId);
                        if (match) setTargetState({ kind: 'existing', id: match.id, name: match.name });
                        setTargetSheet(null);
                        return;
                    }
                    if (actionId === 'target-form') {
                        const { name, description } = parseFormPayload(payload?.text);
                        if (!name.trim()) return;
                        setTargetState(prev => ({
                            kind: 'new',
                            name: name.trim(),
                            description: description.trim(),
                            coverUrl: prev.kind === 'new' ? prev.coverUrl : undefined,
                        }));
                        setTargetSheet(null);
                    }
                }}
            />
            {phase === 'confirm' && importSession && (
                <OwnedPlaylistSelectionPage
                    id={importSession.staged.playlistId}
                    mode="import-dedup"
                    playlist={importSession.staged.previewPlaylist}
                    rows={importSession.staged.stagedRows}
                    importSession={importSession}
                    onConfirmImport={confirmImportSession}
                    onAbortImport={abortImportSession}
                    onClose={abortImportSession}
                />
            )}
        </div>
    );

    return typeof document !== 'undefined' ? createPortal(page, document.body) : null;
}
