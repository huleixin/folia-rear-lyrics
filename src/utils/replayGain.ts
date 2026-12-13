import type { LocalSong, ReplayGainInfo, ReplayGainMode, SongResult } from '../types';
import { resolveNavidromePlaybackCarrier } from './appPlaybackGuards';

// src/utils/replayGain.ts

export interface ReplayGainCalculation {
    gainDb: number;
    effectiveGainDb: number;
    peak?: number;
    linearGain: number;
}

export const toFiniteNumber = (value: unknown): number | undefined => {
    if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
    if (typeof value !== 'string' || value.trim() === '') return undefined;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
};

export const decibelsToLinearPeak = (decibels: unknown): number | undefined => {
    const value = toFiniteNumber(decibels);
    return value === undefined ? undefined : Math.pow(10, value / 20);
};

export const formatReplayGainDecibels = (decibels: number): string => {
    const fixed = (Math.abs(decibels) < 0.005 ? 0 : decibels).toFixed(2);
    return `${decibels > 0.005 ? '+' : ''}${fixed} dB`;
};

export const resolveSongReplayGainInfo = (
    song: SongResult | null | undefined,
    localSong?: Pick<LocalSong, 'replayGain' | 'replayGainTrackGain' | 'replayGainAlbumGain' | 'replayGainTrackPeak' | 'replayGainAlbumPeak'>,
): ReplayGainInfo | undefined => {
    if (!song && !localSong) return undefined;
    const navidromeGain = resolveNavidromePlaybackCarrier(song)?.navidromeData.replayGain;
    if (navidromeGain) return navidromeGain;
    if (song && typeof song.replayGain === 'object' && song.replayGain) {
        return song.replayGain;
    }
    const flat = (localSong ?? song) as {
        replayGain?: number;
        replayGainTrackGain?: number;
        replayGainAlbumGain?: number;
        replayGainTrackPeak?: number;
        replayGainAlbumPeak?: number;
    } | undefined;
    const trackGain = toFiniteNumber(flat?.replayGainTrackGain) ?? toFiniteNumber(flat?.replayGain);
    const albumGain = toFiniteNumber(flat?.replayGainAlbumGain);
    const trackPeak = toFiniteNumber(flat?.replayGainTrackPeak);
    const albumPeak = toFiniteNumber(flat?.replayGainAlbumPeak);
    if (trackGain === undefined && albumGain === undefined && trackPeak === undefined && albumPeak === undefined) {
        return undefined;
    }
    return { trackGain, albumGain, trackPeak, albumPeak };
};

// Selects the requested mode, applies album-to-track fallback, and prevents positive gain from clipping.
export const calculateReplayGain = (
    replayGain: ReplayGainInfo | null | undefined,
    mode: ReplayGainMode,
): ReplayGainCalculation => {
    if (!replayGain || mode === 'off') {
        return { gainDb: 0, effectiveGainDb: 0, linearGain: 1 };
    }

    const gainDb = mode === 'album'
        ? toFiniteNumber(replayGain.albumGain) ?? toFiniteNumber(replayGain.trackGain) ?? 0
        : toFiniteNumber(replayGain.trackGain) ?? 0;
    const peak = mode === 'album'
        ? toFiniteNumber(replayGain.albumPeak) ?? toFiniteNumber(replayGain.trackPeak)
        : toFiniteNumber(replayGain.trackPeak);

    let effectiveGainDb = gainDb;
    if (gainDb > 0 && peak !== undefined && peak > 0) {
        const clipSafeGainDb = -20 * Math.log10(peak);
        effectiveGainDb = Math.min(gainDb, clipSafeGainDb);
    }

    return {
        gainDb,
        effectiveGainDb,
        peak,
        linearGain: Math.pow(10, effectiveGainDb / 20),
    };
};
