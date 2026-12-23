import type { LocalSong } from '../types';
import type { LocalLibraryIndex } from './localLibraryIndex';
import { followEntityRedirect } from './localLibraryIndex';
import { getImportedAlbumName, getImportedArtistNames, normalizeLocalLibraryName } from './localLibraryNames';

const visible = (song: LocalSong): boolean => !song.removedAt && !song.excludedFolderPaths?.length;
const providerAlbumKey = (song: LocalSong): string | undefined => {
    const m = song.onlineMetadata;
    const id = m?.albumId || m?.album?.id;
    return m?.source && id ? JSON.stringify([m.source, String(id)]) : undefined;
};
const tagKey = (song: LocalSong): string | undefined => {
    const name = getImportedAlbumName(song);
    const artists = [...new Set(getImportedArtistNames(song).map(normalizeLocalLibraryName))].sort();
    return name && artists.length ? JSON.stringify([normalizeLocalLibraryName(name), artists]) : undefined;
};
const keysFor = (song: LocalSong, index?: LocalLibraryIndex): string[] => {
    if (!visible(song)) return [];
    const assignment = index?.assignmentsBySongId.get(song.id);
    const entity = assignment?.albumEntityId && index
        ? followEntityRedirect(assignment.albumEntityId, index.entitiesById) : undefined;
    const provider = providerAlbumKey(song);
    const tags = tagKey(song);
    // An explicit assignment is intentional. Automatically grouped IDs by themselves can join
    // unrelated albums in legacy imports; legacy IDs must be corroborated by tags or provider ID.
    const keys: string[] = [];
    if (entity) keys.push('entity:' + entity);
    if (provider) keys.push('provider:' + provider);
    if (entity && tags) keys.push(JSON.stringify(['entity-tags', entity, tags]));
    if (tags) keys.push('tags:' + tags);
    return keys;
};

export const createLocalAlbumArtworkLookup = (
    songs: readonly LocalSong[],
    coverOf: (song: LocalSong) => string | null,
    index?: LocalLibraryIndex,
): ((song: LocalSong) => string | null) => {
    const candidates = new Map<string, { song: LocalSong; url: string }[]>();
    const tagEditions = new Map<string, Map<string, string>>();
    const ambiguousTagKeys = new Set<string>();
    for (const song of songs) {
        if (!visible(song)) continue;
        const url = coverOf(song);
        const source = song.onlineMetadata?.source;
        const edition = providerAlbumKey(song);
        for (const key of keysFor(song, index)) {
            // Even a peer with no artwork establishes that its weak text key is ambiguous.
            if (source && edition && (key.startsWith('tags:') || key.startsWith('['))) {
                let ids = tagEditions.get(key);
                if (!ids) { ids = new Map(); tagEditions.set(key, ids); }
                const prior = ids.get(source);
                if (prior && prior !== edition) ambiguousTagKeys.add(key);
                else ids.set(source, edition);
            }
            if (!url) continue;
            const list = candidates.get(key);
            const candidate = { song, url };
            if (list) list.push(candidate);
            else candidates.set(key, [candidate]);
        }
    }
    // Stable even if different UI surfaces sort the tracks in different orders.
    for (const members of candidates.values()) {
        members.sort((a, b) => Number(!a.song.localCoverAssetId) - Number(!b.song.localCoverAssetId)
            || (a.song.id < b.song.id ? -1 : a.song.id > b.song.id ? 1 : 0));
    }
    return song => {
        const own = coverOf(song);
        if (own) return own;
        const targetProvider = providerAlbumKey(song);
        const targetAssignment = index?.assignmentsBySongId.get(song.id);
        const targetAlbum = targetAssignment?.albumEntityId && index
            ? followEntityRedirect(targetAssignment.albumEntityId, index.entitiesById) : null;
        for (const key of keysFor(song, index)) {
            // Only trust an uncorroborated local entity ID if the user assigned the target.
            if (key.startsWith('entity:') && targetAssignment?.albumOrigin !== 'manual' && targetAssignment?.albumOrigin !== 'split') continue;
            const members = candidates.get(key);
            if (!members) continue;
            if (!targetProvider && ambiguousTagKeys.has(key)) continue;
            for (const candidate of members) {
                if (candidate.song.id === song.id) continue;
                const provider = providerAlbumKey(candidate.song);
                if (key.startsWith('tags:') || key.startsWith('[')) {
                    // Different provider album IDs (within the same platform) or stable local
                    // assignments contradict a weak text match.
                    const targetSource = song.onlineMetadata?.source;
                    if (targetProvider && provider && targetSource === candidate.song.onlineMetadata?.source
                        && targetProvider !== provider) continue;
                    const assignment = index?.assignmentsBySongId.get(candidate.song.id);
                    const album = assignment?.albumEntityId && index
                        ? followEntityRedirect(assignment.albumEntityId, index.entitiesById) : null;
                    if (targetAlbum && album && targetAlbum !== album) continue;
                }
                return candidate.url;
            }
        }
        return null;
    };
};
