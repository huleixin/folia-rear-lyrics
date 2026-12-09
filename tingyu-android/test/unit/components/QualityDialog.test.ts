// @vitest-environment jsdom
import { act, createElement as h } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlayerState, type SongResult } from '@/types';

vi.mock('@/components/shared/ThemedDialog', () => ({
    default: ({ title, description, footer, children }: any) => h(
        'div',
        { 'data-testid': 'themed-dialog' },
        h('h2', null, title),
        description ? h('p', null, description) : null,
        children,
        footer ?? null,
    ),
}));

vi.mock('@/services/nativeDolbyCapabilities', async importOriginal => {
    const actual = await importOriginal<typeof import('@/services/nativeDolbyCapabilities')>();
    return {
        ...actual,
        refreshDolbyCapabilities: vi.fn(async () => undefined),
    };
});

import QualityDialog from '@/components/audio-tools/QualityDialog';
import { omni } from '@/services/onlineMusic/omni';
import { useAudioSettingsStore } from '@/stores/useAudioSettingsStore';
import { useAudioToolsStore } from '@/stores/useAudioToolsStore';
import { useLxSourceStore } from '@/stores/useLxSourceStore';
import { useOnlineProviderAccountStore } from '@/stores/useOnlineProviderAccountStore';
import { usePlaybackStore } from '@/stores/usePlaybackStore';

// test/unit/components/QualityDialog.test.ts

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const song: SongResult = {
    id: 'wy-100',
    name: '富士山下',
    artists: [{ id: 'ar1', name: '陈奕迅' }],
    album: { id: 'al1', name: 'What’s Going On...?' },
    durationMs: 259_000,
    sourceRef: { kind: 'online', providerId: 'netease', mediaId: '100' },
};

describe('QualityDialog tabbed 音质与音源 UI', () => {
    let host: HTMLDivElement;
    let root: Root;
    const initialTools = useAudioToolsStore.getState();
    const initialPlayback = usePlaybackStore.getState();
    const initialLx = useLxSourceStore.getState();
    const initialAccounts = useOnlineProviderAccountStore.getState().accounts;
    const initialQuality = useAudioSettingsStore.getState().audioQuality;
    let summariesSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        summariesSpy = vi.spyOn(omni, 'getProviderSummaries').mockReturnValue([
            { providerId: 'netease', displayName: '网易云音乐', shortName: '网易云', availability: { configured: true }, requiresAccount: true, status: 'authenticated', user: { id: 'u1', nickname: '听屿用户' }, collections: [], hydration: 'ready', freshness: 'fresh' },
            { providerId: 'qq', displayName: 'QQ音乐', shortName: 'QQ', availability: { configured: true }, requiresAccount: true, status: 'anonymous', user: null, collections: [], hydration: 'ready', freshness: 'fresh' },
        ] as any);
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);

        useAudioSettingsStore.setState({ audioQuality: 'lossless' });
        usePlaybackStore.setState({
            currentSong: song,
            audioSrc: 'https://netease.example.com/100.flac',
            playerState: PlayerState.PLAYING,
        });
        useOnlineProviderAccountStore.setState({
            accounts: {
                netease: {
                    status: 'authenticated',
                    user: { id: 'u1', nickname: '听屿用户' },
                    collections: [],
                    likedSongIds: [],
                    likedSongFileIds: {},
                    hydration: 'ready',
                    freshness: 'fresh',
                },
            },
        });
        useLxSourceStore.setState({
            extensionEnabled: true,
            scripts: [{
                id: 'custom-script-1',
                name: '云端解析源',
                version: '2.0.0',
                description: '测试',
                author: 'qa',
                homepage: '',
                code: '',
                capabilities: { wy: { name: '网易云', qualitys: ['128k', '320k', 'flac'] as any } },
            }] as any,
            scriptStatus: { 'custom-script-1': { state: 'ready' } } as any,
        });
        useAudioToolsStore.setState({
            open: true,
            activeTab: 'quality',
            switching: false,
            error: '',
            notice: '',
            request: null,
            manualSource: null,
        });
    });

    afterEach(async () => {
        summariesSpy.mockRestore();
        await act(async () => root.unmount());
        host.remove();
        useAudioToolsStore.setState(initialTools);
        usePlaybackStore.setState(initialPlayback);
        useLxSourceStore.setState(initialLx);
        useOnlineProviderAccountStore.setState({ accounts: initialAccounts });
        useAudioSettingsStore.setState({ audioQuality: initialQuality });
    });

    it('renders 音质选择 and 音源切换 tabs, distinguishes platforms vs channels, and dispatches only on 确认切换', async () => {
        await act(async () => {
            root.render(h(QualityDialog, { isDaylight: false }));
        });

        expect(host.textContent).toContain('音质与音源');
        const tabs = host.querySelectorAll('[role="tab"]');
        expect(tabs).toHaveLength(2);
        expect(tabs[0].textContent).toBe('音质选择');
        expect(tabs[1].textContent).toBe('音源切换');
        expect(host.textContent).toContain('音效调节器');

        await act(async () => {
            (tabs[1] as HTMLButtonElement).click();
        });

        expect(host.textContent).toContain('富士山下');
        expect(host.textContent).toContain('陈奕迅');
        expect(host.textContent).toContain('自动选择');
        expect(host.textContent).toContain('音乐平台');
        expect(host.textContent).toContain('QQ音乐');
        expect(host.textContent).toContain('解析渠道');
        expect(host.textContent).toContain('云端解析源');

        const qqBtn = Array.from(host.querySelectorAll('button')).find(btn => btn.textContent?.includes('QQ音乐'))!;
        await act(async () => {
            qqBtn.click();
        });
        expect(qqBtn.getAttribute('aria-pressed')).toBe('true');
        expect(useAudioToolsStore.getState().request).toBeNull();

        const confirmBtn = Array.from(host.querySelectorAll('button')).find(btn => btn.textContent === '确认切换')!;
        expect(confirmBtn.disabled).toBe(false);
        await act(async () => {
            confirmBtn.click();
        });

        expect(useAudioToolsStore.getState().request).toMatchObject({
            reason: 'source',
            sourceChoice: { kind: 'official', id: 'qq' },
            targetLabel: 'QQ音乐',
        });
    });
});
