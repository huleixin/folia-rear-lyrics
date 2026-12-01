import type { ProviderCollection, ProviderPage } from '../types/onlineMusic';
import type { OwnedPlaylistInput, PlaylistAddResult } from '../types/ownedPlaylists';
import type { LocalPlaylist, LocalSong } from '../types';
import { omni } from './onlineMusic/omni';
import { captureAccountAction } from './onlineMusic/accountActionScope';
import { getNavidromeConfig, navidromeApi } from './navidromeService';
import { buildLocalQueue } from './playbackAdapters';
import {
    commitStagedOwnedPlaylistImport,
    prepareOwnedPlaylistTracks,
    stageOwnedPlaylistImport,
    type StagedOwnedPlaylistImport,
} from './ownedPlaylistService';

export type PlaylistImportSource =
    | { key: string; collection: ProviderCollection; assertAccount?: () => void }
    | { key: string; name: string; source: string; tracks: readonly OwnedPlaylistInput[]; description?: string; coverUrl?: string }
    | { key: string; name: string; source: 'navidrome'; playlistId: string; trackCount?: number; description?: string };

export function buildLocalPlaylistImportSources(localPlaylists: readonly LocalPlaylist[], localSongs: readonly LocalSong[]): PlaylistImportSource[] {
    const byId = new Map(localSongs.map(song => [song.id, song]));
    const sources: PlaylistImportSource[] = [];
    for (const playlist of localPlaylists) {
        const songs = playlist.songIds.flatMap(id => {
            const match = byId.get(id);
            return match ? [match] : [];
        });
        if (!songs.length) continue;
        const tracks = buildLocalQueue(songs).map(song => ({ song }));
        sources.push({
            key: 'local-playlist:' + playlist.id,
            name: playlist.name,
            source: 'local',
            tracks,
            coverUrl: tracks.find(t => t.song.album?.coverUrl)?.song.album.coverUrl,
        });
    }
    if (localSongs.length) {
        const tracks = buildLocalQueue([...localSongs]).map(song => ({ song }));
        sources.push({
            key: 'local-all',
            name: '全部本地音乐',
            source: 'local',
            tracks,
            coverUrl: tracks.find(t => t.song.album?.coverUrl)?.song.album.coverUrl,
        });
    }
    return sources;
}

export async function readImportableNavidromePlaylists(signal: AbortSignal): Promise<PlaylistImportSource[]> {
    const config = getNavidromeConfig();
    if (!config) return [];
    signal.throwIfAborted();
    const playlists = await navidromeApi.getPlaylists(config);
    signal.throwIfAborted();
    return playlists.map(playlist => ({
        key: 'navidrome:' + playlist.id,
        name: playlist.name,
        source: 'navidrome' as const,
        playlistId: playlist.id,
        trackCount: playlist.songCount,
        description: playlist.comment,
    }));
}

export async function readPlaylistImportPages<T>(
    read: (offset: number) => Promise<ProviderPage<T>>,
    signal: AbortSignal,
    onPage: (items: T[], total?: number) => void,
) {
    let offset = 0;
    let pages = 0;
    while (pages < 500) {
        pages += 1;
        signal.throwIfAborted();
        const page = await read(offset);
        signal.throwIfAborted();
        onPage(page.items, page.total);
        if (!page.hasMore) return;
        if (!Number.isSafeInteger(page.nextOffset) || page.nextOffset <= offset || (page.items.length === 0 && page.nextOffset === offset)) {
            throw new Error('平台分页未继续推进');
        }
        offset = page.nextOffset;
    }
    throw new Error('平台分页超出安全上限');
}

export function discoverPlaylistImportProviders() {
    return omni.getProviderSummaries().filter(provider => omni.supportsPlaylistImport(provider.providerId))
        .filter(provider => provider.availability.configured);
}

export function listUnloggedImportProviders() {
    return discoverPlaylistImportProviders().filter(provider =>
        provider.requiresAccount && (!provider.user || provider.status !== 'authenticated'),
    );
}

export async function readImportablePlaylistPage(
    provider: ReturnType<typeof discoverPlaylistImportProviders>[number],
    offset: number,
    signal: AbortSignal,
): Promise<{ items: ProviderCollection[]; hasMore: boolean; nextOffset: number; total?: number }> {
    if (provider.requiresAccount && (!provider.user || provider.status !== 'authenticated')) {
        throw new Error('请先登录音乐平台');
    }
    const assertAccount = captureAccountAction(provider.providerId);
    assertAccount();
    signal.throwIfAborted();
    const page = await omni.getProviderUserPlaylists(provider.providerId, provider.user?.id ?? '', { limit: 100, offset });
    signal.throwIfAborted();
    assertAccount();
    const items = page.items.filter(item => item.type === 'playlist' && item.providerId === provider.providerId);
    const nextOffset = Number.isSafeInteger(page.nextOffset) && page.nextOffset > offset ? page.nextOffset : offset + page.items.length;
    const hasMore = Boolean(page.hasMore && nextOffset > offset);
    return { items, hasMore, nextOffset, total: page.total };
}

export type PlaylistImportProgressDetail = {
    platformName: string;
    playlistName: string;
    playlistIndex: number;
    playlistTotal: number;
    playlistRead: number;
    playlistExpectedTotal?: number;
    totalRead: number;
    committing: boolean;
};

export async function readImportablePlaylists(provider: ReturnType<typeof discoverPlaylistImportProviders>[number], signal: AbortSignal) {
    if (provider.requiresAccount && (!provider.user || provider.status !== 'authenticated')) throw new Error('请先登录音乐平台');
    const assertAccount = captureAccountAction(provider.providerId);
    const found = new Map<string, ProviderCollection>();
    await readPlaylistImportPages(async offset => {
        assertAccount();
        const page = await omni.getProviderUserPlaylists(provider.providerId, provider.user?.id ?? '', { limit: 100, offset });
        assertAccount();
        return page;
    }, signal, items => {
        for (const item of items) {
            if (item.type === 'playlist' && item.providerId === provider.providerId) found.set(String(item.id), item);
        }
    });
    return [...found.values()];
}

export type ImportFailureItem = { key: string; name: string; reason: string; count?: number };

export type PlaylistImportCommitResult = {
    id: string | undefined;
    result: PlaylistAddResult;
    failures: ImportFailureItem[];
};

export type PlaylistImportSession = {
    staged: StagedOwnedPlaylistImport;
    read: number;
    failures: ImportFailureItem[];
    committed: boolean;
};

export type PrepareOwnedPlaylistImportOutcome =
    | ({ kind: 'done' } & PlaylistImportCommitResult)
    | { kind: 'confirm'; session: PlaylistImportSession };

function mergeImportFailures(
    result: PlaylistAddResult,
    read: number,
    failures: readonly ImportFailureItem[],
): PlaylistAddResult {
    return {
        ...result,
        read,
        failed: result.failed + failures.reduce((sum, item) => sum + (item.count ?? 0), 0),
    };
}

export async function commitOwnedPlaylistImportSession(
    session: PlaylistImportSession,
    selectedGroupIds: ReadonlySet<string>,
): Promise<PlaylistImportCommitResult> {
    if (session.committed) {
        throw new Error('本次导入已提交，请勿重复操作');
    }
    const saved = await commitStagedOwnedPlaylistImport(session.staged, selectedGroupIds);
    session.committed = true;
    return {
        id: saved.id,
        result: mergeImportFailures(saved.result, session.read, session.failures),
        failures: session.failures,
    };
}

export async function prepareOwnedPlaylistImport({
    sources, target, smart, signal, progress,
}: {
    sources: readonly PlaylistImportSource[];
    target: { id: string } | { name: string; description?: string; coverUrl?: string };
    smart: boolean;
    signal: AbortSignal;
    progress: (text: string, committing?: boolean, detail?: PlaylistImportProgressDetail) => void;
}): Promise<PrepareOwnedPlaylistImportOutcome> {
    const accounts = new Map(omni.getProviderSummaries().map(item => [item.providerId, item.user?.id]));
    const accountChecks = new Map(sources.flatMap(source => 'collection' in source
        ? [[source.collection.providerId, captureAccountAction(source.collection.providerId)] as const] : []));
    const failures: ImportFailureItem[] = [];
    const inputs: OwnedPlaylistInput[] = [];
    let read = 0;
    let inherited: { description?: string; coverUrl?: string } | undefined;
    const totalSources = sources.length;
    for (const [sourceIndex, source] of sources.entries()) {
        signal.throwIfAborted();
        if ('playlistId' in source) {
            progress(`正在读取 Navidrome · ${source.name} · 已读取 ${read} 首`, false, {
                platformName: 'Navidrome', playlistName: source.name,
                playlistIndex: sourceIndex + 1, playlistTotal: totalSources,
                playlistRead: 0, playlistExpectedTotal: source.trackCount, totalRead: read, committing: false,
            });
            try {
                const config = getNavidromeConfig();
                if (!config) throw new Error('音乐服务器未连接');
                const detail = await navidromeApi.getPlaylist(config, source.playlistId);
                signal.throwIfAborted();
                if (!detail) throw new Error('无法读取服务器歌单');
                const songs = (detail.entry ?? []).map(entry => navidromeApi.toNavidromeSong(config, entry));
                const prepared = await prepareOwnedPlaylistTracks(songs);
                read += prepared.length;
                for (const item of prepared) {
                    inputs.push({ ...item, origin: { source: 'navidrome', collectionId: source.playlistId, name: source.name } });
                }
                inherited ??= { description: detail.comment || source.description, coverUrl: songs[0]?.album.coverUrl };
                progress(`已读取 Navidrome · ${source.name} · 共 ${read} 首`, false, {
                    platformName: 'Navidrome', playlistName: source.name,
                    playlistIndex: sourceIndex + 1, playlistTotal: totalSources,
                    playlistRead: prepared.length, playlistExpectedTotal: prepared.length, totalRead: read, committing: false,
                });
            } catch (error) {
                signal.throwIfAborted();
                failures.push({ key: source.key, name: source.name, reason: error instanceof Error ? error.message : '读取失败', count: source.trackCount });
            }
            continue;
        }
        if ('tracks' in source) {
            const groupName = source.source === 'local' ? '本地音乐' : source.source === 'smart' ? '智能歌单' : omni.getProviderLabel(source.source, false);
            progress(`${source.name} · 已读取 ${read} 首`, false, {
                platformName: groupName, playlistName: source.name,
                playlistIndex: sourceIndex + 1, playlistTotal: totalSources,
                playlistRead: 0, playlistExpectedTotal: source.tracks.length, totalRead: read, committing: false,
            });
            const prepared = await prepareOwnedPlaylistTracks(source.tracks.map(track => track.song));
            for (const [index, track] of source.tracks.entries()) inputs.push({ ...prepared[index], ...track,
                origin: { source: source.source, collectionId: source.key, name: source.name } });
            read += source.tracks.length;
            inherited ??= { description: source.description, coverUrl: source.coverUrl };
            progress(`${source.name} · 已读取 ${read} 首`, false, {
                platformName: groupName, playlistName: source.name,
                playlistIndex: sourceIndex + 1, playlistTotal: totalSources,
                playlistRead: source.tracks.length, playlistExpectedTotal: source.tracks.length, totalRead: read, committing: false,
            });
            continue;
        }
        const { collection } = source;
        const provider = omni.getProviderLabel(collection.providerId, false);
        const assertAccount = () => {
            source.assertAccount?.();
            accountChecks.get(collection.providerId)?.();
        };
        const fetched: OwnedPlaylistInput[] = [];
        try {
            if (!omni.supportsPlaylistImport(collection.providerId, true)) throw new Error('该平台没有完整歌单读取能力');
            assertAccount();
            const detail = await omni.getCollectionDetail(collection).catch(() => null);
            signal.throwIfAborted();
            assertAccount();
            const descriptor = detail ? { ...collection, ...detail, providerData: { ...collection.providerData, ...detail.providerData } } : collection;
            const account = accounts.get(collection.providerId);
            let reportedTotal = descriptor.trackCount;
            progress(`正在读取 ${provider} · ${collection.name} · 已读取 ${read} 首`, false, {
                platformName: provider, playlistName: collection.name,
                playlistIndex: sourceIndex + 1, playlistTotal: totalSources,
                playlistRead: 0, playlistExpectedTotal: reportedTotal ?? undefined, totalRead: read, committing: false,
            });
            await readPlaylistImportPages(async offset => {
                assertAccount();
                const page = await omni.getCollectionTracks(descriptor, { limit: 100, offset });
                assertAccount();
                return page;
            }, signal, (songs, total) => {
                reportedTotal = total ?? reportedTotal;
                read += songs.length;
                for (const song of songs) fetched.push({
                    song, accountScope: account == null ? undefined : String(account),
                    origin: { source: collection.providerId, collectionId: String(collection.id), name: collection.name },
                });
                progress(`正在读取 ${provider} · ${collection.name} · 本歌单 ${fetched.length}${total == null ? '' : '/' + total} 首 · 共读取 ${read} 首`, false, {
                    platformName: provider, playlistName: collection.name,
                    playlistIndex: sourceIndex + 1, playlistTotal: totalSources,
                    playlistRead: fetched.length, playlistExpectedTotal: reportedTotal ?? undefined, totalRead: read, committing: false,
                });
            });
            if (reportedTotal != null && fetched.length < reportedTotal) {
                failures.push({ key: source.key, name: collection.name, reason: '平台返回的歌曲少于歌单标注数量', count: reportedTotal - fetched.length });
            }
            inherited ??= descriptor;
            inputs.push(...fetched);
        } catch (error) {
            signal.throwIfAborted();
            const count = collection.trackCount == null ? undefined : Math.max(collection.trackCount, fetched.length);
            failures.push({ key: source.key, name: collection.name, reason: error instanceof Error ? error.message : '读取失败', count });
        }
    }
    signal.throwIfAborted();
    const empty: PlaylistAddResult = { read, added: 0, skipped: 0, merged: 0, userMerged: 0, linked: 0, suspected: 0, failed: 0 };
    if (!inputs.length) {
        return { kind: 'done', id: undefined, result: mergeImportFailures(empty, read, failures), failures };
    }
    const resolvedTarget = 'id' in target
        ? target
        : { ...target, description: target.description ?? inherited?.description, coverUrl: target.coverUrl ?? inherited?.coverUrl };
    const staged = await stageOwnedPlaylistImport(resolvedTarget, inputs, smart);
    signal.throwIfAborted();

    const session: PlaylistImportSession = { staged, read, failures, committed: false };
    if (smart && staged.groups.length > 0) {
        return { kind: 'confirm', session };
    }

    progress(`正在匹配并保存 ${inputs.length} 首`, true, {
        platformName: '本地歌单库', playlistName: '去重与保存',
        playlistIndex: totalSources, playlistTotal: totalSources,
        playlistRead: inputs.length, playlistExpectedTotal: inputs.length, totalRead: read, committing: true,
    });
    const saved = await commitOwnedPlaylistImportSession(session, new Set());
    return { kind: 'done', ...saved };
}

export async function runOwnedPlaylistImport(args: {
    sources: readonly PlaylistImportSource[];
    target: { id: string } | { name: string; description?: string; coverUrl?: string };
    smart: boolean;
    signal: AbortSignal;
    progress: (text: string, committing?: boolean, detail?: PlaylistImportProgressDetail) => void;
}): Promise<PlaylistImportCommitResult> {
    const prepared = await prepareOwnedPlaylistImport(args);
    if (prepared.kind === 'done') return prepared;
    return commitOwnedPlaylistImportSession(prepared.session, new Set());
}

