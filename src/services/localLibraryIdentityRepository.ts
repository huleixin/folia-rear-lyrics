import type { LocalSong, LocalPlaylist } from '../types';
import type { LocalLibraryAssignment } from '../types/localLibrary';
import { appDatabase } from './appDatabase';
import { getLocalSongIdentityAliases, localSourceAliases, songMatchesFolder } from '../utils/localSongIdentity';
import { sanitizeLocalSongForStorage } from './repositories/localSongRepository';
import { getLocalSongId } from './playbackAdapters';

// src/services/localLibraryIdentityRepository.ts
// Identity reconciliation and association migration share the import transaction.
export const localIdentityTables = () => [
    appDatabase.local_music, appDatabase.local_library_assignments, appDatabase.local_library_entities,
    appDatabase.local_song_redirects, appDatabase.local_library_exclusions,
    appDatabase.local_play_history, appDatabase.listening_sessions, appDatabase.user_cache,
];
const defined = (song: LocalSong) => Object.fromEntries(Object.entries(song).filter(([, value]) => value !== undefined));
export function localSourceRevisionChanged(keep: LocalSong, other: LocalSong): boolean {
    return (other.fileSize > 0 && keep.fileSize > 0 && other.fileSize !== keep.fileSize)
        || (Boolean(other.fileLastModified && keep.fileLastModified) && other.fileLastModified !== keep.fileLastModified);
}
function combineAliases(keep: LocalSong, other: LocalSong): string[] {
    const incoming = getLocalSongIdentityAliases(other);
    const hashes = incoming.filter(alias => alias.startsWith('sha256:'));
    const changed = localSourceRevisionChanged(keep, other) || (hashes.length > 0
        && getLocalSongIdentityAliases(keep).some(alias => alias.startsWith('sha256:') && !hashes.includes(alias)));
    return [...new Set([...getLocalSongIdentityAliases(keep).filter(alias => !changed || !alias.startsWith('sha256:')), ...incoming])];
}
function mergeSong(keep: LocalSong, other: LocalSong): LocalSong {
    const preferred = other.titleOrigin !== 'import' && keep.titleOrigin === 'import' ? other : keep;
    const merged = { ...defined(other), ...defined(keep), ...defined(preferred),
        id: keep.id, addedAt: Math.min(keep.addedAt, other.addedAt),
        identityAliases: combineAliases(keep, other),
        importOrigin: keep.importOrigin === 'manual' || other.importOrigin === 'manual' ? 'manual' : keep.importOrigin,
        removedAt: keep.removedAt || other.removedAt,
    } as LocalSong;
    // Keep the independent imported copy available after a scan or permission change.
    const imported = [other, keep].find(song => song.nativeAudioRef?.startsWith('imported-'));
    if (imported) merged.nativeAudioRef = imported.nativeAudioRef;
    const manualLyrics = [keep, other].find(song => song.hasManualLyricSelection);
    if (manualLyrics) {
        for (const key of ['matchedLyrics', 'matchedLyricsSongId', 'matchedLyricsSource', 'matchedLyricsProviderPlatform',
            'lyricsSource', 'hasManualLyricSelection'] as const) {
            Object.assign(merged, { [key]: manualLyrics[key] });
        }
    }
    merged.markedPureMusic = keep.markedPureMusic || other.markedPureMusic;
    return merged;
}
const originRank = (origin: string) => ['import', 'auto-match', 'manual-match', 'manual', 'split'].indexOf(origin);
function mergeAssignment(keep: LocalLibraryAssignment, other: LocalLibraryAssignment): LocalLibraryAssignment {
    const artist = originRank(other.artistOrigin) > originRank(keep.artistOrigin) ? other : keep;
    const album = originRank(other.albumOrigin) > originRank(keep.albumOrigin) ? other : keep;
    return { ...keep, artistEntityIds: artist.artistEntityIds, artistOrigin: artist.artistOrigin,
        albumEntityId: album.albumEntityId, albumOrigin: album.albumOrigin };
}
async function migrateReferences(old: LocalSong, keep: LocalSong): Promise<void> {
    const [oldAssignment, keepAssignment, oldHistory, keepHistory, playlists] = await Promise.all([
        appDatabase.local_library_assignments.get(old.id), appDatabase.local_library_assignments.get(keep.id),
        appDatabase.local_play_history.get(old.id), appDatabase.local_play_history.get(keep.id),
        appDatabase.user_cache.get('local_playlists'),
    ]);
    const backupKey = 'local_identity_backup:' + keep.id;
    if (!await appDatabase.user_cache.get(backupKey)) {
        await appDatabase.user_cache.put({ key: backupKey, data: { song: await appDatabase.local_music.get(keep.id), assignment: keepAssignment }, timestamp: Date.now() });
    }
    await appDatabase.local_song_redirects.put({ id: old.id, songId: keep.id, original: old, assignment: oldAssignment });
    if (oldAssignment) await appDatabase.local_library_assignments.put(keepAssignment
        ? mergeAssignment(keepAssignment, oldAssignment) : { ...oldAssignment, songId: keep.id });
    if (oldHistory) await appDatabase.local_play_history.put({
        songId: keep.id, playCount: oldHistory.playCount + (keepHistory?.playCount || 0),
        firstPlayedAt: Math.min(oldHistory.firstPlayedAt, keepHistory?.firstPlayedAt ?? Infinity),
        lastPlayedAt: Math.max(oldHistory.lastPlayedAt, keepHistory?.lastPlayedAt || 0),
        hiddenFromRecent: !keepHistory || oldHistory.lastPlayedAt > keepHistory.lastPlayedAt
            ? oldHistory.hiddenFromRecent : keepHistory.hiddenFromRecent,
    });
    if (playlists && Array.isArray(playlists.data)) {
        const data = (playlists.data as LocalPlaylist[]).map(playlist => {
            const updated = { ...playlist } as LocalPlaylist & Record<string, unknown>;
            for (const key of ['songIds', 'trackIds', 'songs', 'tracks']) {
                if (!Array.isArray(updated[key])) continue;
                updated[key] = (updated[key] as unknown[]).map(value => typeof value === 'string'
                    ? (value === old.id ? keep.id : value)
                    : value && typeof value === 'object' && 'id' in value && value.id === old.id ? { ...value, id: keep.id } : value);
            }
            updated.songIds = [...new Set(updated.songIds || [])];
            return updated;
        });
        await appDatabase.user_cache.put({ ...playlists, data });
    }
    await appDatabase.listening_sessions.where('songKey').equals(`local:${old.id}`).modify(session => {
        session.songKey = `local:${keep.id}`;
        session.song = { ...session.song, id: getLocalSongId(keep), sourceRef: { kind: 'local', mediaId: keep.id } };
        Object.assign(session.song, { localRef: { songId: keep.id } });
    });
    await appDatabase.local_music.delete(old.id);
    await appDatabase.local_library_assignments.delete(old.id);
    await appDatabase.local_play_history.delete(old.id);
    await appDatabase.local_song_redirects.where('songId').equals(old.id).modify({ songId: keep.id });
}

// Called inside a read/write transaction: serializes scan/manual races and removal suppression.
export async function reconcileImportedSongIdentities(songs: LocalSong[], repair = false, includeRemoved = false): Promise<LocalSong[]> {
    if (!songs.length) return [];
    const paths = (await appDatabase.local_library_exclusions.toArray()).map(entry => entry.path);
    const redirectRows = await appDatabase.local_song_redirects.bulkGet(songs.map(song => song.id));
    const redirects = new Map(redirectRows.flatMap(row => row ? [[row.id, row.songId] as const] : []));
    const ids = [...new Set(songs.flatMap(song => [song.id, redirects.get(song.id) || song.id]))];
    const aliases = [...new Set(songs.flatMap(getLocalSongIdentityAliases))];
    const [directRows, matchingRows] = await Promise.all([
        appDatabase.local_music.bulkGet(ids),
        aliases.length ? appDatabase.local_music.where('identityAliases').anyOf(aliases).distinct().toArray() : [],
    ]);
    const rows = new Map([...directRows, ...matchingRows].flatMap(row => row ? [[row.id, row] as const] : []));
    const byAlias = new Map<string, Set<string>>();
    const index = (song: LocalSong) => {
        rows.set(song.id, song);
        for (const alias of getLocalSongIdentityAliases(song)) {
            const members = byAlias.get(alias) || new Set<string>(); members.add(song.id); byAlias.set(alias, members);
        }
    };
    const unindex = (song: LocalSong) => {
        rows.delete(song.id);
        for (const alias of getLocalSongIdentityAliases(song)) byAlias.get(alias)?.delete(song.id);
    };
    [...rows.values()].forEach(index);
    const result = new Map<string, LocalSong>();
    for (const input of songs) {
        let candidate = input;
        if (repair) {
            const current = rows.get(input.id);
            if (!current) continue;
            candidate = { ...current, identityAliases: localSourceRevisionChanged(current, input)
                ? getLocalSongIdentityAliases(current) : combineAliases(current, input) };
        }
        const matchingIds = new Set(getLocalSongIdentityAliases(candidate).flatMap(alias => [...(byAlias.get(alias) || [])]));
        const directId = redirects.get(input.id) || input.id;
        if (rows.has(directId)) matchingIds.add(directId);
        const existing = [...matchingIds].flatMap(id => rows.get(id) ? [rows.get(id)!] : [])
            .sort((a, b) => a.addedAt - b.addedAt || a.id.localeCompare(b.id));
        let canonical = existing[0];
        if (canonical) {
            const original = canonical;
            if (input.id === canonical.id && !repair) canonical = { ...candidate, removedAt: canonical.removedAt,
                identityAliases: combineAliases(canonical, candidate) };
            for (const duplicate of existing.slice(1)) {
                canonical = mergeSong(canonical, duplicate);
                await migrateReferences(duplicate, canonical);
                unindex(duplicate); result.delete(duplicate.id);
                for (const [id, target] of redirects) if (target === duplicate.id) redirects.set(id, canonical.id);
                redirects.set(duplicate.id, canonical.id);
            }
            if (input.id !== canonical.id || repair) {
                canonical = mergeSong(canonical, candidate);
                if (input.id !== canonical.id && !redirects.has(input.id)) {
                    await appDatabase.local_song_redirects.put({ id: input.id, songId: canonical.id, original: input });
                    redirects.set(input.id, canonical.id);
                }
            }
            unindex(original);
        } else canonical = { ...candidate, identityAliases: getLocalSongIdentityAliases(candidate) };
        canonical.excludedFolderPaths = paths.filter(path => songMatchesFolder(canonical, path));
        index(canonical); result.set(canonical.id, canonical);
    }
    const committed = [...result.values()];
    await appDatabase.local_music.bulkPut(committed.map(sanitizeLocalSongForStorage));
    return includeRemoved ? committed : committed.filter(song => !song.removedAt && !song.excludedFolderPaths?.length);
}

// Old imported rows have no reversible source URI. Hash only filename/size collision groups;
// a complete SHA-256 confirms equal bytes without equating different encodings or versions.
export async function enrichLegacyLocalIdentities(songs: LocalSong[]): Promise<LocalSong[]> {
    const plugin = typeof window === 'undefined' ? null : (window as any).Capacitor?.Plugins?.FoliaNative;
    if (!plugin?.localAudioIdentity) return songs;
    const groups = new Map<string, LocalSong[]>();
    for (const song of songs) {
        if (!song.nativeAudioRef || song.fileSize <= 0) continue;
        const key = `${song.fileName}:${song.fileSize}`;
        const group = groups.get(key) || [];
        group.push(song);
        groups.set(key, group);
    }
    const refs = [...new Set([...groups.values()].filter(group => group.length > 1
        && group.some(song => song.nativeAudioRef?.startsWith('imported-')))
        // Filename + size only selects an ambiguity group. The final identity decision
        // still requires a full hash, including for MediaStore/SAF refs from a scan.
        .flatMap(group => group.filter(song => !song.identityAliases?.some(alias => alias.startsWith('sha256:')))
            .map(song => song.nativeAudioRef!)))];
    const identities = new Map<string, { hash?: string; path?: string }>();
    for (let offset = 0; offset < refs.length; offset += 12) {
        try {
            const response = await plugin.localAudioIdentity({ refs: refs.slice(offset, offset + 12) });
            for (const item of response.identities || []) identities.set(item.ref, item);
        } catch { /* Retry unreadable providers on import without blocking library access. */ }
    }
    return songs.map(song => {
        const identity = identities.get(song.nativeAudioRef || '');
        return identity ? { ...song, identityAliases: [...getLocalSongIdentityAliases(song),
            ...(identity.hash ? [`sha256:${identity.hash}`] : []),
            ...(identity.path && !song.nativeAudioRef?.startsWith('imported-') ? localSourceAliases(identity.path) : [])] } : song;
    });
}
let repairTask: Promise<void> | undefined;
export async function repairLocalSongIdentities(): Promise<void> {
    if (repairTask) return repairTask;
    const task = repairIdentityRecords();
    repairTask = task;
    try { await task; } finally { if (repairTask === task) repairTask = undefined; }
}
async function repairIdentityRecords(): Promise<void> {
    if (await appDatabase.user_cache.get('local_identity_v5')) return;
    const songs = await enrichLegacyLocalIdentities(await appDatabase.local_music.toArray());
    await appDatabase.transaction('rw', localIdentityTables(), async () => {
        if (await appDatabase.user_cache.get('local_identity_v5')) return;
        await reconcileImportedSongIdentities(songs, true);
        await appDatabase.user_cache.put({ key: 'local_identity_v5', data: true, timestamp: Date.now() });
    });
}

// Hashing stays outside IndexedDB transactions. Only new evidence is applied to fresh rows.
export async function prepareLocalImportIdentityEvidence(incoming: LocalSong[]): Promise<LocalSong[]> {
    const existing = await appDatabase.local_music.toArray();
    const enriched = await enrichLegacyLocalIdentities([...existing, ...incoming]);
    await appDatabase.transaction('rw', localIdentityTables(), async () => {
        for (const song of enriched.slice(0, existing.length)) {
            const current = await appDatabase.local_music.get(song.id);
            if (!current || localSourceRevisionChanged(current, song)) continue;
            if (JSON.stringify(song.identityAliases) === JSON.stringify(current.identityAliases)) continue;
            await reconcileImportedSongIdentities([{ ...current, identityAliases: song.identityAliases }], true);
        }
    });
    return enriched.slice(existing.length);
}
