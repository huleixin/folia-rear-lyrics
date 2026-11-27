import type { SongResult } from '../../types';
import { getPlaybackSongKey } from '../../utils/appPlaybackGuards';
import { groupMusicSources, normalizeMusicName, sourceSongMap } from '../musicIdentity';

// Keep exposure independent of ranking changes and only retain a bounded amount of recent history.
const BATCH_SIZE = 6;
const POOL_SIZE = 30;
const MAX_EXPOSURES = 180;
const EXPOSURE_TTL_MS = 72 * 60 * 60 * 1000;
const REFILL_COOLDOWN_MS = 25_000;
const REFILL_TIMEOUT_MS = 9_000;
const EMPTY: SongResult[] = [];

export class HomeRecommendationPool {
    private shown: SongResult[] = EMPTY;
    private exposures = new Map<string, { song: SongResult; until: number }>();
    private supply: SongResult[] = [];
    private rank: (songs: SongResult[]) => SongResult[] = songs => songs;
    private extra = new Map<string, SongResult>();
    private available: SongResult[] = [];
    private listeners = new Set<() => void>();
    private inFlight?: Promise<void>;
    private nextRequestAt = 0;
    private requestIndex = 0;
    private wantsBatch = false;
    private controller?: AbortController;
    private scope = 0;

    constructor(private now: () => number = Date.now) {}

    subscribe = (listener: () => void) => {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
    };

    snapshot = () => this.shown;

    update(supply: SongResult[], rank: (songs: SongResult[]) => SongResult[]) {
        this.supply = supply;
        this.rank = rank;
        this.replan();
        if (this.shown.length === 0) this.showBatch();
    }

    private replan() {
        const now = this.now();
        for (const [key, exposure] of this.exposures) {
            if (exposure.until <= now) this.exposures.delete(key);
        }
        const exposed = new Set([...this.exposures.keys(), ...this.shown.map(getPlaybackSongKey)]);
        const candidates = [...sourceSongMap([...this.supply, ...this.extra.values()]).values()];
        const ranked = this.rank(candidates.filter(song => !exposed.has(getPlaybackSongKey(song))));
        const groups = groupMusicSources([...ranked, ...Array.from(this.exposures.values(), entry => entry.song), ...this.shown]);
        const blocked = new Set<string>();
        for (const group of groups) {
            if (group.sources.some(song => exposed.has(getPlaybackSongKey(song)))) {
                group.sources.forEach(song => blocked.add(getPlaybackSongKey(song)));
            } else {
                group.sources.slice(1).forEach(song => blocked.add(getPlaybackSongKey(song)));
            }
        }
        this.available = ranked.filter(song => !blocked.has(getPlaybackSongKey(song))).slice(0, POOL_SIZE);
    }

    private showBatch() {
        if (!this.available.length) return false;
        const recentArtists = new Set(this.shown.map(artistKey).filter(Boolean));
        const remaining = [...this.available];
        const next: SongResult[] = [];
        const usedArtists = new Set<string>();
        while (remaining.length && next.length < BATCH_SIZE) {
            // Only look a few positions ahead so diversity does not override relevance.
            const diverse = remaining.slice(0, BATCH_SIZE).findIndex(song => {
                const artist = artistKey(song);
                return !artist || (!usedArtists.has(artist) && !recentArtists.has(artist));
            });
            const [song] = remaining.splice(diverse < 0 ? 0 : diverse, 1);
            next.push(song);
            usedArtists.add(artistKey(song));
        }
        this.available = remaining;
        this.shown = next;
        const until = this.now() + EXPOSURE_TTL_MS;
        for (const song of next) {
            const key = getPlaybackSongKey(song);
            this.exposures.delete(key);
            this.exposures.set(key, { song, until });
        }
        while (this.exposures.size > MAX_EXPOSURES) {
            this.exposures.delete(this.exposures.keys().next().value!);
        }
        this.listeners.forEach(listener => listener());
        return true;
    }

    async next(load: (round: number, signal: AbortSignal) => Promise<SongResult[]>): Promise<boolean> {
        if (this.available.length >= BATCH_SIZE) {
            this.showBatch();
            if (this.available.length <= BATCH_SIZE) void this.refill(load);
            return true;
        }
        if (this.wantsBatch) return true;
        this.wantsBatch = true;
        const scope = this.scope;
        try {
            await this.refill(load);
            return this.scope === scope && this.showBatch();
        } finally {
            this.wantsBatch = false;
        }
    }

    private refill(
        load: (round: number, signal: AbortSignal) => Promise<SongResult[]>,
    ): Promise<void> | undefined {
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
                while (this.extra.size > POOL_SIZE * 3) this.extra.delete(this.extra.keys().next().value!);
                this.replan();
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

function artistKey(song: SongResult): string {
    return normalizeMusicName(song.artists[0]?.name ?? '');
}
