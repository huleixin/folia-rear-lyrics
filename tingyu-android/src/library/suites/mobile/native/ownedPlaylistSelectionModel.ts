import type { OwnedPlaylistEntry } from '../../../../types/ownedPlaylists';
import type { NativeSelectionRow } from '../../../../types/nativeSelectionPage';
import { buildPlaylistMergeGroups } from '../../../../services/ownedPlaylistService';
import { primaryPlaylistSource } from '../../../../services/ownedPlaylistTracks';
import { getSongArtistLabel, getSongCoverUrl, getSongDurationMs } from '../../../../services/onlineMusic/songMetadata';
import { songSourceLabel } from '../../../../services/onlineMusic/songSourcePresentation';
import { absolutePageImage } from '../../../../services/nativePages';
import { formatTime } from '../../../../utils/appPlaybackHelpers';

export const playlistMergeGroups = buildPlaylistMergeGroups;

export function ownedSelectionRow(entry: OwnedPlaylistEntry): NativeSelectionRow {
    const { song } = primaryPlaylistSource(entry);
    return {
        id: entry.id,
        title: song.name,
        subtitle: getSongArtistLabel(song) || '未知歌手',
        sourceLabel: songSourceLabel(song),
        image: absolutePageImage(getSongCoverUrl(song)),
    };
}

export function playlistComparisonRow(entry: OwnedPlaylistEntry, survivor: string): NativeSelectionRow {
    const { song } = primaryPlaylistSource(entry);
    const fields = song.sourceRef.kind === 'online' ? song.sourceRef.providerData : undefined;
    const duration = getSongDurationMs(song);
    return {
        ...ownedSelectionRow(entry),
        detail: [
            `专辑 · ${song.album.name || '未知'}`,
            ...(!getSongCoverUrl(song) ? ['封面 · 未知'] : []),
            `时长 · ${duration > 0 ? formatTime(duration / 1000) : '未知'}`,
            `版本 · ${fields?.version || '未知'}`,
            ...(fields?.language ? [`语言 · ${fields.language}`] : []),
            ...(entry.id === survivor ? [`建议保留 · 主来源为${songSourceLabel(song)}`] : []),
            ...(entry.sources.length > 1 ? [`关联来源 · ${[...new Set(entry.sources.map(source => songSourceLabel(source.song)))].join('、')}`] : []),
        ].join('\n'),
    };
}

export function playlistBatchMatches(rows: readonly OwnedPlaylistEntry[], query: string) {
    const terms = query.normalize('NFKC').trim().toLowerCase().split(/\s+/).filter(Boolean);
    return terms.length ? rows.filter(row => {
        const { song } = primaryPlaylistSource(row);
        const text = `${song.name} ${getSongArtistLabel(song)} ${songSourceLabel(song)}`.normalize('NFKC').toLowerCase();
        return terms.every(term => text.includes(term));
    }) : rows;
}
