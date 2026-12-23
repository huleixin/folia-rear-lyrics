import { describe, expect, it } from 'vitest';
import { resolveMobileStagePalette } from '../../src/components/app/overlays/mobile-stage/mobileStagePalette';

describe('resolveMobileStagePalette', () => {
    it('normalizes dark rgb/rgba stage theme colors and marks lightBackground false', () => {
        const result = resolveMobileStagePalette({
            isDaylight: false,
            theme: {
                backgroundColor: 'rgb(20, 14, 10)',
                accentColor: 'rgba(243, 168, 107, 0.9)',
            } as any,
        } as any);

        expect(result.lightBackground).toBe(false);
        expect(result.backdropColor).toBe('#140e0a');
        expect(result.accent).toBe('#f3a86b');
    });

    it('detects bright stage backgrounds and daylight fallback for native stage chrome', () => {
        const bright = resolveMobileStagePalette({
            isDaylight: true,
            theme: {
                backgroundColor: '#f1f3ef',
                accentColor: '#246e55',
            } as any,
        } as any);

        expect(bright.lightBackground).toBe(true);
        expect(bright.backdropColor).toBe('#f1f3ef');
        expect(bright.accent).toBe('#246e55');
    });
});
