import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SongResult } from '@/types';
import type { TrackQualityCatalog } from '@/types/onlineMusic';
import { useOnlineProviderAccountStore } from '@/stores/useOnlineProviderAccountStore';
import { useLxSourceStore } from '@/stores/useLxSourceStore';
import { checkQualityCatalog, qualityRecording, recordQualityOutcome, useQualityAvailability } from '@/services/audioTools/qualityAvailability';
import { playbackQualityOptions } from '@/services/audioTools/playbackQualityOptions';

const adapters = vi.hoisted(() => ({ getQualityCatalog: vi.fn(), getAudioSource: vi.fn() }));
vi.mock('@/services/onlineMusic/providerRegistry', () => ({
    getOnlineMusicProvider: () => ({ playback: adapters }),
}));

const song = (providerId: string, mediaId: string): SongResult => ({
    id: mediaId, name: '歌曲', durationMs: 180000, artists: [], album: { id: '', name: '' },
    sourceRef: { kind: 'online', providerId, mediaId },
});
const options = (track: SongResult) => playbackQualityOptions(track, undefined, null, null, null);
const account = useOnlineProviderAccountStore.getState().updateAccount;

describe('quality picker availability', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        useQualityAvailability.setState({ evidence: new Map() });
        useOnlineProviderAccountStore.setState({ accounts: {} });
    });

    it('shows integrated QQ and other platforms on a fresh account and merges a catalog lookup', async () => {
        const qq = song('qq', 'one');
        adapters.getQualityCatalog.mockResolvedValue({ hires: 'absent', master: 'listed' });
        expect(options(qq).find(tier => tier.id === 'master')).toMatchObject({ selectable: true, availabilityText: '' });
        expect(options(qq).map(tier => tier.id)).not.toContain('qq_nac');
        expect(options(qq).map(tier => tier.id)).not.toContain('qq_atmos3');
        expect(options(song('netease', '1')).find(tier => tier.id === 'vivid')?.selectable).toBe(true);
        expect(options(song('qishui', '2')).find(tier => tier.id === 'atmos')?.selectable).toBe(true);
        expect(options(song('bodian', '3')).map(tier => tier.id)).toEqual(['standard', 'high', 'lossless']);
        expect(options(song('fnmusic', 'file'))).toEqual([]);

        const scope = qualityRecording(qq);
        await Promise.all([checkQualityCatalog(scope), checkQualityCatalog(scope)]);
        expect(adapters.getQualityCatalog).toHaveBeenCalledExactlyOnceWith(qq);
        expect(adapters.getAudioSource).not.toHaveBeenCalled();
        expect(options(qq).find(tier => tier.id === 'hires')).toMatchObject({ selectable: false, availabilityText: '本曲暂无' });
        expect(options(qq).find(tier => tier.id === 'master')).toMatchObject({ selectable: true, availabilityText: '本曲提供' });
    });

    it('isolates late metadata by source and discards results from the old account', async () => {
        const original = song('qq', 'one');
        const relay = { songKey: 'online:qq:one', providerId: 'netease', actualMediaId: '42' };
        const relayScope = qualityRecording(original, relay);
        let finish!: (catalog: TrackQualityCatalog) => void;
        adapters.getQualityCatalog.mockReturnValueOnce(new Promise<TrackQualityCatalog>(resolve => { finish = resolve; }));
        const pending = checkQualityCatalog(relayScope);
        account('netease', { status: 'authenticated', user: { id: 'new', nickname: 'New' }, hydration: 'ready' });
        finish({ master: 'absent' });
        await pending;
        expect(adapters.getQualityCatalog.mock.calls[0][0].sourceRef).toEqual({ kind: 'online', providerId: 'netease', mediaId: '42' });
        expect(playbackQualityOptions(original, relay, null, null, null).find(tier => tier.id === 'master'))
            .toMatchObject({ label: '超清母带', selectable: true, availabilityText: '' });

        adapters.getQualityCatalog.mockResolvedValueOnce({ master: 'absent' });
        await checkQualityCatalog(qualityRecording(original, relay));
        expect(options(original).find(tier => tier.id === 'master')?.selectable).toBe(true);
        expect(options(song('netease', '43')).find(tier => tier.id === 'master')?.selectable).toBe(true);
    });

    it('keeps permission evidence only for its tier and refreshes after membership fetch', () => {
        const track = song('qq', 'one');
        account('qq', { status: 'authenticated', user: { id: 'a', nickname: 'A' }, hydration: 'ready', lastUpdatedAt: 1 });
        recordQualityOutcome(qualityRecording(track)!, 'dolby', 'entitlement');
        expect(options(track).find(tier => tier.id === 'dolby')?.availability).toBe('entitlement-required');
        expect(options(track).find(tier => tier.id === 'master')?.availability).toBe('unverified');
        account('qq', { lastUpdatedAt: 2 });
        expect(options(track).find(tier => tier.id === 'dolby')?.availability).toBe('unverified');
    });

    it('uses the actual LX script and platform, with no official metadata lookup', () => {
        const saved = useLxSourceStore.getState();
        try {
            useLxSourceStore.setState({
                extensionEnabled: true,
                scripts: [{ id: 'test', name: '测试源', version: '1', description: '', author: '', homepage: '', code: '',
                    capabilities: { mg: { name: '咪咕', qualitys: ['128k', 'flac24bit'] }, kw: { name: '酷我', qualitys: ['flac'] } } }],
            });
            const track = song('qq', 'one');
            const source = { songKey: 'online:qq:one', providerId: 'migu', actualMediaId: 'two',
                provenance: { scriptId: 'test', scriptVersion: '1', providerId: 'migu', mediaId: 'two' } };
            expect(playbackQualityOptions(track, source, null, null, null).map(tier => tier.id)).toEqual(['standard', 'flac24bit']);
            expect(checkQualityCatalog(qualityRecording(track, source))).toBeUndefined();
            expect(adapters.getQualityCatalog).not.toHaveBeenCalled();
            useLxSourceStore.setState(state => ({ scripts: state.scripts.map(script => ({ ...script, capabilities: {} })) }));
            expect(playbackQualityOptions(track, { ...source, providerId: 'qq' }, null, null, null)).toEqual([]);
        } finally {
            useLxSourceStore.setState(saved);
        }
    });
});
