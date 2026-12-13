import { currentRouteSource } from '../../services/mobileRouteCursor';
import { useRef } from 'react';
import { create } from 'zustand';
import type { SongResult } from '../../types';
import type { NativePanelActionRow } from '../../types/nativePanels';
import type { GridViewCollectionDescriptor } from '../../library/core/contracts/collection';
import { selectDisplaySong, usePlaybackStore } from '../../stores/usePlaybackStore';
import { openCapturedAddToPlaylist } from '../../stores/useAddToPlaylistStore';
import { setStatusMessage } from '../../stores/useStatusMessageStore';
import { getPlaybackSongKey, getPlaybackSourceRef } from '../../utils/appPlaybackGuards';
import { isCapacitorAndroid } from '../../platform/runtime';
import { captureSongAction, canFavoriteSong, toggleFavoriteSong, type SongActionTarget } from '../../services/library/songActions';
import { omni } from '../../services/onlineMusic/omni';
import { useOwnedPlaylistSettings } from '../../services/ownedPlaylistService';
import { toNativeResourcePayload } from '../../services/nativePlaylistSync';
import { songDetailOptions } from './search/searchCollectionAdapters';
import OperationPanel from '../shared/OperationPanel';
import { songActionBlocks, songPanelHeader } from '../shared/songOperationMenu';

type Selection = {
    target: SongActionTarget;
    history: unknown;
    origin: 'home' | 'player';
    remove?: () => boolean;
};
const useSongOperations = create<{ selection: Selection | null }>(() => ({ selection: null }));

export function openSongOperations(song: SongResult, origin: Selection['origin'] = 'player', remove?: Selection['remove']) {
    if (useSongOperations.getState().selection || getPlaybackSourceRef(song).kind === 'stage') return false;
    useSongOperations.setState({ selection: { target: captureSongAction(song), history: currentRouteSource().state, origin, remove } });
    return true;
}

export function openSongOperationsForTrackKey(trackKey: string) {
    const song = selectDisplaySong(usePlaybackStore.getState());
    return Boolean(song && getPlaybackSongKey(song) === trackKey && openSongOperations(song));
}

export default function SongOperationsHost({ onEnqueue, onOpen }: {
    onEnqueue: (song: SongResult) => void;
    onOpen: (collection: GridViewCollectionDescriptor, origin: Selection['origin']) => void;
}) {
    const selection = useSongOperations(state => state.selection);
    const pending = useRef<Selection | null>(null);
    const close = () => useSongOperations.setState({ selection: null });
    const song = selection?.target.song;
    const details = song ? songDetailOptions(song) : [];
    const rows: NativePanelActionRow[] = [];
    if (song) {
        const source = getPlaybackSourceRef(song);
        if (canFavoriteSong(song)) rows.push({ id: 'favorite', label: source.kind === 'online' && omni.isSongLiked(song) ? '取消收藏' : '收藏', icon: 'heart' });
        if (!selection?.remove) rows.push({ id: 'enqueue', label: '加入播放队列', icon: 'plus' });
        if (isCapacitorAndroid() && toNativeResourcePayload(song)) rows.push({ id: 'cacheTrack', label: '缓存到本地', icon: 'download' });
        if (source.kind === 'local' || source.kind === 'navidrome' || useOwnedPlaylistSettings.getState().enabled || omni.canAddSongToPlaylist(song)) {
            rows.push({ id: 'addToPlaylist', label: '添加到歌单', icon: 'list-plus' });
        }
        rows.push(...details.map(option => option.row));
        if (selection?.remove) rows.push({ id: 'removeQueue', label: '移出播放队列', tone: 'danger', icon: 'trash2' });
    }
    const act = async (id: string) => {
        if (!selection || !song || pending.current || useSongOperations.getState().selection !== selection) return;
        if (currentRouteSource().state !== selection.history) { close(); return; }
        const { target, remove, origin } = selection;
        pending.current = selection;
        try {
            target.assertAccount();
            if (id === 'addToPlaylist') { close(); openCapturedAddToPlaylist(target); }
            else if (id === 'enqueue') { close(); onEnqueue(song); }
            else if (id === 'cacheTrack') {
                const { cacheAudioTrack } = await import('../../services/audioPlaylistCache');
                if (useSongOperations.getState().selection !== selection || currentRouteSource().state !== selection.history) return;
                target.assertAccount(); close(); await cacheAudioTrack(song);
            } else if (id === 'favorite') {
                close();
                const liked = await toggleFavoriteSong(song);
                setStatusMessage({ type: 'success', text: liked ? '已收藏' : '已取消收藏' });
            } else if (id === 'removeQueue' && remove) {
                close();
                if (!remove()) setStatusMessage({ type: 'error', text: '播放队列已变化，请重新选择歌曲' });
            } else {
                const option = details.find(item => item.row.id === id);
                if (!option) return;
                const collection = await option.resolve();
                if (useSongOperations.getState().selection !== selection || currentRouteSource().state !== selection.history) return;
                target.assertAccount();
                if (collection) { close(); onOpen(collection, origin); }
                else setStatusMessage({ type: 'error', text: '暂无可确认的歌手或专辑信息' });
            }
        } catch (error) {
            console.warn('[SongOperations] action failed', id, error);
            setStatusMessage({ type: 'error', text: '操作未完成，请检查账号和网络后重试' });
        } finally { if (pending.current === selection) pending.current = null; }
    };
    return <OperationPanel id="song-operations" panel={song ? {
        ...songPanelHeader(song), blocks: songActionBlocks(rows),
    } : null} onAction={id => { void act(id); }} onClose={close} />;
}
