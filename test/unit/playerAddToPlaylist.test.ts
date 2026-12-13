// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SongResult } from '@/types';
import AddToPlaylistHost from '@/components/app/AddToPlaylistHost';
import { openAddToPlaylistForTrackKey, openCapturedAddToPlaylist, useAddToPlaylistStore } from '@/stores/useAddToPlaylistStore';
import { usePlaybackStore } from '@/stores/usePlaybackStore';
import { captureSongAction } from '@/services/library/songActions';
import { getPlaybackSongKey, getPlaybackSourceRef } from '@/utils/appPlaybackGuards';

// Exercise the real selection store and host with a controllable playlist backend.
const mocks = vi.hoisted(() => ({ save: vi.fn(), notify: vi.fn() }));
vi.mock('react-i18next', async importOriginal => ({ ...await importOriginal<typeof import('react-i18next')>(), useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@/components/shared/OperationPanel', () => ({ default: ({ panel, onAction }: any) => panel && React.createElement('section', {},
    React.createElement('h2', {}, panel.subtitle),
    React.createElement('p', { role: 'alert' }, panel.error),
    React.createElement('button', { disabled: panel.busy, onClick: () => onAction('pick:daily') }, 'daily'),
) }));
vi.mock('@/services/ownedPlaylistService', () => ({
    useOwnedPlaylistSettings: (select: any) => select({ enabled: true }),
    watchOwnedPlaylists: () => ({ subscribe(listener: { next: (rows: unknown[]) => void }) {
        listener.next([{ id: 'daily', name: 'Daily', trackCount: 0 }]);
        return { unsubscribe() {} };
    } }),
    prepareOwnedPlaylistTracks: async (songs: SongResult[]) => songs.map(song => ({ song })),
    addOwnedPlaylistTracks: mocks.save,
    playlistResultText: () => 'save failed',
}));
vi.mock('@/stores/useStatusMessageStore', () => ({ setStatusMessage: mocks.notify }));
vi.mock('@/services/onlineMusic/omni', () => ({ omni: { canAddSongToPlaylist: () => false, getProviderLabel: () => 'Platform' } }));
vi.mock('@/services/library/songActions', () => ({ captureSongAction: (song: SongResult) => ({ song, scope: 'account at selection', assertAccount() {} }) }));

const songA: SongResult = { id: 10, name: 'song A', durationMs: 210000, artists: [], album: { id: 0, name: '' }, sourceRef: { kind: 'online', providerId: 'qq', mediaId: 'real-qq-id' } };
const songB: SongResult = { ...songA, name: 'song B', sourceRef: { kind: 'online', providerId: 'netease', mediaId: 'real-netease-id' } };
let box: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    box = document.createElement('div'); document.body.append(box); root = createRoot(box);
    mocks.save.mockReset(); mocks.notify.mockReset();
    useAddToPlaylistStore.getState().close();
    usePlaybackStore.setState({ currentSong: songA, transitionDisplay: null });
});
afterEach(() => { act(() => root.unmount()); box.remove(); });

it('ignores delayed and repeated native taps and never retargets the existing picker', () => {
    expect(openAddToPlaylistForTrackKey(getPlaybackSongKey(songA))).toBe(true);
    usePlaybackStore.setState({ currentSong: songB });
    expect(openAddToPlaylistForTrackKey(getPlaybackSongKey(songA))).toBe(false);
    expect(openAddToPlaylistForTrackKey(getPlaybackSongKey(songB))).toBe(false);
    expect(getPlaybackSourceRef(useAddToPlaylistStore.getState().actionTarget!.song)).toEqual(songA.sourceRef);
    useAddToPlaylistStore.getState().close();
    expect(openAddToPlaylistForTrackKey(getPlaybackSongKey(songA))).toBe(false);
});

it('keeps the selected platform ID through a stage exit and a failed save, then closes after retry', async () => {
    const captured = captureSongAction(songA);
    usePlaybackStore.setState({ currentSong: songB });
    openCapturedAddToPlaylist(captured);
    expect(useAddToPlaylistStore.getState().actionTarget).toBe(captured);
    mocks.save.mockRejectedValueOnce(new Error('playlist removed')).mockResolvedValueOnce({ added: 1, failed: 0 });
    await act(async () => root.render(React.createElement(AddToPlaylistHost, { localPlaylists: [], onlinePlaylists: [], isDaylight: true,
        onAddCurrentSongToOnlinePlaylist: async () => {}, onAddCurrentSongToNavidromePlaylist: async () => {}, onCreateCurrentNavidromePlaylist: async () => {},
    })));
    expect(box.querySelector('h2')?.textContent).toBe('song A');
    await act(async () => box.querySelector('button')!.click());
    expect(box.querySelector('[role=alert]')?.textContent).toBe('playlist removed');
    expect(useAddToPlaylistStore.getState().isOpen).toBe(true);
    await act(async () => box.querySelector('button')!.click());
    expect(mocks.save.mock.calls.map(([id, [{ song }]]) => [id, getPlaybackSourceRef(song)])).toEqual([
        ['daily', songA.sourceRef], ['daily', songA.sourceRef],
    ]);
    expect(useAddToPlaylistStore.getState().isOpen).toBe(false);
    expect(mocks.notify).toHaveBeenCalledTimes(1);
});
