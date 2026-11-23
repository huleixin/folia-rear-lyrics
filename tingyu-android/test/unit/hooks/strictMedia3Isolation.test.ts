// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement as h, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { useNativeAudioDeck } from '@/hooks/useNativeAudioDeck';
import { useMediaSessionBridge } from '@/hooks/useMediaSessionBridge';
import { usePlaybackStore } from '@/stores/usePlaybackStore';
import { useAudioSettingsStore } from '@/stores/useAudioSettingsStore';
import { useAutomixSettingsStore } from '@/stores/useAutomixSettingsStore';
import { usePlaybackEngineTestStore } from '@/stores/usePlaybackEngineTestStore';
import { PlayerState } from '@/types';

const state = vi.hoisted(() => ({
    android: true,
    probe: vi.fn(),
    command: vi.fn(),
    addListener: vi.fn(),
    compatiblePlayback: vi.fn(async () => ({ accepted: true })),
    reportEngineState: vi.fn(async () => ({ recorded: true })),
}));

vi.mock('@capacitor/core', () => ({ registerPlugin: () => state }));
vi.mock('@/utils/playbackEngineTestBuild', () => ({ PLAYBACK_TEST_BUILD: false, PLAYBACK_TEST_SESSION_ENGINE: 'media3' }));
vi.mock('@/utils/platform', () => ({ isAndroidNativeRuntime: () => state.android }));
vi.mock('@/hooks/useStageActivity', () => ({ useMainStageActive: () => false }));

describe('OPPO PKT110 dual-channel isolation & Android MediaSession guards', () => {
    const savedPlayback = usePlaybackStore.getState();
    const savedAudio = useAudioSettingsStore.getState();
    const savedMix = useAutomixSettingsStore.getState();
    const savedEngine = usePlaybackEngineTestStore.getState();

    afterEach(() => {
        state.android = true;
        vi.clearAllMocks();
        usePlaybackStore.setState(savedPlayback);
        useAudioSettingsStore.setState(savedAudio);
        useAutomixSettingsStore.setState(savedMix);
        usePlaybackEngineTestStore.setState({ ...savedEngine, strictMedia3: false });
        document.body.innerHTML = '';
    });

    it('blocks compatible fallback in strictMedia3 mode when probe fails or decoder errors', async () => {
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
        vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
        vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
        usePlaybackEngineTestStore.setState({ strictMedia3: true });
        usePlaybackStore.setState({ audioSrc: 'https://audio.example/qishui.m4a', currentSong: null, replayGainMode: 'off', playerState: PlayerState.PLAYING });
        useAudioSettingsStore.setState({ audioEqualizerSettings: { ...savedAudio.audioEqualizerSettings, enabled: false } });
        useAutomixSettingsStore.setState({ automixEnabled: false });
        state.probe.mockResolvedValue({ supported: false, engine: 'media3' });

        const host = document.createElement('div');
        document.body.append(host);
        const root = createRoot(host);
        let deckState = { suppressBrowserSource: false, nativeReady: false };
        function Probe() {
            const ref = useRef<HTMLAudioElement>(null);
            deckState = useNativeAudioDeck(ref, 'A');
            return h('audio', { ref, src: deckState.suppressBrowserSource ? undefined : 'https://audio.example/qishui.m4a' });
        }

        try {
            await act(async () => root.render(h(Probe)));
            expect(deckState.suppressBrowserSource).toBe(true);
            expect(deckState.nativeReady).toBe(false);
            expect(state.compatiblePlayback).not.toHaveBeenCalled();
            expect(host.querySelector('audio')?.hasAttribute('src')).toBe(false);
            expect(usePlaybackEngineTestStore.getState()).toMatchObject({
                actual: 'blocked',
                reason: 'strict-media3-native-unavailable',
                strictMedia3: true,
            });
            expect(state.reportEngineState).toHaveBeenCalledWith(expect.objectContaining({
                selectedEngine: 'media3',
                actualEngine: 'blocked',
                reason: 'strict-media3-native-unavailable',
                strictMedia3: true,
            }));

            // Verify decoder error fallback is also blocked in strictMedia3 mode.
            let listener!: (event: any) => void;
            state.probe.mockResolvedValue({ supported: true, engine: 'media3' });
            state.addListener.mockImplementation(async (_name, fn) => { listener = fn; return { remove: async () => {} }; });
            state.command.mockResolvedValue({ accepted: true });
            await act(async () => root.unmount());
            const root2 = createRoot(host);
            await act(async () => root2.render(h(Probe)));
            const prep = state.command.mock.calls.filter(([c]) => c.action === 'prepare').at(-1)![0];
            await act(async () => {
                listener({ id: prep.id, sequence: prep.sequence, type: 'state', status: 1, position: 0, duration: 100, buffered: 0, paused: true, playing: false, errorCode: 4005 });
                await new Promise(resolve => setTimeout(resolve, 0));
            });
            expect(state.compatiblePlayback).not.toHaveBeenCalled();
            expect(deckState.suppressBrowserSource).toBe(true);
            expect(usePlaybackEngineTestStore.getState()).toMatchObject({
                actual: 'blocked',
                reason: 'strict-media3-track-decoder-fallback',
            });
            await act(async () => root2.unmount());
        } finally {
            host.remove();
            vi.restoreAllMocks();
        }
    });

    it('skips Chromium navigator.mediaSession on Android native runtime to prevent dual-session contention', async () => {
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
        const setActionHandler = vi.fn();
        const mediaSessionMock = { setActionHandler, setPositionState: vi.fn(), metadata: null, playbackState: 'none' };
        Object.defineProperty(navigator, 'mediaSession', { value: mediaSessionMock, configurable: true });
        state.android = true;

        const host = document.createElement('div');
        document.body.append(host);
        const root = createRoot(host);
        function Probe() {
            const ref = useRef<HTMLAudioElement>(null);
            const noopAsync = useRef(async () => {});
            const noop = useRef(() => {});
            const disabled = useRef(false);
            useMediaSessionBridge({
                audioRef: ref,
                audioSrc: 'https://audio.example/test.mp3',
                currentSong: { id: 1, name: 'Test', artists: [], album: { id: 1, name: '' } } as any,
                cachedCoverUrl: null,
                playerState: PlayerState.PLAYING,
                isNowPlayingStageActive: false,
                unknownArtistLabel: 'Unknown',
                mediaSessionPlayRef: noopAsync,
                mediaSessionPauseRef: noop,
                mediaSessionPrevRef: noop,
                mediaSessionNextRef: noopAsync,
                isNowPlayingControlDisabledRef: disabled,
            });
            return h('audio', { ref });
        }

        try {
            await act(async () => root.render(h(Probe)));
            expect(setActionHandler).not.toHaveBeenCalled();
            expect(mediaSessionMock.playbackState).toBe('none');
        } finally {
            await act(async () => root.unmount());
            host.remove();
        }
    });
});
