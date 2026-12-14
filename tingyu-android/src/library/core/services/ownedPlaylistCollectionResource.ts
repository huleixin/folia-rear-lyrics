import { songSourceId } from '../../../services/onlineMusic/songSourcePresentation';
import type { CollectionResource } from '../contracts/resource';
import { createCollectionResourceState } from './collectionResourceState';
import { createStaticCollectionResource } from './staticCollectionResource';
import { ownedPlaybackSong, watchOwnedPlaylist } from '../../../services/ownedPlaylistService';
import { peekOwnedCoverDataUrl, readOwnedCoverDataUrl } from '../../../services/ownedPlaylistFiles';

export function createOwnedPlaylistCollectionResource(key: string, id: string): CollectionResource {
    const state = createCollectionResourceState(key, 'static');
    const base = createStaticCollectionResource(key, []);
    let subscription: { unsubscribe(): void } | undefined;
    let activeBlob: Blob | undefined;
    let disposed = false;
    const stop = () => {
        subscription?.unsubscribe();
        subscription = undefined;
        activeBlob = undefined;
    };
    const ensure = () => {
        if (subscription) return;
        disposed = false;
        state.set({ status: 'loading' }, 'urgent');
        subscription = watchOwnedPlaylist(id).subscribe({
            next({ playlist, entries }) {
                const coverBlob = playlist?.customCover;
                activeBlob = coverBlob;
                const customUrl = peekOwnedCoverDataUrl(coverBlob);
                if (coverBlob && !customUrl) {
                    void readOwnedCoverDataUrl(coverBlob).then(resolved => {
                        if (disposed || activeBlob !== coverBlob || !resolved || !playlist) return;
                        const current = state.get().detail;
                        if (current) state.set({ detail: { ...current, coverUrl: resolved } }, 'urgent');
                    });
                }
                state.set({
                    status: playlist ? 'ready' : 'error',
                    error: playlist ? null : { kind: 'generic', message: '歌单已移除' },
                    tracks: entries.map(ownedPlaybackSong),
                    detail: playlist ? { providerId: 'discovery', type: 'discovery', id, name: playlist.name, description: playlist.description,
                        trackCount: playlist.trackCount, providerData: { sourceCount: new Set(entries.flatMap(entry => entry.sources.map(source => songSourceId(source.song)))).size },
                        coverUrl: (customUrl || undefined) ?? playlist.inheritedCover ?? playlist.firstTrackCover } : null,
                }, 'urgent');
            },
            error() { state.set({ status: 'error', error: { kind: 'generic', message: '无法读取我的歌单' } }, 'urgent'); },
        });
    };
    return { ...base, getSnapshot: state.get, subscribe: state.subscribe, ensure, reload: () => { stop(); ensure(); },
        pause: stop, dispose: () => { disposed = true; stop(); state.clear(); } };
}

