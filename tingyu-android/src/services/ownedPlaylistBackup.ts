import { appDatabase } from './appDatabase';
import { playlistCover, playlistText, primaryPlaylistSource, snapshotPlaylistSource } from './ownedPlaylistTracks';
import type { OwnedPlaylist, OwnedPlaylistEntry, OwnedPlaylistSource } from '../types/ownedPlaylists';

const format = 'tingyu-my-playlists';
const maxCoverBytes = 150_000;
const maxBackupBytes = 50 * 1024 * 1024;
const playlists = appDatabase.owned_playlists;
const entries = appDatabase.owned_playlist_entries;

const encodeCover = async (blob?: Blob) => {
    if (!blob) return undefined;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return btoa(Array.from(bytes, value => String.fromCharCode(value)).join(''));
};
const decodeCover = (text: unknown) => {
    if (text == null) return undefined;
    if (typeof text !== 'string' || text.length > Math.ceil(maxCoverBytes / 3) * 4) throw new Error('备份封面过大或无效');
    const raw = atob(text);
    const bytes = Uint8Array.from(raw, character => character.charCodeAt(0));
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new Error('备份封面无效');
    return new Blob([bytes], { type: 'image/jpeg' });
};

export async function exportOwnedPlaylistBackup() {
    const [metadata, tracks] = await appDatabase.transaction('r', [playlists, entries],
        () => Promise.all([playlists.toArray(), entries.toArray()]));
    const encoded = await Promise.all(metadata.map(async playlist => ({
        ...playlist, customCover: await encodeCover(playlist.customCover),
    })));
    return JSON.stringify({ format, version: 1, playlists: encoded, entries: tracks });
}

const readBackupText = async (file: Blob): Promise<string> => {
    if (typeof file.text === 'function') return file.text();
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => reject(reader.error ?? new Error('backup-read-failed'));
        reader.readAsText(file);
    });
};

export async function restoreOwnedPlaylistBackup(file: Blob) {
    if (file.size > maxBackupBytes) throw new Error('歌单备份文件过大');
    const data = JSON.parse(await readBackupText(file));
    if (data?.format !== format || data.version !== 1 || !Array.isArray(data.playlists) || !Array.isArray(data.entries)) {
        throw new Error('请选择有效的听屿歌单备份');
    }
    const validId = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9-]{36}$/i.test(value);
    const timestamp = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
    const positionValue = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) ? value : 0;
    const metadata = new Map<string, OwnedPlaylist>();
    for (const item of data.playlists) {
        const name = playlistText(item?.name, 80);
        if (!validId(item?.id) || !name || metadata.has(item.id)) throw new Error('备份歌单信息无效');
        metadata.set(item.id, { id: item.id, name, description: playlistText(item.description, 2000),
            createdAt: timestamp(item.createdAt), updatedAt: timestamp(item.updatedAt),
            trackCount: 0, inheritedCover: playlistCover(item.inheritedCover), customCover: decodeCover(item.customCover) });
    }
    const rows = new Map<string, OwnedPlaylistEntry[]>();
    const rowIds = new Set<string>();
    for (const row of data.entries) {
        if (!validId(row?.id) || rowIds.has(row.id) || !metadata.has(row.playlistId) || !Array.isArray(row.sources) || row.sources.length === 0) {
            throw new Error('备份歌曲关联无效');
        }
        rowIds.add(row.id);
        const sources = new Map<string, OwnedPlaylistSource>();
        for (const value of row.sources) {
            if (!value?.song?.sourceRef || !['online', 'navidrome', 'local'].includes(value.song.sourceRef.kind) || !Array.isArray(value.song.artists)) {
                throw new Error('备份歌曲来源无效');
            }
            const source = snapshotPlaylistSource({ song: value.song, accountScope: value.scope });
            if (!source || source.identity !== value.identity) throw new Error('备份歌曲身份无效');
            source.origins = Array.isArray(value.origins) ? value.origins.flatMap((origin: unknown) => {
                const validated = snapshotPlaylistSource({ song: source.song, accountScope: source.scope, origin: origin as OwnedPlaylistSource['origins'][number] });
                return validated?.origins ?? [];
            }) : [];
            sources.set(source.identity, source);
        }
        if (!sources.has(row.primaryIdentity)) throw new Error('备份主来源无效');
        const owned = rows.get(row.playlistId) ?? [];
        owned.push({ id: row.id, playlistId: row.playlistId, position: positionValue(row.position),
            addedAt: timestamp(row.addedAt), primaryIdentity: row.primaryIdentity, sources: [...sources.values()],
            suspectedDuplicate: row.suspectedDuplicate === true });
        rows.set(row.playlistId, owned);
    }
    return appDatabase.transaction('rw', [playlists, entries], async () => {
        const existing = await playlists.bulkGet([...metadata.keys()]);
        const restored: OwnedPlaylist[] = [];
        const restoredRows: OwnedPlaylistEntry[] = [];
        let duplicates = 0;
        let localRefs = 0;
        for (const playlist of metadata.values()) {
            if (existing[duplicates + restored.length]) { duplicates++; continue; }
            const tracks = (rows.get(playlist.id) ?? []).sort((a, b) => a.position - b.position);
            playlist.trackCount = tracks.length;
            playlist.firstTrackCover = tracks[0] ? primaryPlaylistSource(tracks[0]).song.album.coverUrl : undefined;
            restored.push(playlist);
            tracks.forEach((row, position) => {
                localRefs += row.sources.filter(source => source.song.sourceRef.kind === 'local').length;
                restoredRows.push({ ...row, id: crypto.randomUUID(), position });
            });
        }
        await playlists.bulkAdd(restored);
        await entries.bulkAdd(restoredRows);
        return { restored: restored.length, duplicates, localRefs };
    });
}

