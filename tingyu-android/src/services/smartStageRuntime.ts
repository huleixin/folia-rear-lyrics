import { create } from 'zustand';
import type { SongResult, VisualizerMode } from '../types';
import { isBuiltinVisualizerMode } from '../types/visualizerModes';
import { getPlaybackSongKey } from '../utils/appPlaybackGuards';
import { chooseSmartStage, getStageFeatureWeights, type ExistingStageAudioProfile } from './smartStageSelection';
import type { StageProRules } from './stageProPack';

const MEMORY_KEY = 'tingyu_smart_stage_choices_v1';
const MAX_CHOICES = 96;
const RECENT_LIMIT = 3;
const MEMORY_WRITE_DELAY_MS = 300;

type Input = { song: SongResult | null; queue: readonly SongResult[] };
type Result = { active: boolean; songKey: string | null; mode: VisualizerMode | null };
export const INACTIVE_SMART_STAGE: Result = { active: false, songKey: null, mode: null };
export const useSmartStagePresentation = create<Result>(() => INACTIVE_SMART_STAGE);
type MemoryEntry = [key: string, mode: VisualizerMode, manual?: true];
type MemoryIO = Pick<Storage, 'getItem' | 'setItem'>;

export const smartSongKey = (song: SongResult | null) => song ? getPlaybackSongKey(song) : null;

export const selectFrontStageMode = (state: Result, song: SongResult | null, fallback: VisualizerMode): VisualizerMode =>
    state.active && state.mode && state.songKey === smartSongKey(song) ? state.mode : fallback;

function readMemory(storage: MemoryIO | undefined, revision: number): Map<string, MemoryEntry> {
    try {
        const raw = storage?.getItem(MEMORY_KEY) ?? '';
        if (!raw || raw.length > 64_000) return new Map();
        const saved = JSON.parse(raw) as { revision?: unknown; items?: unknown };
        if (saved.revision !== revision || !Array.isArray(saved.items)) return new Map();
        return new Map(saved.items.slice(-MAX_CHOICES).filter((entry): entry is MemoryEntry =>
            Array.isArray(entry) && entry.length >= 2 && entry.length <= 3 &&
            typeof entry[0] === 'string' && entry[0].length <= 384 && isBuiltinVisualizerMode(entry[1]) &&
            (entry[2] === undefined || entry[2] === true),
        ).map(entry => [entry[0], entry]));
    } catch { return new Map(); }
}

export class SmartStagePlayback {
    private currentKey: string | null = null;
    private currentSong: SongResult | null = null;
    private recent: VisualizerMode[] = [];
    private queue: readonly SongResult[] | null = null;
    private selected: VisualizerMode | null = null;
    private next: { key: string; mode: VisualizerMode } | null = null;
    private readonly memory: Map<string, MemoryEntry>;
    private memoryWrite: ReturnType<typeof setTimeout> | undefined;

    constructor(
        private readonly rules: StageProRules,
        private readonly profile: (song: SongResult) => ExistingStageAudioProfile | null,
        private readonly publish: (result: Result) => void,
        private readonly storage?: MemoryIO,
    ) {
        this.memory = readMemory(storage, rules.revision);
    }

    private put(key: string, mode: VisualizerMode, manual?: true): void {
        // Mod modes can be chosen manually for the current play, but must not persist in the rule pool.
        if (key.length > 384 || !isBuiltinVisualizerMode(mode)) return;
        const old = this.memory.get(key);
        if (old?.[1] === mode && old?.[2] === manual) return;
        this.memory.delete(key);
        this.memory.set(key, manual ? [key, mode, manual] : [key, mode]);
        while (this.memory.size > MAX_CHOICES) this.memory.delete(this.memory.keys().next().value!);
        if (this.storage && this.memoryWrite === undefined) {
            // Keep localStorage off the track-change render turn; coalesce rapid skips.
            this.memoryWrite = setTimeout(() => this.flushMemory(), MEMORY_WRITE_DELAY_MS);
        }
    }

    flushMemory(): void {
        if (this.memoryWrite === undefined) return;
        clearTimeout(this.memoryWrite);
        this.memoryWrite = undefined;
        try {
            this.storage?.setItem(MEMORY_KEY, JSON.stringify({ revision: this.rules.revision, items: [...this.memory.values()] }));
        } catch { /* Memory is bounded and still usable in private/unavailable storage. */ }
    }

    private emit(): void {
        this.publish({ active: true, songKey: this.currentKey, mode: this.selected });
    }

    private rememberShown(mode: VisualizerMode): void {
        this.recent = [mode, ...this.recent.filter(value => value !== mode)].slice(0, RECENT_LIMIT);
    }

    private prepareNext(fallback: VisualizerMode): void {
        this.next = null;
        if (!this.currentSong || !this.queue?.length) return;
        const currentKey = getPlaybackSongKey(this.currentSong);
        // Speculative only, never changes transport order. Cap traversal for very large queues.
        const queueEnd = Math.min(this.queue.length - 1, 512);
        for (let index = 0; index < queueEnd; index++) {
            if (getPlaybackSongKey(this.queue[index]) !== currentKey) continue;
            const song = this.queue[index + 1];
            const key = smartSongKey(song);
            if (!key || key === this.currentKey || this.memory.has(key)) return;
            const choice = this.choose(song, fallback);
            if (choice.evidence === 'features') this.next = { key, mode: choice.mode };
            return;
        }
    }

    private choose(song: SongResult, fallback: VisualizerMode) {
        let existing: ExistingStageAudioProfile | null = null;
        try { existing = this.profile(song); } catch { /* No analyser is started on failure. */ }
        return chooseSmartStage({ key: smartSongKey(song)!, rules: this.rules, weights: getStageFeatureWeights(song, existing),
            fallback, previous: this.recent });
    }

    update({ song, queue }: Input, fallback: VisualizerMode, initial?: 'preserve' | 'restore'): void {
        const key = smartSongKey(song);
        const boundary = key !== this.currentKey;
        if (!boundary && this.queue === queue) return;
        this.queue = queue;
        if (boundary) {
            const prepared = this.next;
            this.currentKey = key;
            this.currentSong = song;
            this.selected = null;
            if (song && key) {
                if (initial) {
                    // A persisted enabled session can restore only its last known choice. An
                    // explicit enable/update is not a track boundary, so leave the scene alone.
                    this.selected = (initial === 'restore' ? this.memory.get(key)?.[1] : undefined) ?? fallback;
                } else {
                    const stored = this.memory.get(key);
                    const matched = prepared?.key === key ? { mode: prepared.mode, evidence: 'features' } : null;
                    const choice = stored ? null : matched ?? this.choose(song, fallback);
                    this.selected = stored?.[1] ?? choice?.mode ?? fallback;
                    if (choice?.evidence === 'features') this.put(key, choice.mode);
                }
                this.rememberShown(this.selected);
            }
            this.emit();
        } else if (initial) {
            this.emit();
        }
        this.prepareNext(fallback);
    }

    manual(mode: VisualizerMode): void {
        if (!this.currentKey) return;
        this.selected = mode;
        this.put(this.currentKey, mode, true);
        this.rememberShown(mode);
        this.emit();
        this.prepareNext(mode);
    }
}

// Store action calls this only for explicit selections. There is no playback listener before activation.
let manualSelection: ((value: VisualizerMode | null) => void) | undefined;
export const registerSmartStageManualOverride = (handler: (value: VisualizerMode | null) => void) => {
    manualSelection = handler;
    return () => { if (manualSelection === handler) manualSelection = undefined; };
};
export const noteManualSmartStageSelection = (mode: VisualizerMode | null) => manualSelection?.(mode);
