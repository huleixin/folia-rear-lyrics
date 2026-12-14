import { afterEach, expect, it, vi } from 'vitest';
import { createQishuiApi } from '../../../src/nativeBridge/api/qishui.js';

afterEach(() => vi.unstubAllGlobals());

it('resumes artist tracks from the opaque cursor independently of playlist paging', async () => {
    const cursors: string[] = [];
    vi.stubGlobal('fetch', async (input: any, init: any) => {
        if (String(input).includes('/client/token/get/')) return Response.json({ err_no: 0, client_token: 'fixture' });
        if (!String(input).includes('/artist/tracks/')) throw Error('unexpected API');
        const {cursor, count} = JSON.parse(init.body);
        cursors.push(cursor);
        const first = cursor === '0';
        const tracks = Array.from({length:count}, (_,i) => ({id:String((first ? 1 : 11) + i)}));
        return Response.json({err_no:0,data:{tracks, next_cursor:'opaque-next',has_more:first}});
    });
    const api = createQishuiApi({revision:1,get:()=>null,deviceId:'7123456789012345678'});
    const page = (offset:number) => api.request('artist_songs',{id:'12345',offset,limit:10});
    expect(await page(0)).toMatchObject({ok:true,data:{nextOffset:10,hasMore:true}});
    const second = await page(10) as any;
    expect(second.data.items[0].id).toBe('11');
    expect(second.data.hasMore).toBe(false);
    expect(cursors).toEqual(['0','opaque-next']);
});
