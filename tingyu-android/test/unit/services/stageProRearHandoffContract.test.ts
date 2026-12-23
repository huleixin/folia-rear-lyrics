import { afterEach, expect, it, vi } from 'vitest';
import { PlayerState } from '@/types';
import { createRearLyricsTransport, REAR_LYRICS_PATH } from '@/services/rearLyricsTransport';
import type { RearStateSnapshot } from '@/services/rearStateRelay';
import type { ObsBrowserSourceConfig } from '@/types/obsBrowserSource';
import type { RearStageProSelection } from '@/types/rearStagePro';

// Drive the actual rear renderer's state-poll transport with Media3 owner snapshots, not the front app.
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const track = (songKey: string, epoch: string, eventRevision: number, outputSessionId = 'output-1') => ({
    engine: 'media3', songKey, epoch, eventRevision, sessionId: 'native-process', outputSessionId,
    lyric: 'ready@1', title: songKey, positionMs: 0, durationMs: 180_000, playing: false,
});

const selection = (owner: ReturnType<typeof track>, stage: RearStageProSelection['stage'], revision = 1): RearStageProSelection => ({
    trackId: owner.songKey, epoch: owner.epoch, outputSessionId: owner.outputSessionId, stage, revision, mode: 'smart',
});

const frontSnapshot = (a: ReturnType<typeof track>) => ({
    activePlaybackContext: 'main', hasTrack: true, playbackSongKey: a.songKey,
    playbackEpoch: a.epoch, playbackSessionId: a.outputSessionId, song: { id: a.songKey, name: a.title },
    theme: { name: 'Independent rear theme' }, visualizerMode: 'classic',
    randomVisualizer: { enabled: true, modes: ['fume'], initialSongKey: '', seed: 'free-random' },
    lyrics: { lines: [] }, coverUrl: null,
}) as unknown as ObsBrowserSourceConfig;

const snapshot = (owner: ReturnType<typeof track>, config: ObsBrowserSourceConfig | undefined,
    pro: RearStageProSelection | null, revision = 1): RearStateSnapshot & { stageProSelection: RearStageProSelection | null } => ({
    revision, owner, track: owner, config, stageProSelection: pro,
});

const testEnv = () => {
    vi.useFakeTimers();
    vi.setSystemTime(100_000);
    // The app-owned rear renderer runs on this exact same-origin host.
    vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout, clearTimeout, location: { origin: 'https://rear.folia.local' } }));
};

const boot = (fetchState: () => ReturnType<typeof snapshot>, fetchLyrics?: (url: string, signal?: AbortSignal | null) => Promise<unknown>) => {
    const configs: ObsBrowserSourceConfig[] = [];
    const clock = vi.fn();
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => ({
        ok: true, json: () => url.startsWith(REAR_LYRICS_PATH)
            ? (fetchLyrics?.(url, init?.signal) ?? Promise.resolve({ state: 'ready', lines: [] }))
            : Promise.resolve(fetchState()),
    }));
    vi.stubGlobal('fetch', fetcher);
    const stop = createRearLyricsTransport(() => undefined, () => undefined, false).subscribe({
        config: config => configs.push(config), clock, audio: vi.fn(), connected: vi.fn(),
    });
    return { clock, configs, stop, fetcher };
};

it('keeps the service result ahead of a frozen front configuration and updates rear tuning at paused seek cadence', async () => {
    testEnv();
    const a = track('online:qq:shared', 'a1', 1);
    const b = { ...track('online:netease:shared', 'b1', 2), positionMs: 12_000 };
    let packet = snapshot(a, frontSnapshot(a), selection(a, 'still'));
    const { clock, configs, stop } = boot(() => packet);
    try {
        await vi.advanceTimersByTimeAsync(1);
        expect(configs.at(-1)?.visualizerMode).toBe('still');

        const beforeSwitch = configs.length;
        packet = snapshot(b, undefined, selection(b, 'sonnet'));
        await vi.advanceTimersByTimeAsync(250);
        expect(configs.at(-1)).toMatchObject({ playbackSongKey: b.songKey, playbackEpoch: b.epoch, visualizerMode: 'sonnet' });
        expect(configs.slice(beforeSwitch).filter(c => c.hasTrack).every(c => c.playbackSongKey === b.songKey)).toBe(true);
        expect(clock).toHaveBeenLastCalledWith(expect.objectContaining({ currentTime: 12, playerState: PlayerState.PAUSED }));

        // No config/clock change: only the service decision revision advances.
        packet = snapshot(b, undefined, { ...selection(b, 'sonnet', 2), params: { motionScale: 0.8 } });
        await vi.advanceTimersByTimeAsync(250);
        expect(configs.at(-1)).toMatchObject({ visualizerMode: 'sonnet', rearStageProSelection: { revision: 2, params: { motionScale: 0.8 } } });

        packet = snapshot(b, undefined, null);
        await vi.advanceTimersByTimeAsync(250);
        expect(configs.at(-1)).toMatchObject({ playbackSongKey: b.songKey, visualizerMode: 'fume' });
        expect(configs.at(-1)).not.toHaveProperty('rearStageProSelection');
    } finally { stop(); }
    expect(vi.getTimerCount()).toBe(0);
});

it('drops old-epoch render decisions and lyrics on A→B→A across output handoff, including a fresh rear transport mount', async () => {
    testEnv();
    const a = track('online:qq:a', 'a1', 1);
    const b = track('online:qq:b', 'b1', 2);
    const a2 = track(a.songKey, 'a2', 3, 'output-2');
    const oldSelection = selection(a, 'sonnet');
    let packet = snapshot(a, frontSnapshot(a), oldSelection);
    let deliverOld: (response: unknown) => void = () => { throw new Error('Expected first track request'); };
    let retiredSignal: AbortSignal | null | undefined;
    const lyrics = (url: string, signal?: AbortSignal | null) => {
        if (url.includes('epoch=a1')) {
            retiredSignal = signal;
            return new Promise(resolve => { deliverOld = resolve; });
        }
        return Promise.resolve({ state: 'ready', lines: [{ fullText: 'native current', startTime: 0, endTime: 9000 }] });
    };
    const first = boot(() => packet, lyrics);
    try {
        await vi.advanceTimersByTimeAsync(1);
        packet = snapshot(b, undefined, selection(b, 'still'));
        await vi.advanceTimersByTimeAsync(250);
        expect(retiredSignal?.aborted).toBe(true);
        expect(first.configs.at(-1)?.visualizerMode).toBe('still');

        packet = snapshot(a2, undefined, oldSelection);
        await vi.advanceTimersByTimeAsync(250);
        deliverOld({ state: 'ready', lines: [{ fullText: 'old lyrics', startTime: 0, endTime: 2000 }] });
        await vi.advanceTimersByTimeAsync(1);
        expect(first.configs.at(-1)).toMatchObject({
            playbackEpoch: 'a2', playbackSessionId: 'output-2', visualizerMode: 'fume',
            lyrics: { lines: [{ fullText: 'native current' }] },
        });
        expect(first.configs.at(-1)).not.toHaveProperty('rearStageProSelection');
        expect(first.configs.some(c => c.lyrics?.lines.some(line => line.fullText === 'old lyrics'))).toBe(false);
    } finally { first.stop(); }
    expect(vi.getTimerCount()).toBe(0);

    packet = snapshot(a2, frontSnapshot(a), selection(a2, 'claddagh', 3));
    const restored = boot(() => packet, lyrics);
    try {
        await vi.advanceTimersByTimeAsync(1);
        expect(restored.configs.at(-1)).toMatchObject({
            playbackEpoch: 'a2', visualizerMode: 'claddagh',
            rearStageProSelection: { outputSessionId: 'output-2', trackId: a2.songKey },
        });
        expect(restored.configs.filter(c => c.hasTrack).every(c => c.playbackEpoch === a2.epoch)).toBe(true);
    } finally { restored.stop(); }
    expect(vi.getTimerCount()).toBe(0);
});


it('ignores retired mid-song proposals, delivers strength changes and never projects raw pulses into React', async () => {
    testEnv();
    const a = { ...track('online:qq:a', 'a1', 1), playing: true };
    const base = { ...selection(a, 'hanabi'), generation: 1, sceneId: 1, spectrumStrength: 'balanced' as const };
    const oldPacket = { ...base, sceneProposal: { id: 11, style: 'still', positionMs: 38_000 }, showSwitch: true };
    let packet = snapshot(a, frontSnapshot(a), base);
    const { configs, stop } = boot(() => packet);
    try {
        await vi.advanceTimersByTimeAsync(1);
        expect(configs.at(-1)?.visualizerMode).toBe('hanabi');
        const count = configs.length;
        packet = snapshot(a, undefined, oldPacket);
        await vi.advanceTimersByTimeAsync(100);
        expect(configs).toHaveLength(count);
        expect(configs.at(-1)?.visualizerMode).toBe('hanabi');
        const music = { sequence: 1, rms: .4, low: .5, mid: .3, high: .1, transient: .4, shortEnergy: .3, longEnergy: .2 };
        packet = snapshot(a, undefined, { ...base, spectrumStrength: 'strong', rhythm: true, music });
        await vi.advanceTimersByTimeAsync(100);
        expect(configs.at(-1)).toMatchObject({ visualizerMode: 'hanabi', rearStageProSelection: { spectrumStrength: 'strong' } });
        expect(configs.at(-1)?.rearStageProSelection).not.toHaveProperty('music');
        const b = { ...track('online:qq:b', 'b1', 2), playing: true };
        packet = snapshot(b, undefined, { ...selection(b, 'claddagh'), generation: 2, sceneId: 12 });
        await vi.advanceTimersByTimeAsync(100);
        expect(configs.at(-1)).toMatchObject({ visualizerMode: 'claddagh', rearStageProSelection: { sceneId: 12 } });
    } finally { stop(); }
    expect(vi.getTimerCount()).toBe(0);
});
