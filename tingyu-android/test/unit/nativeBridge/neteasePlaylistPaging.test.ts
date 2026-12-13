import { expect, it, vi } from 'vitest';
import { createNeteasePlaylistReader } from '@/nativeBridge/api/neteasePlaylistPaging';

// test/unit/nativeBridge/neteasePlaylistPaging.test.ts
it.each([999, 1000, 1001, 3000, 5000, 10000, 10001])('pages through %i ids despite the detail preview cap', async count => {
    const trackIds = Array.from({ length: count }, (_, index) => ({ id: index + 10 }));
    const fetchIndex = vi.fn(async () => ({ code: 200, playlist: { id: 1, trackIds, tracks: trackIds.slice(0, 1), trackCount: count } }));
    const fetchDetails = vi.fn(async (ids: string[]) => ({ code: 200,
        songs: ids.map(id => ({ id: Number(id) })).reverse(), privileges: [] }));
    const reader = createNeteasePlaylistReader({ fetchIndex, fetchDetails });
    const received: number[] = [];
    for (let offset = 0; ;) {
        const page = await reader.readPage(1, 'test', offset === 0 ? 150 : 300, offset);
        expect(page.code).toBe(200);
        expect(page.total).toBe(count);
        received.push(...page.songs!.map((item: { id: number }) => item.id));
        if (!page.hasMore) break;
        offset = page.nextOffset!;
    }
    expect(received).toEqual(trackIds.map(track => track.id));
    expect(fetchIndex).toHaveBeenCalledOnce();
    expect(fetchDetails.mock.calls.every(([ids]) => ids.length <= 100)).toBe(true);
});

it('keeps a truncated index and unsuccessful detail page distinguishable from a completed playlist', async () => {
    const fetchDetails = vi.fn(async () => ({ code: 200, songs: [{ id: 2 }] }));
    const reader = createNeteasePlaylistReader({
        fetchIndex: async () => ({ code: 200, playlist: { trackIds: [{ id: 2 }], trackCount: 1001 } }), fetchDetails,
    });
    expect(await reader.readPage(1, 'test', 100, 0)).toMatchObject({ nextOffset: 1, hasMore: true, total: 1001 });
    expect(await reader.readPage(1, 'test', 100, 1)).toMatchObject({ code: 502, total: 1001 });
    fetchDetails.mockResolvedValueOnce({ code: 503, songs: [] });
    expect(await reader.readPage(1, 'test', 100, 0)).toEqual({ code: 503 });
});
