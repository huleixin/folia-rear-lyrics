import { useCallback, useEffect, useMemo, useState } from 'react';
import { PlayerState, type SongResult } from '../../../../types';
import { selectDisplayPlayerState, selectDisplaySong, usePlaybackStore } from '../../../../stores/usePlaybackStore';
import { getTrackLocatorSongKey } from '../../../../utils/appPlaybackGuards';

// src/library/suites/mobile/native/useNativeTrackLocator.ts
export const NATIVE_TRACK_WINDOW = 100;
const savedWindows = new Map<string, number>();
let nextLocateRevision = Date.now();

export function useNativeTrackLocator({ tracks, matchIndexes, scope, dataKey, clearFilter }: {
    tracks: readonly SongResult[];
    matchIndexes?: readonly number[];
    scope: string;
    dataKey: string;
    clearFilter: () => void;
}) {
    const windowKey = JSON.stringify([scope, dataKey]);
    const [loadedWindow, setWindow] = useState({ key: '', offset: 0 });
    const total = matchIndexes?.length ?? tracks.length;
    const savedOffset = loadedWindow.key === windowKey ? loadedWindow.offset : savedWindows.get(windowKey) ?? 0;
    const requestRange = useCallback((index: number) => {
        const offset = Math.floor(Math.max(0, index) / NATIVE_TRACK_WINDOW) * NATIVE_TRACK_WINDOW;
        savedWindows.delete(windowKey);
        savedWindows.set(windowKey, offset);
        if (savedWindows.size > 64) savedWindows.delete(savedWindows.keys().next().value!);
        setWindow(previous => previous.key === windowKey && previous.offset === offset ? previous : { key: windowKey, offset });
    }, [windowKey]);

    const active = usePlaybackStore(selectDisplaySong);
    const activeKey = active ? getTrackLocatorSongKey(active) : '';
    const playing = usePlaybackStore(selectDisplayPlayerState) === PlayerState.PLAYING;
    const sourceIndex = useMemo(() => activeKey ? tracks.findIndex(song => getTrackLocatorSongKey(song) === activeKey) : -1, [tracks, activeKey]);
    const activeIndex = sourceIndex >= 0 && matchIndexes ? matchIndexes.indexOf(sourceIndex) : sourceIndex;
    const [pending, setPending] = useState<{ scope: string; activeKey: string; revision: number } | null>(null);
    const [request, setRequest] = useState<{ windowKey: string; activeKey: string; index: number; revision: number } | null>(null);
    const locateIndex = useCallback((index: number, revision: number) => {
        requestRange(index);
        setRequest({ windowKey, activeKey, index, revision });
    }, [requestRange, windowKey, activeKey]);
    const pendingRevision = pending?.scope === scope && pending.activeKey === activeKey && activeIndex >= 0 ? pending.revision : 0;

    function locate() {
        if (sourceIndex < 0) return;
        const revision = ++nextLocateRevision;
        if (activeIndex >= 0) locateIndex(activeIndex, revision);
        else {
            setPending({ scope, activeKey, revision });
            clearFilter();
        }
    }

    // Clearing a filter can replace the list window. Issue the scroll when its new index exists.
    useEffect(() => {
        if (!pending) return;
        if (pending.scope !== scope || pending.activeKey !== activeKey || sourceIndex < 0) setPending(null);
        else if (pendingRevision) {
            setPending(null);
            locateIndex(activeIndex, pendingRevision);
        }
    }, [pending, scope, activeKey, sourceIndex, activeIndex, pendingRevision, locateIndex]);

    const locateRevision = pendingRevision || (request?.windowKey === windowKey && request.activeKey === activeKey && request.index === activeIndex
        ? request.revision : 0);
    const offset = pendingRevision ? Math.floor(activeIndex / NATIVE_TRACK_WINDOW) * NATIVE_TRACK_WINDOW
        : Math.min(savedOffset, Math.floor(Math.max(0, total - 1) / NATIVE_TRACK_WINDOW) * NATIVE_TRACK_WINDOW);
    return { total, offset, canLocate: sourceIndex >= 0, locate, requestRange, activeKey, activeIndex, playing, locateRevision };
}


// Keep stable Compose keys independent of the bridge window, within the page packet budget.
export function boundedNativeTrackKeys(tracks: readonly SongResult[], indexes: readonly number[] | null | undefined,
    keyAt: (song: SongResult, index: number) => string) {
    const keys: string[] = [];
    let length = 0;
    for (let i = 0; i < (indexes?.length ?? tracks.length); i++) {
        const index = indexes?.[i] ?? i;
        const key = keyAt(tracks[index], index);
        length += key.length + 5;
        if (length > 350_000) return undefined;
        keys.push(key);
    }
    return keys;
}
