import { PlayerState, type SongResult } from '../types';
import { usePlaybackStore } from '../stores/usePlaybackStore';
import { isLocalPlaybackSong } from '../utils/appPlaybackGuards';
import { appDatabase } from './appDatabase';
import { getLocalSong } from './db';
import { notifyLocalLibraryMutation } from './localLibraryRemovalService';
import { canDeleteAndroidDeviceAudio, deleteAndroidDeviceAudio, deviceAudioDeletionIdentity } from './nativeLocalMusic';

const isActive = (songId: string) => {
    const { currentSong, playerState } = usePlaybackStore.getState();
    return playerState !== PlayerState.IDLE && currentSong && isLocalPlaybackSong(currentSong) && currentSong.localRef.songId === songId;
};

export async function getDeviceAudioDeletion(song: SongResult) {
    if (!isLocalPlaybackSong(song) || !await canDeleteAndroidDeviceAudio()) return undefined;
    const local = await getLocalSong(song.localRef.songId);
    const identity = local && deviceAudioDeletionIdentity(local);
    if (!local || !identity) return undefined;
    return { songId: local.id, identity };
}

export async function deleteDeviceAudioFromLibrary(target: NonNullable<Awaited<ReturnType<typeof getDeviceAudioDeletion>>>) {
    const { songId, identity } = target;
    if (isActive(songId)) throw new Error('请先切换歌曲，再删除这个文件');
    if (!await deleteAndroidDeviceAudio(identity)) return false;
    try {
        await appDatabase.local_music.where('id').equals(songId).modify(song => {
            const current = deviceAudioDeletionIdentity(song);
            if (current?.ref !== identity.ref || current.modifiedMs !== identity.modifiedMs
                || current.name !== identity.name || current.size !== identity.size) return;
            // Keep historical references and assignments. The removed file is no longer a playable local entry.
            song.scanHidden = true;
            delete song.nativeAudioRef;
            delete song.nativeAudioUrl;
        });
    } catch (error) {
        console.warn('[LocalDeviceAudioDeletion] Unable to update index', error);
        throw new Error('文件已删除，曲库未能同步，请重新扫描');
    } finally {
        notifyLocalLibraryMutation();
    }
    return true;
}
