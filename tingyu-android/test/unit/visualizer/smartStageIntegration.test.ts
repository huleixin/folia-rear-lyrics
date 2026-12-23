/** @vitest-environment jsdom */
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SongResult } from '../../../src/types';
import { useVisualizerSettingsStore } from '../../../src/stores/useVisualizerSettingsStore';
import { selectDisplaySong, usePlaybackStore } from '../../../src/stores/usePlaybackStore';
import { getMatchingStageProOutput } from '../../../src/services/stageProRuntimeBridge';
import { noteManualSmartStageSelection, smartSongKey } from '../../../src/services/smartStageRuntime';
import { useFrontStageMode, useSmartStage, useStageProFrontVisible } from '../../../src/hooks/useSmartStage';

type NativeState = { revision: number; entitled: boolean; installed: boolean; screens?: object; outputs?: object };
const native = vi.hoisted(() => ({
    changed: undefined as ((state: NativeState) => void) | undefined,
    runtimeState: vi.fn(), runtimeAction: vi.fn(), features: vi.fn(), profile: vi.fn(), remove: vi.fn(),
}));
vi.mock('../../../src/utils/platform', () => ({ isAndroidNativeRuntime: () => true }));
vi.mock('@capacitor/core', async importOriginal => {
    const original = await importOriginal<typeof import('@capacitor/core')>();
    return {
        ...original,
        registerPlugin: (name: string) => name === 'TingyuStageProPack' ? {
            runtimeState: native.runtimeState, runtimeAction: native.runtimeAction, features: native.features,
            addListener: (event: string, cb: typeof native.changed) => {
                if (event === 'runtimeChanged') native.changed = cb;
                return Promise.resolve({ remove: native.remove });
            },
        } : original.registerPlugin(name),
    };
});
vi.mock('../../../src/services/automix/profileService', () => ({ getTrackProfile: native.profile }));

function RendererEntry({ visible = true }: { visible?: boolean }) {
    const current = usePlaybackStore(selectDisplaySong);
    useSmartStage();
    useStageProFrontVisible(visible);
    const mode = useFrontStageMode(current, 'classic');
    return React.createElement('div', { 'data-song': current?.id, 'data-mode': mode });
}
const makeSong = (id: string, providerId = 'netease'): SongResult => ({
    id, durationMs: 180_000, name: 'Song ' + id, album: { id: 2, name: '' }, artists: [],
    sourceRef: { kind: 'online', providerId, mediaId: id },
});
let revision = 0;
const state = (song?: SongResult, stage = 'hanabi', mode = 'smart'): NativeState => ({
    revision: ++revision, entitled: true, installed: true, screens: { front: { mode, configured: true } },
    outputs: song ? { front: { stage, mode, trackId: smartSongKey(song), epoch: 'epoch-' + song.id, outputSessionId: 'lease', generation: revision, reason: '已测 BPM', params: { motionScale: 1.1 } } } : {},
});
const inactive = { revision: 0, entitled: false, installed: false };

describe('front stage uses the native decision at the real playback entry', () => {
    let host: HTMLDivElement;
    let root: ReturnType<typeof createRoot>;
    let hidden: boolean;
    const mode = () => host.firstElementChild!.getAttribute('data-mode');
    const changeSong = (song: SongResult) => usePlaybackStore.getState().setCurrentSong(song);
    const output = (doc: NativeState) => native.changed?.(doc);

    beforeEach(() => {
        Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
        hidden = false;
        revision = 0;
        vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
        native.runtimeState.mockReset().mockResolvedValue(inactive);
        native.runtimeAction.mockReset().mockResolvedValue(inactive);
        native.features.mockReset().mockResolvedValue(undefined);
        native.profile.mockReset();
        native.remove.mockReset().mockResolvedValue(undefined);
        usePlaybackStore.setState({ currentSong: null, transitionDisplay: null, playQueue: [] });
        host = document.createElement('div');
        document.body.append(host);
        root = createRoot(host);
    });
    afterEach(async () => {
        await act(() => root.unmount());
        host.remove();
        vi.restoreAllMocks();
    });

    it('does no analysis for free users, obeys service output, and removes overrides on pack removal', async () => {
        await act(() => root.render(React.createElement(RendererEntry)));
        const a = makeSong('1'), b = makeSong('2');
        await act(() => changeSong(a));
        expect(native.profile).not.toHaveBeenCalled();
        expect(mode()).toBe('classic');
        await act(() => output({ ...state(a), installed: false }));
        expect(mode()).toBe('classic');
        expect(native.profile).not.toHaveBeenCalled();

        native.profile.mockReturnValue({ bpm: 160, headDb: -12, loudness: -12 });
        await act(() => output(state(a)));
        expect(mode()).toBe('hanabi');
        expect(native.features).toHaveBeenCalledWith(expect.objectContaining({ trackId: smartSongKey(a), bpm: 160 }));
        const profiles = native.profile.mock.calls.length;
        await act(() => usePlaybackStore.getState().setCurrentLineIndex(12));
        expect(native.profile).toHaveBeenCalledTimes(profiles);

        await act(() => noteManualSmartStageSelection('still'));
        expect(native.runtimeAction).toHaveBeenCalledWith({ op: 'select-style', screen: 'front', style: 'still',
            trackId: smartSongKey(a), epoch: 'epoch-1', outputSessionId: 'lease', generation: revision });
        await act(() => output(state(a, 'still', 'smart')));
        expect(mode()).toBe('still');

        await act(() => { changeSong(b); output(state(b, 'hanabi', 'smart')); });
        expect(mode()).toBe('hanabi');
        await act(() => output({ ...state(b), installed: false }));
        expect(mode()).toBe('classic');
    });

    it('keeps the outgoing stage only for the held picture and drops out-of-order and cross-provider output', async () => {
        const a = makeSong('a');
        const b = makeSong('a', 'qq');
        await act(() => root.render(React.createElement(RendererEntry)));
        await act(() => { changeSong(a); output(state(a)); });
        expect(mode()).toBe('hanabi');
        await act(() => {
            usePlaybackStore.getState().setTransitionDisplay({ song: a, lyrics: null, coverUrl: null, duration: 180 });
            changeSong(b);
            output(state(b, 'still'));
        });
        expect(mode()).toBe('hanabi');
        await act(() => usePlaybackStore.getState().setTransitionDisplay(null));
        expect(mode()).toBe('still');
        await act(() => output(state(a)));
        expect(mode()).toBe('classic');
    });

    it('lets the existing explicitly chosen free random behavior clear Pro while silent restores do not', async () => {
        const a = makeSong('random');
        await act(() => root.render(React.createElement(RendererEntry)));
        await act(() => { changeSong(a); output(state(a)); });
        await act(() => useVisualizerSettingsStore.getState().handleToggleRandomVisualizerModePerSong(true, { notify: false }));
        expect(native.runtimeAction).not.toHaveBeenCalledWith({ op: 'clear', screen: 'front' });
        await act(() => useVisualizerSettingsStore.getState().handleToggleRandomVisualizerModePerSong(false));
        expect(native.runtimeAction).toHaveBeenCalledWith({ op: 'clear', screen: 'front' });
    });

    it('rejects a stale output for the same song key after a new Media3 lease', () => {
        const trackId = 'online:netease:back';
        const output = { trackId, stage: 'sonnet', mode: 'fixed', reason: '', epoch: trackId + '#1', outputSessionId: 'session1' } as const;
        const doc = { revision: 5, entitled: true, installed: true, outputs: { front: output } };
        expect(getMatchingStageProOutput(doc, trackId, undefined, { songKey: trackId, epoch: trackId + '#2', sessionId: 'session2' })).toBeNull();
        expect(getMatchingStageProOutput(doc, trackId, undefined, { songKey: trackId, epoch: trackId + '#1', sessionId: 'session1' })).toBe(output);
    });

    it('unregisters front visibility when the document becomes hidden and does not request features then', async () => {
        await act(() => root.render(React.createElement(RendererEntry)));
        expect(native.runtimeAction).toHaveBeenCalledWith({ op: 'visibility', screen: 'front', active: true });
        const a = makeSong('a');
        await act(() => {
            hidden = true;
            document.dispatchEvent(new Event('visibilitychange'));
            changeSong(a);
            output(state(a));
        });
        expect(native.runtimeAction.mock.calls.filter(([action]) => action.op === 'visibility').at(-1)?.[0])
            .toEqual({ op: 'visibility', screen: 'front', active: false });
        expect(native.profile).not.toHaveBeenCalled();
    });
});

