import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SongResult } from '@/types';
import { OnlineProviderError } from '@/types/onlineMusic';

const resolveLxSourceMock = vi.hoisted(() => vi.fn());
vi.mock('@/services/lxSource/playback', () => ({
    resolveLxSource: resolveLxSourceMock,
}));
vi.mock('@/services/onlineMusic/audioSourceBinding', () => ({
    captureAudioSourceBinding: () => async (source: unknown) => source,
}));

import { omni } from '@/services/onlineMusic/omni';
import { useLxSourceStore } from '@/stores/useLxSourceStore';
import { usePlaybackStore } from '@/stores/usePlaybackStore';

// test/unit/audioTools/omniScriptSwitch.test.ts

const neteaseSong: SongResult & { sourceRef: NonNullable<SongResult['sourceRef']> } = {
    id: 'wy-1001',
    name: '断点',
    artists: [{ id: 'a1', name: '张敬轩' }],
    album: { id: 'al1', name: 'My Way' },
    durationMs: 240_000,
    sourceRef: { kind: 'online', providerId: 'netease', mediaId: '1001' },
};

describe('omni.getAudioSource manual parser-channel selection', () => {
    const initialLx = useLxSourceStore.getState();
    const initialPlayback = usePlaybackStore.getState();

    beforeEach(() => {
        resolveLxSourceMock.mockReset();
        usePlaybackStore.setState({
            currentSong: neteaseSong,
            audioSrc: 'https://netease.example.com/original.mp3',
        });
        useLxSourceStore.setState({
            extensionEnabled: true,
            scripts: [{
                id: 'script-lx-1',
                name: '测试解析脚本',
                version: '1.0.0',
                description: '',
                author: '',
                homepage: '',
                code: '',
                capabilities: { wy: { name: '网易云', qualitys: ['128k', '320k', 'flac'] as any } },
            }] as any,
        });
    });

    afterEach(() => {
        useLxSourceStore.setState(initialLx);
        usePlaybackStore.setState(initialPlayback);
    });

    it('allows switching from an official platform song directly to an enabled parser channel', async () => {
        resolveLxSourceMock.mockResolvedValue({
            url: 'https://parser.example.com/1001.flac',
            reportedQuality: 'lossless',
            returnedQualityLabel: 'FLAC',
            provenance: {
                providerId: 'netease',
                mediaId: '1001',
                scriptId: 'script-lx-1',
                scriptName: '测试解析脚本',
            },
        });

        const result = await omni.getAudioSource(neteaseSong, 'lossless', {
            sourceChoice: { kind: 'script', id: 'script-lx-1' },
            isCurrent: () => true,
        });

        expect(resolveLxSourceMock).toHaveBeenCalledWith(neteaseSong, 'lossless', 'script-lx-1', expect.any(Function), undefined, undefined);
        expect(result?.url).toBe('https://parser.example.com/1001.flac');
        expect(result?.provenance?.scriptId).toBe('script-lx-1');
    });

    it('reuses the actual recording ID for exact quality after an official QQ to NetEase relay', async () => {
        const qqSong: SongResult = { ...neteaseSong, id: 'QQ-MID', sourceRef: { kind: 'online', providerId: 'qq', mediaId: 'QQ-MID' } };
        const getDetail = vi.spyOn(omni, 'getSongDetail').mockResolvedValue(neteaseSong);
        const primary = vi.spyOn(omni as any, 'getPrimaryAudioSource')
            .mockResolvedValue({ url: 'https://netease.example.com/master.flac', quality: 'master' });
        try {
            const result = await omni.getAudioSource(qqSong, 'master', {
                sourceChoice: { kind: 'official', id: 'netease' },
                exactQuality: true,
                playbackMediaId: '1001',
            });
            expect(getDetail).toHaveBeenCalledWith('netease', '1001');
            expect(primary).toHaveBeenCalledWith(neteaseSong, 'master', true, expect.any(Function), true, undefined, true);
            expect(result).toMatchObject({ backupSource: { providerId: 'netease', mediaId: '1001' } });
        } finally {
            getDetail.mockRestore();
            primary.mockRestore();
        }
    });

    it('rejects explicitly when custom parser extension or target script is disabled', async () => {
        useLxSourceStore.setState({ extensionEnabled: false });

        await expect(omni.getAudioSource(neteaseSong, 'lossless', {
            sourceChoice: { kind: 'script', id: 'script-lx-1' },
            isCurrent: () => true,
        })).rejects.toBeInstanceOf(OnlineProviderError);
        expect(resolveLxSourceMock).not.toHaveBeenCalled();
    });
});
