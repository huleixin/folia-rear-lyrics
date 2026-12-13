import type { SongResult } from '../../types';
import { getPlaybackSongKey } from '../../utils/appPlaybackGuards';
import { groupMusicSources } from '../musicIdentity';

// The published snapshot is the source for both the preview and the full playback queue.
export const HOME_RECOMMENDATION_PREVIEW_SIZE = 6;
const LIST_SIZE = 30;
const MAX_EXPOSURES = 180;
const EXPOSURE_TTL_MS = 72 * 60 * 60 * 1000;
const REFILL_COOLDOWN_MS = 25_000;
const REFILL_TIMEOUT_MS = 9_000;
const TAP_COOLDOWN_MS = 350;
let version = 0;

export type HomeRecommendation = { version: number; songs: SongResult[] };
export type SelectHomeRecommendations = (songs: SongResult[], limit: number, seed: string, repeats?: boolean) => SongResult[];
type LoadCandidates = (round: number, signal: AbortSignal) => Promise<SongResult[]>;

export class HomeRecommendationPool {
    private current: HomeRecommendation = { version: 0, songs: [] };
    private exposures = new Map<string, { song: SongResult; until: number }>();
    private supply: SongResult[] = [];
    private select: SelectHomeRecommendations = (songs, limit) => songs.slice(0, limit);
    private eligible: (song: SongResult) => boolean = () => true;
    private extra = new Map<string, SongResult>();
    private listeners = new Set<() => void>();
    private inFlight?: Promise<void>;
    private nextRequestAt = 0;
    private nextTapAt = 0;
    private requestIndex = 0;
    private selectionIndex = 0;
    private waiting = false;
    private controller?: AbortController;
    private scope = 0;
    private initialized = false;

    constructor(private now: () => number = Date.now) {}

    subscribe = (listener: () => void) => {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
    };

    snapshot = () => this.current;

    update(supply: SongResult[], select: SelectHomeRecommendations, eligible: (song: SongResult) => boolean, settled: boolean) {
        this.supply = supply;
        this.select = select;
        this.eligible = eligible;
        const retained = this.current.songs.filter(eligible);
        if (retained.length !== this.current.songs.length) this.publish(retained);
        if (this.initialized || (!settled && supply.length < HOME_RECOMMENDATION_PREVIEW_SIZE)) return;
        const initial = this.generate(true);
        if (initial.length && (settled || initial.length >= HOME_RECOMMENDATION_PREVIEW_SIZE)) this.publish(initial);
    }

    private generate(initial = false) {
        const now = this.now();
        for (const [key, exposure] of this.exposures) {
            if (exposure.until <= now) this.exposures.delete(key);
        }
        const current = new Set(this.current.songs.map(getPlaybackSongKey));
        const preview = new Set(this.current.songs.slice(0, HOME_RECOMMENDATION_PREVIEW_SIZE).map(getPlaybackSongKey));
        const exposureSongs = Array.from(this.exposures.values(), entry => entry.song);
        const candidates = [...this.supply, ...this.extra.values()].filter(this.eligible);
        const candidateKeys = new Set(candidates.map(getPlaybackSongKey));
        const fresh: SongResult[] = [], repeated: SongResult[] = [];
        const groups = groupMusicSources([...exposureSongs, ...this.current.songs, ...candidates]);
        for (const { sources } of groups) {
            const available = sources.find(song => candidateKeys.has(getPlaybackSongKey(song)));
            if (!available) continue;
            const keys = sources.map(getPlaybackSongKey);
            if (keys.some(key => preview.has(key))) continue;
            if (keys.some(key => current.has(key) || this.exposures.has(key))) repeated.push(available);
            else fresh.push(available);
        }
        const minimum = HOME_RECOMMENDATION_PREVIEW_SIZE;
        if (!initial && fresh.length < minimum) return [];
        const seed = String(now) + ':' + ++this.selectionIndex;
        const selected = this.select(fresh, LIST_SIZE, seed);
        if (!initial && selected.length < minimum) return [];
        const repeatLimit = Math.min(LIST_SIZE - selected.length, Math.floor(selected.length / 4));
        return repeatLimit > 0 && !initial ? [...selected, ...this.select(repeated, repeatLimit, seed, true)] : selected;
    }

    private publish(songs: SongResult[]) {
        this.initialized = true;
        const until = this.now() + EXPOSURE_TTL_MS;
        for (const song of songs) {
            const key = getPlaybackSongKey(song);
            this.exposures.delete(key);
            this.exposures.set(key, { song, until });
        }
        while (this.exposures.size > MAX_EXPOSURES) this.exposures.delete(this.exposures.keys().next().value!);
        this.current = { version: ++version, songs };
        this.listeners.forEach(listener => listener());
    }

    async next(load: LoadCandidates): Promise<boolean | undefined> {
        if (this.waiting || this.now() < this.nextTapAt) return;
        this.waiting = true;
        const scope = this.scope;
        try {
            let songs = this.generate();
            if (!songs.length) {
                await this.refill(load);
                if (this.scope !== scope) return;
                songs = this.generate();
            }
            if (!songs.length) return false;
            this.nextTapAt = this.now() + TAP_COOLDOWN_MS;
            this.publish(songs);
            // A smaller result is usable immediately; replenish once in the background for the next tap.
            if (songs.length < LIST_SIZE / 2) void this.refill(load);
            return true;
        } finally {
            this.waiting = false;
        }
    }

    private refill(load: LoadCandidates): Promise<void> | undefined {
        if (this.inFlight) return this.inFlight;
        if (this.now() < this.nextRequestAt) return;
        this.nextRequestAt = this.now() + REFILL_COOLDOWN_MS;
        const controller = new AbortController();
        this.controller = controller;
        const timer = setTimeout(() => controller.abort(), REFILL_TIMEOUT_MS);
        const round = this.requestIndex++;
        const cancelled = new Promise<SongResult[]>(resolve => {
            controller.signal.addEventListener('abort', () => resolve([]), { once: true });
        });
        this.inFlight = Promise.race([Promise.resolve().then(() => load(round, controller.signal)), cancelled])
            .then(songs => {
                if (controller.signal.aborted) return;
                for (const song of songs) {
                    const key = getPlaybackSongKey(song);
                    this.extra.delete(key);
                    this.extra.set(key, song);
                }
                while (this.extra.size > LIST_SIZE * 3) this.extra.delete(this.extra.keys().next().value!);
            })
            .catch(() => {})
            .finally(() => {
                clearTimeout(timer);
                this.controller = undefined;
                this.inFlight = undefined;
            });
        return this.inFlight;
    }

    cancel() {
        this.scope += 1;
        this.controller?.abort();
    }
}
