import type { ObservableRearProTrack, RearStageProSelection } from '../types/rearStagePro';
import type { ObsBrowserSourceConfig } from '../types/obsBrowserSource';

export function isCurrentRearStageDecision(config: ObsBrowserSourceConfig | null, track: ObservableRearProTrack | null,
    selection: RearStageProSelection | null): selection is RearStageProSelection {
    return !!config && !!selection && config.activePlaybackContext !== 'stage' && track?.engine === 'media3'
        && !!track.songKey && !!track.epoch && !!track.outputSessionId && selection.trackId === track.songKey
        && selection.epoch === track.epoch && selection.outputSessionId === track.outputSessionId;
}

/** Apply only a trusted, current media3 rear decision, regardless of the frozen main view's song. */
export function bindRearStagePro(config: ObsBrowserSourceConfig, track: ObservableRearProTrack | null, selection: RearStageProSelection | null): ObsBrowserSourceConfig {
    const valid = isCurrentRearStageDecision(config, track, selection);
    // The retained settings model must never cache or fingerprint live PCM pulses.
    if (valid) {
        const { music: _pulse, sceneProposal: _retiredProposal, showSwitch: _retiredToggle, ...decision } =
            selection as RearStageProSelection & { sceneProposal?: unknown; showSwitch?: unknown };
        return { ...config, visualizerMode: decision.stage, rearStageProSelection: { ...decision, baseStage: config.visualizerMode } };
    }
    if (!config.rearStageProSelection) return config;
    const { rearStageProSelection: inactive, ...baseline } = config;
    return baseline;
}
