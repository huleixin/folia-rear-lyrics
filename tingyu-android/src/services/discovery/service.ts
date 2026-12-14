import { OnlineProviderError } from '../../types/onlineMusic';
import { platformDiscoveryCapabilities } from './platformCapabilities';
import { isAndroidNativeRuntime } from '../../utils/platform';
import { omni } from '../onlineMusic/omni';
import type { SongResult } from '../../types';
import type { ProviderCollection } from '../../types/onlineMusic';
import { getPlaybackSongKey } from '../../utils/appPlaybackGuards';
import { useOnlineProviderAccountStore, type OnlineProviderAccountState } from '../../stores/useOnlineProviderAccountStore';
import { isProviderAccountKnownUnauthenticated } from './accountFilter';
import { DiscoveryRequestCache } from './requestCache';
import { normalizeMusicName } from '../musicIdentity';
import { accountActionEpoch } from '../onlineMusic/accountActionScope';

export type DiscoveryKind = 'daily' | 'fm' | 'charts' | 'collections';
export type DiscoveryResult = { providerId: string; kind: DiscoveryKind; songs: SongResult[];
    collections: ProviderCollection[]; status: 'ready' | 'empty' | 'error' | 'login' | 'loading' | 'unsupported' };
export type ReadDiscoveryOptions = { requireAuthenticated?: boolean };
const requests = new DiscoveryRequestCache();
export const discoveryDay = () => new Date().toLocaleDateString('sv-SE');
export function discoverySources() {
    return omni.getProviderSummaries().filter(source => {
        try { return source.availability.configured
            && Object.values(omni.getRecommendationCapabilities(source.providerId)).some(Boolean);
        } catch { return false; }
    });
}
export function isDiscoveryProviderExcluded(
    providerId: string,
    accounts: Record<string, OnlineProviderAccountState | undefined> = useOnlineProviderAccountStore.getState().accounts,
): boolean {
    try {
        const requiresAccount = Boolean(omni.getProviderCapabilities(providerId).auth);
        return isProviderAccountKnownUnauthenticated(providerId, accounts, requiresAccount);
    } catch {
        return false;
    }
}
export function discoveryOwner(providerId: string) {
    const source = omni.getProviderSummaries().find(item => item.providerId === providerId);
    return JSON.stringify([providerId, source?.user?.id ?? 'guest', source?.status, source?.hydration, accountActionEpoch(providerId)]);
}
const ANONYMOUS_FM_PROVIDERS = new Set(['qishui', 'bodian']);

export function requiresAccountForDiscovery(providerId: string, kind: DiscoveryKind, requiresAccount: boolean): boolean {
    if (!requiresAccount) return false;
    if (kind === 'collections') return isAndroidNativeRuntime() && platformDiscoveryCapabilities[providerId]?.collections.login === true;
    if (kind === 'fm' && ANONYMOUS_FM_PROVIDERS.has(providerId)) return false;
    return true;
}

export async function readDiscovery(
    providerId: string,
    kind: DiscoveryKind,
    signal?: AbortSignal,
    refresh = false,
    options?: ReadDiscoveryOptions,
): Promise<DiscoveryResult> {
    const base = { providerId, kind, songs: [], collections: [] };
    const source = discoverySources().find(item => item.providerId === providerId);
    let capabilities;
    try { capabilities = omni.getRecommendationCapabilities(providerId); } catch { return { ...base, status: 'unsupported' }; }
    if (!source || !capabilities[kind]) return { ...base, status: 'unsupported' };
    if (source.hydration !== 'ready' && source.requiresAccount) return { ...base, status: 'loading' };
    if (options?.requireAuthenticated && isProviderAccountKnownUnauthenticated(
        providerId,
        useOnlineProviderAccountStore.getState().accounts,
        Boolean(source.requiresAccount),
    )) {
        return { ...base, status: 'login' };
    }
    if (requiresAccountForDiscovery(providerId, kind, Boolean(source.requiresAccount)) && source.status !== 'authenticated') {
        return { ...base, status: 'login' };
    }
    const owner = discoveryOwner(providerId);
    const collectionLimit = providerId === 'qishui' ? 60 : 20;
    const key = JSON.stringify(['discovery-v1', owner, kind, discoveryDay(), collectionLimit]);
    try {
        const result = await requests.read<DiscoveryResult>(key, kind === 'daily' ? 6 * 3600_000 : 15 * 60_000, async () => {
            const collections = kind === 'collections' ? await omni.getProviderRecommendedCollections(providerId, collectionLimit) : [];
            const songs = kind === 'daily' ? await omni.getProviderDailySongs(providerId, refresh)
                : kind === 'fm' ? await omni.getProviderPersonalFm(providerId)
                : kind === 'charts' ? await omni.getProviderChartSongs(providerId) : [];
            const seen = new Set<string>();
            const unique = songs.filter(song => { const id = getPlaybackSongKey(song); if (seen.has(id)) return false; seen.add(id); return true; });
            return { providerId, kind, songs: unique, collections, status: unique.length || collections.length ? 'ready' : 'empty' };
        }, signal, refresh);
        if (signal?.aborted || discoveryOwner(providerId) !== owner) throw new DOMException('Owner changed', 'AbortError');
        return result;
    } catch (error) {
        if ((error as Error)?.name === 'AbortError') throw error;
        return { ...base, status: error instanceof OnlineProviderError && error.code === 'auth-required' ? 'login' : 'error' };
    }
}

/** 实时拉取指定平台私人 FM，显式绕过 15 分钟首页推荐展示缓存。 */
export async function readLivePersonalFm(
    providerId: string,
    signal?: AbortSignal,
    options?: ReadDiscoveryOptions,
): Promise<DiscoveryResult> {
    const base: DiscoveryResult = { providerId, kind: 'fm', songs: [], collections: [], status: 'empty' };
    const source = discoverySources().find(item => item.providerId === providerId);
    let capabilities;
    try { capabilities = omni.getRecommendationCapabilities(providerId); } catch { return { ...base, status: 'unsupported' }; }
    if (!source || !capabilities.fm) return { ...base, status: 'unsupported' };
    if (source.hydration !== 'ready' && source.requiresAccount) return { ...base, status: 'loading' };
    if (options?.requireAuthenticated && isProviderAccountKnownUnauthenticated(
        providerId,
        useOnlineProviderAccountStore.getState().accounts,
        Boolean(source.requiresAccount),
    )) {
        return { ...base, status: 'login' };
    }
    if (requiresAccountForDiscovery(providerId, 'fm', Boolean(source.requiresAccount)) && source.status !== 'authenticated') {
        return { ...base, status: 'login' };
    }
    const owner = discoveryOwner(providerId);
    try {
        const songs = await omni.getProviderPersonalFm(providerId as Parameters<typeof omni.getProviderPersonalFm>[0]);
        if (signal?.aborted || discoveryOwner(providerId) !== owner) throw new DOMException('Owner changed', 'AbortError');
        const seen = new Set<string>();
        const unique = songs.filter(song => {
            const id = getPlaybackSongKey(song);
            if (seen.has(id)) return false;
            seen.add(id);
            return true;
        });
        return { providerId, kind: 'fm', songs: unique, collections: [], status: unique.length ? 'ready' : 'empty' };
    } catch (error) {
        if ((error as Error)?.name === 'AbortError') throw error;
        return { ...base, status: 'error' };
    }
}


const homeRefills = new DiscoveryRequestCache(2, 24);

/** Keep refills on the selected sources. FM supplies fresh recommendations and artist search expands listening affinities. */
export async function loadHomeRecommendationCandidates(
    providers: string[],
    mixed: boolean,
    round: number,
    anchors: SongResult[],
    signal: AbortSignal,
): Promise<SongResult[]> {
    if (!providers.length || signal.aborted) return [];
    const providerId = providers[round % providers.length];
    const cycle = Math.floor(round / providers.length);
    const options = mixed ? { requireAuthenticated: true } : undefined;
    const capabilities = omni.getRecommendationCapabilities(providerId);
    const owner = discoveryOwner(providerId);
    if (mixed && isDiscoveryProviderExcluded(providerId)) return [];
    const artists = [...new Set(anchors.slice(0, 24).flatMap(song => song.artists.slice(0, 1).map(artist => artist.name.trim())).filter(Boolean))];
    const canSearch = artists.length > 0 && omni.getProviderCapabilities(providerId).search;
    if (capabilities.charts && (!canSearch || cycle % 2 === 0)) {
        const offset = (Math.floor(cycle / 2) % 6 + 1) * 50;
        const songs = await homeRefills.read(JSON.stringify(['apple-chart-refill', owner, offset]), 2 * 60_000,
            () => omni.getProviderChartSongs(providerId, 50, offset), signal).catch(() => []);
        if (discoveryOwner(providerId) !== owner) return [];
        if (songs.length || !canSearch) return songs;
    }
    let recalled: SongResult[] = [];
    if (capabilities.fm && (cycle % 2 === 0 || !canSearch)) {
        recalled = await homeRefills.read(
            JSON.stringify(['home-refill', owner, 'fm']), 20_000,
            async () => {
                const result = await readLivePersonalFm(providerId, undefined, options);
                if (result.status === 'error') throw new Error('Recommendation unavailable');
                if (result.status === 'login') throw new OnlineProviderError('auth-required', 'Sign in for recommendations', providerId);
                return result.songs;
            },
            signal, true,
        );
        if (recalled.length >= 12 || !canSearch) return discoveryOwner(providerId) === owner ? recalled : [];
    }
    if (signal.aborted || discoveryOwner(providerId) !== owner) return [];
    if (!canSearch && capabilities.daily) {
        return []; // Daily picks cannot supply a fresh continuation.
    }
    if (!canSearch) return [];
    const artist = artists[cycle % artists.length];
    const artistKey = normalizeMusicName(artist);
    const offset = (Math.floor(cycle / artists.length) % 3) * 24;
    const results = await homeRefills.read(
        JSON.stringify(['home-refill', owner, artistKey, offset]), 2 * 60_000,
        () => omni.searchProviderSongs(providerId, artist, { limit: 24, offset }),
        signal,
    );
    if (signal.aborted || discoveryOwner(providerId) !== owner) return [];
    return [...recalled, ...(results?.items ?? []).filter(song => song.artists.some(item => normalizeMusicName(item.name) === artistKey))];
}
