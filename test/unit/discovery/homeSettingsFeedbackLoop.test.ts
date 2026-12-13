// @vitest-environment jsdom
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { defaultDiscoverySettings, resolveEffectiveDiscoverySource, useDiscoverySettingsStore } from '../../../src/stores/useDiscoverySettingsStore';

// Mount the actual production effect block, excluding unrelated native page/network adapters.
const source = readFileSync('src/library/suites/mobile/native/discovery/NativeDiscoveryHome.tsx', 'utf8');
const body = source.slice(source.indexOf('    const storeSettings ='), source.indexOf('    const feed ='));
const Probe = new Function('React', 'useDiscoverySettingsStore', 'useDiscoverySettingsHydrated',
    'resolveEffectiveDiscoverySource', 'useDiscoveryPreferences', `
    const {useState,useEffect,useRef,useMemo}=React;
    return function Probe(props) {
        ${body}
        return React.createElement('output', null, effectiveSource);
    };
`)(React, useDiscoverySettingsStore, () => true, resolveEffectiveDiscoverySource, () => ({}));

afterEach(() => vi.useRealTimers());

it('keeps live source edits, converges disabled sources, and survives three cold mounts/returns', async () => {
    vi.useFakeTimers();
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    for (let cold = 0; cold < 3; cold++) {
        useDiscoverySettingsStore.setState(structuredClone(defaultDiscoverySettings));
        const container = document.createElement('div');
        const root = createRoot(container);
        let updates = 0;
        const unsubscribe = useDiscoverySettingsStore.subscribe(() => {
            // Bound a broken feedback loop so the regression test cannot hang the runner.
            if (++updates > 20) throw Error('home settings feedback loop');
        });
        try {
            await React.act(async () => root.render(React.createElement(Probe, { isInteractive: true })));
            await React.act(async () => useDiscoverySettingsStore.getState().patch({ source: 'netease' }));
            expect(container.textContent).toBe('netease');
            for (let back = 0; back < 3; back++) {
                await React.act(async () => root.render(React.createElement(Probe, { isInteractive: false })));
                const selected = back % 2 ? 'netease' : 'kugou';
                await React.act(async () => useDiscoverySettingsStore.getState().patch({ source: selected }));
                expect(useDiscoverySettingsStore.getState().source).toBe(selected);
                await React.act(async () => root.render(React.createElement(Probe, { isInteractive: true })));
                await React.act(async () => vi.advanceTimersByTime(301));
                expect(container.textContent).toBe(selected);
            }
            await React.act(async () => useDiscoverySettingsStore.getState().patch({ enabled: { kugou: false } }));
            expect(useDiscoverySettingsStore.getState().source).toBe('all');
            expect(container.textContent).toBe('all');
        } finally {
            unsubscribe();
            await React.act(async () => root.unmount());
        }
    }
});
