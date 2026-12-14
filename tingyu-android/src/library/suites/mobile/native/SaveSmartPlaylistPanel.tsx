import React from 'react';
import type { SongResult } from '../../../../types';
import { getSongCoverUrl } from '../../../../services/onlineMusic/songMetadata';
import OwnedPlaylistImportPanel from './OwnedPlaylistImportPanel';

export type SmartPlaylistExport = { name: string; sourceId: string; songs: SongResult[] };
export default function SaveSmartPlaylistPanel({ selection, onClose, onOpenPlaylist }: {
    selection: SmartPlaylistExport | null;
    onClose: () => void;
    onOpenPlaylist?: (id: string) => void;
}) {
    const seeds = React.useMemo(() => selection ? [{ key: selection.sourceId, name: selection.name, source: 'smart',
        tracks: selection.songs.map(song => ({ song })) }] : [], [selection]);
    if (!selection) return null;
    return <OwnedPlaylistImportPanel target={{ name: selection.name, coverUrl: getSongCoverUrl(selection.songs[0]) }}
        seeds={seeds} extra={[]} onClose={onClose} onOpenPlaylist={onOpenPlaylist} />;
}

