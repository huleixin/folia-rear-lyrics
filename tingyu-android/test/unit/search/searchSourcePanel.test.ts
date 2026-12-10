import { describe, expect, it } from 'vitest';
import { resolveSearchSourceAction, searchSourceChoicePanel, type SearchSourceChoice } from '@/components/app/search/searchSourcePanel';

const netease = { id: 11, name: '歌名', artists: [{ id: 1, name: '歌手' }], album: { id: 1, name: '专辑 A' }, durationMs: 200000,
    sourceRef: { kind: 'online' as const, providerId: 'netease', mediaId: 'n-11' } };
const qq = { ...netease, id: 22, album: { id: 2, name: '专辑 B' }, sourceRef: { kind: 'online' as const, providerId: 'qq', mediaId: 'q-22' } };
const choice: SearchSourceChoice = { visit: 7, titleSong: netease, songs: [netease, qq] };

describe('search multi-source panel', () => {
    it('builds one compact sheet with independent play and more actions per original provider song', () => {
        const panel = searchSourceChoicePanel(choice, key => key);
        expect(panel.kind).toBe('sheet');
        expect(panel.dragHandle).toBe(true);
        expect(panel.blocks[0]).toMatchObject({ kind: 'actions', label: 'search.choosePlaybackSource' });
        const rows = panel.blocks[0].kind === 'actions' ? panel.blocks[0].items : [];
        expect(rows.map(row => row.secondary?.id)).toEqual(['source-menu:0', 'source-menu:1']);
        expect(resolveSearchSourceAction(choice, 'source-play:1')?.song).toBe(qq);
        expect(resolveSearchSourceAction(choice, 'source-menu:1')?.song).toBe(qq);
        expect(resolveSearchSourceAction(choice, 'source-menu:0')?.kind).toBe('menu');
        expect(resolveSearchSourceAction(choice, 'source-menu:9')).toBeNull();
    });
});
