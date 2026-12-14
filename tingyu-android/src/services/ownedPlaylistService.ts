import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { liveQuery } from 'dexie';
import { appDatabase } from './appDatabase';
import type { OwnedPlaylist, OwnedPlaylistEntry, OwnedPlaylistInput } from '../types/ownedPlaylists';
import type { SongResult } from '../types';
import { getPlaybackSourceRef } from '../utils/appPlaybackGuards';
import { useOnlineProviderAccountStore } from '../stores/useOnlineProviderAccountStore';
import { getNavidromeConfig, navidromeApi } from './navidromeService';
import { songSourceId, songSourceLabel } from './onlineMusic/songSourcePresentation';
import { differentPlaylistRecording, samePlaylistRecording, combinePlaylistOrigins, recordingBucket, appendPlaylistTracks, prependPlaylistTracks, playlistCover, playlistText, primaryPlaylistSource, snapshotPlaylistSource } from './ownedPlaylistTracks';

export const useOwnedPlaylistSettings = create<{
    enabled: boolean;
    smart: boolean;
    setEnabled: (enabled: boolean) => void;
    setSmart: (smart: boolean) => void;
}>()(persist(set => ({
    enabled: true,
    smart: true,
    setEnabled: enabled => set({ enabled }),
    setSmart: smart => set({ smart }),
}), { name: 'tingyu-owned-playlist-settings' }));

const playlists = appDatabase.owned_playlists;
const entries = appDatabase.owned_playlist_entries;
const write = <T,>(work: () => Promise<T>) => appDatabase.transaction('rw', [playlists, entries], work);
export const readOwnedPlaylists = () => playlists.orderBy('updatedAt').reverse().toArray();
export const watchOwnedPlaylists = () => liveQuery(readOwnedPlaylists);
export const watchOwnedPlaylistSourceCounts = () => liveQuery(async () => {
    const sets = new Map<string, Set<string>>();
    await entries.each(entry => {
        let bucket = sets.get(entry.playlistId);
        if (!bucket) {
            bucket = new Set<string>();
            sets.set(entry.playlistId, bucket);
        }
        for (const source of entry.sources) bucket.add(songSourceId(source.song));
    });
    const counts: Record<string, number> = {};
    for (const [playlistId, bucket] of sets) counts[playlistId] = bucket.size;
    return counts;
});
export const readOwnedPlaylistEntries = (id: string) =>
    entries.where('[playlistId+position]').between([id, Number.MIN_SAFE_INTEGER], [id, Number.MAX_SAFE_INTEGER], true, true).toArray();
export const watchOwnedPlaylist = (id: string) => liveQuery(() =>
    appDatabase.transaction('r', [playlists, entries], async () => ({
        playlist: await playlists.get(id),
        entries: await readOwnedPlaylistEntries(id),
    })));
export const getOwnedPlaylist = (id: string) => playlists.get(id);

const requirePlaylist = async (id: string) => {
    const playlist = await playlists.get(id);
    if (!playlist) throw new Error('歌单已移除');
    return playlist;
};
const nameOf = (name: string) => {
    const value = playlistText(name, 80);
    if (!value) throw new Error('请输入歌单名称');
    return value;
};
const updateSummary = (playlist: OwnedPlaylist, rows: OwnedPlaylistEntry[]) => playlists.put({
    ...playlist, updatedAt: Math.max(playlist.updatedAt + 1, Date.now()), trackCount: rows.length,
    firstTrackCover: rows[0] ? primaryPlaylistSource(rows[0]).song.album.coverUrl : undefined,
});

export function createOwnedPlaylist(input: { name: string; description?: string; coverUrl?: string }, tracks: readonly OwnedPlaylistInput[] = [], smart = useOwnedPlaylistSettings.getState().smart) {
    const now = Date.now();
    const playlist: OwnedPlaylist = { id: crypto.randomUUID(), name: nameOf(input.name),
        description: playlistText(input.description, 2000), inheritedCover: playlistCover(input.coverUrl),
        createdAt: now, updatedAt: now, trackCount: 0 };
    return write(async () => {
        const rows: OwnedPlaylistEntry[] = [];
        const { result, changed } = appendPlaylistTracks(playlist.id, rows, tracks, smart);
        await entries.bulkAdd(changed);
        await updateSummary(playlist, rows);
        return { id: playlist.id, result };
    });
}

export function addOwnedPlaylistTracks(id: string, inputs: readonly OwnedPlaylistInput[], smart = useOwnedPlaylistSettings.getState().smart) {
    return write(async () => {
        const playlist = await requirePlaylist(id);
        const rows = await readOwnedPlaylistEntries(id);
        const { result, changed } = prependPlaylistTracks(id, rows, inputs, smart);
        if (changed.length) {
            await entries.bulkPut(changed);
            await updateSummary(playlist, rows);
        }
        return result;
    });
}

export function editOwnedPlaylist(id: string, patch: { name?: string; description?: string; customCover?: Blob | null }) {
    return write(async () => {
        const playlist = await requirePlaylist(id);
        if (patch.name !== undefined) playlist.name = nameOf(patch.name);
        if (patch.description !== undefined) playlist.description = playlistText(patch.description, 2000);
        if (patch.customCover !== undefined) {
            playlist.customCover = patch.customCover ?? undefined;
            if (patch.customCover === null) playlist.inheritedCover = undefined;
        }
        await playlists.put({ ...playlist, updatedAt: Math.max(playlist.updatedAt + 1, Date.now()) });
    });
}

export function deleteOwnedPlaylist(id: string) {
    return write(async () => {
        await entries.where('playlistId').equals(id).delete();
        await playlists.delete(id);
    });
}

export function duplicateOwnedPlaylist(id: string) {
    return write(async () => {
        const playlist = await requirePlaylist(id);
        const rows = await readOwnedPlaylistEntries(id);
        const copyId = crypto.randomUUID();
        await playlists.add({ ...playlist, id: copyId, name: nameOf(playlist.name.slice(0, 75) + '（副本）'),
            createdAt: Date.now(), updatedAt: Date.now() });
        await entries.bulkAdd(rows.map(row => ({ ...row, id: crypto.randomUUID(), playlistId: copyId })));
        return copyId;
    });
}

export function removeOwnedPlaylistEntries(id: string, selected: ReadonlySet<string>) {
    return write(async () => {
        const playlist = await requirePlaylist(id);
        const rows = await readOwnedPlaylistEntries(id);
        const removed = rows.filter(row => selected.has(row.id));
        if (removed.length) {
            await entries.bulkDelete(removed.map(row => row.id));
            await updateSummary(playlist, rows.filter(row => !selected.has(row.id)));
        }
        return removed.length;
    });
}

export function moveOwnedPlaylistEntry(id: string, entryId: string, delta: -1 | 1) {
    return write(async () => {
        const playlist = await requirePlaylist(id);
        const rows = await readOwnedPlaylistEntries(id);
        const from = rows.findIndex(row => row.id === entryId);
        const to = from + delta;
        if (from < 0 || to < 0 || to >= rows.length) return;
        const first = rows[from], second = rows[to];
        await entries.bulkPut([{ ...first, position: second.position }, { ...second, position: first.position }]);
        [rows[from], rows[to]] = [second, first];
        await updateSummary(playlist, rows);
    });
}

export function changeOwnedPlaylistSource(id: string, entryId: string, identity: string, remove = false) {
    return write(async () => {
        const playlist = await requirePlaylist(id);
        const rows = await readOwnedPlaylistEntries(id);
        const entry = rows.find(row => row.id === entryId);
        if (!entry?.sources.some(source => source.identity === identity)) throw new Error('来源已移除');
        if (remove) {
            if (entry.primaryIdentity === identity) throw new Error('请先选择其他主播放来源');
            entry.sources = entry.sources.filter(source => source.identity !== identity);
        } else entry.primaryIdentity = identity;
        await entries.put(entry);
        await updateSummary(playlist, rows);
    });
}

/** A confirmed match adds a source to this entry. It never changes the primary source or order. */
export function linkOwnedPlaylistMatch(id: string, entryId: string, original: OwnedPlaylistInput, candidate: OwnedPlaylistInput) {
    const expected = snapshotPlaylistSource(original);
    const next = snapshotPlaylistSource(candidate);
    return write(async () => {
        const playlist = await requirePlaylist(id);
        const entry = await entries.get(entryId);
        if (!entry || entry.playlistId !== id || !expected || entry.primaryIdentity !== expected.identity) {
            throw new Error('歌曲来源已变化，请重新匹配');
        }
        if (!next || next.song.sourceRef.kind !== 'online') throw new Error('匹配结果没有可用的音乐来源');
        if (entry.sources.some(source => source.identity === next.identity)) return false;
        await entries.put({ ...entry, sources: [...entry.sources, next] });
        await playlists.put({ ...playlist, updatedAt: Math.max(playlist.updatedAt + 1, Date.now()) });
        return true;
    });
}

async function navidromeScope() {
    const config = getNavidromeConfig();
    if (!config) return undefined;
    const url = new URL(config.serverUrl);
    const bytes = new TextEncoder().encode(JSON.stringify([url.origin, url.pathname.replace(/\/$/, ''), config.username]));
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
}

export async function prepareOwnedPlaylistTracks(songs: readonly SongResult[]): Promise<OwnedPlaylistInput[]> {
    const accounts = useOnlineProviderAccountStore.getState().accounts;
    const sources = songs.map(song => getPlaybackSourceRef(song));
    const serverScope = sources.some(source => source.kind === 'navidrome') ? await navidromeScope().catch(() => undefined) : undefined;
    return songs.map((song, index) => {
        const source = sources[index];
        const userId = source.kind === 'online' ? accounts[source.providerId]?.user?.id : undefined;
        return { song, accountScope: source.kind === 'navidrome' ? serverScope : userId == null ? undefined : String(userId) };
    });
}

export type OwnedLinkedSource = SongResult & { ownedAccountScope?: string };
export type OwnedPlaybackSong = SongResult & {
    ownedEntryId: string;
    ownedSourceCount: number;
    ownedAccountScope?: string;
    ownedSourceIds: string[];
    ownedAddedAt: number;
    ownedLinkedSources?: OwnedLinkedSource[];
};

function hydrateSourceSong(source: import('../types/ownedPlaylists').OwnedPlaylistSource): OwnedLinkedSource {
    const { song } = source;
    const local = song.sourceRef.kind === 'local' ? { isLocal: true, localRef: { songId: song.sourceRef.mediaId } } : {};
    const navidrome = song.sourceRef.kind === 'navidrome'
        ? { isNavidrome: true, navidromeData: { ...song, isNavidrome: true, navidromeData: { id: song.sourceRef.mediaId } } }
        : {};
    return { ...song, ...local, ...navidrome, ...(source.scope ? { ownedAccountScope: source.scope } : {}) };
}

export function ownedPlaybackSong(entry: OwnedPlaylistEntry): OwnedPlaybackSong {
    const primary = primaryPlaylistSource(entry);
    const hydratedPrimary = hydrateSourceSong(primary);
    const backups = entry.sources.filter(source => source.identity !== primary.identity).map(hydrateSourceSong);
    return {
        ...hydratedPrimary,
        ownedEntryId: entry.id,
        ownedSourceCount: entry.sources.length,
        ownedAccountScope: primary.scope,
        ownedAddedAt: entry.addedAt,
        ownedSourceIds: [...new Set(entry.sources.map(({ song }) => song.sourceRef.kind === 'online' ? song.sourceRef.providerId : song.sourceRef.kind))],
        ...(backups.length ? { ownedLinkedSources: backups } : {}),
    };
}

/** Scoped identities are checked at playback time because the account can change while a queue is open. */
export async function assertOwnedPlaybackScope(song: SongResult) {
    const scope = (song as Partial<OwnedPlaybackSong>).ownedAccountScope;
    if (!scope) return;
    const source = getPlaybackSourceRef(song);
    const current = source.kind === 'navidrome' ? await navidromeScope().catch(() => undefined)
        : source.kind === 'online' ? useOnlineProviderAccountStore.getState().accounts[source.providerId]?.user?.id : undefined;
    if (String(current ?? '') !== scope) throw new Error('请连接原来的音乐服务器或登录原来的音乐账号');
}

export async function resolveOwnedNavidromeSong(song: SongResult) {
    await assertOwnedPlaybackScope(song);
    const config = getNavidromeConfig();
    if (!config) throw new Error('音乐服务器未连接');
    const original = await navidromeApi.getSong(config, getPlaybackSourceRef(song).mediaId);
    await assertOwnedPlaybackScope(song);
    if (!original) throw new Error('音乐服务器无法读取这首歌曲');
    return navidromeApi.toNavidromeSong(config, original);
}

export type PlaylistMergeSuggestion = { keep: string; merge: string; confidence: 'exact' | 'high' | 'suspected' };
export type PlaylistMergeGroup = {
    id: string;
    rows: OwnedPlaylistEntry[];
    edges: PlaylistMergeSuggestion[];
    suspected: boolean;
};

const clonePlaylistEntries = (rows: readonly OwnedPlaylistEntry[]): OwnedPlaylistEntry[] =>
    rows.map(row => ({
        ...row,
        sources: row.sources.map(source => ({
            ...source,
            origins: [...source.origins],
        })),
    }));

export function previewPlaylistMerges(
    rows: readonly OwnedPlaylistEntry[],
    excludedMergeIds?: ReadonlySet<string>,
): PlaylistMergeSuggestion[] {
    const byIdentity = new Map<string, OwnedPlaylistEntry>();
    const byTitle = new Map<string, OwnedPlaylistEntry>();
    const suggestions: PlaylistMergeSuggestion[] = [];
    const membersByEntry = new Map<string, OwnedPlaylistEntry[]>();
    for (const row of rows) {
        const source = primaryPlaylistSource(row);
        const key = recordingBucket(source);
        if (!excludedMergeIds?.has(row.id)) {
            const exact = row.sources.map(item => byIdentity.get(item.identity)).find(Boolean);
            const keep = exact ?? (key ? byTitle.get(key) : undefined);
            if (keep) {
                const group = membersByEntry.get(keep.id) ?? [keep];
                if (group.every(member => !differentPlaylistRecording(primaryPlaylistSource(member), source))) {
                    const confidence = exact ? 'exact' : samePlaylistRecording(primaryPlaylistSource(keep), source) ? 'high' : 'suspected';
                    suggestions.push({ keep: keep.id, merge: row.id, confidence });
                    group.push(row);
                    membersByEntry.set(keep.id, group);
                    membersByEntry.set(row.id, group);
                }
            }
        }
        if (key && !byTitle.has(key)) byTitle.set(key, row);
        for (const item of row.sources) if (!byIdentity.has(item.identity)) byIdentity.set(item.identity, row);
    }
    return suggestions;
}

export function buildPlaylistMergeGroups(
    rows: readonly OwnedPlaylistEntry[],
    excludedMergeIds?: ReadonlySet<string>,
): PlaylistMergeGroup[] {
    const entries = new Map(rows.map(row => [row.id, row]));
    const roots = new Map<string, string>();
    const groups = new Map<string, PlaylistMergeGroup>();
    for (const suggestion of previewPlaylistMerges(rows, excludedMergeIds)) {
        const root = roots.get(suggestion.keep) ?? suggestion.keep;
        roots.set(suggestion.merge, root);
        const group = groups.get(root) ?? { id: root, rows: [entries.get(root)!], edges: [], suspected: false };
        group.rows.push(entries.get(suggestion.merge)!);
        group.edges.push(suggestion);
        group.suspected ||= suggestion.confidence === 'suspected';
        groups.set(root, group);
    }
    return [...groups.values()];
}

export type StagedOwnedPlaylistImport = {
    target: { id: string } | { name: string; description?: string; coverUrl?: string };
    playlistId: string;
    expectedRevision: number;
    previewPlaylist: OwnedPlaylist;
    existingCount: number;
    existingSourceCount: number;
    existingIds: ReadonlySet<string>;
    stagedRows: OwnedPlaylistEntry[];
    changedIds: ReadonlySet<string>;
    groups: PlaylistMergeGroup[];
    baseResult: import('../types/ownedPlaylists').PlaylistAddResult;
};

export async function stageOwnedPlaylistImport(
    target: { id: string } | { name: string; description?: string; coverUrl?: string },
    inputs: readonly OwnedPlaylistInput[],
    smart = useOwnedPlaylistSettings.getState().smart,
): Promise<StagedOwnedPlaylistImport> {
    const snapshot = await appDatabase.transaction('r', [playlists, entries], async () => {
        if ('id' in target) {
            const playlist = await requirePlaylist(target.id);
            const existingRows = await readOwnedPlaylistEntries(target.id);
            return { playlist, existingRows, expectedRevision: playlist.updatedAt };
        }
        const now = Date.now();
        const playlist: OwnedPlaylist = {
            id: crypto.randomUUID(),
            name: nameOf(target.name),
            description: playlistText(target.description, 2000),
            inheritedCover: playlistCover(target.coverUrl),
            createdAt: now,
            updatedAt: now,
            trackCount: 0,
        };
        return { playlist, existingRows: [] as OwnedPlaylistEntry[], expectedRevision: 0 };
    });

    const existingIds = new Set(snapshot.existingRows.map(row => row.id));
    const existingSourceCount = snapshot.existingRows.reduce((sum, row) => sum + row.sources.length, 0);
    const stagedRows = clonePlaylistEntries(snapshot.existingRows);
    const { result, changed } = appendPlaylistTracks(snapshot.playlist.id, stagedRows, inputs, smart);
    const changedIds = new Set(changed.map(row => row.id));
    const groups = smart ? buildPlaylistMergeGroups(stagedRows, existingIds) : [];
    const previewPlaylist: OwnedPlaylist = {
        ...snapshot.playlist,
        trackCount: stagedRows.length,
        firstTrackCover: stagedRows[0] ? primaryPlaylistSource(stagedRows[0]).song.album.coverUrl : undefined,
    };

    return {
        target,
        playlistId: snapshot.playlist.id,
        expectedRevision: snapshot.expectedRevision,
        previewPlaylist,
        existingCount: snapshot.existingRows.length,
        existingSourceCount,
        existingIds,
        stagedRows,
        changedIds,
        groups,
        baseResult: result,
    };
}

export function commitStagedOwnedPlaylistImport(
    staged: StagedOwnedPlaylistImport,
    selectedGroupIds: ReadonlySet<string>,
) {
    return write(async () => {
        const workingRows = clonePlaylistEntries(staged.stagedRows);
        const byId = new Map(workingRows.map(row => [row.id, row]));
        const selectedGroups = staged.groups.filter(group => selectedGroupIds.has(group.id));
        const selectedEdges = selectedGroups.flatMap(group => group.edges);
        const parents = new Map(selectedEdges.map(edge => [edge.merge, edge.keep]));
        const touchedIds = new Set<string>();

        for (const { keep, merge } of selectedEdges) {
            let root = keep;
            while (parents.has(root)) root = parents.get(root)!;
            const targetRow = byId.get(root);
            const sourceRow = byId.get(merge);
            if (!targetRow || !sourceRow) continue;
            const tracks = new Map(targetRow.sources.map(item => [item.identity, item]));
            for (const item of sourceRow.sources) {
                const prior = tracks.get(item.identity);
                tracks.set(item.identity, prior ? combinePlaylistOrigins(prior, item) : item);
            }
            targetRow.sources = [...tracks.values()];
            targetRow.suspectedDuplicate = false;
            touchedIds.add(targetRow.id);
        }

        const finalRows = workingRows.filter(row => !parents.has(row.id));
        const userMerged = parents.size;
        const added = Math.max(0, staged.baseResult.added - userMerged);
        const finalSourceCount = finalRows.reduce((sum, row) => sum + row.sources.length, 0);
        const linked = Math.max(0, (finalSourceCount - staged.existingSourceCount) - added);
        const suspected = staged.groups.reduce(
            (count, group) => count + (selectedGroupIds.has(group.id) ? 0 : group.edges.length),
            0,
        );
        const result: import('../types/ownedPlaylists').PlaylistAddResult = {
            read: staged.baseResult.read,
            added,
            skipped: staged.baseResult.skipped,
            merged: staged.baseResult.merged,
            userMerged,
            linked,
            suspected,
            failed: staged.baseResult.failed,
        };

        if ('id' in staged.target) {
            const playlist = await requirePlaylist(staged.target.id);
            if (playlist.updatedAt !== staged.expectedRevision) {
                throw new Error('目标歌单在确认期间已发生变化，请重新导入');
            }
            const toWrite = finalRows.filter(row => staged.changedIds.has(row.id) || touchedIds.has(row.id));
            if (toWrite.length) {
                await entries.bulkPut(toWrite);
                await updateSummary(playlist, finalRows);
            }
            return { id: playlist.id, result };
        }

        if (!finalRows.length) {
            return { id: undefined, result };
        }

        const now = Date.now();
        const playlist: OwnedPlaylist = {
            id: staged.playlistId,
            name: nameOf(staged.target.name),
            description: playlistText(staged.target.description, 2000),
            inheritedCover: playlistCover(staged.target.coverUrl),
            createdAt: now,
            updatedAt: now,
            trackCount: 0,
        };
        await entries.bulkAdd(finalRows);
        await updateSummary(playlist, finalRows);
        return { id: playlist.id, result };
    });
}

export function mergeOwnedPlaylistEntries(id: string, selected: readonly PlaylistMergeSuggestion[], expectedRevision: number) {
    return write(async () => {
        const playlist = await requirePlaylist(id);
        if (playlist.updatedAt !== expectedRevision) throw new Error('歌单已更新，请重新扫描');
        const rows = await readOwnedPlaylistEntries(id);
        const valid = new Map(previewPlaylistMerges(rows).map(item => [item.merge, item]));
        const byId = new Map(rows.map(row => [row.id, row]));
        const changed = new Set<OwnedPlaylistEntry>();
        for (const suggestion of selected) {
            const current = valid.get(suggestion.merge);
            if (current?.keep !== suggestion.keep || current.confidence !== suggestion.confidence) throw new Error('合并建议已过期');
        }
        const parents = new Map(selected.map(item => [item.merge, item.keep]));
        for (const { keep, merge } of selected) {
            let root = keep;
            while (parents.has(root)) root = parents.get(root)!;
            const target = byId.get(root)!;
            const source = byId.get(merge)!;
            const tracks = new Map(target.sources.map(item => [item.identity, item]));
            for (const item of source.sources) {
                const prior = tracks.get(item.identity);
                tracks.set(item.identity, prior ? combinePlaylistOrigins(prior, item) : item);
            }
            target.sources = [...tracks.values()];
            target.suspectedDuplicate = false;
            changed.add(target);
        }
        await entries.bulkPut([...changed]);
        await entries.bulkDelete([...parents.keys()]);
        await updateSummary(playlist, rows.filter(row => !parents.has(row.id)));
        return {
            removed: parents.size,
            sourceCount: [...changed].reduce((count, row) => count + row.sources.length, 0),
            platforms: [...new Set([...changed].flatMap(row => row.sources.map(source => songSourceLabel(source.song))))],
        };
    });
}

export const playlistResultText = (result: import('../types/ownedPlaylists').PlaylistAddResult) =>
    `读取 ${result.read} 首 · 新增 ${result.added} 首 · 同来源跳过 ${result.skipped} 首 · 跨平台合并 ${result.merged} 首 · 新关联 ${result.linked} 个来源 · 保留疑似重复 ${result.suspected} 首 · 失败 ${result.failed} 首`;

