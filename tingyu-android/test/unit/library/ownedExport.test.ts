import { expect, it, vi } from 'vitest';
import { stageOwnedExport } from '@/services/ownedPlaylistFiles';

function bridge() {
    const chunks: string[] = [];
    let offset = 0;
    return {
        chunks,
        beginOwnedExport: vi.fn(async () => { offset = 0; return { jobId: 'test' }; }),
        appendOwnedExport: vi.fn(async (args: { chunk: string; offset: number }) => {
            expect(args.offset).toBe(offset);
            expect(args.chunk.length).toBeLessThanOrEqual(32768);
            offset += args.chunk.length;
            chunks.push(new TextDecoder().decode(new TextEncoder().encode(args.chunk)));
        }),
        saveOwnedExport: vi.fn(async () => ({ saved: true })),
        discardOwnedExport: vi.fn(async () => {}),
    };
}
it.each([1, 974500, 3700000])('round trips JSON and only passes a job ID to the picker (%i)', async n => {
    const native = bridge();
    const content = JSON.stringify(['a'.repeat(32765) + '🎵', '歌'.repeat(n), 'end']);
    const result = stageOwnedExport(native, content);
    expect(await stageOwnedExport(native, content)).toBe(false);
    expect(await result).toBe(true);
    expect(native.saveOwnedExport.mock.calls).toEqual([[{ jobId: 'test' }]]);
    expect(native.chunks.join('')).toBe(content);
});
it('handles cancel, no space, and retry', async () => {
    const native = bridge();
    native.saveOwnedExport.mockResolvedValueOnce({ saved: false });
    expect(await stageOwnedExport(native, '[]')).toBe(false);
    native.appendOwnedExport.mockRejectedValueOnce(Error('full'));
    await expect(stageOwnedExport(native, '[]')).rejects.toThrow('full');
    expect(native.discardOwnedExport).toHaveBeenCalledWith({ jobId: 'test' });
    expect(await stageOwnedExport(native, '[]')).toBe(true);
});
