import { describe, expect, it } from 'vitest';
import { playlistActionBlocks, playlistPanelHeader } from '../../../src/components/shared/playlistOperationMenu';

// test/unit/shared/playlistOperationMenu.test.ts
describe('shared playlist menus', () => {
    it('keeps unknown counts distinct from a known empty playlist', () => {
        expect(playlistPanelHeader({ name: '平台歌单', source: 'QQ 音乐' }).subtitle).toBe('QQ 音乐');
        expect(playlistPanelHeader({ name: '空歌单', count: 0 }).subtitle).toBe('0 首歌曲');
        expect(playlistPanelHeader({ name: '已有歌曲', count: 12, source: 'QQ 音乐' }).subtitle).toBe('12 首歌曲 · QQ 音乐');
    });
    it('separates destructive operations while retaining action IDs and permissions', () => {
        const blocks = playlistActionBlocks([
            { id: 'copy', label: '复制歌单', disabled: true },
            { id: 'delete', label: '删除歌单', tone: 'danger', dividerBefore: true },
        ]);
        expect(blocks).toMatchObject([
            { items: [{ id: 'copy', disabled: true }] },
            { separated: true, items: [{ id: 'delete', tone: 'danger', dividerBefore: false }] },
        ]);
    });
});
