import type { SongResult } from '../../types';
import type { AudioTrackFormat } from '../../types/nativeAudio';
import { resolvePlayingQualityLevel } from '../../utils/actualAudioFormat';
import type { ManualSourcePin } from '../manualSourceOverride';
import type { DolbyCapabilityReport } from '../nativeDolbyCapabilities';
import { getPlatformQualityOptions, type PlatformQualityOption } from '../onlineMusic/qualityCapabilities';
import { sourceMatchesRequestedQuality, type selectPlaybackResolution } from '../playingAudioFormat';
import { qualityRecording, readQualityEvidence } from './qualityAvailability';

export function playbackQualityOptions(
    song: SongResult | null | undefined,
    source: ReturnType<typeof selectPlaybackResolution>,
    format: AudioTrackFormat | null | undefined,
    pin: ManualSourcePin | null | undefined,
    dolbyReport: DolbyCapabilityReport | null,
) {
    const scope = qualityRecording(song, source, pin);
    if (!scope || (scope.scriptId && !Object.keys(scope.lx.lxCapabilities ?? {}).length)) return [];

    const level = source && resolvePlayingQualityLevel(format)?.level;
    const reported = scope.scriptId ? undefined : source?.reportedQuality;
    const playingQuality = reported && format && sourceMatchesRequestedQuality(reported, reported, format) ? reported
        : level === 'hires' ? 'hires' : level === 'flac' ? 'lossless' : undefined;
    return getPlatformQualityOptions(scope.recording, {
        providerIdOverride: scope.providerId,
        providerMediaId: scope.mediaId,
        dolbyReport,
        playingQuality,
        ...scope.lx,
        ...(scope.scriptId ? { lxPreferredSource: null, lxAutoSwitch: false } : {}),
    }).flatMap((option): PlatformQualityOption[] => {
        if (option.integrationBlock || option.availability === 'api-unsupported' || option.availability === 'device-unsupported'
            || option.id === 'qq_atmos3' || option.id === 'qq_nac') return [];
        const { outcome, catalog } = readQualityEvidence(scope, option.id);
        if (option.id === playingQuality || outcome === 'ready') {
            return [{ ...option, availability: 'available', availabilityText: '', selectable: true }];
        }
        if (outcome === 'entitlement') {
            return [{ ...option, availability: 'entitlement-required', availabilityText: '当前账号无该音质权限', selectable: true }];
        }
        if (outcome === 'unsupported' || catalog === 'absent' || (!catalog && option.availability === 'song-unsupported')) {
            return [{ ...option, availability: 'song-unsupported', availabilityText: '本曲暂无', selectable: false }];
        }
        // Catalog presence is descriptive. Rights and decoding are established during the exact request.
        const availabilityText = catalog === 'membership' ? '此档需会员' : catalog === 'listed' ? '本曲提供' : '';
        return [{ ...option, availability: 'unverified', availabilityText, selectable: true }];
    });
}
