import type { VisualizerSharedProps } from './definition';
import type { Line, VisualizerMode } from '../../types';
import type { PreviewPlaceholderId } from './PreviewPlaceholder';

import type {RuntimeDescriptor} from './workshop/stageContext';
export interface EditorStageConfig {
    /** Host-authorized active installed stage; isolated editor is preview only. */
    workshopPreview?:RuntimeDescriptor;
    label: string;
    caption: string;
    text: PreviewPlaceholderId;
    paused: boolean;
    rear: boolean;
    live?: { lines: Line[]; title: string; coverUrl?: string; seconds: number; clockMs: number; playing: boolean };
    props: Omit<VisualizerSharedProps, 'currentTime'|'currentLineIndex'|'lines'|'audioPower'|'audioBands'> & { mode: VisualizerMode };
}

// The settings model is a snapshot. Avoid invalidating scene effects for untouched
// objects (e.g. changing only font scale must not recreate the background shader).
export function shareStageValues<T>(previous: T, next: T): T {
    if (previous === next || !previous || !next || typeof previous !== 'object' || typeof next !== 'object'
        || Array.isArray(previous) !== Array.isArray(next)) return next;
    const keys = Object.keys(next) as (keyof T)[];
    let same = keys.length === Object.keys(previous).length;
    for (const key of keys) {
        next[key] = shareStageValues(previous[key], next[key]);
        if (previous[key] !== next[key]) same = false;
    }
    return same ? previous : next;
}
