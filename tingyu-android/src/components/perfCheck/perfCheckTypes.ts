import type { LyricAntialias, LyricRenderScale, VisualizerFrameRate } from '../../types';

// src/components/perfCheck/perfCheckTypes.ts
// Shared contracts for device performance checking on Android/Desktop.

/** The three display settings a check tries and the user can apply from it. */
export interface PerfCheckSettings {
    frameRate: VisualizerFrameRate;
    scale: LyricRenderScale;
    antialias: LyricAntialias;
}

/** Optional native/main-process metrics snapshot. */
export interface PerfCheckProcessMemory {
    totalMb: number;
    byType: Partial<Record<string, number>>;
    processes: number;
    /** The refresh rate of the display in Hz; 0 when unavailable. */
    refreshHz: number;
}

/** Frame statistics over one measured stretch. */
export interface PerfCheckFrames {
    /** Frames drawn per second. */
    fps: number;
    /** The 1% low: the frame rate of the slowest 1% of frames. */
    lowFps: number;
    /** Frames that took longer than one and a half of the target interval, as a share of all. */
    droppedShare: number;
    /** The frame rate this step aims at: the cap, or the display's refresh. */
    targetFps: number;
}

/** Composite compute load measured beside the picture in one step. */
export interface PerfCheckInference {
    /** Median CPU probe burst duration in ms; null when skipped. */
    segmentMs: number | null;
    /** Relative compute headroom factor (>= 1 keeps up). */
    realtime: number | null;
    /** Throughput metric (or auxiliary probe ms); null when skipped. */
    beatsMs: number | null;
}

/** One step of the check: a set of settings, the stage alone and the stage under CPU load. */
export interface PerfCheckStepResult {
    settings: PerfCheckSettings;
    changes: (keyof PerfCheckSettings)[];
    picture: PerfCheckFrames;
    withAnalysis: PerfCheckFrames;
    inference: PerfCheckInference;
    smooth: boolean;
}

/** Memory & runtime capability summary. */
export interface PerfCheckMemory {
    appMb: number | null;
    gpuProcessMb: number | null;
    heapMb: number | null;
    modelsMb: number;
}

export interface PerfCheckReport {
    steps: PerfCheckStepResult[];
    memory: PerfCheckMemory;
    /** Effective target refresh rate in Hz (from native Display when available, else RAF). */
    refreshHz: number;
    /** System Display.getRefreshRate() in Hz if native reported one, else null. */
    displayRefreshHz: number | null;
    /** Uncapped RAF scheduling frequency in Hz (kept distinct from GPU stage FPS and display refresh). */
    rafHz: number;
    /** Detected WebGL2 GPU renderer label when available. */
    gpuRenderer: string | null;
    /** CPU probe index from frameTimingDiagnostics. */
    cpuIndex: 'fast' | 'moderate' | 'slow' | 'unknown';
    cpuOpsPerSecond: number;
    /** Index of recommended step: first smooth, else closest to target. */
    recommended: number;
    /** Whether hardware WebGL2 GPU rendering is available. */
    gpuAnalysis: boolean;
}
