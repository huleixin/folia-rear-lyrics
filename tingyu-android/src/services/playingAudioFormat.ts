import { create } from 'zustand';
import { cleanFormat } from '../utils/actualAudioFormat';
import type { SongResult } from '../types';
import type { AudioTrackFormat, NativeAudioSpec } from '../types/nativeAudio';
import { getPlaybackSongKey, getPlaybackSourceRef } from '../utils/appPlaybackGuards';

// src/services/playingAudioFormat.ts
type SourceFormat = { songKey: string; url: string; format: AudioTrackFormat };
type NativeFormat = { owner: string; nativeUrl?: string; source: SourceFormat | null };
export const usePlayingAudioFormat = create<{ native: NativeFormat | null; cached: ReadonlyMap<string, SourceFormat> }>(() => ({ native: null, cached: new Map() }));

export function claimNativeFormat(owner: string): void {
    usePlayingAudioFormat.setState({ native: { owner, source: null } });
}

export function releaseNativeFormat(owner: string): void {
    if (usePlayingAudioFormat.getState().native?.owner === owner) usePlayingAudioFormat.setState({ native: null });
}

export function receiveNativeFormat(owner: string, songKey: string, url: string, nativeUrl: string | undefined, spec: NativeAudioSpec | null): void {
    const current = usePlayingAudioFormat.getState().native;
    if (current?.owner !== owner) return;
    const format = spec?.confirmed && spec.sourceId === owner && spec.songKey === songKey ? cleanFormat(spec) : null;
    const source = format ? { songKey, url, format } : null;
    if (current.nativeUrl === nativeUrl && JSON.stringify(current.source) === JSON.stringify(source)) return;
    usePlayingAudioFormat.setState({ native: { owner, nativeUrl, source } });
}

export function registerCachedAudioFormat(song: SongResult, url: string, format: AudioTrackFormat | null): void {
    const songKey = getPlaybackSongKey(song);
    usePlayingAudioFormat.setState(state => {
        if (!format && state.cached.get(url)?.songKey !== songKey) return state;
        const cached = new Map(state.cached);
        cached.delete(url);
        if (format) cached.set(url, { songKey, url, format });
        if (cached.size > 24) cached.delete(cached.keys().next().value!);
        return { cached };
    });
}

function sameCodec(a: AudioTrackFormat, b: AudioTrackFormat): boolean {
    const normalized = (mime: string) => mime.replace(/^audio\/x-/, 'audio/').replace(/^audio\/mp3$/, 'audio/mpeg');
    return normalized(a.mime) === normalized(b.mime);
}

export function selectPlayingAudioFormat(song: SongResult | null | undefined, url: string | null | undefined,
    state = usePlayingAudioFormat.getState()): AudioTrackFormat | null {
    if (!song || !url) return null;
    const key = getPlaybackSongKey(song);
    const matches = (entry: SourceFormat | null | undefined) => entry?.songKey === key && entry.url === url ? entry.format : null;
    const native = matches(state.native?.source);
    const fallback = matches(state.cached.get(url)) ?? (getPlaybackSourceRef(song).kind === 'local' ? song.fileAudioFormat : null) ?? null;
    if (!native || !fallback) return native ?? fallback;
    if (!sameCodec(native, fallback) || (native.sampleRate && fallback.sampleRate && native.sampleRate !== fallback.sampleRate)) return native;
    return { ...native, container: native.container || fallback.container, sampleRate: native.sampleRate ?? fallback.sampleRate,
        channels: native.channels ?? fallback.channels, bitrate: native.bitrate ?? fallback.bitrate,
        bitsPerSample: native.bitsPerSample ?? fallback.bitsPerSample };
}
