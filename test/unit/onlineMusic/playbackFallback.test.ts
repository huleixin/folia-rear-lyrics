import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UnifiedSong } from '@/types';
import { omni } from '@/services/onlineMusic/omni';
import { matchesPlaybackRecording, playbackUrlIdentity, resolvePlaybackFallback } from '@/services/onlineMusic/playbackFallback';
import { resolvedAudioCacheKey } from '@/services/onlineMusic/audioSourceBinding';
import { useLxSourceStore } from '@/stores/useLxSourceStore';
import { OnlineProviderError } from '@/types/onlineMusic';

// test/unit/onlineMusic/playbackFallback.test.ts
const song = (providerId = 'qq', extra: Partial<UnifiedSong> = {}): UnifiedSong => ({
    id: '123', name: '晴天', artists: [{ id: 'a', name: '周杰伦' }], album: { id: 'b', name: '叶惠美' },
    durationMs: 240000, sourceRef: { kind: 'online', providerId, mediaId: '123' }, ...extra,
});
const source = { url: 'https://cdn.example/backup.mp3', fetchedAt: 1, quality: 'high' as const };

describe('strict recording matching', () => {
    it('accepts formatting and a small duration difference', () => {
        expect(matchesPlaybackRecording(song(), song('netease', { name: ' 晴天 ', durationMs: 241000 }))).toBe(true);
    });
    it.each([
        { name: '晴天 (Live)' }, { name: '晴天 (伴奏)' }, { name: '晴天 Remix' },
        { artists: [{ id: 'b', name: '另一位歌手' }] }, { artists: [] }, { durationMs: 30000 }, { durationMs: 0 },
    ])('rejects a different/unknown recording: %j', extra => {
        expect(matchesPlaybackRecording(song(), song('netease', extra))).toBe(false);
    });
    it('ignores URL signing tokens', () => {
        expect(playbackUrlIdentity(source.url + '?old=1')).toBe(playbackUrlIdentity(source.url + '?new=1'));
    });
    it('rejects a different ISRC or a live release with the same bare title', () => {
        const identity=(providerId:string,isrc:string)=>song(providerId,{sourceRef:{kind:'online',providerId,mediaId:'1',providerData:{isrc}}});
        expect(matchesPlaybackRecording(identity('qq','CNA010012345'),identity('netease','CNA010012346'))).toBe(false);
        expect(matchesPlaybackRecording(song(),song('netease',{album:{id:'live',name:'演唱会 Live'}}))).toBe(false);
    });
});

describe('cross-platform resolution', () => {
    beforeEach(() => {
        useLxSourceStore.setState({extensionEnabled:true, activeId: null });
        vi.spyOn(omni, 'getProviderSummaries').mockReturnValue([
            { providerId: 'qq', availability: { configured: true } },
            { providerId: 'netease', availability: { configured: true } },
        ] as ReturnType<typeof omni.getProviderSummaries>);
        vi.spyOn(omni, 'getProviderCapabilities').mockReturnValue({ search: true, playback: true } as ReturnType<typeof omni.getProviderCapabilities>);
        vi.spyOn(omni, 'searchProviderSongs').mockResolvedValue({ items: [song('netease')], hasMore: false, nextOffset: 1 });
    });
    afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); useLxSourceStore.setState({extensionEnabled:true, activeId: null }); });
    it('rescues failure without rewriting identity or caching backup bytes under the original song', async () => {
        vi.spyOn(omni, 'getPrimaryAudioSource').mockRejectedValueOnce(new Error('unavailable')).mockResolvedValueOnce(source);
        const original = song();
        expect((await omni.getAudioSource(original, 'high'))?.backupSource).toEqual({ providerId: 'netease', mediaId: '123' });
        expect(original.sourceRef).toMatchObject({ providerId: 'qq', mediaId: '123' });
        expect(resolvedAudioCacheKey(original, source.url)).toBeNull();
    });
    it('never searches when the primary source works', async () => {
        vi.spyOn(omni, 'getPrimaryAudioSource').mockResolvedValue(source);
        expect(await omni.getAudioSource(song(), 'high')).toBe(source);
        expect(omni.searchProviderSongs).not.toHaveBeenCalled();
    });
    it('uses the other platform’s authorized resolver following an entitlement refusal', async () => {
        const original=song('netease');
        vi.mocked(omni.searchProviderSongs).mockResolvedValue({items:[song('qq')],hasMore:false,nextOffset:1});
        const resolve=vi.spyOn(omni,'getPrimaryAudioSource')
            .mockRejectedValueOnce(new OnlineProviderError('entitlement-required','当前账号无播放权益','netease'))
            .mockResolvedValueOnce(source);
        const result=await omni.getAudioSource(original,'high');
        expect(result?.backupSource?.providerId).toBe('qq');
        expect(resolve).toHaveBeenLastCalledWith(expect.objectContaining({sourceRef:expect.objectContaining({providerId:'qq'})}),'high',true,expect.any(Function),true);
        expect(result?.relayAttempts?.[0].result).toMatch(/权益|权限/);
    });
    it('skips the cooling-down primary while resolving a backup', async () => {
        const resolve = vi.spyOn(omni, 'getPrimaryAudioSource').mockResolvedValue(source);
        const result = await omni.getAudioSource(song(), 'high', { skipPrimary: true });
        expect(resolve).toHaveBeenCalledTimes(1);
        expect(resolve.mock.calls[0][0].sourceRef).toMatchObject({ providerId: 'netease' });
        expect(result?.backupSource?.providerId).toBe('netease');
        expect(result?.replayGain).toEqual({ trackGain: 0, albumGain: 0, trackPeak: 1, albumPeak: 1 });
    });
    it('propagates source-change cancellation without trying another provider', async () => {
        vi.spyOn(omni, 'getPrimaryAudioSource').mockRejectedValue(new DOMException('Source changed', 'AbortError'));
        await expect(resolvePlaybackFallback(song(), 'high')).rejects.toMatchObject({ name: 'AbortError' });
    });
    it('rejects failed media files even with new signing tokens', async () => {
        vi.spyOn(omni, 'getPrimaryAudioSource').mockResolvedValue({ ...source, url: source.url + '?new=1' });
        expect(await omni.getAudioSource(song(), 'high', { excludedUrls: new Set([source.url]) })).toBeNull();
    });
    it('preserves the original failure when a backup refuses full playback', async () => {
        const original = new Error('original refused');
        vi.spyOn(omni, 'getPrimaryAudioSource').mockRejectedValueOnce(original).mockRejectedValueOnce(new Error('preview-only'));
        await expect(omni.getAudioSource(song(), 'high')).rejects.toBe(original);
    });
    it('cancels stale search results before resolving candidates', async () => {
        let current = true;
        vi.mocked(omni.searchProviderSongs).mockImplementation(async () => { current = false; return { items: [song('netease')], hasMore: false, nextOffset: 1 }; });
        const resolve = vi.spyOn(omni, 'getPrimaryAudioSource');
        await expect(resolvePlaybackFallback(song('qq', { id:'stale', sourceRef:{kind:'online',providerId:'qq',mediaId:'stale'} }), 'high', { isCurrent: () => current })).rejects.toMatchObject({ name: 'AbortError' });
        expect(resolve).not.toHaveBeenCalled();
    });
    it('bounds stalled catalog requests', async () => {
        vi.useFakeTimers();
        vi.mocked(omni.searchProviderSongs).mockImplementation(() => new Promise(() => {}));
        const task = resolvePlaybackFallback(song('qq', { id:'stalled', sourceRef:{kind:'online',providerId:'qq',mediaId:'stalled'} }), 'high');
        await vi.advanceTimersByTimeAsync(5001);
        expect(await task).toBeNull();
    });
    it('keeps an explicitly selected script in control', async () => {
        const prior=useLxSourceStore.getState();
        useLxSourceStore.setState({extensionEnabled:true, activeId:'selected-script',policy:{...prior.policy,routing:'lx-first'},
            scripts:[{id:'selected-script',name:'Fixture',code:'',author:'',description:'',version:'1',homepage:'',capabilities:{}}]});
        vi.spyOn(omni, 'getPrimaryAudioSource').mockRejectedValue(new Error('script failed'));
        try{
            await expect(omni.getAudioSource(song(), 'high')).rejects.toThrow('script failed');
            expect(omni.searchProviderSongs).not.toHaveBeenCalled();
        }finally{useLxSourceStore.setState(prior);}
    });
    it('tries owned playlist linked backup sources directly before catalog search', async () => {
        vi.spyOn(omni, 'getProviderAvailability').mockReturnValue({ configured: true });
        const backup = song('netease', { id: 'linked-99', sourceRef: { kind: 'online', providerId: 'netease', mediaId: 'linked-99' } });
        const ownedSong = { ...song('qq'), ownedLinkedSources: [backup] };
        const resolve = vi.spyOn(omni, 'getPrimaryAudioSource')
            .mockRejectedValueOnce(new Error('unavailable'))
            .mockResolvedValueOnce(source);
        const result = await omni.getAudioSource(ownedSong, 'high');
        expect(omni.searchProviderSongs).not.toHaveBeenCalled();
        expect(resolve).toHaveBeenLastCalledWith(backup, 'high', true, expect.any(Function), true);
        expect(result?.backupSource).toEqual({ providerId: 'netease', mediaId: 'linked-99' });
        expect(ownedSong.sourceRef).toMatchObject({ providerId: 'qq', mediaId: '123' });
    });
});
