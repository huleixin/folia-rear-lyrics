import type { SongResult } from '../../../types';
import { getPlaybackSourceRef } from '../../../utils/appPlaybackGuards';
import { hideLocalSongFromRecent } from '../../../services/localPlayHistory';
import { useMobileLibraryStore } from '../../../stores/useMobileLibraryStore';

// Removing a recent item changes history visibility, never the catalog or listening stats.
export async function removeFromHomeRecent(song: SongResult) {
    const source = getPlaybackSourceRef(song);
    if (source.kind === 'local') await hideLocalSongFromRecent(String(source.mediaId));
    else useMobileLibraryStore.getState().removeRecent(song);
}
