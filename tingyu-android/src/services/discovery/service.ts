import { omni } from '../onlineMusic/omni';
import type { SongResult } from '../../types';
import type { ProviderCollection } from '../../types/onlineMusic';
import { getPlaybackSongKey } from '../../utils/appPlaybackGuards';
import { useOnlineProviderAccountStore, type OnlineProviderAccountState } from '../../stores/useOnlineProviderAccountStore';
import { isProviderAccountKnownUnauthenticated } from './accountFilter';
import { DiscoveryRequestCache } from './requestCache';

export type DiscoveryKind = 'daily' | 'fm' | 'collections';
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
    return JSON.stringify([providerId, source?.user?.id ?? 'guest', source?.status, source?.hydration]);
}
const ANONYMOUS_FM_PROVIDERS = new Set(['qishui', 'bodian']);

export function requiresAccountForDiscovery(providerId: string, kind: DiscoveryKind, requiresAccount: boolean): boolean {
    if (!requiresAccount) return false;
    if (kind === 'collections') return false;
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
                : kind === 'fm' ? await omni.getProviderPersonalFm(providerId) : [];
            const seen = new Set<string>();
            const unique = songs.filter(song => { const id = getPlaybackSongKey(song); if (seen.has(id)) return false; seen.add(id); return true; });
            return { providerId, kind, songs: unique, collections, status: unique.length || collections.length ? 'ready' : 'empty' };
        }, signal, refresh);
        if (signal?.aborted || discoveryOwner(providerId) !== owner) throw new DOMException('Owner changed', 'AbortError');
        return result;
    } catch (error) {
        if ((error as Error)?.name === 'AbortError') throw error;
        return { ...base, status: 'error' };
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
