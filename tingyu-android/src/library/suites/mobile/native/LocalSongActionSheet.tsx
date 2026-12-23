import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import OperationPanel from '../../../../components/shared/OperationPanel';
import type { NativePanelModel } from '../../../../types/nativePanels';
import type { SongResult } from '../../../../types';
import { isLocalPlaybackSong } from '../../../../utils/appPlaybackGuards';
import { removeLibrarySongs } from '../../../../services/localLibraryRemovalService';
import { setStatusMessage } from '../../../../stores/useStatusMessageStore';
import { hideLocalSongFromRecent } from '../../../../services/localPlayHistory';
import { songActionBlocks, songPanelHeader } from '../../../../components/shared/songOperationMenu';
import { deleteDeviceAudioFromLibrary, getDeviceAudioDeletion } from '../../../../services/localDeviceAudioDeletion';

// src/library/suites/mobile/native/LocalSongActionSheet.tsx
//
// 本地歌曲操作菜单：首页「最近播放」的 ⋮ 与资料库歌曲行的 ⋯ 共用同一套动作
// （播放 / 加入歌单 / 收藏切换 / 查看专辑）。
//
// 原生化专项（第 21 轮）：渲染统一交给 OperationPanel —— Android 用原生面板，
// 其它平台仍用同一份声明的 .ml-sheet。动作本身仍是调用方传进来的闭包，没有二次实现。
// liked=null 表示收藏态还没预读完成（开关暂时不出现），true/false 为当前状态。

export type LocalSongMenu = { song: SongResult; queue: SongResult[] };

export default function LocalSongActionSheet({ menu, liked, removal = 'library', onClose, onPlay, onAddToPlaylist, onToggleLike, onViewAlbum }: {
    menu: LocalSongMenu;
    liked: boolean | null;
    removal?: 'library' | 'recent';
    onClose: () => void;
    onPlay: () => void;
    onAddToPlaylist: () => void;
    onToggleLike: () => void;
    onViewAlbum: () => void;
}) {
    const { t } = useTranslation();
    const [deletion, setDeletion] = useState<{ song: SongResult; target: NonNullable<Awaited<ReturnType<typeof getDeviceAudioDeletion>>> }>();
    const deleting = useRef(false);
    useEffect(() => {
        if (removal !== 'library') return;
        let active = true;
        const song = menu.song;
        void getDeviceAudioDeletion(song).then(target => {
            if (active && target) setDeletion({ song, target });
        }).catch(error => {
            console.warn('[LocalSongActionSheet] Unable to check file deletion availability', error);
        });
        return () => { active = false; };
    }, [menu.song, removal]);
    const deleteTarget = removal === 'library' && deletion?.song === menu.song ? deletion.target : undefined;
    const handlers: Record<string, () => void> = {
        play: onPlay,
        addToPlaylist: onAddToPlaylist,
        toggleLike: onToggleLike,
        viewAlbum: onViewAlbum,
        remove: () => {
            if (!isLocalPlaybackSong(menu.song)) return;
            const songId = menu.song.localRef.songId;
            const request = removal === 'recent' ? hideLocalSongFromRecent(songId) : removeLibrarySongs([songId]);
            void request.then(() => {
                setStatusMessage({ type: 'success', text: removal === 'recent' ? '已移除播放记录' : '已从曲库移除，可在本地资料库管理中恢复，源文件保留' });
            }).catch(error => {
                console.warn('[LocalSongActionSheet] Unable to remove song', error);
                setStatusMessage({ type: 'error', text: '移除失败，请稍后重试' });
            });
        },
    };
    if (deleteTarget) handlers.deleteFile = () => {
        if (deleting.current) return;
        deleting.current = true;
        void deleteDeviceAudioFromLibrary(deleteTarget).then(deleted => {
            if (deleted) setStatusMessage({ type: 'success', text: '已删除设备上的音频文件' });
        }).catch(error => {
            const message = typeof error?.message === 'string' && /[一-鿿]/u.test(error.message) ? error.message : '删除失败，请稍后重试';
            setStatusMessage({ type: 'error', text: message });
        }).finally(() => { deleting.current = false; });
    };
    const items = [
        { id: 'play', label: t('mobileLibrary.play'), icon: 'play-circle' },
        { id: 'addToPlaylist', label: t('localMusic.addToPlaylist'), icon: 'music2' },
        ...(liked !== null
            ? [{
                id: 'toggleLike',
                label: t(liked ? 'mobileLibrary.unlikeSong' : 'mobileLibrary.likeSong'),
                icon: 'heart',
                selected: liked,
            }]
            : []),
        { id: 'viewAlbum', label: t('localHome.viewAlbum'), icon: 'disc-2' },
        { id: 'remove', label: removal === 'recent' ? '移除播放记录' : '从曲库移除', icon: 'trash-2', tone: 'danger' as const },
        ...(deleteTarget ? [{ id: 'deleteFile', label: '删除设备上的音频文件', hint: '需在系统弹窗中确认，删除后无法恢复', icon: 'trash-2', tone: 'danger' as const }] : []),
    ];
    const panel: NativePanelModel = {
        ...songPanelHeader(menu.song),
        blocks: songActionBlocks(items),
    };
    return (
        <OperationPanel
            panel={panel}
            onAction={(id: string) => {
                const handler = handlers[id];
                if (!handler) return;
                // 动作先关面板再执行：与旧实现的点击即关闭同一顺序，避免面板挂在已失效的对象上。
                onClose();
                handler();
            }}
            onClose={onClose}
            id="local-track-menu"
        />
    );
}
