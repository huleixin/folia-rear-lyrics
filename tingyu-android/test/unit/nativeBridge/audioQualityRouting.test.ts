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

it('asks NetEase directly, skips a refused tier and reports the returned level', async () => {
    const paths: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
        paths.push(new URL(String(url)).pathname);
        if (paths.length === 1) return json({code:200,data:[{code:-110,fee:1,url:null}]});
        return json({code:200,data:[{code:200,url:'https://stream.example/full',level:'lossless',type:'flac'}]});
    }));
    const response = await handleSongUrl(42,'MUSIC_U=fixture','hires');
    expect(response).toMatchObject({url:'https://stream.example/full',requestedQuality:'hires',level:'lossless',qualityFallbackReason:'entitlement'});
    expect(paths).toHaveLength(2);
    expect(paths.every(path => path.endsWith('/song/enhance/player/url/v1'))).toBe(true);
});

afterEach(() => vi.unstubAllGlobals());
