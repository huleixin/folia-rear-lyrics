import { searchSources, appendSourceResults, type SourcePages } from '../services/search/aggregateSearch';
import { aggregateSearchSources } from './useSearchSettingsStore';
import { providerSearchScopeKey } from '../services/onlineMusic/providerResourceScope';
import { searchCacheScope, searchDataIdentity } from '../services/search/searchCacheScope';
import { useOnlineProviderAccountStore } from './useOnlineProviderAccountStore';
import { create } from 'zustand';
import type { OnlineProviderId } from '../types/onlineMusic';
import type { LocalPlaylist } from '../types';
import type { LocalSong } from '../types';
import type { LocalLibraryCatalogSnapshot } from '../hooks/useLocalLibraryCatalog';
import type { SearchAlbumHit, SearchArtistHit, SearchPage, SearchPlaylistHit } from '../types/search';
import { SEARCH_PAGE_LIMIT } from '../types/search';
import { omni } from '../services/onlineMusic/omni';
import { searchLocalCatalogEntities, searchLocalPlaylists, searchNavidromeAlbums, searchNavidromeArtists } from '../services/search/deviceSearch';
import type { SearchSource } from './useSearchNavigationStore';

// src/stores/useSearchExploreStore.ts
// 综合搜索里「单曲」以外的分类：歌手、歌单、专辑。单曲仍由 useSearchNavigationStore 负责，
// 这样原有播放、分页、历史与缓存完全不动。
//
// 每个分类独立加载、独立失败：一个分类超时不会把整页清空。请求序号（generation）保证切关键词
// 或切音源之后，旧响应不会覆盖新结果。

export type ExploreKind = 'artist' | 'album' | 'playlist';
export type ExploreStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface ExploreCategory<T> {
    sourcePages?: SourcePages<T>;
    items: T[];
    status: ExploreStatus;
    hasMore: boolean;
    offset: number;
    error: string | null;
}

export interface ExploreDeps {
    localPlaylists: readonly LocalPlaylist[];
    localSongs: readonly LocalSong[];
    localLibraryCatalog: LocalLibraryCatalogSnapshot;
}

const idleCategory = <T>(): ExploreCategory<T> => ({ items: [], status: 'idle', hasMore: false, offset: 0, error: null });

interface ExploreState {
    query: string;
    source: SearchSource | null;
    activeSearchKey: string | null;
    artists: ExploreCategory<SearchArtistHit>;
    albums: ExploreCategory<SearchAlbumHit>;
    playlists: ExploreCategory<SearchPlaylistHit>;
    generation: number;
    reset: () => void;
    submit: (payload: { query: string; source: SearchSource; deps: ExploreDeps; reuse?: boolean }) => Promise<void>;
    loadMore: (kind: ExploreKind, deps: ExploreDeps) => Promise<void>;
}


const fetchCategory = async (
    kind: ExploreKind,
    source: SearchSource,
    query: string,
    deps: ExploreDeps,
    offset: number,
    signal?: AbortSignal,
): Promise<SearchPage<SearchArtistHit | SearchAlbumHit | SearchPlaylistHit>> => {
    if (source === 'local') {
        if (kind === 'artist' || kind === 'album') {
            return searchLocalCatalogEntities(kind, query, deps.localLibraryCatalog, deps.localSongs, SEARCH_PAGE_LIMIT, offset);
        }
        if (kind === 'playlist') return searchLocalPlaylists(query, deps.localPlaylists, SEARCH_PAGE_LIMIT, offset);
    }
    if (source === 'navidrome') {
        if (kind === 'artist') return searchNavidromeArtists(query, SEARCH_PAGE_LIMIT, offset);
        if (kind === 'album') return searchNavidromeAlbums(query, SEARCH_PAGE_LIMIT, offset);
        // Subsonic search3 没有歌单分类；如实返回空页，界面按不支持处理。
        return { items: [], hasMore: false, nextOffset: offset };
    }
    const page = { limit: SEARCH_PAGE_LIMIT, offset };
    const providerId = source as OnlineProviderId;
    if (kind === 'artist') return omni.searchProviderArtists(providerId, query, page, signal);
    if (kind === 'album') return omni.searchProviderAlbums(providerId, query, page, signal);
    return omni.searchProviderPlaylists(providerId, query, page, signal);
};

const isExploreKind = (value: string): value is ExploreKind => value === 'artist' || value === 'album' || value === 'playlist';
const exploreFields = { artist: 'artists', album: 'albums', playlist: 'playlists' } as const;
const exploreScope = (query: string, source: SearchSource, deps: ExploreDeps) => searchCacheScope(query, source,
    source === 'aggregate' ? aggregateSearchSources() : [source], [searchDataIdentity(deps.localSongs), searchDataIdentity(deps.localPlaylists),
        searchDataIdentity(deps.localLibraryCatalog.entities), searchDataIdentity(deps.localLibraryCatalog.assignments)]);
type ExploreSnapshot = Pick<ExploreState, 'artists' | 'albums' | 'playlists'>;
const exploreCache = new Map<string, { value: ExploreSnapshot; at: number }>();
const EXPLORE_TTL = 5 * 60_000;

export const useSearchExploreStore = create<ExploreState>((set, get) => {
    let controller = new AbortController();
    const apply = (kind: ExploreKind, patch: Partial<ExploreCategory<any>>) => set(state => {
        const key = kind === 'artist' ? 'artists' : kind === 'album' ? 'albums' : 'playlists';
        return { [key]: { ...state[key], ...patch } } as Pick<ExploreState, typeof key>;
    });

    const run = async (kind: ExploreKind, query: string, source: SearchSource, deps: ExploreDeps, append: boolean) => {
        const state = get();
        const generation = state.generation;
        const key = kind === 'artist' ? 'artists' : kind === 'album' ? 'albums' : 'playlists';
        const current = state[key] as ExploreCategory<any>;
        if (current.status === 'loading') return;
        if (append && !current.hasMore && current.status !== 'error') return;
        if (current.status === 'error' && current.items.length === 0) append = false;
        apply(kind, { status: 'loading', error: null, ...(append ? {} : { items: [], hasMore: false, offset: 0 }) });
        const sources = (source === 'aggregate' ? aggregateSearchSources() : [source]).filter(id => exploreCapabilities(id)[kind]);
        const scope = providerSearchScopeKey(sources), signal = controller.signal;
        await searchSources<SearchArtistHit | SearchAlbumHit | SearchPlaylistHit>({ sources, signal,
            previous: append ? current.sourcePages : undefined,
            valid: () => get().generation === generation && providerSearchScopeKey(sources) === scope,
            key: hit => hit.providerId + ':' + hit.id,
            fetch: (id, position, child) => fetchCategory(kind, id, query, deps, position, child),
            publish: pages => {
                const latest = get()[key] as ExploreCategory<any>;
                const items = appendSourceResults(latest.items, pages, hit => hit.providerId + ':' + hit.id);
                const pending = Object.values(pages).some(page => page.status === 'loading');
                const failed = Object.values(pages).filter(page => page.status === 'error');
                const error = failed.length === sources.length && failed.length > 0 ? failed[0].error : null;
                apply(kind, { items, sourcePages: pages, status: pending ? 'loading' : error ? 'error' : 'ready', error,
                    hasMore: Object.values(pages).some(page => page.hasMore || page.status === 'error'),
                    offset: Object.values(pages).reduce((sum, page) => sum + page.offset, 0) });
            },
        });
    };

    return {
        query: '',
        source: null,
        activeSearchKey: null,
        artists: idleCategory<SearchArtistHit>(),
        albums: idleCategory<SearchAlbumHit>(),
        playlists: idleCategory<SearchPlaylistHit>(),
        generation: 0,
        reset: () => { controller.abort(); controller = new AbortController(); set(state => ({
            query: '', source: null, activeSearchKey: null, generation: state.generation + 1,
            artists: idleCategory<SearchArtistHit>(), albums: idleCategory<SearchAlbumHit>(), playlists: idleCategory<SearchPlaylistHit>(),
        })); },
        submit: async ({ query, source, deps, reuse = false }) => {
            controller.abort(); controller = new AbortController();
            const trimmed = query.trim();
            const generation = get().generation + 1;
            const key = exploreScope(trimmed, source, deps);
            const entry = exploreCache.get(key);
            const cached = reuse && entry && Date.now() - entry.at < EXPLORE_TTL ? entry.value : undefined;
            set({
                query: trimmed, source, generation, activeSearchKey: key,
                artists: cached?.artists ?? idleCategory<SearchArtistHit>(), albums: cached?.albums ?? idleCategory<SearchAlbumHit>(),
                playlists: cached?.playlists ?? idleCategory<SearchPlaylistHit>(),
            });
            if (!trimmed) return;
            const capabilities = exploreCapabilities(source);
            // 三类并发，但各自独立结算：一类失败不影响另外两类。
            await Promise.allSettled((['artist', 'album', 'playlist'] as const)
                .filter(kind => capabilities[kind] && get()[exploreFields[kind]].status !== 'ready')
                .map(kind => run(kind, trimmed, source, deps, false)));
            if (!cached || (['artist', 'album', 'playlist'] as const).some(kind => capabilities[kind] && cached[exploreFields[kind]].status !== 'ready')) {
                saveSnapshot(key, generation);
            }
        },
        loadMore: async (kind, deps) => {
            const state = get();
            if (!state.query || !state.source || !isExploreKind(kind) || !exploreCapabilities(state.source)[kind]) return;
            const key = exploreScope(state.query, state.source, deps);
            if (state.activeSearchKey !== key) {
                await state.submit({ query: state.query, source: state.source, deps });
                return;
            }
            await run(kind, state.query, state.source, deps, true);
            saveSnapshot(key, state.generation);
        },
    };

    function saveSnapshot(key: string, generation: number) {
        const { generation: current, artists, albums, playlists } = get();
        const categories = [artists, albums, playlists];
        if (generation !== current || categories.some(category => category.status === 'loading')
            || !categories.some(category => category.status === 'ready')) return;
        exploreCache.delete(key);
        exploreCache.set(key, { value: { artists, albums, playlists }, at: Date.now() });
        if (exploreCache.size > 20) exploreCache.delete(exploreCache.keys().next().value!);
    }
});

/** 每个来源在当前实现里真实支持哪些分类，供分类栏与空状态使用。 */
export const exploreCapabilities = (source: SearchSource): Record<ExploreKind, boolean> => {
    if (source === 'aggregate') {
        const capabilities = aggregateSearchSources().map(exploreCapabilities);
        return { artist: capabilities.some(c => c.artist), album: capabilities.some(c => c.album), playlist: capabilities.some(c => c.playlist) };
    }
    if (source === 'local') return { artist: true, album: true, playlist: true };
    if (source === 'navidrome') return { artist: true, album: true, playlist: false };
    const capabilities = omni.getSearchCapabilities(source as OnlineProviderId);
    return { artist: capabilities.artist, album: capabilities.album, playlist: capabilities.playlist };
};

export const sourceSupportsSuggestions = (source: SearchSource): boolean => (
    source === 'aggregate' ? aggregateSearchSources().some(sourceSupportsSuggestions)
        : source !== 'local' && source !== 'navidrome' && omni.getSearchCapabilities(source as OnlineProviderId).suggest
);

useOnlineProviderAccountStore.subscribe((state, before) => {
    const known = [...new Set([...Object.keys(state.accounts), ...Object.keys(before.accounts)])];
    if (providerSearchScopeKey(known, state.accounts) !== providerSearchScopeKey(known, before.accounts)) exploreCache.clear();
    const source = useSearchExploreStore.getState().source;
    if (!source) return;
    const sources = source === 'aggregate' ? aggregateSearchSources() : [source];
    if (providerSearchScopeKey(sources, state.accounts) !== providerSearchScopeKey(sources, before.accounts)) useSearchExploreStore.getState().reset();
});
