import { createContext } from 'react';
import type { VisualizerMode } from '../../types';
import type { VisualizerBackgroundRenderProps } from './backgrounds/definition';

// These styles all use the same shell-owned background behind their own pixels.
export const canShareStageBackdrop = (style: VisualizerMode) =>
    style === 'classic' || style === 'hanabi' || style === 'lumiere';

export const sameStageBackdrop = (first: VisualizerBackgroundRenderProps | undefined, second: VisualizerBackgroundRenderProps) =>
    !!first && first.theme === second.theme && first.coverUrl === second.coverUrl
    && first.audioPower === second.audioPower && first.audioBands === second.audioBands
    && first.config?.latent?.tuning === second.config?.latent?.tuning
    && first.staticMode === second.staticMode && first.paused === second.paused;

export const StageSharedBackdrop = createContext<{
    active?: VisualizerBackgroundRenderProps;
    markReused?: (reused: boolean) => void;
    setActive?: (background: VisualizerBackgroundRenderProps | undefined) => void;
} | null>(null);
