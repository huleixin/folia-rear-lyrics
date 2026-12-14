import type { SongResult } from '../../types';
import { getPlaybackSourceRef } from '../../utils/appPlaybackGuards';
import { getProviderSongMetadata } from '../onlineMusic/songMetadata';
import { LX_STANDARD_QUALITIES, normalizeLxQualityKey, type LxQuality, type LxCapability } from './contract';
import { lxPlatformFor } from './selection';

// src/services/lxSource/musicInfo.ts
// A script describes its service, never the contents of an individual recording.
function catalogQualities(data:Record<string,unknown>) {
    const entries=new Map<LxQuality,Record<string,unknown>>();
    function add(key:unknown,item:unknown){
        const type=normalizeLxQualityKey(key);
        if(!type||!item)return;
        const fields=typeof item==='object'&&!Array.isArray(item)?item:{};
        entries.set(type,{...entries.get(type),...fields,type});
    }
    for(const list of [data.qualitys,data.types])if(Array.isArray(list))
        for(const item of list)add(typeof item==='string'?item:item?.type,item);
    for(const map of [data._qualitys,data._types])if(map&&typeof map==='object'&&!Array.isArray(map))
        for(const [key,item] of Object.entries(map))add(key,item);
    return {types:[...entries.values()],qualityMap:Object.fromEntries(entries)};
}

export function recordingAttempts(attempts:LxQuality[],declared:Record<string,unknown>,automatic:boolean) {
    if(!automatic)return attempts;
    const ordinary=(q:LxQuality)=>LX_STANDARD_QUALITIES.some(key=>key===q);
    // A partial catalog with no matching tiers still permits bounded probing.
    if(!attempts.some(q=>ordinary(q)&&declared[q]))return attempts;
    return attempts.filter(q=>!ordinary(q)||declared[q]);
}

// Translate the selected catalog record, never the queue record of another platform.
export function buildLxMusicInfo(song:SongResult,source:string,_capability:LxCapability) {
    const ref=getPlaybackSourceRef(song);
    if(ref.kind!=='online')throw Error('歌曲平台信息无效');
    if(lxPlatformFor(ref.providerId)!==source)throw Error('歌曲 ID 与来源平台不一致');
    const metadata=getProviderSongMetadata(song),data=ref.providerData??{};
    const seconds=Math.round(metadata.durationMs/1000);
    const numericWy=source==='wy'&&/^\d+$/.test(ref.mediaId)&&Number.isSafeInteger(Number(ref.mediaId));
    const songmid=data.songMid||data.songmid||(numericWy?Number(ref.mediaId):ref.mediaId),songId=data.songId||(source==='wy'?songmid:source==='tx'&&typeof song.id==='number'?song.id:ref.mediaId);
    const albumId=data.albumId||data.albumMid||metadata.album.id;
    const strMediaMid=data.strMediaMid||data.mediaMid||songmid;
    const hash=data.hash||ref.mediaId;
    const {types,qualityMap}=catalogQualities(data);
    return {...data,id:ref.mediaId,name:song.name,singer:metadata.artists.map(a=>a.name).join('、'),source,
        songmid,songId,strMediaMid,albumId,albumMid:data.albumMid,hash,copyrightId:data.copyrightId,
        interval:`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`,albumName:metadata.album.name,
        img:metadata.coverUrl??'',types,_types:qualityMap,typeUrl:{},
        meta:{songId:source==='tx'?songmid:songId,id:source==='tx'?songId:undefined,albumName:metadata.album.name,picUrl:metadata.coverUrl,qualitys:types,_qualitys:qualityMap,
            hash,strMediaMid,albumMid:data.albumMid,albumId,copyrightId:data.copyrightId,
            lrcUrl:data.lrcUrl,mrcUrl:data.mrcUrl,trcUrl:data.trcUrl}};
}
