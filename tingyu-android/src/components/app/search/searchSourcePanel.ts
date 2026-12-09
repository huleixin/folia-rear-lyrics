import type { UnifiedSong } from '../../../types';
import type { NativePanelModel } from '../../../types/nativePanels';
import { getProviderSongMetadata } from '../../../services/onlineMusic/songMetadata';
import { isSongUnavailable } from '../../../services/onlineMusic/songAvailability';
import { songSourceId, songSourceLabel } from '../../../services/onlineMusic/songSourcePresentation';
import { getCatalogBadges } from '../../../utils/catalogAudioLabels';
import { songPanelHeader } from '../../shared/songOperationMenu';

const sourceIcons: Record<string, string> = {
    qq: 'music-2', netease: 'cloud', kugou: 'disc-3', kuwo: 'headphones',
    qishui: 'audio-lines', bodian: 'radio', appleMusic: 'music',
    navidrome: 'server', fnmusic: 'server', local: 'hard-drive',
};

export type SearchSourceChoice = { visit: number; titleSong: UnifiedSong; songs: readonly UnifiedSong[] };
export const SEARCH_SOURCE_BACK = 'search-source-back';

export function searchSourceChoicePanel(choice: SearchSourceChoice, t: (key: string) => string): NativePanelModel {
    return {
        ...songPanelHeader(choice.titleSong, ''),
        kind: 'sheet',
        navigationKey: 'sources:' + choice.visit,
        blocks: [{
            id: 'sources', kind: 'actions', label: t('search.choosePlaybackSource'),
            items: choice.songs.map((song, index) => {
                const platform = songSourceLabel(song, 1);
                const metadata = getProviderSongMetadata(song);
                const version = [song.name !== choice.titleSong.name ? song.name : '', ...metadata.aliases, metadata.album.name];
                const quality = getCatalogBadges(song, t).filter(badge => badge.id !== 'vip' && badge.id !== 'paid').map(badge => badge.label);
                return {
                    id: 'source-play:' + index,
                    label: platform,
                    icon: sourceIcons[songSourceId(song)] ?? 'music-2',
                    hint: [...new Set([...version, ...quality].filter(Boolean))].join(' · '),
                    disabled: isSongUnavailable(song),
                    secondary: { id: 'source-menu:' + index, label: t('mobileLibrary.more') + ' · ' + platform },
                };
            }),
        }],
    };
}

export function resolveSearchSourceAction(choice: SearchSourceChoice, id: string) {
    const match = /^source-(play|menu):([0-9]+)$/.exec(id);
    if (!match) return null;
    const index = Number(match[2]);
    const song = choice.songs[index];
    if (!song || (match[1] === 'play' && isSongUnavailable(song))) return null;
    return { kind: match[1] === 'menu' ? 'menu' as const : 'play' as const, song, index };
}
