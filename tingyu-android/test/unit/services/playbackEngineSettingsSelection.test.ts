// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import PlaybackEngineTestSettings from '@/components/modal/settings/PlaybackEngineTestSettings';
import { migrateLegacyStrictMedia3Flag, PLAYBACK_TEST_STRICT_MEDIA3_KEY, usePlaybackEngineTestStore } from '@/stores/usePlaybackEngineTestStore';
import { PLAYBACK_TEST_SELECTION_KEY } from '@/utils/playbackEngineTestBuild';
import { captureSemanticSettings } from '@/services/nativeSettingsSemantic';
import type { SettingsLayoutNode } from '@/types/settingsLayout';

// test/unit/services/playbackEngineSettingsSelection.test.ts
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@/services/playbackEngineTest', () => ({
    canSelectPlaybackEngine: () => true,
    applyPlaybackEngine: vi.fn(),
}));
const layoutText = (node: SettingsLayoutNode): string => [node.text ?? '', ...(node.children ?? []).map(layoutText)].join(' ');
afterEach(() => { document.body.innerHTML = ''; localStorage.clear(); vi.unstubAllGlobals(); });

it('carries one native selection check and clean accessible engine labels after either choice', async () => {
    vi.stubGlobal('PointerEvent', MouseEvent);
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    usePlaybackEngineTestStore.setState({ selected: 'media3' });
    const host = document.createElement('main'); document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(PlaybackEngineTestSettings, { settingsCardClass: '' })));
    try {
        for (const [engine, label] of [['web', 'playbackEngine.compatible'], ['media3', 'playbackEngine.native']] as const) {
            const capture = captureSemanticSettings(host, 'playback', '播放控制');
            const node = capture.document.flow!.nodes.find(n => n.title === label)!;
            await act(async () => capture.actions[`act:${node.id}`]({}));
            expect(usePlaybackEngineTestStore.getState().selected).toBe(engine);
            const selected = captureSemanticSettings(host, 'playback', '播放控制').document.flow!;
            expect(selected.nodes.find(n => n.title === label)).toMatchObject({ detail: '✓' });
            expect(selected.nodes.filter(n => n.detail === '✓')).toHaveLength(1);
            expect(layoutText(selected.layout!)).not.toContain('✓');
            expect(host.querySelector('[role="radiogroup"]')!.textContent!.match(/✓/g)).toHaveLength(1);
            expect(host.querySelector(`[aria-label="${label}"]`)?.getAttribute('aria-checked')).toBe('true');
        }
    } finally { await act(async () => root.unmount()); }
});

it('removes retired strict-isolation and advanced diagnostics UI and migrates legacy storage without resetting engine choice', async () => {
    vi.stubGlobal('PointerEvent', MouseEvent);
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    localStorage.setItem(PLAYBACK_TEST_STRICT_MEDIA3_KEY, 'true');
    localStorage.setItem(PLAYBACK_TEST_SELECTION_KEY, 'web');
    expect(migrateLegacyStrictMedia3Flag()).toBe(true);
    expect(localStorage.getItem(PLAYBACK_TEST_STRICT_MEDIA3_KEY)).toBeNull();
    expect(localStorage.getItem(PLAYBACK_TEST_SELECTION_KEY)).toBe('web');

    usePlaybackEngineTestStore.setState({ selected: 'media3' });
    const host = document.createElement('main'); document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(PlaybackEngineTestSettings, { settingsCardClass: '' })));
    try {
        const snapshot = captureSemanticSettings(host, 'playback', '播放控制');
        expect(snapshot.document.flow!.nodes.some(n => n.title === 'playbackEngine.apply')).toBe(true);
        expect(host.textContent).not.toContain('严格原生隔离测试已开启');
        expect(host.textContent).not.toContain('高级诊断');
        expect(host.querySelector('[role="switch"]')).toBeNull();
    } finally { await act(async () => root.unmount()); }
});
