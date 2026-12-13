// @vitest-environment jsdom
import { act, createElement as h } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDiscoveryFeed } from '../../../src/hooks/useDiscoveryFeed';
import { defaultDiscoverySettings, useDiscoverySettingsStore, type DiscoverySettings } from '../../../src/stores/useDiscoverySettingsStore';

const serviceMocks = vi.hoisted(() => ({
    readDiscovery: vi.fn(async (providerId: string, kind: string) => ({
        providerId,
        kind,
        status: 'ready',
        songs: [],
        collections: [],
    })),
    discoverySources: vi.fn(() => [
        { providerId: 'netease', displayName: '网易云音乐', status: 'ready', hydration: 'ready', user: { id: 'u1' } },
        { providerId: 'kugou', displayName: '酷狗音乐', status: 'ready', hydration: 'ready', user: { id: 'u2' } },
    ]),
}));

vi.mock('../../../src/services/discovery/service', async importOriginal => ({
    ...await importOriginal<typeof import('../../../src/services/discovery/service')>(),
    discoverySources: serviceMocks.discoverySources,
    readDiscovery: serviceMocks.readDiscovery,
    discoveryDay: () => '2026-12-04',
}));

vi.mock('../../../src/services/onlineMusic/omni', () => ({
    omni: {
        subscribeProviders: () => () => {},
        getProviderRegistryVersion: () => 1,
        getProviderSummaries: () => serviceMocks.discoverySources(),
        getRecommendationCapabilities: () => ({ daily: true, fm: false, charts: false, collections: false }),
    },
}));

describe('useDiscoveryFeed settingsOverride keeps home stable until committed', () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
        serviceMocks.readDiscovery.mockClear();
        useDiscoverySettingsStore.setState({ ...structuredClone(defaultDiscoverySettings) });
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(async () => {
        await act(async () => {
            root.unmount();
        });
        container.remove();
    });

    it('ignores store edits while pinned to settingsOverride and avoids redundant discovery reads', async () => {
        const captured: { result: ReturnType<typeof useDiscoveryFeed> | null } = { result: null };
        function Probe({ active, override }: { active: boolean; override?: DiscoverySettings }) {
            captured.result = useDiscoveryFeed(active, override);
            return null;
        }

        const snapshotOf = (state: DiscoverySettings): DiscoverySettings => ({
            ...state,
            sourceOrder: [...state.sourceOrder],
            enabled: { ...state.enabled },
            weights: { ...state.weights },
            modules: [...state.modules],
            hidden: [...state.hidden],
        });

        const initialSnapshot = snapshotOf(useDiscoverySettingsStore.getState());
        await act(async () => {
            root.render(h(Probe, { active: false, override: initialSnapshot }));
        });
        expect(serviceMocks.readDiscovery).toHaveBeenCalledTimes(0);

        // Simulate user changing source in DiscoverySettingsPage while home is inactive/pinned
        await act(async () => {
            useDiscoverySettingsStore.getState().patch({ source: 'kugou' });
        });
        expect(captured.result?.visibleSourceTabs.map(tab => tab.providerId)).toEqual(
            expect.arrayContaining(['netease', 'kugou', 'local']),
        );
        expect(serviceMocks.readDiscovery).toHaveBeenCalledTimes(0);

        // User returns to Home cleanly: override only advances after transition settles
        const committedAfterTransition = snapshotOf(useDiscoverySettingsStore.getState());
        await act(async () => {
            root.render(h(Probe, { active: true, override: committedAfterTransition }));
        });
        expect(serviceMocks.readDiscovery).toHaveBeenCalledTimes(1);
    });
});
