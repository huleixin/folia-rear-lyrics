// @vitest-environment jsdom
import React, { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const pluginMock = vi.hoisted(() => ({
    isSupported: vi.fn(),
    setEnabled: vi.fn(),
    status: vi.fn(),
}));

vi.mock('@capacitor/core', async importOriginal => ({
    ...await importOriginal<typeof import('@capacitor/core')>(),
    Capacitor: { getPlatform: () => 'android' },
    registerPlugin: () => pluginMock,
}));

vi.mock('@/platform/runtime', () => ({
    isCapacitorAndroid: () => true,
}));

vi.mock('react-i18next', async importOriginal => ({
    ...await importOriginal<typeof import('react-i18next')>(),
    useTranslation: () => ({
        t: (key: string) => key,
        i18n: { resolvedLanguage: 'zh-CN', language: 'zh-CN' },
    }),
}));

describe('ColorOS system lyrics support, toggle, and catalog separation', () => {
    beforeEach(() => {
        vi.resetModules();
        vi.clearAllMocks();
        (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    });

    afterEach(() => {
        delete (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT;
    });

    it('separates cross-ROM MediaSession support from native ColorOS ROM detection and persists user toggle', async () => {
        pluginMock.isSupported.mockResolvedValue({
            supported: true,
            nativeColorOs: false,
            colorOsMajor: 0,
            detail: 'not-an-oplus-device',
            enabled: true,
        });
        pluginMock.setEnabled.mockImplementation(async ({ enabled }: { enabled: boolean }) => ({
            ok: true,
            enabled,
        }));

        const { getColorOsLyricsSupport, setColorOsLyricsEnabled } = await import('@/platform/foliaColorOsLyrics');
        const initial = await getColorOsLyricsSupport();
        expect(initial.supported).toBe(true);
        expect(initial.nativeColorOs).toBe(false);
        expect(initial.enabled).toBe(true);

        await setColorOsLyricsEnabled(false);
        expect(pluginMock.setEnabled).toHaveBeenCalledWith({ enabled: false });
        const afterToggle = await getColorOsLyricsSupport();
        expect(afterToggle.enabled).toBe(false);
    });

    it('keeps nativeColorOs=false devices out of the native ColorOS catalog capability even when supported=true', async () => {
        pluginMock.isSupported.mockResolvedValue({
            supported: true,
            nativeColorOs: false,
            colorOsMajor: 0,
            detail: 'not-an-oplus-device',
            enabled: true,
        });

        const { useAndroidSettingsCatalog } = await import('@/components/modal/settings/navigation/useAndroidSettingsCatalog');
        const { useSettingsModalStore } = await import('@/stores/useSettingsModalStore');
        const holder: { current?: ReturnType<typeof useAndroidSettingsCatalog> } = {};
        const Probe = () => {
            holder.current = useAndroidSettingsCatalog(true, false, false, [], false);
            return null;
        };

        const host = document.createElement('div');
        const root = createRoot(host);
        try {
            await act(async () => {
                root.render(h(Probe));
            });
            await act(async () => {
                await Promise.resolve();
                await Promise.resolve();
            });
            const lyricsCat = holder.current?.model?.sections
                ?.find(section => section.id === 'catalog-categories')
                ?.items?.find(item => item.id === 'lyrics-stage');
            expect(lyricsCat).toBeTruthy();
            act(() => {
                holder.current?.actions['catalog:open:lyrics-stage']?.({});
            });
            expect(useSettingsModalStore.getState().settingsModalState.catalogScopes).not.toContain('colorOsLyrics');
        } finally {
            act(() => { root.unmount(); });
        }
    });

    it('renders ColorOS toggle switch and separates ROM detection from MediaSession lyricInfo status', async () => {
        pluginMock.isSupported.mockResolvedValue({
            supported: true,
            nativeColorOs: true,
            colorOsMajor: 15,
            detail: 'ro.build.version.oplusrom=V15.0.0',
            enabled: true,
        });
        pluginMock.status.mockResolvedValue({
            state: 'ready',
            detail: 'lyricState=ready',
            enabled: true,
            nativeColorOs: true,
            colorOsMajor: 15,
        });
        pluginMock.setEnabled.mockResolvedValue({ ok: true, enabled: false });

        const { default: IntegrationSettingsSubview } = await import('@/components/modal/settings/IntegrationSettingsSubview');
        const host = document.createElement('div');
        const root = createRoot(host);
        try {
            await act(async () => {
                root.render(h(IntegrationSettingsSubview, {
                    chrome: {
                        errorBgColor: 'bg-red-500/10',
                        errorTextColor: 'text-red-400',
                        getAccentOptionStyle: () => ({}),
                        isElectron: false,
                        settingsCardClass: 'bg-white',
                        successBgColor: 'bg-green-500/10',
                        successTextColor: 'text-green-400',
                        toggleOffBackgroundClass: 'bg-zinc-200',
                    },
                    navidrome: {
                        navidromeCanRestorePreset: false,
                        navidromeConfigured: false,
                        navidromeEnabled: false,
                        navidromeRestoreFailed: false,
                        navidromeRestoring: false,
                        navidromePassword: '',
                        navidromeServerProfile: null,
                        navidromeTestStatus: 'idle',
                        navidromeUrl: '',
                        navidromeUsername: '',
                        navidromeUsesPreset: false,
                        onClearNavidrome: vi.fn(),
                        onRestoreNavidromePreset: vi.fn(),
                        onToggleNavidrome: vi.fn(),
                        setNavidromePassword: vi.fn(),
                        setNavidromeUrl: vi.fn(),
                        setNavidromeUsername: vi.fn(),
                        testNavidromeConnection: vi.fn(),
                    },
                    discord: {
                        enabled: false,
                        onToggle: vi.fn(),
                    },
                    lyricApi: {
                        status: null,
                    },
                    stage: {
                        nowPlayingConnectionStatus: 'disconnected',
                        onCopyText: vi.fn(),
                        setStageActionStatus: vi.fn(),
                        setStageAddressCopied: vi.fn(),
                        stageActionStatus: 'idle',
                        stageAddressCopied: false,
                    } as unknown as Parameters<typeof IntegrationSettingsSubview>[0]['stage'],
                }));
            });
            await act(async () => {
                await Promise.resolve();
            });
            expect(host.textContent).toContain('ColorOS 15');
            expect(host.textContent).toContain('已向 MediaSession 写入 lyricInfo');
            const toggle = host.querySelector<HTMLButtonElement>('[data-settings-anchor="colorOsLyrics"] [role="switch"]')!;
            expect(toggle).toBeTruthy();
            expect(toggle.getAttribute('aria-checked')).toBe('true');

            pluginMock.status.mockResolvedValueOnce({
                state: 'ready',
                detail: 'lyricState=ready',
                enabled: false,
            });
            await act(async () => {
                toggle.click();
            });
            expect(pluginMock.setEnabled).toHaveBeenCalledWith({ enabled: false });
            expect(toggle.getAttribute('aria-checked')).toBe('false');
            expect(host.textContent).toContain('不影响背屏歌词');
        } finally {
            act(() => { root.unmount(); });
        }
    });
});
