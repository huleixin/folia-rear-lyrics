import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { NextTrackOptions } from '../../../../types/appPlayback';
import type { PlaybackFailure, PlaybackFailureSkipOptions } from '../../../../types/playbackFailure';
import { installExternalPlayback, subscribeExternalPlayback } from '../../../../services/onlineMusic/externalPlayback';
import { classifyPlaybackError } from '../../../../services/playbackRecovery/onlinePlaybackFailure';
import { buildPlaybackFailureStatus, resolvePlaybackFailurePolicy } from '../../../../services/playbackRecovery/playbackFailurePolicy';
import { setStatusMessage } from '../../../../stores/useStatusMessageStore';
import { usePlaybackStore } from '../../../../stores/usePlaybackStore';
import { getPlaybackSongKey } from '../../../../utils/appPlaybackGuards';

// src/components/app/playback/bridges/useExternalPlaybackBridge.ts
// The React side of the external playback route: mounts its guard and shim, moves the queue on
// when the provider's player reports the end of a track, and tells the listener what it could not
// do. Transport controls live with the other routes' (usePlaybackTransportController).

type UseExternalPlaybackBridgeParams = {
    handleNextTrack: (options?: NextTrackOptions) => Promise<void> | void;
    skipAfterPlaybackFailure: (failure?: PlaybackFailure, options?: PlaybackFailureSkipOptions) => void;
};

const externalRefusalReasons: Record<string, PlaybackFailure['reason']> = {
    'content-restricted': 'entitlement-required',
    'auth-required': 'session-expired',
    'subscription-required': 'membership-required',
    'stream-unavailable': 'service-unavailable',
    'no-audio': 'timeout',
};

export function useExternalPlaybackBridge({ handleNextTrack, skipAfterPlaybackFailure }: UseExternalPlaybackBridgeParams) {
    const { t } = useTranslation();
    const latestRef = useRef({ handleNextTrack, skipAfterPlaybackFailure, t });
    useEffect(() => {
        latestRef.current = { handleNextTrack, skipAfterPlaybackFailure, t };
    });

    useEffect(() => {
        installExternalPlayback();
        return subscribeExternalPlayback(event => {
            if (event.type === 'ended') {
                void latestRef.current.handleNextTrack({ allowStopOnMissing: true, shouldNavigateToPlayer: false });
                return;
            }
            if (event.type === 'foreign-track') {
                setStatusMessage({ type: 'info', text: latestRef.current.t('status.externalPlayerMovedOn') });
                return;
            }
            if (event.type === 'stalled') {
                setStatusMessage(event.paused
                    ? { type: 'error', text: latestRef.current.t('status.externalPlaybackStalled'), durationMs: 6000 }
                    : { type: 'info', text: latestRef.current.t('status.externalPlaybackStalledRetrying') });
                return;
            }
            if (event.type === 'unplayable') {
                const song = event.song ?? usePlaybackStore.getState().currentSong;
                const providerId = song?.sourceRef?.kind === 'online' ? song.sourceRef.providerId : undefined;
                const failure: PlaybackFailure = {
                    stage: 'static',
                    providerId,
                    reason: externalRefusalReasons[event.reason] ?? 'unknown',
                    message: event.reason,
                    displayMessage: event.reason === 'no-audio' ? latestRef.current.t('appleMusic.startTimeout')
                        : event.reason === 'start-rejected' ? latestRef.current.t('appleMusic.startRejected') : undefined,
                };
                latestRef.current.skipAfterPlaybackFailure(
                    failure,
                    { failedSongKey: song ? getPlaybackSongKey(song) : undefined },
                );
                return;
            }
            if (event.type === 'failure') {
                const song = usePlaybackStore.getState().currentSong;
                const providerId = song?.sourceRef?.kind === 'online' ? song.sourceRef.providerId : undefined;
                const classified = classifyPlaybackError(event.error, { stage: 'media-element', providerId });
                const policy = resolvePlaybackFailurePolicy(classified, 'mid-playback');
                setStatusMessage(buildPlaybackFailureStatus(policy, latestRef.current.t, {
                    dismiss: () => setStatusMessage(null),
                }));
            }
        });
    }, []);
}
