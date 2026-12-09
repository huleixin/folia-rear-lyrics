import OperationPanel from '../../shared/OperationPanel';
import type { NativePanelModel, NativePanelActionRow } from '../../../types/nativePanels';
import { getProviderSongMetadata } from '../../../services/onlineMusic/songMetadata';
import { songActionBlocks, songPanelHeader } from '../../shared/songOperationMenu';
import { canResolveSongCatalogRef } from '../../../services/onlineMusic/catalogRefs';
import { isSongUnavailable } from '../../../services/onlineMusic/songAvailability';
import {useInterfaceLight} from '../../../hooks/useInterfaceAppearance';
import {isAndroidNativeRuntime} from '../../../utils/platform';
import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, Loader2, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import type { LocalPlaylist, LocalSong, Theme, UnifiedSong } from '../../../types';
import type { LocalLibraryCatalogSnapshot } from '../../../hooks/useLocalLibraryCatalog';
import type { MediaId } from '../../../types/onlineMusic';
import type { GridViewCollectionDescriptor } from '../../../library/core/contracts/collection';
import type { SearchAlbumHit, SearchArtistHit, SearchPlaylistHit, SearchSuggestions } from '../../../types/search';
import { type SearchResultTab, type SearchSource, updateLocalSearchScope, useSearchNavigationStore } from '../../../stores/useSearchNavigationStore';
import { useAppViewStore } from '../../../stores/useAppViewStore';
import { exploreCapabilities, useSearchExploreStore, type ExploreKind } from '../../../stores/useSearchExploreStore';
import SearchResultsList from './SearchResultsList';
import SearchLanding from './SearchLanding';
import SearchSuggestionsPanel from './SearchSuggestions';
import SearchOverview from './SearchOverview';
import { SearchAlbumRow, SearchArtistRow, SearchCategoryStatus, SearchPlaylistRow } from './SearchCollections';
import { useLocalSearchSuggestions } from './useLocalSearchSuggestions';
import { useSearchSettingsStore } from '../../../stores/useSearchSettingsStore';
import { useSearchSuggestions } from './useSearchSuggestions';
import { useVisualViewport } from './useVisualViewport';
import { buildSearchCollectionDescriptor } from './searchCollectionOpen';
import { useCollectionNavigationStore } from '../../../stores/useCollectionNavigationStore';
import { useOnlineProviderAccountStore } from '../../../stores/useOnlineProviderAccountStore';
import { searchableSources } from '../../../stores/useSearchSettingsStore';
import type { LibraryAccountController } from '../../../library/core/contracts/account';
import { useSearchHistoryStore } from '../../../stores/useSearchHistoryStore';
import { omni } from '../../../services/onlineMusic/omni';
import { getNavidromeConfig } from '../../../services/navidromeService';
import { hasBlockingWindow } from '../../../utils/keyboardTargets';
import { NATIVE_FIRST } from '../../../services/nativePages';
import { useNativeSearchPage } from './useNativeSearchPage';
import { primarySearchSong } from './nativeSearchSongs';
import { resolveSearchSourceAction, SEARCH_SOURCE_BACK, searchSourceChoicePanel, type SearchSourceChoice } from './searchSourcePanel';
import { canFavoriteSong, toggleFavoriteSong } from '../../../services/library/songActions';
import {
    resolveOptimisticFavorite,
    useOptimisticFavoriteStore,
} from '../../../services/library/optimisticFavorites';
import { useLibraryStore } from '../../../stores/useLibraryStore';
import { resolveNavidromePlaybackCarrier } from '../../../utils/appPlaybackGuards';
import { useOwnedPlaylistSettings } from '../../../services/ownedPlaylistService';
import { openAddToPlaylistForSong } from '../../../stores/useAddToPlaylistStore';
import { setStatusMessage } from '../../../stores/useStatusMessageStore';
import { getPlaybackSourceRef } from '../../../utils/appPlaybackGuards';
import './searchWorkspace.css';

// src/components/app/search/SearchWorkspace.tsx
// 听屿综合搜索：未输入 → 历史/热门；输入中 → 实时联想；提交后 → 综合/单曲/歌手/歌单/专辑。
// 单曲结果仍走 useSearchNavigationStore（原有分页、历史、缓存与播放动作不变），
// 其余分类由 useSearchExploreStore 独立加载，一个失败不会清空整页。

type SearchWorkspaceProps = {
    theme: Theme;
    isDaylight: boolean;
    onClose: () => void;
    onSubmitSearch: (source?: SearchSource, reuse?: boolean) => void;
    onLoadMore: () => void;
    onPlayTrack: (track: UnifiedSong) => void;
    onAddTrackToQueue: (track: UnifiedSong) => void;
    onOpenArtist: (track: UnifiedSong, artistName: string, artistId?: MediaId, entityId?: string) => void;
    onOpenAlbum: (track: UnifiedSong, albumName: string, albumId?: MediaId, entityId?: string) => void;
    resolveTrackDisplay?: (track: UnifiedSong) => UnifiedSong;
    /** 打开歌手 / 专辑 / 歌单集合页；沿用资料库的集合视图。 */
    onOpenSearchCollection: (descriptor: GridViewCollectionDescriptor) => void;
    /** 本地歌单搜索需要读当前歌单目录。 */
    localPlaylists: readonly LocalPlaylist[];
    localSongs?: readonly LocalSong[];
    localLibraryCatalog: LocalLibraryCatalogSnapshot;
    account?: LibraryAccountController;
};


const TAB_LABEL: Record<SearchResultTab, string> = {
    overview: 'search.tabOverview',
    song: 'search.tabSong',
    artist: 'search.tabArtist',
    playlist: 'search.tabPlaylist',
    album: 'search.tabAlbum',
};

/** 稳定引用：选择器每次返回新数组会让 zustand 认为状态一直在变。 */
const EMPTY_TERMS: string[] = [];
const EMPTY_LOCAL: LocalSong[] = [];

const SearchWorkspace: React.FC<SearchWorkspaceProps> = ({
    theme: _theme,
    isDaylight: stageDaylight,
    onClose,
    onSubmitSearch,
    onLoadMore,
    onPlayTrack,
    onAddTrackToQueue,
    onOpenArtist,
    onOpenAlbum,
    resolveTrackDisplay,
    onOpenSearchCollection,
    localPlaylists,
    localSongs=EMPTY_LOCAL,
    localLibraryCatalog,
    account,
}) => {
    const interfaceLight=useInterfaceLight();
    const isDaylight=isAndroidNativeRuntime()?interfaceLight:stageDaylight;
    const { t } = useTranslation();
    const {
        searchQuery, searchSourceTab, searchResults, isSearchOpen, isSearching,
        isLoadingMore, searchError, hasMore, scrollTop, setSearchQuery, setSearchScrollTop, sourcePages, resultTab, selectResultTab: setTab,
    } = useSearchNavigationStore(useShallow(state => ({
        searchQuery: state.searchQuery,
        searchSourceTab: state.searchSourceTab,
        searchResults: state.searchResults,
        sourcePages: state.sourcePages,
        isSearchOpen: state.isSearchOpen,
        isSearching: state.isSearching,
        isLoadingMore: state.isLoadingMore,
        searchError: state.searchError,
        hasMore: state.hasMore,
        scrollTop: state.scrollTop,
        setSearchQuery: state.setSearchQuery,
        setSearchScrollTop: state.setSearchScrollTop,
        resultTab: state.resultTab,
        selectResultTab: state.selectResultTab,
    })));
    const { artists, albums, playlists } = useSearchExploreStore(useShallow(state => ({
        artists: state.artists, albums: state.albums, playlists: state.playlists,
    })));
    const hasCollection = useCollectionNavigationStore(state => Boolean(state.snapshot?.stack.length));
    const coveredByPlayer = useAppViewStore(state => NATIVE_FIRST && state.view === 'player');
    const registryVersion = useSyncExternalStore(omni.subscribeProviders, omni.getProviderRegistryVersion, () => 0);
    const sources = useMemo<SearchSource[]>(() => ['aggregate', ...searchableSources(), 'navidrome'], [registryVersion]);
    // 当原保存的扩展音源暂未注册或被停用时，仅做运行时临时回退至综合搜索，绝不篡改用户已持久化的真实偏好。
    const effectiveSource = useMemo<SearchSource>(
        () => (sources.includes(searchSourceTab) ? searchSourceTab : 'aggregate'),
        [sources, searchSourceTab],
    );
    const capabilities = useMemo(() => exploreCapabilities(effectiveSource), [effectiveSource, registryVersion]);
    const viewport = useVisualViewport();
    const sourceNeedsSetup = effectiveSource === 'navidrome' && !getNavidromeConfig();

    const [mode, setMode] = useState<'landing' | 'suggest' | 'results'>(
        searchResults && searchQuery.trim() ? 'results' : searchQuery.trim() ? 'suggest' : 'landing',
    );
    const [composing, setComposing] = useState(false);
    const [trackPanel, setTrackPanel] = useState<
        | { kind: 'sources'; choice: SearchSourceChoice }
        | { kind: 'menu'; song: UnifiedSong; parent?: { choice: SearchSourceChoice; index: number } }
        | null
    >(null);
    const sourceVisit = useRef(0);
    const floatingMenuSong = trackPanel?.kind === 'menu' ? trackPanel.song : null;
    const menuAccount = useOnlineProviderAccountStore(state => {
        const source = floatingMenuSong && getPlaybackSourceRef(floatingMenuSong);
        return source?.kind === 'online' ? state.accounts[source.providerId] : undefined;
    });
    const [clearHistorySource,setClearHistorySource]=useState<SearchSource|null>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    // Reopening an empty search must not retain the previous result tabs or mode.
    useEffect(() => {
        if (!isSearchOpen) { useSearchExploreStore.getState().reset(); setClearHistorySource(null); return; }
        const snapshot = useSearchNavigationStore.getState();
        setMode(!snapshot.searchQuery.trim() ? 'landing' : snapshot.searchResults || snapshot.isSearching ? 'results' : 'suggest');
    }, [isSearchOpen]);
    useEffect(() => { setTrackPanel(null); }, [isSearchOpen, hasCollection, coveredByPlayer, effectiveSource, searchQuery, resultTab]);

    const results = useMemo(() => {
        const raw = searchResults || [];
        return resolveTrackDisplay ? raw.map(resolveTrackDisplay) : raw;
    }, [resolveTrackDisplay, searchResults]);

    const onlineSuggestions = useSearchSuggestions({
        query: searchQuery,
        source: effectiveSource,
        enabled: mode === 'suggest' && !composing && isSearchOpen,
    });

    const includeLocal=useSearchSettingsStore(s=>!s.disabled.includes('local'));
    const localSuggestions=useLocalSearchSuggestions(localSongs,searchQuery,mode==='suggest'&&!composing&&isSearchOpen&&(effectiveSource==='local'||effectiveSource==='aggregate'&&includeLocal));
    const suggestionState={...onlineSuggestions,items:[...localSuggestions,...onlineSuggestions.items.filter(item=>item.kind!=='keyword'||!localSuggestions.some(local=>local.kind==='keyword'&&local.text.toLocaleLowerCase()===item.text.toLocaleLowerCase()))].slice(0,16)};

    // 空关键词永远是「默认页」，不依赖 mode：autoFocus、清除、返回搜索等路径都可能把 mode 留在别处。
    const showLanding = !searchQuery.trim();
    const historyMatches = useSearchHistoryStore(state => state.terms[effectiveSource] ?? EMPTY_TERMS)
        .filter(term => term && term !== searchQuery.trim() && term.toLowerCase().includes(searchQuery.trim().toLowerCase()))
        .slice(0, 4);

    const deps = useMemo(() => ({ localPlaylists, localSongs, localLibraryCatalog }), [localLibraryCatalog, localPlaylists, localSongs]);
    useEffect(() => updateLocalSearchScope(localSongs, localLibraryCatalog), [localSongs, localLibraryCatalog]);

    const submit = useCallback((query?: string, source?: SearchSource) => {
        const nextQuery = (query ?? useSearchNavigationStore.getState().searchQuery).trim();
        const rawSource = source ?? effectiveSource;
        const nextSource = sources.includes(rawSource) ? rawSource : 'aggregate';
        if (!nextQuery) return;
        setMode('results');
        setSearchQuery(nextQuery);
        onSubmitSearch(nextSource);
        if (nextSource !== 'navidrome' || getNavidromeConfig()) void useSearchExploreStore.getState().submit({ query: nextQuery, source: nextSource, deps });
        // 收起输入法，把整屏留给结果；重新点击输入框会回到联想状态。
        inputRef.current?.blur();
    }, [deps, effectiveSource, onSubmitSearch, setSearchQuery, sources]);

    const switchSource = useCallback((source: SearchSource) => {
        const current = useSearchNavigationStore.getState();
        if (source === current.preferredSearchSource && source === current.searchSourceTab) return;
        const query = current.searchQuery.trim();
        current.selectSearchSource(source);
        if (!query || mode !== 'results' || source === 'navidrome' && !getNavidromeConfig()) {
            useSearchExploreStore.getState().reset();
            if (query && mode === 'results') onSubmitSearch(source, true);
            return;
        }
        onSubmitSearch(source, true);
        void useSearchExploreStore.getState().submit({ query, source, deps, reuse: true });
    }, [deps, mode, onSubmitSearch]);

    const openHit = useCallback((kind: 'artist' | 'album' | 'playlist', hit: SearchArtistHit | SearchAlbumHit | SearchPlaylistHit) => {
        const descriptor = buildSearchCollectionDescriptor(kind, hit, localPlaylists, localSongs, localLibraryCatalog);
        if (descriptor) onOpenSearchCollection(descriptor);
    }, [localLibraryCatalog, localPlaylists, localSongs, onOpenSearchCollection]);

    const getSourceLabel = (source: SearchSource) => {
        if (source === 'aggregate') return t('search.sourceAggregate', { defaultValue: '综合搜索' });
        if (source === 'local') return t('search.sourceLocal');
        if (source === 'navidrome') return t('search.sourceNavidrome');
        return omni.getProviderLabel(source);
    };

    const visibleTabs = useMemo<SearchResultTab[]>(() => [
        'overview', 'song',
        ...(['artist', 'playlist', 'album'] as const).filter(kind => !sourceNeedsSetup && capabilities[kind]),
    ], [capabilities, sourceNeedsSetup]);

    const tab = visibleTabs.includes(resultTab) ? resultTab : 'overview';

    useEffect(() => {
        if (!isSearchOpen || hasCollection || coveredByPlayer) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && !event.defaultPrevented && !hasBlockingWindow()) {
                event.preventDefault();
                onClose();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [coveredByPlayer, hasCollection, isSearchOpen, onClose]);

    const exploreCategory = tab === 'artist' ? artists : tab === 'album' ? albums : playlists;
    const loadMoreExplore = () => {
        if (tab === 'artist' || tab === 'album' || tab === 'playlist') {
            void useSearchExploreStore.getState().loadMore(tab, deps);
        }
    };

    const rootRef=useRef<HTMLElement>(null);
    const native=useNativeSearchPage({root:rootRef,active:isSearchOpen&&!hasCollection,query:searchQuery,source:effectiveSource,
        mode,tab,tabs:visibleTabs,sources,results,searching:isSearching,loadingMore:isLoadingMore,error:searchError,
        hasMore,needsSetup:sourceNeedsSetup,sourcePages,artists,albums,playlists,suggestions:suggestionState,historyMatches,
        clearHistory:()=>setClearHistorySource(effectiveSource),
        close:onClose,change:(text,composing)=>{setComposing(composing);useSearchExploreStore.getState().reset();setSearchQuery(text);setMode(text.trim()?'suggest':'landing')},
        submit,selectTab:setTab,switchSource,sourceLabel:getSourceLabel,loadMore:onLoadMore,loadExplore:kind=>{void useSearchExploreStore.getState().loadMore(kind,deps)},
        openHit,play:onPlayTrack,openMenu:song=>setTrackPanel({kind:'menu',song}),
        chooseSources:group=>setTrackPanel({kind:'sources',choice:{visit:++sourceVisit.current,titleSong:primarySearchSong(group),songs:[...group.sources]}})});

    const optimisticFavorites = useOptimisticFavoriteStore(state => state.overrides);
    const starredNavidromeSongIds = useLibraryStore(state => state.starredNavidromeSongIds);

    const resolveSearchSongLiked = useCallback((song: UnifiedSong): boolean => {
        const source = getPlaybackSourceRef(song);
        let baseLiked = false;
        if (source.kind === 'local') {
            baseLiked = localPlaylists.some(playlist => playlist.isFavorite && playlist.songIds.includes(String(source.mediaId)));
        } else if (source.kind === 'navidrome') {
            const songId = resolveNavidromePlaybackCarrier(song)?.navidromeData.id ?? String(source.mediaId);
            baseLiked = starredNavidromeSongIds.has(songId);
        } else {
            baseLiked = omni.isSongLiked(song);
        }
        return resolveOptimisticFavorite(song, baseLiked, optimisticFavorites);
    }, [localPlaylists, optimisticFavorites, starredNavidromeSongIds]);

    const searchMenuPanel = useMemo((): NativePanelModel | null => {
        if (trackPanel?.kind === 'sources') return searchSourceChoicePanel(trackPanel.choice, t);
        if (!floatingMenuSong) return null;
        const parent = trackPanel?.kind === 'menu' ? trackPanel.parent : undefined;
        const song = floatingMenuSong;
        const meta = getProviderSongMetadata(song);
        const unavailable = isSongUnavailable(song);
        const items: NativePanelActionRow[] = [
            { id: 'play', label: t('search.playTrack'), icon: 'play-circle', disabled: unavailable },
            { id: 'queue', label: t('navidrome.addToQueue'), icon: 'list-plus', disabled: unavailable },
        ];
        const source = getPlaybackSourceRef(song);
        if (canFavoriteSong(song)) {
            const liked = resolveSearchSongLiked(song);
            items.push({ id: 'favorite', label: t(liked ? 'player.unlike' : 'player.like'), icon: 'heart', selected: liked });
        }
        if (useOwnedPlaylistSettings.getState().enabled || source.kind === 'local' || source.kind === 'navidrome' || source.kind === 'online' && omni.canAddSongToPlaylist(song)) {
            items.push({ id: 'playlist', label: t('localMusic.addToPlaylist'), icon: 'list-plus' });
        }
        meta.artists.filter(a => song.isLocal ? a.entityId : song.isNavidrome ? song.navidromeData?.artistId : canResolveSongCatalogRef(song, 'artist', a)).forEach((a, index) => {
            items.push({ id: 'artist:' + index, label: t('search.tabArtist') + ' · ' + a.name, icon: 'user' });
        });
        const album = meta.album;
        if (album?.name && (song.isLocal ? album.entityId : song.isNavidrome ? song.navidromeData?.albumId : canResolveSongCatalogRef(song, 'album', album))) {
            items.push({ id: 'album', label: t('search.tabAlbum') + ' · ' + album.name, icon: 'disc-2' });
        }
        return {
            ...songPanelHeader(song),
            kind: 'sheet',
            ...(parent ? { navigationKey: 'menu:' + parent.choice.visit + ':' + parent.index, backAction: SEARCH_SOURCE_BACK } : {}),
            blocks: songActionBlocks(items),
        };
    }, [trackPanel, floatingMenuSong, resolveSearchSongLiked, t, menuAccount]);

    const handleSearchMenuAction = useCallback((actionId: string) => {
        if (trackPanel?.kind === 'sources') {
            const action = resolveSearchSourceAction(trackPanel.choice, actionId);
            if (!action) return;
            if (action.kind === 'menu') {
                setTrackPanel({ kind: 'menu', song: action.song, parent: { choice: trackPanel.choice, index: action.index } });
            } else {
                setTrackPanel(null);
                onPlayTrack(action.song);
            }
            return;
        }
        if (!floatingMenuSong) return;
        const parent = trackPanel?.kind === 'menu' ? trackPanel.parent : undefined;
        if (actionId === SEARCH_SOURCE_BACK) {
            if (parent) setTrackPanel({ kind: 'sources', choice: parent.choice });
            return;
        }
        const song = floatingMenuSong;
        const meta = getProviderSongMetadata(song);
        setTrackPanel(parent && (actionId === 'favorite' || actionId === 'queue') ? { kind: 'sources', choice: parent.choice } : null);
        if (actionId === 'play') {
            if (!isSongUnavailable(song)) onPlayTrack(song);
        } else if (actionId === 'queue') {
            if (!isSongUnavailable(song)) onAddTrackToQueue(song);
        } else if (actionId === 'playlist') {
            openAddToPlaylistForSong(song);
        } else if (actionId === 'favorite') {
            const currentLiked = resolveSearchSongLiked(song);
            const expectedNext = !currentLiked;
            let task: Promise<boolean>;
            try {
                task = toggleFavoriteSong(song, { currentLiked });
            } catch (error) {
                const detail = error instanceof Error && error.message ? error.message : '';
                setStatusMessage({ type: 'error', text: detail ? `${t('status.likeFailed')} (${detail})` : t('status.likeFailed') });
                return;
            }
            setStatusMessage({ type: 'success', text: t(expectedNext ? 'status.liked' : 'status.unliked') });
            void task.catch(error => {
                const detail = error instanceof Error && error.message ? error.message : '';
                setStatusMessage({
                    type: 'error',
                    text: detail ? `${t('status.likeFailed')} (${detail})` : t('status.likeFailed'),
                });
            });
        } else if (actionId.startsWith('artist:')) {
            const index = Number(actionId.slice(7));
            const validArtists = meta.artists.filter(a => song.isLocal ? a.entityId : song.isNavidrome ? song.navidromeData?.artistId : canResolveSongCatalogRef(song, 'artist', a));
            const targetArtist = validArtists[index];
            if (targetArtist) onOpenArtist(song, targetArtist.name, targetArtist.id, targetArtist.entityId);
        } else if (actionId === 'album') {
            const album = meta.album;
            if (album) onOpenAlbum(song, album.name, album.id, album.entityId);
        }
    }, [trackPanel, floatingMenuSong, resolveSearchSongLiked, onPlayTrack, onAddTrackToQueue, onOpenArtist, onOpenAlbum, t]);

    return (
        <AnimatePresence>
            {isSearchOpen && (
                <motion.section
                    ref={rootRef}
                    data-folia-search-workspace="true"
                    data-testid="tingyu-search-workspace"
                    data-mode={mode}
                    data-tabs={visibleTabs.join(',')}
                    initial={NATIVE_FIRST?false:{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 20 }}
                    transition={{ duration: NATIVE_FIRST?0:0.2, ease: 'easeOut' }}
                    className="ty-search"
                    data-light={isDaylight ? 'true' : undefined}
                    data-keyboard={viewport.keyboardOpen ? 'true' : undefined}
                    style={{
                        '--ty-accent': isDaylight ? '#22775a' : '#9fe0c4',
                        '--ty-z': hasCollection ? 5 : 50,
                        ...(viewport.height > 0 ? { height: viewport.height, top: viewport.offsetTop, bottom: 'auto' } : {}),
                    } as React.CSSProperties}
                >
                    {!native&&<><header className="ty-search-head">
                        <div className="ty-search-bar">
                            <form
                                className="ty-search-field"
                                role="search"
                                onSubmit={(event) => { event.preventDefault(); if (!composing) submit(); }}
                            >
                                {isSearching && mode === 'results'
                                    ? <Loader2 className="animate-spin" size={17} />
                                    : <Search size={17} />}
                                <input
                                    ref={inputRef}
                                    value={searchQuery}
                                    onChange={(event) => {
                                        useSearchExploreStore.getState().reset();
                                        setSearchQuery(event.target.value);
                                        setMode(event.target.value.trim() ? 'suggest' : 'landing');
                                    }}
                                    // 主动点按才回到联想。挂载时的 autoFocus 不算；输入框已经聚焦时再点一次
                                    // 不会触发 focus 事件，所以判断放在 pointerdown 上。
                                    onPointerDown={() => {
                                        if (searchQuery.trim()) setMode('suggest');
                                    }}
                                    onCompositionStart={() => setComposing(true)}
                                    onCompositionEnd={(event) => {
                                        setComposing(false);
                                        setSearchQuery(event.currentTarget.value);
                                        setMode(event.currentTarget.value.trim() ? 'suggest' : 'landing');
                                    }}
                                    onKeyDown={(event) => {
                                        if (event.key === 'Enter' && !composing && !event.nativeEvent.isComposing && event.keyCode !== 229) {
                                            event.preventDefault();
                                            submit();
                                        }
                                    }}
                                    placeholder={t('search.placeholder')}
                                    // 用 text + enterKeyHint：type=search 会在 WebView 里再画一个原生清除按钮，
                                    // 和自定义的清空按钮叠在一起。输入法仍然显示「搜索」键。
                                    type="text"
                                    enterKeyHint="search"
                                    autoComplete="off"
                                    autoCorrect="off"
                                    spellCheck={false}
                                    autoFocus
                                    aria-label={t('search.placeholder')}
                                />
                                {searchQuery && <button
                                    type="button"
                                    className="ty-search-clear"
                                    aria-label={t('search.clear', { defaultValue: '清空' })}
                                    onClick={() => {
                                        setSearchQuery('');
                                        setMode('landing');
                                        useSearchExploreStore.getState().reset();
                                        inputRef.current?.focus();
                                    }}
                                ><X size={18} /></button>}
                            </form>
                            <button type="button" className="ty-search-close" onClick={onClose} aria-label={t('ui.backToHome')}>
                                <X size={20} />
                            </button>
                        </div>

                        <nav className="ty-search-sources" aria-label={t('search.sourceLabel', { defaultValue: '搜索音源' })}>
                            {sources.map(source => <button
                                type="button"
                                key={source}
                                className="ty-search-chip"
                                aria-pressed={source === effectiveSource}
                                onClick={() => switchSource(source)}
                            >{getSourceLabel(source)}</button>)}
                        </nav>

                        {mode === 'results' && !showLanding && <div className="ty-search-tabs" role="tablist" aria-label={t('search.categories', { defaultValue: '搜索分类' })}>
                            {visibleTabs.map(item => <button
                                type="button"
                                key={item}
                                role="tab"
                                className="ty-search-tab"
                                aria-selected={tab === item}
                                onClick={() => setTab(item)}
                            >{t(TAB_LABEL[item], { defaultValue: item === 'overview' ? '综合' : item === 'song' ? '单曲' : item === 'artist' ? '歌手' : item === 'playlist' ? '歌单' : '专辑' })}</button>)}
                        </div>}
                    </header>

                    {showLanding ? (
                        <div className="ty-search-scroll" data-testid="tingyu-search-landing">
                            <SearchLanding key={effectiveSource} source={effectiveSource} onSearch={(query) => submit(query)} />
                        </div>
                    ) : mode === 'suggest' ? (
                        <div className="ty-search-scroll">
                            <SearchSuggestionsPanel
                                items={suggestionState.items as SearchSuggestions['items']}
                                query={searchQuery}
                                status={suggestionState.status}
                                historyMatches={historyMatches}
                                onKeyword={(text) => submit(text)}
                                onArtist={item => openHit('artist', item.hit)}
                                onAlbum={item => openHit('album', item.hit)}
                                onSong={item => {
                                    // Smartbox supplies an ID, not a complete playable song. Resolve through the existing song pipeline.
                                    submit(item.name);
                                    setTab('song');
                                }}
                            />
                        </div>
                    ) : sourceNeedsSetup ? (
                        <div className="ty-search-scroll"><p className="ty-search-note" role="status">{t('search.sourceNeedsSetup')}</p></div>
                    ) : tab === 'song' ? (
                        <div className="ty-search-body">
                            {isSearching ? (
                                <div className="ty-search-empty"><Loader2 className="animate-spin" size={22} /></div>
                            ) : searchError && results.length === 0 ? (
                                <div className="ty-search-empty">
                                    <AlertCircle size={26} style={{ display: 'block', margin: '0 auto 10px' }} />
                                    <p>{t('search.error')}</p>
                                    <button type="button" onClick={() => submit()} className="ty-search-chip">{t('search.retry')}</button>
                                </div>
                            ) : results.length === 0 ? (
                                <p className="ty-search-empty">{t('home.noResults')}</p>
                            ) : (
                                <>
                                    <div className="ty-list-slot">
                                        <SearchResultsList
                                            tracks={results}
                                            scrollTop={scrollTop}
                                            isDaylight={isDaylight}
                                            onScrollTopChange={setSearchScrollTop}
                                            onPlayTrack={onPlayTrack}
                                            onAddTrackToQueue={onAddTrackToQueue}
                                            onOpenArtist={onOpenArtist}
                                            onOpenAlbum={onOpenAlbum}
                                            footer={(searchError || hasMore) ? <div className="ty-load-more">
                                                <button type="button" disabled={isLoadingMore} onClick={() => (searchError ? submit() : onLoadMore())}>
                                                    {isLoadingMore ? t('localMusic.searching') : searchError ? t('search.retry') : t('home.loadMore')}
                                                </button>
                                            </div> : undefined}
                                        />
                                    </div>
                                </>
                            )}
                        </div>
                    ) : (
                        <div className="ty-search-scroll">
                            {tab === 'overview' ? (
                                <SearchOverview
                                    songs={results}
                                    isSearching={isSearching}
                                    songError={searchError}
                                    artists={artists}
                                    albums={albums}
                                    playlists={playlists}
                                    isDaylight={isDaylight}
                                    onOpenArtist={onOpenArtist}
                                    onOpenAlbum={onOpenAlbum}
                                    onPlayTrack={onPlayTrack}
                                    onAddTrackToQueue={onAddTrackToQueue}
                                    onOpenArtistHit={hit => openHit('artist', hit)}
                                    onOpenAlbumHit={hit => openHit('album', hit)}
                                    onOpenPlaylistHit={hit => openHit('playlist', hit)}
                                    onSeeAll={kind => setTab(kind)}
                                />
                            ) : (
                                <>
                                    <SearchCategoryStatus
                                        status={exploreCategory.status}
                                        empty={exploreCategory.items.length === 0}
                                        error={exploreCategory.error}
                                        onRetry={() => { if (tab === 'artist' || tab === 'album' || tab === 'playlist') void useSearchExploreStore.getState().loadMore(tab, deps); }}
                                    />
                                    {tab === 'artist' && artists.items.map(hit => <SearchArtistRow key={`artist:${hit.id}`} hit={hit} onOpen={item => openHit('artist', item)} />)}
                                    {tab === 'album' && albums.items.map(hit => <SearchAlbumRow key={`album:${hit.id}`} hit={hit} onOpen={item => openHit('album', item)} />)}
                                    {tab === 'playlist' && playlists.items.map(hit => <SearchPlaylistRow key={`playlist:${hit.id}`} hit={hit} onOpen={item => openHit('playlist', item)} />)}
                                    {exploreCategory.hasMore && <div className="ty-load-more">
                                        <button type="button" disabled={exploreCategory.status === 'loading'} onClick={loadMoreExplore}>
                                            {exploreCategory.status === 'loading' ? t('localMusic.searching') : t('home.loadMore')}
                                        </button>
                                    </div>}
                                </>
                            )}
                        </div>
                    )}
                    </>}
                    <OperationPanel panel={coveredByPlayer || hasCollection ? null : searchMenuPanel} onAction={handleSearchMenuAction} onClose={() => setTrackPanel(null)} id="search-track-menu" />
                    <OperationPanel id="search-history-confirm" panel={!coveredByPlayer&&clearHistorySource?{title:t('mobileEnhancements.clearHistory'),kind:'dialog',blocks:[{id:'confirm',kind:'confirm',message:t('searchSettings.clearHint'),confirmLabel:t('searchSettings.confirm'),cancelLabel:t('searchSettings.cancel')}]}:null}
                        onClose={()=>setClearHistorySource(null)} onAction={id=>{if(id==='confirm'&&clearHistorySource)useSearchHistoryStore.getState().clear(clearHistorySource);setClearHistorySource(null)}}/>
                </motion.section>
            )}
        </AnimatePresence>
    );
};

export default SearchWorkspace;
