import type { NativePanelActionRow, NativePanelBlock } from '../../types/nativePanels';

// src/components/shared/playlistOperationMenu.ts
// Both playlist owners share presentation; permissions and persistence remain at the caller.
export function playlistPanelHeader(playlist: { name: string; cover?: string; count?: number; source?: string }) {
    return {
        title: playlist.name,
        image: playlist.cover,
        subtitle: [typeof playlist.count === 'number' && playlist.count >= 0 ? playlist.count + ' 首歌曲' : '', playlist.source]
            .filter(Boolean).join(' · '),
        dragHandle: true,
    };
}

export function playlistActionBlocks(items: NativePanelActionRow[], id = 'playlist-actions'): NativePanelBlock[] {
    const regular = items.filter(item => item.tone !== 'danger');
    const danger = items.filter(item => item.tone === 'danger').map(item => ({ ...item, dividerBefore: false }));
    return [
        ...(regular.length ? [{ kind: 'actions' as const, id, items: regular }] : []),
        ...(danger.length ? [{ kind: 'actions' as const, id: id + '-danger', separated: regular.length > 0, items: danger }] : []),
    ];
}
