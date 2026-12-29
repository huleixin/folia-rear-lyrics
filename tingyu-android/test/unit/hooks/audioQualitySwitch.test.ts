// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useAudioQualitySwitch } from '@/hooks/useAudioQualitySwitch';
import { useAudioToolsStore as tools } from '@/stores/useAudioToolsStore';
import { usePlaybackStore as playback } from '@/stores/usePlaybackStore';
import { useOnlineProviderAccountStore as accounts } from '@/stores/useOnlineProviderAccountStore';
import type { OnlineRecoveryResult } from '@/types/playbackFailure';
import type { SongResult } from '@/types';

// test/unit/hooks/audioQualitySwitch.test.ts
const setQuality = vi.hoisted(() => vi.fn());
vi.mock('@/stores/useAudioSettingsStore', () => ({ preferredQualityForProvider:()=> 'lossless', preferredQualityForSong:()=> 'lossless', useAudioSettingsStore: { getState: () => ({ audioQuality: 'lossless', setAudioQuality: setQuality }) } }));
vi.mock('@/stores/useLxSourceStore', () => ({ useLxSourceStore: { subscribe: () => () => undefined, getState: () => ({ extensionEnabled: false }) } }));
vi.mock('@/stores/usePlaybackStore', async () => {
    const { create } = await import('zustand');
    return { usePlaybackStore: create(() => ({ currentSong: null, playerState: 0 })) };
});
vi.mock('@/utils/appPlaybackGuards', () => ({
    getPlaybackSongKey: (song: SongResult) => song.id,
    getOnlineProviderIdForSong: () => 'qq',
    getPlaybackSourceRef: (song: SongResult) => ({ kind: 'online', providerId: 'qq', mediaId: song.id }),
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
const recover = vi.fn<(_: unknown) => Promise<OnlineRecoveryResult>>();
function Harness() { useAudioQualitySwitch(recover); return null; }
const song = (id: string) => ({ id } as SongResult);
beforeEach(() => {
    recover.mockReset(); setQuality.mockClear();
    tools.setState({ request: null, switching: false, error: '', songQuality: null, manualSource: null });
    accounts.setState({ accounts: {} });
    playback.setState({ currentSong: song('one') });
    root = createRoot(document.createElement('div'));
    act(() => root.render(createElement(Harness)));
});
afterEach(() => act(() => root.unmount()));
const pick = async () => { await act(async () => { tools.getState().switchQuality('high'); }); };
it('reports a non-attempted switch and unlocks the buttons', async () => {
    recover.mockResolvedValue({ status: 'not-attempted' }); await pick();
    expect(tools.getState().error).toContain('重新播放');
    expect(tools.getState().switching).toBe(false);
    expect(setQuality).not.toHaveBeenCalled();
});
it('keeps a successful selection on the current song without changing the default', async () => {
    recover.mockResolvedValue({ status: 'recovered' }); await pick();
    expect(setQuality).not.toHaveBeenCalled();
    expect(tools.getState().songQuality).toEqual({ songKey: 'one', quality: 'high' });
    expect(recover).toHaveBeenCalledWith(expect.objectContaining({ force: true, bypassMediaCache: true, qualityOverride: 'high', exactQuality: true }));
    await act(async () => playback.setState({ currentSong: song('two') }));
    expect(tools.getState().songQuality).toBeNull();
});
it('keeps the original quality and permits retry on rejection', async () => {
    recover.mockRejectedValue(new Error('probe failed')); await pick();
    expect(tools.getState().error).toContain('继续播放原音质');
    expect(tools.getState().switching).toBe(false);
    expect(setQuality).not.toHaveBeenCalled();
});
it('does not report the old song’s failed switch on a newly selected song', async () => {
    let finish!: (r: OnlineRecoveryResult) => void;
    recover.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    await pick();
    await act(async () => {
        playback.setState({ currentSong: song('two') });
        finish({ status: 'failed', failure: { reason: 'network', stage: 'refresh' } });
    });
    expect(tools.getState().error).toBe('');
    expect(tools.getState().switching).toBe(false);
});

it('cancels the ongoing selection when the corresponding platform account changes', async () => {
    let finish!: (result: OnlineRecoveryResult) => void;
    recover.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    await pick();
    const signal = (recover.mock.calls[0][0] as { signal: AbortSignal }).signal;
    await act(async () => {
        accounts.getState().updateAccount('qq', { status: 'authenticated', user: { id: 'new', nickname: 'New' } });
        finish({ status: 'recovered' });
    });
    expect(signal.aborted).toBe(true);
    expect(tools.getState().songQuality).toBeNull();
    expect(tools.getState().switching).toBe(false);
});

it('does not describe a generic upstream rejection as a confirmed entitlement denial', async () => {
    recover.mockResolvedValue({ status: 'failed', failure: { stage: 'refresh', reason: 'entitlement-required' } });
    await pick();
    expect(tools.getState().error).toContain('平台未返回可确认的目标音轨');
});

it('uses the global preference after switching recording providers and never reports the response label as actual playback', async () => {
    tools.setState({ songQuality: { songKey: 'one', quality: 'dolby' } });
    recover.mockResolvedValue({ status: 'recovered', reportedQuality: 'standard', returnedQualityLabel: 'Hi-Res FLAC',
        qualityFallbackReason: 'different-tier' });
    await act(async () => tools.getState().switchSource({ kind: 'official', id: 'netease' }, '网易云音乐'));
    expect(recover).toHaveBeenCalledWith(expect.objectContaining({ qualityOverride: 'lossless', sourceChoice: { kind: 'official', id: 'netease' } }));
    expect(tools.getState().songQuality).toBeNull();
    expect(tools.getState().notice).toContain('平台返回了其他音轨');
    expect(tools.getState().notice).not.toContain('Hi-Res');
});
