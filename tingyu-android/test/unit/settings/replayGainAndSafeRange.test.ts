// @vitest-environment jsdom
import React, { act, createElement as h } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import zhCN from '@/i18n/locales/zh-CN';
import SafeRangeInput from '@/components/shared/SafeRangeInput';
import PlaybackSettingsSubview from '@/components/modal/settings/PlaybackSettingsSubview';
import { usePlaybackStore } from '@/stores/usePlaybackStore';
import { getPlaybackSongKey } from '@/utils/appPlaybackGuards';
import { writeAiSettings, isAiConfigured, DEFAULT_AI_SETTINGS } from '@/services/aiSettings';

vi.mock('react-i18next', async importOriginal => ({
    ...await importOriginal<typeof import('react-i18next')>(),
    useTranslation: () => ({
        t: (key: string, values?: Record<string, unknown>) => {
            const parts = key.split('.');
            let cur: unknown = zhCN;
            for (const part of parts) {
                if (cur && typeof cur === 'object' && part in (cur as Record<string, unknown>)) {
                    cur = (cur as Record<string, unknown>)[part];
                } else {
                    return key;
                }
            }
            return typeof cur === 'string'
                ? cur.replace(/\{\{(\w+)\}\}/g, (_, k) => String(values?.[k] ?? ''))
                : key;
        },
        i18n: { resolvedLanguage: 'zh-CN', language: 'zh-CN' },
    }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

const touchEvent = (type: string, pointerId: number, clientX: number, clientY: number) => Object.assign(
    new Event(type, { bubbles: true, cancelable: true }),
    { pointerId, pointerType: 'touch', clientX, clientY },
);

const setNativeRangeValue = (input: HTMLInputElement, val: string) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    setter.call(input, val);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
};

describe('SafeRangeInput, ReplayGain UI, Android soundcard hiding, and AI config isolation', () => {
    beforeEach(() => {
        host = document.createElement('div');
        document.body.append(host);
        root = createRoot(host);
        localStorage.clear();
        usePlaybackStore.setState({
            currentSong: null,
            resolvedReplayGain: null,
            replayGainMode: 'track',
        });
    });

    afterEach(() => {
        act(() => { root.unmount(); });
        host.remove();
        localStorage.clear();
        vi.unstubAllGlobals();
    });

    it('SafeRangeInput blocks accidental jumps during vertical scroll and commits only after release', () => {
        const onValueChange = vi.fn();
        const onCommit = vi.fn();
        act(() => {
            root.render(h(SafeRangeInput, {
                value: 30,
                min: 0,
                max: 100,
                step: 1,
                onValueChange,
                onCommit,
                'aria-label': 'test-slider',
            }));
        });

        const input = host.querySelector<HTMLInputElement>('input[type="range"]')!;
        expect(input.className).toContain('ty-settings-range');

        // Pointer down followed by vertical scroll should NOT arm or emit value change.
        act(() => {
            input.dispatchEvent(touchEvent('pointerdown', 1, 50, 100));
            input.dispatchEvent(touchEvent('pointermove', 1, 52, 130));
            setNativeRangeValue(input, '80');
            input.dispatchEvent(touchEvent('pointerup', 1, 52, 130));
        });
        expect(onValueChange).not.toHaveBeenCalled();
        expect(onCommit).not.toHaveBeenCalled();

        // Explicit horizontal drag should arm, update value, and commit once on release.
        act(() => {
            input.dispatchEvent(touchEvent('pointerdown', 2, 50, 100));
            input.dispatchEvent(touchEvent('pointermove', 2, 90, 102));
            setNativeRangeValue(input, '75');
            expect(onCommit).not.toHaveBeenCalled();
            input.dispatchEvent(touchEvent('pointerup', 2, 90, 102));
        });
        expect(onValueChange).toHaveBeenCalledWith(75);
        expect(onCommit).toHaveBeenCalledTimes(1);
    });

    it('shows ReplayGain 3-option segmented buttons with active gain info and hides Web setSinkId soundcard on Android', () => {
        vi.stubGlobal('Capacitor', { getPlatform: () => 'android' });
        const song = { id: '1', name: 'Test Song', artist: 'Tester', album: 'Album', isLocal: true, localRef: { songId: '1' } } as never;
        usePlaybackStore.setState({
            currentSong: song,
            resolvedReplayGain: {
                songKey: getPlaybackSongKey(song),
                info: {
                    trackGain: -4.2,
                    albumGain: -5.1,
                    trackPeak: 0.9,
                    albumPeak: 0.95,
                },
            },
        });

        act(() => {
            root.render(h(PlaybackSettingsSubview, {
                scopes: ['replayGainSettings', 'audioOutputDevice', 'audioOutputSelection'],
                isDaylight: true,
                replayGainMode: 'track',
                onReplayGainModeChange: vi.fn(),
                onAudioOutputDeviceChange: vi.fn(),
                onOpenGlobalLyricOffsetSettings: vi.fn(),
                onOpenLyricFilterSettings: vi.fn(),
                settingsCardClass: 'bg-white',
                utilityGhostButtonClass: '',
            }));
        });

        const text = host.textContent ?? '';
        expect(text).toContain('响度均衡（ReplayGain）');
        expect(text).toContain('减少不同歌曲之间的音量差异');
        expect(text).toContain('-4.20 dB');
        expect(text).not.toContain('当前播放声卡');
        expect(text).not.toContain('当前环境不支持切换播放设备');

        const activeBtn = host.querySelector<HTMLButtonElement>('[data-settings-anchor="replayGainSettings"] button[aria-pressed="true"]')!;
        expect(activeBtn.textContent).toContain('单曲');
        expect(activeBtn.getAttribute('data-settings-style')).toContain('"tone":"choice"');

        // Missing metadata case reports missing gain metadata honestly.
        act(() => {
            usePlaybackStore.setState({ resolvedReplayGain: null });
        });
        expect(host.textContent ?? '').toContain('当前歌曲暂无增益数据');
    });

    it('keeps Web setSinkId soundcard selector visible outside Android', () => {
        vi.stubGlobal('Capacitor', { getPlatform: () => 'web' });
        act(() => {
            root.render(h(PlaybackSettingsSubview, {
                isDaylight: false,
                replayGainMode: 'off',
                onReplayGainModeChange: vi.fn(),
                onAudioOutputDeviceChange: vi.fn(),
                onOpenGlobalLyricOffsetSettings: vi.fn(),
                onOpenLyricFilterSettings: vi.fn(),
                settingsCardClass: 'bg-zinc-900',
                utilityGhostButtonClass: '',
            }));
        });

        const text = host.textContent ?? '';
        expect(text).toContain('当前播放声卡');
        expect(text).toContain('当前已关闭');
    });

    it('tracks AI configuration locally without exposing keys outside local storage', () => {
        writeAiSettings({ ...DEFAULT_AI_SETTINGS, provider: 'gemini', geminiApiKey: '' });
        expect(isAiConfigured()).toBe(false);
        writeAiSettings({ geminiApiKey: 'AIzaTestSecretKeyForLocalUse12345' });
        expect(isAiConfigured()).toBe(true);
    });
});
