import type { VisualizerMode } from '../types';

export interface ObservableRearProTrack {
    engine?: string;
    songKey?: string;
    epoch?: string;
    outputSessionId?: string;
}

export interface StageProMusicSample {
    sequence: number;
    positionMs?: number;
    ageMs?: number;
    rms: number;
    low: number;
    mid: number;
    high: number;
    transient: number;
    shortEnergy: number;
    longEnergy: number;
}

/** Identifies the chosen initial presentation, not a within-song proposal. */
export interface RearStageInitialReceipt { id: number; style: VisualizerMode }

export interface RearStageProSelection {
    trackId: string;
    epoch: string;
    outputSessionId: string;
    stage: VisualizerMode;
    workshopStageId?: string;
    baseStage?: VisualizerMode;
    reason?: string;
    params?: Record<string, number>;
    mode?: string;
    revision?: number;
    generation?: number;
    sceneId?: number;
    music?: StageProMusicSample;
    musicSupported?: boolean;
    rhythm?: boolean;
    spectrumStrength?: 'soft' | 'balanced' | 'strong';
}
