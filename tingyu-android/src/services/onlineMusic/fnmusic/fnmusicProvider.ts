import type { Artist, SongResult, UnifiedSong } from '../../../types';
import { OnlineProviderError } from '../../../types/onlineMusic';
import type {
    AudioQualityPreference,
    LoginFailureDetail,
    LoginState,
    MediaId,
    OnlineMusicProvider,
    ProviderAudioSource,
    ProviderCollection,
    ProviderLyricsResult,
    ProviderLikedSongsOptions,
    ProviderPage,
    ProviderUser,
} from '../../../types/onlineMusic';
import { parseFoliaLyricDocument } from '../../../utils/lyrics/foliaLyricDocument';
import {
    fnMusicBridgeStatus,
    fnMusicCoverUrl,
    fnMusicLogin,
    fnMusicLogout,
    fnMusicStreamSource,
    fnmusicRequest,
} from './fnmusicTransport';

// src/services/onlineMusic/fnmusic/fnmusicProvider.ts
// 飞牛音乐（飞牛 fnOS 官方音乐服务器）provider。

type FnMusicRecord = Record<string, any>;
const record = (value: unknown): FnMusicRecord => (
    value && typeof value === 'object' && !Array.isArray(value) ? value : {}
);
const text = (value: unknown): string => (value == null ? '' : String(value));
const catalogRef = (kind: 'album' | 'artist', id: unknown) => (
    id ? { providerId: 'fnmusic' as const, kind, id: text(id) } : undefined
);

const artistsOf = (raw: unknown): Artist[] => {
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    return raw.flatMap(entry => {
        const single = record(entry);
        const name = text(typeof entry === 'string' ? entry : (single.name ?? single.artistName));
        const id = text(typeof entry === 'string' ? entry : (single.guid ?? single.id ?? single.artistId));
        if (!name || seen.has(name)) return [];
        seen.add(name);
        return [{ id: id || name, name, catalogRef: catalogRef('artist', id || name) }];
    });
};

const coverOf = (coverId: unknown): string => {
    const id = text(coverId);
    if (!id) return '';
    return fnMusicCoverUrl(id);
};

export const normalizeFnMusicSong = (raw: unknown): UnifiedSong => {
    const item = record(raw);
    if (item.sourceRef?.kind === 'online' && item.sourceRef.providerId === 'fnmusic') return item as UnifiedSong;
    const id = text(item.guid ?? item.id ?? item.mediaId ?? '');
    if (!id) throw new OnlineProviderError('invalid-response', '飞牛音乐歌曲缺少 guid', 'fnmusic');
    const album = record(item.album);
    const albumId = text(album.guid ?? item.albumId ?? '');
    return {
        id,
        name: text(item.title ?? item.trackName ?? item.name ?? ''),
        artists: artistsOf(item.artists),
        album: {
            id: albumId,
            name: text(album.name ?? item.albumName ?? ''),
            coverUrl: coverOf(item.coverId ?? album.coverId) || '',
            catalogRef: catalogRef('album', albumId),
        },
        durationMs: Math.max(0, Number(item.duration ?? item.durationMs ?? 0)),
        sourceRef: {
            kind: 'online',
            providerId: 'fnmusic',
            mediaId: id,
            providerData: {
                coverId: text(item.coverId ?? album.coverId ?? ''),
                createdAt: item.createdAt ?? null,
                updatedAt: item.updatedAt ?? null,
                isFavorite: Boolean(item.isFavorite),
                isCue: Boolean(item.isCue),
                trackNo: item.trackNo ?? null,
                discNo: item.discNo ?? null,
            },
        },
    };
};

const normalizeFnMusicUser = (raw: unknown): ProviderUser => {
    const item = record(raw);
    const account = text(item.account ?? item.username ?? '');
    return {
        id: text(item.guid ?? item.id ?? item.uid ?? account ?? 'fnmusic-user'),
        nickname: text(item.name ?? item.nickname ?? account) || 'fnmusic-user',
        avatarUrl: text(item.avatarUrl ?? item.avatar ?? '') || undefined,
    };
};

const fnMusicPage = (items: UnifiedSong[], total: number, offset: number, limit: number): ProviderPage<UnifiedSong> => ({
    items,
    total,
    hasMore: offset + items.length < total,
    nextOffset: offset + items.length,
});

const songIdOf = (song: SongResult): string => {
    const source = song.sourceRef;
    if (source?.kind !== 'online' || source.providerId !== 'fnmusic') {
        throw new OnlineProviderError('unsupported', 'Song does not belong to 飞牛音乐', 'fnmusic');
    }
    return text(source.mediaId);
};

const lyricTextOf = (raw: unknown): string => {
    const item = record(raw);
    return text(item.lyric ?? item.lyrics ?? item.content ?? item.lrc ?? item.text ?? '');
};

const countOf = (value: unknown): number | undefined => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : undefined;
};

const pageList = async <T = unknown>(
    path: string,
    params: Record<string, string | number | boolean | undefined> | undefined,
): Promise<{ total: number; list: T[] }> => {
    const raw = await fnmusicRequest<unknown>(path, params);
    if (Array.isArray(raw)) return { total: raw.length, list: raw as T[] };
    const rec = (raw && typeof raw === 'object' ? raw : {}) as { total?: unknown; list?: unknown };
    const list = Array.isArray(rec.list) ? rec.list as T[] : [];
    const total = Number(rec.total ?? list.length) || list.length;
    return { total, list };
};

const collectionOf = (type: 'playlist' | 'album' | 'artist') => (raw: unknown): ProviderCollection => {
    const item = record(raw);
    const id = text(item.guid ?? item.id ?? '');
    return {
        providerId: 'fnmusic',
        id,
        type,
        name: text(item.name ?? item.title ?? ''),
        coverUrl: coverOf(item.coverId) || '',
        description: text(item.description ?? item.summary ?? ''),
        trackCount: countOf(item.trackCount ?? item.track_total ?? item.songCount ?? item.trackTotal),
        albumCount: countOf(item.albumCount ?? item.album_total),
        artists: Array.isArray(item.artists)
            ? item.artists.map((entry: unknown) => {
                const a = record(entry);
                const artistName = text(a.name ?? a.artistName);
                return artistName
                    ? { name: artistName, id: text(a.guid ?? a.id ?? a.artistId ?? artistName) }
                    : null;
            }).filter((a: { name: string; id: string } | null): a is { name: string; id: string } => a !== null)
            : undefined,
    };
};

const collectionDetailOf = (type: 'playlist' | 'album' | 'artist') => (raw: unknown): ProviderCollection | null => {
    const item = record(raw);
    const id = text(item.guid ?? item.id ?? '');
    if (!id) return null;
    return collectionOf(type)(item);
};

const fnMusicPageOf = (list: unknown[], total: number, offset: number, limit: number): ProviderPage<UnifiedSong> =>
    fnMusicPage(list.map(normalizeFnMusicSong), total, offset, limit);

const fnMusicSongDetail = async (id: MediaId) => {
    const raw = await fnmusicRequest<unknown>('/music/api/v1/track/metadata', { trackGUID: id });
    const item = record(raw);
    return normalizeFnMusicSong(item.track ?? item.song ?? raw);
};

async function* fnMusicFavoritePages(signal?: AbortSignal) {
    const seen = new Set<string>();
    const size = 100;
    let consumed = 0;
    for (let page = 1; ; page += 1) {
        signal?.throwIfAborted();
        const raw = await fnmusicRequest<{ list?: unknown; total?: unknown }>('/music/api/v1/favorite-track/list', { page, size });
        signal?.throwIfAborted();
        if (!Array.isArray(raw?.list)) throw new OnlineProviderError('invalid-response', '飞牛音乐收藏列表未返回有效分页', 'fnmusic');
        const entries = raw.list.flatMap((item: unknown) => {
            const entry = record(item);
            const song = entry.track ?? entry.song;
            const details = record(song);
            const id = text(entry.trackGUID ?? details.guid ?? details.id ?? entry.guid ?? entry.id ?? '');
            if (!id || seen.has(id)) return [];
            seen.add(id);
            return [{ id, song }];
        });
        consumed += raw.list.length;
        const total = Number(raw.total ?? Number.NaN);
        const done = Number.isSafeInteger(total) && total >= 0 ? consumed >= total : raw.list.length < size;
        if (entries.length) yield entries;
        if (done) return;
        if (!entries.length) throw new OnlineProviderError('invalid-response', '飞牛音乐收藏列表分页未继续推进', 'fnmusic');
    }
}

export const fnMusicLibrary = {
    async getUserPlaylists(_userId: string, limit: number, offset: number): Promise<ProviderPage<ProviderCollection>> {
        const { total, list } = await pageList<unknown>('/music/api/v1/playlist/list', {
            page: Math.floor(offset / limit) + 1,
            size: limit,
        });
        const items = list.map(collectionOf('playlist'));
        return { items, total, hasMore: offset + items.length < total, nextOffset: offset + items.length };
    },

    async getUserAlbums(_userId: string, limit: number, offset: number): Promise<ProviderPage<ProviderCollection>> {
        const { total, list } = await pageList<unknown>('/music/api/v1/album/list', {
            page: Math.floor(offset / limit) + 1,
            size: limit,
        });
        const items = list.map(collectionOf('album'));
        return { items, total, hasMore: offset + items.length < total, nextOffset: offset + items.length };
    },

    /** 我喜欢的歌曲 id 全量（favorite-track/list 分页循环）。 */
    async getLikedSongIds(): Promise<MediaId[]> {
        const ids: string[] = [];
        for await (const page of fnMusicFavoritePages()) ids.push(...page.map(({ id }) => id));
        return ids;
    },

    async getLikedSongs(_userId: MediaId, options: ProviderLikedSongsOptions = {}): Promise<UnifiedSong[]> {
        const songs: UnifiedSong[] = [];
        let published = 0;
        for await (const page of fnMusicFavoritePages(options.signal)) {
            for (let index = 0; index < page.length; index += 4) {
                options.signal?.throwIfAborted();
                const batch = page.slice(index, index + 4);
                songs.push(...await Promise.all(batch.map(({ id, song }) =>
                    song ? normalizeFnMusicSong({ ...record(song), guid: id }) : fnMusicSongDetail(id),
                )));
                if (published === 0 || songs.length - published >= 500) {
                    published = songs.length;
                    options.onProgress?.(songs.slice());
                } else {
                    options.onProgress?.();
                }
            }
        }
        return songs;
    },
} as const;

export const fnMusicMutations = {
    likeSong: async (song: MediaId | SongResult, liked: boolean): Promise<void> => {
        const id = typeof song === 'string' ? song : (typeof song === 'number' ? String(song) : songIdOf(song));
        await fnmusicRequest<unknown>(
            liked ? '/music/api/v1/favorite-track/create' : '/music/api/v1/favorite-track/delete',
            undefined,
            { method: 'POST', body: { trackGUID: id } },
        );
    },
    canSubscribe: () => false,
    canAddToPlaylist: () => true,
    async createPlaylist(name: string): Promise<ProviderCollection> {
        const raw = await fnmusicRequest<unknown>('/music/api/v1/playlist/create', undefined, { method: 'POST', body: { name } });
        return collectionOf('playlist')(raw);
    },
    async updatePlaylistTracks(
        operation: 'add' | 'del',
        playlist: MediaId | ProviderCollection,
        tracks: Array<MediaId | SongResult>,
    ): Promise<void> {
        const playlistId = typeof playlist === 'string' ? playlist : (typeof playlist === 'number' ? String(playlist) : playlist.id);
        const trackGUIDs = tracks.map((track) => (
            typeof track === 'string' ? track : (typeof track === 'number' ? String(track) : songIdOf(track))
        ));
        await fnmusicRequest<unknown>(
            operation === 'add' ? '/music/api/v1/playlist/add-track' : '/music/api/v1/playlist/remove-track',
            undefined,
            { method: 'POST', body: { guid: playlistId, trackGUIDs } },
        );
    },
} as const;

export const fnMusicCatalog = {
    async getPlaylistTracks(id: string, limit: number, offset: number): Promise<ProviderPage<UnifiedSong>> {
        // The upstream uses numbered pages. An Omni page can start within one of those pages.
        const size = 100;
        const skipped = offset % size;
        const { total, list } = await pageList<unknown>('/music/api/v1/track/playlist-detail/list', {
            playlistGUID: id,
            page: Math.floor(offset / size) + 1,
            size,
        });
        return fnMusicPageOf(list.slice(skipped, skipped + limit), total, offset, limit);
    },

    async getPlaylistDetail(id: string): Promise<ProviderCollection | null> {
        const raw = await fnmusicRequest<unknown>('/music/api/v1/playlist/detail', { guid: id });
        return collectionDetailOf('playlist')(raw);
    },

    async getAlbumTracks(id: string, limit: number, offset: number): Promise<ProviderPage<UnifiedSong>> {
        const { total, list } = await pageList<unknown>('/music/api/v1/track/album-detail/list', {
            albumGUID: id,
            page: Math.floor(offset / limit) + 1,
            size: limit,
        });
        return fnMusicPageOf(list, total, offset, limit);
    },

    async getAlbumDetail(id: string): Promise<ProviderCollection | null> {
        const raw = await fnmusicRequest<unknown>('/music/api/v1/album/detail', { guid: id });
        return collectionDetailOf('album')(raw);
    },

    async getArtistSongs(id: string, limit: number, offset: number): Promise<ProviderPage<UnifiedSong>> {
        const { total, list } = await pageList<unknown>('/music/api/v1/track/artist-detail/list', {
            artistGUID: id,
            page: Math.floor(offset / limit) + 1,
            size: limit,
        });
        return fnMusicPageOf(list, total, offset, limit);
    },

    async getArtistDetail(id: string): Promise<ProviderCollection | null> {
        const raw = await fnmusicRequest<unknown>('/music/api/v1/artist/detail', { guid: id });
        return collectionDetailOf('artist')(raw);
    },
} as const;

export const fnmusicProvider: OnlineMusicProvider = {
    id: 'fnmusic',
    displayName: '飞牛音乐',
    shortName: '飞牛',
    shortNameKey: 'onlineProviderName.fnmusic',
    mark: { letter: '飞', color: '#0891b2' },
    getAvailability: () => {
        const bridged = typeof window !== 'undefined'
            && (Boolean((window as any).electron?.fnmusicRequest) || typeof (window as any).foliaFnMusicRequest === 'function');
        if (typeof window !== 'undefined' && !bridged) {
            return { configured: false, reason: 'runtime-unavailable' as const };
        }
        return { configured: true } as const;
    },
    capabilities: {
        search: true, playback: true, lyrics: true, wordByWordLyrics: false,
        auth: true,
        userLibrary: true, playlists: true, albums: true, artists: true, userAlbums: true,
        recommendations: false, mutations: true, likes: true, playlistTrackMutations: true,
    },
    normalizeSong: normalizeFnMusicSong,
    normalizeUser: normalizeFnMusicUser,
    search: {
        async searchSongs(query, limit, offset) {
            if (!query.trim()) return fnMusicPage([], 0, offset, limit);
            const page = Math.floor(offset / limit) + 1;
            const raw = await fnmusicRequest<{ total?: unknown; list?: unknown }>(
                '/music/api/v1/search/track',
                { q: query, page, size: limit },
            );
            const list = Array.isArray(raw?.list) ? raw.list : [];
            const total = Number(raw?.total ?? list.length) || list.length;
            const items = list.map(normalizeFnMusicSong);
            return fnMusicPage(items, total, offset, limit);
        },
    },
    playback: {
        audioQualityLevels: ['standard'],
        getSongDetail: fnMusicSongDetail,
        async getAudioSource(song, quality: AudioQualityPreference) {
            const url = await fnMusicStreamSource(songIdOf(song));
            return { url, fetchedAt: Date.now(), quality } as ProviderAudioSource;
        },
    },
    lyrics: {
        async getLyrics(song): Promise<ProviderLyricsResult> {
            const raw = await fnmusicRequest<{ list?: unknown; preferred?: unknown }>(
                '/music/api/v1/lyric/list',
                { trackGUID: songIdOf(song) },
            );
            const list = Array.isArray(raw?.list) ? raw.list : [];
            if (list.length === 0) return { lyrics: null, isPureMusic: false };
            const preferredIndex = Number(raw?.preferred ?? 0);
            const candidates = list.length > 1 && Number.isFinite(preferredIndex) && preferredIndex >= 0 && preferredIndex < list.length
                ? [list[preferredIndex], ...list.slice(0, preferredIndex), ...list.slice(preferredIndex + 1)]
                : list;
            for (const candidate of candidates) {
                const lrcText = lyricTextOf(candidate);
                if (!lrcText) continue;
                const lyrics = parseFoliaLyricDocument(lrcText);
                return { lyrics, mainText: lrcText, isPureMusic: false };
            }
            return { lyrics: null, isPureMusic: false };
        },
    },
    library: fnMusicLibrary,
    catalog: fnMusicCatalog,
    mutations: fnMusicMutations,
    auth: {
        getLoginTexts: () => ({ title: 'home.loginTitleFnMusic', note: 'home.loginNoteFnMusic' }),
        getLoginForm: () => ({
            fields: [
                { key: 'base', type: 'url', labelKey: 'fnmusic.serverUrl', placeholderKey: 'fnmusic.serverUrlPlaceholder', required: true },
                { key: 'username', type: 'text', labelKey: 'fnmusic.username', placeholderKey: 'fnmusic.usernamePlaceholder', required: true },
                { key: 'password', type: 'password', labelKey: 'fnmusic.password', required: true },
            ],
            submitLabelKey: 'fnmusic.login',
            noteKey: 'fnmusic.loginNote',
            errorKeys: {
                'auth-required': 'fnmusic.errorBadCredentials',
                network: 'fnmusic.errorNetwork',
                'invalid-response': 'fnmusic.errorBadResponse',
                unavailable: 'fnmusic.errorBadServerUrl',
            },
        }),
        async submitLoginForm(values) {
            await fnMusicLogin({
                base: text(values.base),
                username: text(values.username),
                password: text(values.password),
            });
        },
        async getLoginStatus(): Promise<ProviderUser | null> {
            const status = await fnMusicBridgeStatus();
            if (!status?.authenticated) return null;
            const host = status.base ? (() => { try { return new URL(status.base).host; } catch { return status.base; } })() : '';
            const username = status.username || 'fnmusic-user';
            return {
                id: status.userId || (host ? `${username}@${host}` : username),
                nickname: status.nickname || username,
            };
        },
        async logout() {
            await fnMusicLogout();
        },
        async startLogin(): Promise<string> {
            throw new OnlineProviderError(
                'auth-required',
                '请在登录窗口填写飞牛音乐服务器地址与账号',
                'fnmusic',
            );
        },
        async checkLogin(): Promise<LoginState> {
            const status = await fnMusicBridgeStatus();
            return status?.authenticated ? { state: 'confirmed' } : { state: 'error', message: '登录未完成' };
        },
        describeLoginFailure: (_step, error): LoginFailureDetail | null => ({
            case: 'unknown',
            message: error instanceof Error ? error.message : '登录失败',
        }),
    },
};
