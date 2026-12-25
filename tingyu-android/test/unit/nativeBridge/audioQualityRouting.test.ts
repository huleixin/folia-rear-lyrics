import { afterEach, expect, it, vi } from 'vitest';
import { handleQQSongUrl } from '@/nativeBridge/api/qq.js';
import { handleSongUrl } from '@/nativeBridge/api/netease.js';

// test/unit/nativeBridge/audioQualityRouting.test.ts
const json = (value: unknown) => new Response(JSON.stringify(value), {
    status: 200, headers: { 'content-type': 'application/json' },
});

it('ranks a QQ Hi-Res file ahead of a lower file under a different media ID', async () => {
    const requests: string[][] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, options: RequestInit) => {
        const body = JSON.parse(String(options.body));
        if (body.req_0?.module === 'vkey.GetVkeyServer') {
            requests.push(body.req_0.param.filename);
            return json({code:0,req_0:{code:0,data:{sip:['https://stream.example/'],midurlinfo:[
                {filename:'F000MEDIA.flac',purl:'regular'},
                {filename:'RS01SONG.flac',purl:'hi-res'},
            ]}}});
        }
        return json({code:0,req_0:{code:0,data:{track_info:{id:1,mid:'SONG'}}}});
    }));
    const response = await handleQQSongUrl('SONG','MEDIA','hires','');
    expect(requests[0].slice(0,4)).toEqual(['RS01MEDIA.flac','RS01SONG.flac','F000MEDIA.flac','F000SONG.flac']);
    expect(response).toMatchObject({url:'https://stream.example/hi-res',level:'hires'});
});

it.each([
    ['master', 'AI00', '.flac'], ['qq_premium', 'Q000', '.flac'], ['atmos_master', 'Q001', '.flac'], ['dolby', 'D004', '.mp4'],
    ['hires', 'RS01', '.flac'], ['lossless', 'F000', '.flac'], ['high', 'M800', '.mp3'], ['standard', 'M500', '.mp3'],
])('requests and identifies QQ %s before returning a fallback', async (quality, prefix, suffix) => {
    const pairedId = ['Q000', 'Q001', 'D004'].includes(prefix);
    const file = prefix + (pairedId ? 'MEDIAMEDIA' : 'MEDIA') + suffix;
    vi.stubGlobal('fetch', vi.fn(async (_url: string, options: RequestInit) => {
        const body = JSON.parse(String(options.body));
        if (!body.req_0) return json({ songinfo: { data: { track_info: { id: 1, mid: 'SONG' } } } });
        expect(body.req_0.param.filename[0]).toBe(file);
        return json({req_0:{data:{sip:['https://stream.example/'],midurlinfo:[{filename:file,purl:'audio'}]}}});
    }));
    const response = await handleQQSongUrl('SONG', 'MEDIA', quality, '');
    expect(response).toMatchObject({ filename: file, qualityVerified: true });
    expect(response).not.toHaveProperty('qualityFallbackReason');
});

it('preserves the reason when QQ explicitly refuses Dolby and returns SQ', async () => {
    const requests: string[][] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, options: RequestInit) => {
        const body = JSON.parse(String(options.body));
        if (body.req_0?.module !== 'vkey.GetVkeyServer') return json({ songinfo: { data: { track_info: { id: 1, mid: 'SONG', file: { size_dolby: 50 } } } } });
        requests.push(body.req_0.param.filename);
        return json({req_0:{data:{sip:['https://stream.example/'],midurlinfo:[
            {filename:'D00AMEDIA.mp4', purl:'', result:104003, msg:'当前账号无该音质权限'}, {filename:'F000MEDIA.flac', purl:'sq'},
        ]}}});
    }));
    expect(await handleQQSongUrl('SONG', 'MEDIA', 'dolby', 'uin=123; qm_keyst=fixture')).toMatchObject({
        requestedQuality:'dolby', level:'lossless', qualityFallbackReason:'entitlement',
    });
    expect(requests).toHaveLength(1);
});

it('keeps SQ in reserve while the secondary QQ route checks only Dolby', async () => {
    vi.stubGlobal('chrome', {storage:{local:{get:async () => ({qqRadioDevice:{
        openUdid:'fixture', androidId:'fixture', qimei:'fixture', sessionUid:'fixture',
        sessionSid:'fixture', sessionSavedAt:Date.now(),
    }})}}});
    const requests: string[][] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, options: RequestInit) => {
        const body = JSON.parse(String(options.body));
        if (body.req_0?.module !== 'vkey.GetVkeyServer') return json({ songinfo: { data: { track_info: { id: 1, mid: 'SONG', file: { size_dolby: 50 } } } } });
        requests.push(body.req_0.param.filename);
        const row = requests.length === 1 ? {filename:'F000MEDIA.flac',purl:'sq'} : {filename:'D00AMEDIA.mp4',purl:'dolby'};
        return json({req_0:{data:{sip:['https://stream.example/'],midurlinfo:[row]}}});
    }));
    const response = await handleQQSongUrl('SONG', 'MEDIA', 'dolby', 'uin=123; qm_keyst=fixture');
    expect(response).toMatchObject({ level:'dolby', qualityVerified:true });
    expect(requests[0][0]).toBe('D004MEDIAMEDIA.mp4');
    expect(requests[1]).toEqual([
        'D004MEDIAMEDIA.mp4', 'D004MEDIA.mp4', 'D004SONGSONG.mp4', 'D004SONG.mp4', 'D00AMEDIA.mp4', 'D00ASONG.mp4',
    ]);
});

it('asks NetEase directly, skips a refused tier and reports the returned level', async () => {
    const paths: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
        paths.push(new URL(String(url)).pathname);
        if (paths.length === 1) return json({code:200,data:[{code:-110,fee:1,level:'hires',url:null}]});
        return json({code:200,data:[{code:200,url:'https://stream.example/full',level:'lossless',type:'flac'}]});
    }));
    const response = await handleSongUrl(42,'MUSIC_U=fixture','hires');
    expect(response).toMatchObject({url:'https://stream.example/full',requestedQuality:'hires',level:'lossless',qualityFallbackReason:'entitlement'});
    expect(paths).toHaveLength(2);
    expect(paths.every(path => path.endsWith('/song/enhance/player/url/v1'))).toBe(true);
});

it.each([['dolby', 'D004', '.mp4'], ['master', 'AI00', '.flac'], ['atmos_master', 'Q001', '.flac'], ['qq_premium', 'Q000', '.flac']])(
    'requests only QQ %s on a manual change and refuses an SQ echo for the actual recording', async (tier, prefix, suffix) => {
        const requests: string[][] = [];
        vi.stubGlobal('fetch', vi.fn(async (_url: string, options: RequestInit) => {
            const body = JSON.parse(String(options.body));
            if (body.req_0?.module !== 'vkey.GetVkeyServer') return json({});
            requests.push(body.req_0.param.filename);
            return json({req_0:{data:{midurlinfo:[
                {filename:prefix + '002obBU92W8wKe' + suffix, result:104003},
                {filename:'F000002obBU92W8wKe.flac',purl:'sq'},
            ]}}});
        }));
        expect(await handleQQSongUrl('001Zkjpc1ROQ5O', '002obBU92W8wKe', tier, '', true)).toMatchObject({
            url:'', qualityFallbackReason:'session-required',
        });
        const ids = ['002obBU92W8wKe', '001Zkjpc1ROQ5O'];
        const expected = ids.flatMap(id => prefix === 'AI00' ? [prefix + id + suffix] : [prefix + id + id + suffix, prefix + id + suffix]);
        if (tier === 'dolby') expected.push(...ids.map(id => 'D00A' + id + suffix));
        expect(requests[0]).toEqual(expected);
    },
);

it('keeps an anonymous NetEase standard preview distinct from an exact Hi-Res request', async () => {
    const requested: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
        requested.push(new URL(url).pathname);
        return json({code:200,data:[{code:200,url:'https://stream.example/preview',level:'standard',
            type:'mp3',freeTrialInfo:{start:0,end:30}}]});
    }));
    expect(await handleSongUrl(2650815712, '', 'hires', true)).toMatchObject({level:'standard', trial:true});
    expect(requested.filter(path => path.endsWith('/song/enhance/player/url/v1'))).toHaveLength(1);
});

// Offline regression for yesterday's 15–39 second URL-lookup complaints. The metadata
// endpoint ignores AbortSignal in this fixture to exercise the caller's hard deadline.
it('cancels hung optional QQ song detail and still resolves the requested quality', async () => {
    vi.useFakeTimers();
    try {
        const detail = vi.fn();
        const vkey = vi.fn();
        let detailSignal: AbortSignal | null | undefined;
        vi.stubGlobal('fetch', vi.fn((_url: string, options: RequestInit) => {
            const body = JSON.parse(String(options.body));
            if (body.songinfo) {
                detail(); detailSignal = options.signal;
                return new Promise<Response>(() => {});
            }
            vkey();
            return Promise.resolve(json({req_0:{data:{sip:['https://fixture.invalid/'], midurlinfo:[{filename:'M800SONG.mp3',purl:'fixture'}]}}}));
        }));
        const pending = handleQQSongUrl('SONG', '', 'high', '');
        await vi.advanceTimersByTimeAsync(1_199);
        expect(vkey).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(await pending).toMatchObject({url:'https://fixture.invalid/fixture', level:'exhigh'});
        expect(detail).toHaveBeenCalledTimes(1);
        expect(detailSignal?.aborted).toBe(true);
        expect(vkey).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
});

it('stops a hung QQ primary URL request within the shared 10-second budget', async () => {
    vi.useFakeTimers();
    try {
        let primarySignal: AbortSignal | null | undefined;
        const fetchMock = vi.fn((_url: string, options: RequestInit) => {
            const body = JSON.parse(String(options.body));
            if (body.songinfo) return Promise.resolve(json({}));
            primarySignal = options.signal;
            return new Promise<Response>(() => {});
        });
        vi.stubGlobal('fetch', fetchMock);
        const pending = handleQQSongUrl('SONG', 'MEDIA', 'high', '');
        const failed = expect(pending).rejects.toThrow('QQ_PLAYBACK_DEADLINE');
        await vi.advanceTimersByTimeAsync(10_000);
        await failed;
        expect(primarySignal?.aborted).toBe(true);
        expect(fetchMock).toHaveBeenCalledTimes(2); // metadata + one primary request, no retry
    } finally { vi.useRealTimers(); }
});

afterEach(() => vi.unstubAllGlobals());
