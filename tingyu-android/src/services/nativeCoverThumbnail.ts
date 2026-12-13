import { coverForScene, getOriginalCoverUrl, getSizedCoverUrl } from '../utils/coverUrl';
import { diagnosticEvent } from './diagnostics/diagnosticLog';
// src/services/nativeCoverThumbnail.ts
// Shared, bounded thumbnail cache for blob artwork. No WebView frame capture or external requests.
const covers=new Map<string,Promise<string>>();
const ready=new Map<string,string>();
const thumbnailQueue:(()=>void)[]=[];let activeThumbnails=0;
const pumpThumbnails=()=>{while(activeThumbnails<4&&thumbnailQueue.length){activeThumbnails++;thumbnailQueue.shift()!();}};
const thumbnailKey=(url:string,size:number)=>size===96?url:`${size}:${url}`;
export const peekNativeCoverThumbnail=(url:string,size=96)=>ready.get(thumbnailKey(url,size));
function encodeArtwork(source:CanvasImageSource, size:number, quality:number,height=size):Promise<string> {
    const canvas=document.createElement('canvas');
    canvas.width=size;canvas.height=height;
    const context=canvas.getContext('2d');
    if(!context)return Promise.resolve('');
    context.drawImage(source,0,0,size,height);
    // Blob encoding lets Chromium move the JPEG work off the JS task.
    if(typeof canvas.toBlob!=='function')return Promise.resolve(canvas.toDataURL('image/jpeg',quality));
    return new Promise(resolve=>{
        canvas.toBlob(blob=>{
            if(!blob){resolve('');return;}
            const reader=new FileReader();
            reader.onload=()=>resolve(typeof reader.result==='string'?reader.result:'');
            reader.onerror=reader.onabort=()=>resolve('');
            reader.readAsDataURL(blob);
        },'image/jpeg',quality);
    });
}
export function nativeCoverThumbnail(url:string,size=96):Promise<string> {
    const target=Math.min(600,Math.max(96,Math.round(size)));
    const key=thumbnailKey(url,target),cached=ready.get(key);if(cached)return Promise.resolve(cached);
    const existing=covers.get(key);if(existing)return existing;
    if(thumbnailQueue.length>=32)return Promise.resolve('');
    const source=getSizedCoverUrl(url,target);
    const task=new Promise<string>(resolve=>thumbnailQueue.push(()=>{void fetch(source).then(r=>r.blob()).then(async blob=>{
        // Local asset variants are small; do not upscale or distort a genuinely small/non-square picture.
        const image=await createImageBitmap(blob);
        let encoded:Promise<string>;
        try{
            const extent=Math.max(image.width||target,image.height||target);
            const scale=Math.min(1,target/extent);
            encoded=encodeArtwork(image,Math.max(1,Math.round((image.width||target)*scale)),.82,Math.max(1,Math.round((image.height||target)*scale)));
        }finally{image.close()}
        const result=await encoded;
        if(!result)return '';
        ready.set(key,result);while(ready.size>128)ready.delete(ready.keys().next().value!);
        return result;
    }).catch(()=> '').then(resolve).finally(()=>{activeThumbnails--;pumpThumbnails()})})).finally(()=>{if(covers.get(key)===task)covers.delete(key)});
    covers.set(key,task);pumpThumbnails();return task;
}

// ---------------------------------------------------------------------------
// 播放器封面的**统一解析入口**（专项修复：本地歌在完整播放页 / 通知里变成默认音符）。
//
// 本地曲库封面走 /__folia_cover/<assetId>（Service Worker 提供）或 blob:（封面缓存层），
// 两者都只在 WebView 内部有效。资料库列表和迷你播放器是 WebView DOM，能显示；
// 而原生 Compose 播放页、Media3 通知/媒体会话在 WebView 之外，拿这两种地址一律解码失败。
//
// 这里沿用上面同一套做法（fetch → 缩放 → data:image/jpeg），只是尺寸给播放器用的大图。
// data: 不依赖任何协议、进程或授权，WebView 与原生都能读；按封面 URL（含稳定的 assetId）
// 缓存，切歌时 URL 变化自然换图，不会残留上一首。url 本身不是 Web 管理地址时原样返回，
// 在线 CDN 封面完全不受影响。
// ---------------------------------------------------------------------------
const PLAYER_ARTWORK_SIZE=320;
const PLAYER_ARTWORK_QUALITY=.72;
const PLAYER_ARTWORK_CACHE_LIMIT=24;
const playerInflight=new Map<string,Promise<string>>();
const playerReady=new Map<string,string>();
const playerListeners=new Set<(url:string)=>void>();

/** 只在 WebView 内可解析、原生拿不到的封面地址。 */
export const isWebManagedArtworkUrl=(url:string|null|undefined):url is string=>{
    if(!url)return false;
    if(url.startsWith('blob:'))return true;
    if(url.startsWith('folia-cover://'))return true;
    try{
        const parsed=new URL(url,typeof location==='undefined'?'http://localhost':location.href);
        return parsed.origin===(typeof location==='undefined'?'http://localhost':location.origin)
            && parsed.pathname.startsWith('/__folia_cover/');
    }catch{return false;}
};

/** 同步读已解析好的原生可读封面；没有就返回空串。 */
export const peekNativePlayerArtwork=(url:string):string=>playerReady.get(url)??'';

/** 解析完成通知：各消费方据此重推一次自己的 payload。 */
export const subscribeNativePlayerArtwork=(listener:(url:string)=>void):(()=>void)=>{
    playerListeners.add(listener);
    return()=>{playerListeners.delete(listener)};
};

/** 异步把 WebView 封面转成原生可读的 data:。失败返回空串，调用方保留原地址。 */
export const prewarmNativePlayerArtwork=(url:string):Promise<string>=>{
    const cached=playerReady.get(url);if(cached)return Promise.resolve(cached);
    const existing=playerInflight.get(url);if(existing)return existing;
    // Never evict a running task: that permits duplicate decodes and unbounded allocations.
    if(playerInflight.size>=4)return Promise.resolve('');
    const task=(async()=>{
        const response=await fetch(url);
        const blob=await response.blob();
        let result='';
        try{
            const bitmap=await createImageBitmap(blob,{
                resizeWidth:PLAYER_ARTWORK_SIZE,resizeHeight:PLAYER_ARTWORK_SIZE,resizeQuality:'medium',
            });
            let encoded:Promise<string>;
            try{encoded=encodeArtwork(bitmap,PLAYER_ARTWORK_SIZE,PLAYER_ARTWORK_QUALITY)}finally{bitmap.close()}
            result=await encoded;
        }catch{
            // 少数 WebView 没有 createImageBitmap：退回 <img> 解码，仍是同源 blob，canvas 不会被污染。
            const objectUrl=URL.createObjectURL(blob);
            try{
                const image=new Image();image.src=objectUrl;
                await new Promise<void>((resolve,reject)=>{
                    image.onload=()=>resolve();image.onerror=()=>reject(new Error('cover-decode-failed'));
                });
                result=await encodeArtwork(image,PLAYER_ARTWORK_SIZE,PLAYER_ARTWORK_QUALITY);
            }finally{URL.revokeObjectURL(objectUrl)}
        }
        if(!result)return '';
        playerReady.set(url,result);
        while(playerReady.size>PLAYER_ARTWORK_CACHE_LIMIT){
            playerReady.delete(playerReady.keys().next().value!);
        }
        playerListeners.forEach(listener=>{try{listener(url)}catch{/* 一个消费方失败不影响其它 */}});
        return result;
    })().catch(()=>'');
    playerInflight.set(url,task);
    void task.finally(()=>{if(playerInflight.get(url)===task)playerInflight.delete(url)});
    return task;
};

/**
 * 同步解析：所有需要把封面交给原生的地方都走这里。
 * 首次尚未解析完时先返回原地址（WebView 侧仍可用），解析完成后由
 * subscribeNativePlayerArtwork 触发重推，下一次就是 data:。
 */
export const resolveNativePlayerArtwork=(url:string|null|undefined):string=>{
    if(!url)return '';
    if(!isWebManagedArtworkUrl(url))return url;
    const cached=peekNativePlayerArtwork(url);
    if(cached)return cached;
    void prewarmNativePlayerArtwork(url);
    return url;
};

// Origin bytes only for the current visible high-detail image. No canvas, no guessed resolution.
type OriginalArtworkPort={stageNativeArtwork:(payload:{bytesBase64:string})=>Promise<{url?:string;width?:number;height?:number}>};
const originalReady=new Map<string,string>(),originalInflight=new Map<string,Promise<string>>();
let originalGeneration=0;
export const clearNativeOriginalArtwork=()=>{originalGeneration++;originalReady.clear();};
const originalKey=(source:string)=>getOriginalCoverUrl(source);
const originalPort=():OriginalArtworkPort|undefined=>{
    if(typeof window==='undefined')return;
    const c=(window as unknown as {Capacitor?:{getPlatform?:()=>string;Plugins?:{FoliaNative?:OriginalArtworkPort}}}).Capacitor;
    const port=c?.getPlatform?.()==='android'?c.Plugins?.FoliaNative:undefined;
    return typeof port?.stageNativeArtwork==='function'?port:undefined;
};
export const peekNativeOriginalArtwork=(source:string):string=>{
    const key=originalKey(source),url=originalReady.get(key);
    if(url){originalReady.delete(key);originalReady.set(key,url);}
    return url??'';
};
const blobBase64=(blob:Blob)=>new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();reader.onerror=reader.onabort=()=>reject(Error('artwork read failed'));
    reader.onload=()=>resolve(String(reader.result).split(',')[1]??'');reader.readAsDataURL(blob);
});
export function prewarmNativeOriginalArtwork(source:string):Promise<string>{
    const port=originalPort();
    if(!port||!isWebManagedArtworkUrl(source))return Promise.resolve('');
    const key=originalKey(source),hit=peekNativeOriginalArtwork(key);if(hit)return Promise.resolve(hit);
    const work=originalInflight.get(key);if(work)return work;
    if(originalInflight.size>=2)return Promise.resolve('');
    const started=performance.now(),generation=originalGeneration;
    const task=(async()=>{
        const response=await fetch(key);if(!response.ok)return '';
        const blob=await response.blob();
        if(!blob.size||blob.size>6*1024*1024||blob.type&&!blob.type.startsWith('image/'))return '';
        const bytesBase64=await blobBase64(blob);if(!bytesBase64||generation!==originalGeneration)return '';
        const result=await port.stageNativeArtwork({bytesBase64});
        const uri=result.url;if(generation!==originalGeneration)return '';
        if(typeof uri!=='string'||!/^content:\/\/io\.github\.huleixin\.tingyu\.artwork\/local\/[0-9a-f]{64}$/.test(uri)
            ||!(Number(result.width)>0&&Number(result.height)>0))return '';
        originalReady.set(key,uri);while(originalReady.size>8)originalReady.delete(originalReady.keys().next().value!);
        diagnosticEvent('perf','info','cover-native-original',{width:result.width,height:result.height,bytes:blob.size,upgraded:true,elapsedMs:Math.round(performance.now()-started)});
        playerListeners.forEach(listener=>{try{listener(source)}catch{/* Independent presentation listeners. */}});
        return uri;
    })().catch(()=> '').finally(()=>{if(originalInflight.get(key)===task)originalInflight.delete(key)});
    originalInflight.set(key,task);return task;
}
/** Visible player only; notification/queue retain the small preview function above. */
export function resolveNativeDisplayArtwork(source:string|null|undefined,preview?:string|null):string{
    if(!source)return resolveNativePlayerArtwork(preview);
    if(!isWebManagedArtworkUrl(source))return coverForScene(source,'player');
    return peekNativeOriginalArtwork(source)||resolveNativePlayerArtwork(preview||source);
}
