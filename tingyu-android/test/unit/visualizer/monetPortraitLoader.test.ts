import { describe, expect, it, vi } from 'vitest';
import { loadMonetPortrait } from '@/components/visualizer/monet/monetPortraitLoader';

// test/unit/visualizer/monetPortraitLoader.test.ts
const fixture = () => {
    const images: Array<{
        onload: (() => void) | null;
        onerror: (() => void) | null;
        complete: boolean;
        naturalWidth: number;
        decode: () => Promise<void>;
        resolve: () => void;
        reject: () => void;
        removeAttribute: ReturnType<typeof vi.fn>;
    }> = [];
    const createImage = () => {
        let resolve!: () => void;
        let reject!: () => void;
        const decode = new Promise<void>((ok, fail) => { resolve = ok; reject = () => fail(new Error('decode')); });
        const image = { onload: null, onerror: null, complete: false, naturalWidth: 0, decode: () => decode,
            resolve, reject, removeAttribute: vi.fn() };
        images.push(image);
        return image as unknown as HTMLImageElement;
    };
    const scheduled: Array<{ callback: () => void; delay: number; cancel: ReturnType<typeof vi.fn> }> = [];
    const schedule = (callback: () => void, delay: number) => {
        const cancel = vi.fn();
        scheduled.push({ callback, delay, cancel });
        return cancel;
    };
    const onReady = vi.fn();
    const onFailure = vi.fn();
    return { images, scheduled, onReady, onFailure, options: { createImage, schedule, onFailure } };
};

describe('Monet cover loading', () => {
    it('accepts successful load after decode rejects before network completion', async () => {
        const f = fixture();
        const cancel = loadMonetPortrait('https://example.test/art.jpg', f.onReady, f.options);
        f.images[0].reject();
        await Promise.resolve();
        expect(f.onReady).not.toHaveBeenCalled();
        f.images[0].onload?.();
        expect(f.onReady).toHaveBeenCalledTimes(1);
        expect(f.scheduled).toHaveLength(0);
        cancel();
    });

    it('retries network errors twice and ignores stale decodes', async () => {
        const f = fixture();
        loadMonetPortrait('https://example.test/art.jpg', f.onReady, f.options);
        const first = f.images[0];
        first.onerror?.();
        expect(f.scheduled[0].delay).toBe(300);
        f.scheduled[0].callback();
        first.resolve();
        await Promise.resolve();
        expect(f.onReady).not.toHaveBeenCalled();
        f.images[1].onerror?.();
        expect(f.scheduled[1].delay).toBe(1000);
        f.scheduled[1].callback();
        f.images[2].onerror?.();
        expect(f.scheduled).toHaveLength(2);
        expect(f.onFailure).toHaveBeenCalledTimes(1);
    });

    it('cancels pending callbacks and never retries dead inline/object URLs', async () => {
        const f = fixture();
        const stop = loadMonetPortrait('https://example.test/art.jpg', f.onReady, f.options);
        f.images[0].onerror?.();
        stop();
        expect(f.scheduled[0].cancel).toHaveBeenCalled();
        f.scheduled[0].callback();
        expect(f.images).toHaveLength(1);
        f.images[0].resolve();
        await Promise.resolve();
        expect(f.onReady).not.toHaveBeenCalled();
        const blob = fixture();
        loadMonetPortrait('blob:https://example.test/dead', blob.onReady, blob.options);
        blob.images[0].onerror?.();
        expect(blob.scheduled).toHaveLength(0);
        expect(blob.onFailure).toHaveBeenCalledTimes(1);
    });
});
