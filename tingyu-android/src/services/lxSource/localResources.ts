import { selectedLxScript } from './selection';
import type { SongResult, LyricData } from '../../types';
import { createProviderSongMetadata } from '../../utils/songMetadata';
import { useLxSourceStore } from '../../stores/useLxSourceStore';
import { parseLyricsAsync } from '../../utils/lyrics/workerClient';
import { withLxRuntime } from './session';
import { validateRemoteUrl } from './contract';
import { noteLx, classifyLx } from './diagnostics';
import { isAndroidNativeRuntime } from '../../utils/platform';
import { lxHttp } from './http';

// src/services/lxSource/localResources.ts
async function resolveCover(value: string): Promise<string | null> {
    const url = validateRemoteUrl(value);
    if (!isAndroidNativeRuntime()) return url;
    const response = await lxHttp(url, { binary: true, timeout: 5000 }, new AbortController().signal);
    const type = Object.entries(response.headers).find(([key]) => key.toLowerCase() === 'content-type')?.[1]
        .split(';')[0].trim().toLowerCase();
    if (response.statusCode !== 200 || !type || !['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(type)
        || !Array.isArray(response.body) || response.body.length === 0) return null;
    const bytes = Uint8Array.from(response.body);
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 8192) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    }
    return `data:${type};base64,${btoa(binary)}`;
}

/** Optional fallback for local files. No file path, file bytes, or application credentials leave the host. */
export async function resolveLxLocalResources(song:SongResult,needs:{lyric:boolean;pic:boolean}):Promise<{lyrics:LyricData|null;coverUrl:string|null}> {
    const empty={lyrics:null,coverUrl:null};
    const state=useLxSourceStore.getState(),script=selectedLxScript();
    if(!script?.capabilities.local || !needs.lyric&&!needs.pic)return empty;
    try{return await withLxRuntime(async(active,_state,current)=>{
        const caps=await active.ready;current();const actions=caps.local?.actions??[];
        const metadata=createProviderSongMetadata(song),seconds=Math.round(metadata.durationMs/1000);
        const musicInfo={id:String(song.id),source:'local',name:song.name,singer:metadata.artists.map(a=>a.name).join('、'),interval:`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`,meta:{albumName:metadata.album.name}};
        let lyrics:LyricData|null=null,coverUrl:string|null=null;
        if(needs.lyric&&actions.includes('lyric')){
            try{
                const value=await active.request({source:'local',action:'lyric',info:{musicInfo}}) as {lyric?:string;tlyric?:string;rlyric?:string;lxlyric?:string};current();
                if(typeof value?.lyric==='string')lyrics=await parseLyricsAsync(value.lxlyric?'awlrc':'lrc',value.lxlyric||value.lyric,value.tlyric||undefined,undefined,value.rlyric||undefined);
            }catch(error){noteLx('local-lyric',classifyLx(error),error);}
        }
        if(needs.pic&&actions.includes('pic')){
            try{const value=await active.request({source:'local',action:'pic',info:{musicInfo}});current();if(typeof value==='string')coverUrl=await resolveCover(value);}catch(error){noteLx('local-pic',classifyLx(error),error);}
        }
        current();return {lyrics,coverUrl};
    })??empty;}catch(error){noteLx('local-resource',classifyLx(error),error);return empty;}
}
