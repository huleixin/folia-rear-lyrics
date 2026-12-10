// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { appDatabase } from '@/services/appDatabase';
import { clearDownloadableCaches, getCacheUsageByCategory } from '@/services/db';
import { readPersistentAudio } from '@/services/persistentAudioCache';

// Native cache totals and cache-only cleanup must not reset personal library data.
const native = vi.hoisted(() => ({
    audioOffline: vi.fn<() => Promise<Record<string, unknown>>>(async () => ({ bytes: 42, cached: 1 })),
    resourceCache: vi.fn(async () => ({ lyricsBytes: 2, artworkBytes: 3 })),
}));
vi.mock('@/platform/runtime', () => ({ isCapacitorAndroid: () => true }));
vi.mock('@/platform/tingyuPlayback', () => ({ getTingyuPlayback: () => native }));
vi.mock('@/services/binaryAssetStore', () => ({ getCoverAssetUsage: async () => 0, clearCoverAssets: async () => {} }));
beforeEach(async () => {
    vi.clearAllMocks();
    await Promise.all([appDatabase.api_cache.clear(), appDatabase.user_cache.clear(), appDatabase.media_cache.clear(), appDatabase.metadata_cache.clear()]);
});
it('includes native audio and shared resource usage in the existing storage totals', async () => {
    expect(await getCacheUsageByCategory()).toMatchObject({ media: 42, mediaCount: 1, lyrics: 2, cover: 3 });
});
it('keeps concurrent native totals independent and does not start native work for a closed page', async () => {
    const results = await Promise.all([getCacheUsageByCategory(), getCacheUsageByCategory()]);
    for (const usage of results) expect(usage).toMatchObject({ media: 42, mediaCount: 1, lyrics: 2, cover: 3 });

    native.audioOffline.mockClear();
    const controller = new AbortController();
    const closedPage = getCacheUsageByCategory(controller.signal);
    const openPage = getCacheUsageByCategory();
    controller.abort();
    await expect(closedPage).rejects.toMatchObject({ name: 'AbortError' });
    await expect(openPage).resolves.toMatchObject({ media: 42, cover: 3 });
    expect(native.audioOffline).toHaveBeenCalledOnce();
});
it('restores the cached file format on lookup independently of the requested tier', async () => {
    const song = {
        id: 42, name: 'Cached track', artists: [], album: { id: 0, name: '' }, durationMs: 200000,
        sourceRef: { kind: 'online' as const, providerId: 'netease' as const, mediaId: '42' },
    };
    const url = 'http://localhost/audio-offline/cache-hash';
    native.audioOffline.mockResolvedValueOnce({
        url, info: { negotiatedQuality: 'lossless', audioFormat: { mime: 'audio/mpeg', bitrate: 320000, channels: 2 } },
    });
    await expect(readPersistentAudio(song, 'lossless')).resolves.toMatchObject({
        url, format: { mime: 'audio/mpeg', bitrate: 320000, channels: 2 },
    });
    native.audioOffline.mockResolvedValueOnce({ url, info: { mime: 'audio/flac', sampleRate: 44100, negotiatedQuality: 'hires' } });
    const legacy = await readPersistentAudio(song, 'hires');
    expect(legacy?.format).toMatchObject({ mime: 'audio/flac', sampleRate: 44100 });
    expect(legacy?.format?.bitsPerSample).toBeUndefined();
    native.audioOffline.mockResolvedValueOnce({ url, info: { negotiatedQuality: 'lossless' } });
    const unknown = await readPersistentAudio(song, 'lossless');
    expect(unknown?.format).toBeUndefined();
});
it('clears native caches while preserving the library and appearance database', async () => {
    await appDatabase.local_music.put({ id: 'preserved-song', name: 'Local' } as any);
    await appDatabase.appearance_profiles.put({ id: 'preserved-look', data: { accent: '#abc' } });
    await appDatabase.media_cache.put({ key: 'audio_fixture', data: 'cached', timestamp: 1 });
    await clearDownloadableCaches();
    expect(await appDatabase.local_music.get('preserved-song')).toBeTruthy();
    expect(await appDatabase.appearance_profiles.get('preserved-look')).toBeTruthy();
    expect(native.audioOffline).toHaveBeenCalledWith({ action: 'clear' });
    expect(native.resourceCache).toHaveBeenCalledWith({ action: 'clear-lyrics' });
    expect(native.resourceCache).toHaveBeenCalledWith({ action: 'clear-cover' });
    expect(await appDatabase.media_cache.get('audio_fixture')).toBeUndefined();
});
