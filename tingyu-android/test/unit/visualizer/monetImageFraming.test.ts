import { describe, expect, it } from 'vitest';
import { normalizeMonetImageFraming, normalizeMonetImageFramings, monetImageOrientation, panMonetImage, resolveMonetImageRect } from '@/components/visualizer/backgrounds/monet/monetImageFraming';
import { resolveStoredMonetBackgroundTuning } from '@/stores/visualizerSettingsPersistence';
import { compressConfig, decompressConfig } from '@/utils/appearanceCodec';
import { DEFAULT_MONET_BACKGROUND_TUNING } from '@/types';

describe('Monet custom image framing', () => {
    it('contains landscape, portrait and square images without changing aspect ratio', () => {
        for (const [image, container] of [
            [{ width: 1600, height: 900 }, { width: 390, height: 844 }],
            [{ width: 900, height: 1600 }, { width: 844, height: 390 }],
            [{ width: 1000, height: 1000 }, { width: 1280, height: 720 }],
        ]) {
            const rect = resolveMonetImageRect(image, container, normalizeMonetImageFraming(null))!;
            expect(rect.width / rect.height).toBeCloseTo(image.width / image.height);
            expect(rect.width).toBeLessThanOrEqual(container.width + 0.01);
            expect(rect.height).toBeLessThanOrEqual(container.height + 0.01);
        }
    });

    it('covers each container and bounds zoom and pan to the image margins', () => {
        const rect = resolveMonetImageRect({ width: 1600, height: 900 }, { width: 390, height: 844 },
            normalizeMonetImageFraming({ fit: 'cover', zoom: 3, x: -4, y: 4 }))!;
        expect(rect.width).toBeGreaterThanOrEqual(390);
        expect(rect.height).toBeGreaterThanOrEqual(844);
        expect(normalizeMonetImageFraming({ zoom: 3, x: -4 }).zoom).toBe(2);
        expect(panMonetImage(normalizeMonetImageFraming(null), 100, 60, 800, -800)).toMatchObject({ x: 1, y: -1 });
    });

    it('stores separate orientations, normalizes persisted data and round-trips appearance export', () => {
        const framings = normalizeMonetImageFramings({ portrait: { zoom: 1.4, x: 0.25 }, landscape: { fit: 'cover', zoom: 1.8, y: -0.4 } });
        expect(monetImageOrientation({ width: 390, height: 844 })).toBe('portrait');
        expect(monetImageOrientation({ width: 1280, height: 720 })).toBe('landscape');
        const stored = resolveStoredMonetBackgroundTuning({ ...DEFAULT_MONET_BACKGROUND_TUNING, customImageFraming: framings });
        expect(stored.customImageFraming).toEqual(framings);
        const config = { monetBackgroundTuning: stored } as Parameters<typeof compressConfig>[0];
        expect(decompressConfig(compressConfig(config)).monetBackgroundTuning?.customImageFraming).toEqual(framings);
    });
});
