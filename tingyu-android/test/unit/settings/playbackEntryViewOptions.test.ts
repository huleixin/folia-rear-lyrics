// @vitest-environment jsdom
import React, { act, createElement as h } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import zhCN from '@/i18n/locales/zh-CN';
import { PlaybackEntryViewOptions } from '@/components/modal/playback-entry-view/PlaybackEntryViewOptions';

vi.mock('react-i18next', async importOriginal => ({
    ...await importOriginal<typeof import('react-i18next')>(),
    useTranslation: () => ({
        t: (key: string) => {
            const parts = key.split('.');
            let cur: unknown = zhCN;
            for (const part of parts) {
                if (cur && typeof cur === 'object' && part in (cur as Record<string, unknown>)) {
                    cur = (cur as Record<string, unknown>)[part];
                } else {
                    return key;
                }
            }
            return typeof cur === 'string' ? cur : key;
        },
    }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

describe('PlaybackEntryViewOptions', () => {
    beforeEach(() => {
        host = document.createElement('div');
        document.body.append(host);
        root = createRoot(host);
    });

    afterEach(() => {
        act(() => { root.unmount(); });
        host.remove();
        vi.unstubAllGlobals();
    });

    it('uses Tingyu player/lyrics destination copy, choice semantics, and updated illustrations on Android', () => {
        vi.stubGlobal('Capacitor', { getPlatform: () => 'android' });
        const onChange = vi.fn();
        act(() => {
            root.render(h(PlaybackEntryViewOptions, {
                value: 'player',
                onChange,
                isDaylight: true,
                accentColor: '#4A6FA5',
            }));
        });

        const text = host.textContent ?? '';
        expect(text).toContain('打开歌词');
        expect(text).toContain('开始播放后自动进入歌词页面');
        expect(text).toContain('留在当前页面');
        expect(text).toContain('仅开始播放，不自动跳转');
        expect(text).not.toContain('打开歌词舞台');
        expect(text).not.toContain('单曲视图');
        expect(text).not.toContain('留在原处');

        const playerBtn = host.querySelector<HTMLButtonElement>('[data-playback-entry-view="player"]')!;
        const stayBtn = host.querySelector<HTMLButtonElement>('[data-playback-entry-view="stay"]')!;
        expect(playerBtn.getAttribute('aria-pressed')).toBe('true');
        expect(stayBtn.getAttribute('aria-pressed')).toBe('false');
        expect(playerBtn.getAttribute('data-settings-style')).toContain('"tone":"choice"');
        expect(host.querySelectorAll('svg[data-settings-art]')).toHaveLength(2);

        act(() => { stayBtn.click(); });
        expect(onChange).toHaveBeenCalledWith('stay');
    });

    it('preserves desktop playback entry view copy outside Android', () => {
        vi.stubGlobal('Capacitor', { getPlatform: () => 'web' });
        act(() => {
            root.render(h(PlaybackEntryViewOptions, {
                value: 'stay',
                onChange: vi.fn(),
                isDaylight: false,
                accentColor: '#4A6FA5',
            }));
        });

        const text = host.textContent ?? '';
        expect(text).toContain(zhCN.playbackEntryView.player.title);
        expect(text).toContain(zhCN.playbackEntryView.stay.title);
    });
});
