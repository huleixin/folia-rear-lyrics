import type { SongResult } from '../../types';
import { getPlaybackSourceRef, isLocalPlaybackSong, isNavidromePlaybackSong } from '../../utils/appPlaybackGuards';
import { omni } from './omni';

const labels: Record<string, string> = {
    qq: 'QQ音乐', netease: '网易云音乐', qishui: '汽水音乐', kugou: '酷狗音乐',
    kuwo: '酷我音乐', bodian: '波点音乐', appleMusic: 'Apple Music', fnmusic: '飞牛',
    local: '本地音乐', navidrome: 'Navidrome', unknown: '未知来源',
};
export function songSourceId(song: SongResult): string {
    if (!song.sourceRef && !isLocalPlaybackSong(song) && !isNavidromePlaybackSong(song)
        && !('providerId' in song) && !song.sourceType) return 'unknown';
    const source = getPlaybackSourceRef(song);
    return source.kind === 'online' ? source.providerId : source.kind;
}
export function musicSourceLabel(id: string): string {
    if (Object.hasOwn(labels, id)) return labels[id];
    const label = omni.getProviderLabel(id, false);
    return label && label !== id ? label : labels.unknown;
}
export function songSourceLabel(song: SongResult, count = (song as { ownedSourceCount?: number }).ownedSourceCount ?? 1) {
    return musicSourceLabel(songSourceId(song)) + (count > 1 ? ` +${count - 1} 来源` : '');
}
export const songSubtitleWithSource = (song: SongResult, artist: string) => [artist, songSourceLabel(song)].filter(Boolean).join(' · ');

