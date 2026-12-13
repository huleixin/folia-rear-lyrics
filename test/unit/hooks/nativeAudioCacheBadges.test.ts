// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { useNativeAudioCacheBadges } from '@/hooks/useNativeAudioCacheBadges';
import type { NativePageModel } from '@/types/nativePages';

// test/unit/hooks/nativeAudioCacheBadges.test.ts
const audioOffline = vi.hoisted(() => vi.fn());
const translate = (key: string) => key;
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: translate }) }));
vi.mock('@/platform/runtime', () => ({ isCapacitorAndroid: () => true }));
vi.mock('@/platform/tingyuPlayback', () => ({ getTingyuPlayback: () => ({ audioOffline }) }));
vi.mock('@/stores/useAudioSettingsStore', () => ({ useAudioSettingsStore: () => undefined }));
vi.mock('@/stores/useLxSourceStore', () => ({ useLxSourceStore: () => undefined }));

it('preserves the native page model across identical cache reads and publishes real changes', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const model: NativePageModel = {
        key: 'collection:fixture', title: 'Collection',
        sections: [{ id: 'tracks', layout: 'rows', items: [{ id: 'one', title: 'Song', audioCacheKey: 'track:1' }] }],
    };
    const host = document.createElement('div');
    const root = createRoot(host);
    let presented: NativePageModel | null = null;
    function Probe() { presented = useNativeAudioCacheBadges(model, true); return null; }
    try {
        audioOffline.mockResolvedValue({ keys: ['track:1'] });
        await act(async () => root.render(createElement(Probe)));
        const first = presented;
        expect(first).toMatchObject({ sections: [{ items: [{ audioCached: true }] }] });
        await act(async () => vi.advanceTimersByTimeAsync(15000));
        expect(audioOffline).toHaveBeenCalledTimes(4);
        expect(presented).toBe(first);
        audioOffline.mockResolvedValue({ keys: [] });
        await act(async () => window.dispatchEvent(new Event('tingyu-offline-cache-usage')));
        expect(presented).not.toBe(first);
        expect(presented).toMatchObject({ sections: [{ items: [{ audioCached: false }] }] });
    } finally {
        act(() => root.unmount());
        visibility.mockRestore();
        vi.useRealTimers();
    }
});
