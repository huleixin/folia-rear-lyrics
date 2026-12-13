import { describe, expect, it } from 'vitest';
import { songActionBlocks } from '../../../src/components/shared/songOperationMenu';

// test/unit/shared/songOperationMenu.test.ts
describe('shared song operation panel model', () => {
    it('normalizes quick labels, preserves favorite state and keeps three quick actions equal-column', () => {
        const blocks = songActionBlocks([
            { id: 'favorite', label: '取消收藏', icon: 'heart', selected: true },
            { id: 'enqueue', label: '加入播放队列', icon: 'plus' },
            { id: 'cacheTrack', label: '缓存到本地', icon: 'download' },
            { id: 'addToPlaylist', label: '添加到歌单', icon: 'music' },
            { id: 'removeEntry', label: '删除音频', icon: 'trash-2', tone: 'danger' },
        ]);
        expect(blocks[0]).toMatchObject({ layout: 'quick', items: [
            { id: 'favorite', label: '已收藏', selected: true },
            { id: 'enqueue', label: '加入队列' },
            { id: 'cacheTrack', label: '缓存本地' },
        ] });
        expect(blocks.flatMap(block => block.items).map(item => item.id)).toEqual(['favorite', 'enqueue', 'cacheTrack', 'addToPlaylist', 'removeEntry']);
        expect(blocks.at(-1)?.items[0]).toMatchObject({ tone: 'danger', id: 'removeEntry' });
    });

    it('offers a compact chooser for many artists without losing provider action ids', () => {
        const blocks = songActionBlocks([
            { id: 'openAlbum', label: '查看专辑', icon: 'disc' },
            ...['a', 'b', 'c'].map(id => ({ id: 'openArtist:' + id, label: '查看歌手 · ' + id, icon: 'user-round' })),
            { id: 'matchSong', label: '匹配歌曲信息', icon: 'sparkles' },
        ]);
        expect(blocks.flatMap(block => block.items).map(item => item.id)).toEqual(['openAlbum', 'artist-picker', 'matchSong']);
        expect(blocks.flatMap(block => block.items).find(item => item.id === 'artist-picker')?.choices?.map(item => item.id))
            .toEqual(['openArtist:a', 'openArtist:b', 'openArtist:c']);
    });
});
