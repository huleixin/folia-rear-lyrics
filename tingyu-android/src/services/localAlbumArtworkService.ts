import type { LocalSong, SongResult, UnifiedSong } from '../types';
import { getLocalSongAlbumContextKey } from '../utils/localLibraryNames';
import { buildLocalLibraryIndex, followEntityRedirect, type LocalLibraryIndex } from '../utils/localLibraryIndex';
import { createLocalAlbumArtworkLookup } from '../utils/localAlbumArtwork';
import { appDatabase } from './appDatabase';
import { getLocalLibraryCatalogSnapshot } from './localLibraryEntityRepository';
import { getPreferredLocalSongCoverUrl, isLocalCoverAssetUrl } from './localCoverAssetUrl';
import { loadCachedOrFetchCover } from './coverCache';

// Already in the content-addressed local repository: bypass per-song image re-encoding.
export const loadLocalPlaybackArtwork = (songId: string, url: string): Promise<string | null> => (
    isLocalCoverAssetUrl(url) ? Promise.resolve(url) : loadCachedOrFetchCover(`cover_local_${songId}`, url)
);

const reusableIndexes = new WeakMap<object, LocalLibraryIndex>();

const getCatalogIndex = (snapshot: Awaited<ReturnType<typeof getLocalLibraryCatalogSnapshot>>): LocalLibraryIndex => {
    let index = reusableIndexes.get(snapshot);
    if (!index) {
        index = buildLocalLibraryIndex(snapshot.entities, snapshot.assignments);
        reusableIndexes.set(snapshot, index);
    }
    return index;
};

const indexScopedArtwork = async (
    songs: LocalSong[],
    index: LocalLibraryIndex,
): Promise<ReturnType<typeof createLocalAlbumArtworkLookup>> => {
    const entityIds = new Set<string>();
    const contexts = new Set<string>();
    for (const song of songs) {
        if (getPreferredLocalSongCoverUrl(song) || song.removedAt || song.excludedFolderPaths?.length) continue;
        const assigned = index.assignmentsBySongId.get(song.id)?.albumEntityId;
        const entity = assigned ? followEntityRedirect(assigned, index.entitiesById) : undefined;
        if (entity) entityIds.add(entity);
        const context = getLocalSongAlbumContextKey(song);
        if (context) contexts.add(context);
    }
    const peers = await appDatabase.transaction('r',
        [appDatabase.local_library_assignments, appDatabase.local_music], async () => {
            const [memberIds, tagged] = await Promise.all([
                entityIds.size ? appDatabase.local_library_assignments.where('albumEntityId').anyOf([...entityIds]).primaryKeys() : [],
                contexts.size ? appDatabase.local_music.where('albumContextKey').anyOf([...contexts]).toArray() : [],
            ]);
            const byId = new Map([...songs, ...tagged].map(song => [song.id, song]));
            const candidates = await appDatabase.local_music.bulkGet(memberIds.filter(id => !byId.has(id)));
            for (const candidate of candidates) if (candidate) byId.set(candidate.id, candidate);
            return [...byId.values()];
        });
    return createLocalAlbumArtworkLookup(peers, getPreferredLocalSongCoverUrl, index);
};

// Cover art is optional. Read only the assigned album and indexed same-folder cohort.
export const resolveLocalPlaybackArtwork = async (
    song: LocalSong,
    catalog?: Awaited<ReturnType<typeof getLocalLibraryCatalogSnapshot>>,
): Promise<string | null> => {
    const own = getPreferredLocalSongCoverUrl(song);
    if (own || song.removedAt || song.excludedFolderPaths?.length) return own;
    try {
        const index = getCatalogIndex(catalog ?? await getLocalLibraryCatalogSnapshot());
        return (await indexScopedArtwork([song], index))(song);
    } catch {
        // An unavailable art repository must not block playback.
        return null;
    }
};

const localIdOf = (song: SongResult): string | undefined => (
    (song as UnifiedSong).localRef?.songId ?? (song.sourceRef?.kind === 'local' ? String(song.sourceRef.mediaId) : undefined)
);

// Android's native recovery plan can contain a stale art URL from a released donor. Refresh only
// cover fields before projecting the snapshot; queue order, positions, source identities and
// live-audio adoption must not change. The same routine handles a bare last-song recovery plan.
export const refreshRecoveredLocalArtwork = async <T extends { song: SongResult; queue: SongResult[] }>(plan: T): Promise<T> => {
    const ids = [...new Set([plan.song, ...plan.queue].map(localIdOf).filter((id): id is string => Boolean(id)))];
    if (!ids.length) return plan;
    try {
        const [snapshot, rows] = await Promise.all([
            getLocalLibraryCatalogSnapshot(),
            appDatabase.local_music.bulkGet(ids),
        ]);
        const tracks = rows.filter((row): row is LocalSong => Boolean(row));
        const lookup = await indexScopedArtwork(tracks, getCatalogIndex(snapshot));
        const covers = new Map(tracks.map(track => [track.id, track.removedAt || track.excludedFolderPaths?.length ? null : lookup(track)]));
        const decorate = (song: SongResult): SongResult => {
            const id = localIdOf(song);
            if (!id) return song;
            const coverUrl = covers.get(id) || undefined;
            return coverUrl === song.album?.coverUrl ? song : { ...song, album: { ...song.album, coverUrl } };
        };
        return { ...plan, song: decorate(plan.song), queue: plan.queue.map(decorate) };
    } catch {
        return plan;
    }
};
