// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlayerState, type SongResult } from '@/types';
import { useNativeMediaActions } from '@/hooks/useNativeMediaActions';
import { useNativeMinimalPlayer } from '@/hooks/useNativeMinimalPlayer';
import { MAIN_STAGE_ACTIVITY_EVENT } from '@/utils/stageActivity';

// test/unit/hooks/nativeControlCenterSkipSettings.test.ts
// TY-91f902ae-29ff-4958-8ead-118d5ad04943:
// 1. System Control Center / notification / Bluetooth / MediaSession track skips must keep currentView intact
//    (`shouldNavigateToPlayer: false`) rather than silently hijacking view to 'player' behind Settings.
// 2. Phone viewports (< 840px) must keep Home / MobileLibraryStage mounted when Settings is open over Player
//    so native 'nav' chrome stays live and does not show toast "正在准备..., 就绪后自动打开".
// 3. `useNativeMinimalPlayer` republishes immediately when `preparing` settles or MainStage resumes foreground.

const mocks = vi.hoisted(() => ({
    publishFrame: vi.fn(async (_frame: any) => true),
}));

vi.mock('@/services/nativeMinimalPlayer', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/services/nativeMinimalPlayer')>();
    return {
        ...actual,
        publishMinimalPlayerFrame: mocks.publishFrame,
        releaseMinimalPlayerSurface: vi.fn(),
        setComposeMinimalOwnership: vi.fn(),
        addMinimalPlayerActionListener: async () => ({ remove: async () => {} }),
    };
});
vi.mock('@/services/nativeChrome', async (importOriginal) => ({
    ...await importOriginal<typeof import('@/services/nativeChrome')>(),
    canUseComposeChrome: async () => true,
    chromeNative: null,
}));
vi.mock('@/services/nativeShellCommit', () => ({
    flushNativeShellRoute: vi.fn(),
    scheduleNativeShellRoute: vi.fn(),
}));
vi.mock('@/services/playingAudioFormat', async (importOriginal) => ({
    ...await importOriginal<typeof import('@/services/playingAudioFormat')>(),
    confirmedPlaybackSource: () => null,
    playbackQualityDetails: () => ({ shortLabel: '', level: '', actual: '' }),
    playbackSourceLabel: () => '',
}));
vi.mock('@/services/discovery/roaming', () => ({
    useDiscoveryRoaming: () => false,
    isDiscoveryRoamingActive: () => false,
    endDiscoveryRoaming: vi.fn(),
}));
vi.mock('@/services/nativeCoverThumbnail', () => ({
    isWebManagedArtworkUrl: () => false,
    prewarmNativePlayerArtwork: vi.fn(),
    resolveNativePlayerArtwork: (url?: string | null) => url ?? '',
    subscribeNativePlayerArtwork: () => () => {},
}));
vi.mock('@/components/app/overlays/minimal-stage/useCoverPalette', () => ({
    useCoverColors: () => null,
}));

const appSource = readFileSync(resolve(__dirname, '../../../src/App.tsx'), 'utf8');

describe('Control Center track skip while Settings is open', () => {
    beforeEach(() => {
        (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
        mocks.publishFrame.mockClear();
        (window as Window & { __tingyuMainVisible?: boolean }).__tingyuMainVisible = true;
    });

    afterEach(() => {
        delete (window as Window & { __tingyuMainVisible?: boolean }).__tingyuMainVisible;
    });

    it('never switches view to Player on native or MediaSession track changes', () => {
        const mediaActionsBlock = appSource.slice(
            appSource.indexOf('useNativeMediaActions({'),
            appSource.indexOf('useAppThemeEffects({'),
        );
        expect(mediaActionsBlock).toContain('handleNextTrack({ shouldNavigateToPlayer: false })');
        expect(mediaActionsBlock).toContain('handlePrevTrack({ shouldNavigateToPlayer: false })');

        const transportBlock = appSource.slice(
            appSource.indexOf('const mediaSessionPrevTrack ='),
            appSource.indexOf('useMediaSessionBridge({'),
        );
        expect(transportBlock).toContain('handlePrevTrack({ shouldNavigateToPlayer: false })');
        expect(transportBlock).toContain('handleNextTrack({ shouldNavigateToPlayer: false })');
    });

    it('keeps Home/nav mounted behind Settings regardless of viewport width (phones and tablets)', () => {
        expect(appSource).toContain('const keepNativeControlsMounted=PREHIDE_COMPOSE_CHROME&&isSettingsModalOpen;');
        expect(appSource).not.toContain('padControlsWindow');
    });

    it('forwards native next and previous actions without triggering play/toggle', async () => {
        const actions = { play: vi.fn(), pause: vi.fn(), toggle: vi.fn(), next: vi.fn(), previous: vi.fn(), seek: vi.fn() };
        const root = createRoot(document.createElement('div'));
        function Probe() {
            useNativeMediaActions(actions);
            return null;
        }
        try {
            await act(async () => root.render(h(Probe)));
            await act(async () => {
                window.dispatchEvent(new CustomEvent('folia-native-media-action', { detail: { action: 'next' } }));
                window.dispatchEvent(new CustomEvent('folia-native-media-action', { detail: { action: 'previous' } }));
                await Promise.resolve();
            });
            expect(actions.next).toHaveBeenCalledTimes(1);
            expect(actions.previous).toHaveBeenCalledTimes(1);
            expect(actions.play).not.toHaveBeenCalled();
            expect(actions.toggle).not.toHaveBeenCalled();
        } finally {
            await act(async () => root.unmount());
        }
    });

    it('republishes minimal player immediately when preparing clears or main stage resumes', async () => {
        vi.useFakeTimers();
        vi.stubGlobal('Capacitor', { getPlatform: () => 'android' });
        const track = {
            id: '458',
            name: '雨爱 (司风版)',
            artists: [{ id: 1, name: 'Singer' }],
            album: { id: 1, name: 'Album', coverUrl: '' },
            durationMs: 226827,
            sourceRef: { kind: 'online', providerId: 'qq', mediaId: '458' },
        } as unknown as SongResult;
        const makeProps = (preparing: boolean) => ({
            enabled: true,
            active: true,
            chrome: {
                song: { track, title: track.name, artist: 'Singer', coverUrl: '' },
                onBack: () => {},
            } as any,
            controls: {
                playerState: PlayerState.PLAYING,
                preparing,
                duration: 226.827,
                currentTime: { get: () => 5 } as any,
                audioSrc: 'http://127.0.0.1/audio/458',
                loopMode: 'list' as const,
                shuffleEnabled: false,
                isDaylight: false,
                controlsDisabled: false,
                trackNavigation: { currentTrackKey: 'online:qq:458', canPrev: true, canNext: true },
                slotContext: { isLiked: false, likeDisabled: false, onLike: () => {} },
            } as any,
        });

        const root = createRoot(document.createElement('div'));
        function Probe({ preparing }: { preparing: boolean }) {
            useNativeMinimalPlayer(makeProps(preparing));
            return null;
        }
        try {
            await act(async () => {
                root.render(h(Probe, { preparing: true }));
                await Promise.resolve();
                await Promise.resolve();
            });
            expect(mocks.publishFrame).toHaveBeenCalled();
            expect(mocks.publishFrame.mock.calls.at(-1)?.[0]).toMatchObject({ preparing: true, playing: true });

            const countBeforeReady = mocks.publishFrame.mock.calls.length;
            await act(async () => {
                root.render(h(Probe, { preparing: false }));
                await Promise.resolve();
                await Promise.resolve();
            });
            expect(mocks.publishFrame.mock.calls.length).toBeGreaterThan(countBeforeReady);
            expect(mocks.publishFrame.mock.calls.at(-1)?.[0]).toMatchObject({ preparing: false, playing: true });

            const countBeforeResume = mocks.publishFrame.mock.calls.length;
            await act(async () => {
                (window as Window & { __tingyuMainVisible?: boolean }).__tingyuMainVisible = false;
                window.dispatchEvent(new Event(MAIN_STAGE_ACTIVITY_EVENT));
                await vi.advanceTimersByTimeAsync(3000);
                root.render(h(Probe, { preparing: true }));
            });
            expect(mocks.publishFrame).toHaveBeenCalledTimes(countBeforeResume);
            await act(async () => {
                (window as Window & { __tingyuMainVisible?: boolean }).__tingyuMainVisible = true;
                window.dispatchEvent(new Event(MAIN_STAGE_ACTIVITY_EVENT));
                await Promise.resolve();
            });
            expect(mocks.publishFrame.mock.calls.length).toBeGreaterThan(countBeforeResume);
        } finally {
            await act(async () => root.unmount());
            vi.useRealTimers();
            vi.unstubAllGlobals();
        }
    });
});
