import type { SongResult } from '../../types';
import type { NativePanelActionRow, NativePanelBlock } from '../../types/nativePanels';
import { getSongArtistLabel, getSongCoverUrl } from '../../services/onlineMusic/songMetadata';
import { songSourceLabel } from '../../services/onlineMusic/songSourcePresentation';

// Shared presentation for a song selected in an operation panel.
export const songPanelHeader = (song: SongResult, platform = songSourceLabel(song, 1)) => ({
    title: song.name,
    subtitle: [getSongArtistLabel(song), platform].filter(Boolean).join(' · '),
    image: getSongCoverUrl(song),
    dragHandle: true,
});

const quick = ['favoriteTrack', 'toggleLiked', 'toggleLike', 'favorite', 'like', 'enqueue', 'queue', 'cacheTrack'];
const management = ['addToPlaylistSheet', 'addToPlaylist', 'playlist', 'owned-track'];
const ordering = ['moveUp', 'moveDown'];
const information = ['openAlbum', 'viewAlbum', 'album', 'openArtist:', 'artist:', 'matchSong'];

export function songActionBlocks(items: NativePanelActionRow[]): Extract<NativePanelBlock, { kind: 'actions' }>[] {
    const normal = items.filter(item => item.tone !== 'danger').map(item => {
        if (!quick.includes(item.id)) return item;
        const favorite = !['enqueue', 'queue', 'cacheTrack'].includes(item.id);
        const selected = favorite && (item.selected ?? /取消|已收藏/.test(item.label));
        return { ...item, selected, label: favorite ? (selected ? '已收藏' : '收藏')
            : item.id === 'cacheTrack' ? '缓存本地' : '加入队列' };
    });
    const matches = (id: string, keys: string[]) => keys.some(key => key.endsWith(':') ? id.startsWith(key) : id === key);
    const grouped = (keys: string[]) => keys.flatMap(key => normal.filter(item => matches(item.id, [key])));
    const artistRows = normal.filter(item => item.id.startsWith('openArtist:') || item.id.startsWith('artist:'));
    const informationItems = grouped(information);
    if (artistRows.length > 2) {
        const collapsed = informationItems.filter(item => !artistRows.includes(item));
        const firstArtistIndex = informationItems.findIndex(item => artistRows.includes(item));
        collapsed.splice(firstArtistIndex, 0,
            { id: 'artist-picker', label: '查看歌手（' + artistRows.length + '）', icon: 'user-round', disclosure: true, choices: artistRows });
        informationItems.splice(0, informationItems.length, ...collapsed);
    }
    const sections = [
        { id: 'quick', layout: 'quick' as const, items: grouped(quick) },
        { id: 'management', items: grouped(management) },
        { id: 'ordering', compact: true, items: grouped(ordering) },
        { id: 'information', items: informationItems },
        { id: 'other', items: normal.filter(item => !matches(item.id, [...quick, ...management, ...ordering, ...information])) },
        { id: 'removal', items: items.filter(item => item.tone === 'danger') },
    ];
    return sections.filter(section => section.items.length > 0).map((section, index) => ({
        kind: 'actions', ...section, separated: index > 0 && section.id !== 'ordering',
    }));
}
