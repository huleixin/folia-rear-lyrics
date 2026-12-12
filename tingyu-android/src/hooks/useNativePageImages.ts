import { navigationMark } from '../services/navigationTiming';
import { useEffect, useMemo, useState } from 'react';
import type { NativePageModel } from '../types/nativePages';
import type { NativeSettingsFlow } from '../types/nativeSettingsDocument';
import { useStableNativeData } from './useStableNativeData';
import { NATIVE_FIRST } from '../services/nativePages';
import { nativeCoverThumbnail, peekNativeCoverThumbnail, prewarmNativeOriginalArtwork, peekNativeOriginalArtwork } from '../services/nativeCoverThumbnail';
import { getDevicePerformanceTier } from '../utils/stageQualityRuntime';
// src/hooks/useNativePageImages.ts
const flowImages=(flow:NativeSettingsFlow|undefined):string[]=>flow
    ?[...flow.nodes.filter(node=>node.kind==='image').map(node=>node.value??''),...flowImages(flow.modal)]:[];
function mapFlowImages(flow:NativeSettingsFlow|undefined,image:(url:string)=>string):NativeSettingsFlow|undefined{
    if(!flow)return flow;
    return {...flow,nodes:flow.nodes.map(node=>node.kind==='image'&&isWebManagedArtwork(node.value)?{...node,value:image(node.value)}:node),modal:mapFlowImages(flow.modal,image)};
}
export function isWebManagedArtwork(url:string|undefined):url is string {
    if(!url)return false;
    if(url.startsWith('blob:'))return true;
    // Never parse potentially large, inline data URIs as relative cover paths.
    if(url.startsWith('data:'))return false;
    try{const parsed=new URL(url,location.href);return parsed.origin===location.origin&&parsed.pathname.startsWith('/__folia_cover/');}catch{return false;}
}
export function useNativePageImages(model:NativePageModel|null,active:boolean):NativePageModel|null {
    const [images,setImages]=useState<Record<string,string>>({});
    // model 为 null 表示「数据未就绪、暂不发包」：url 收集与最终替换都安全空过，
    // hook 顺序不能变（model 会在水合完成后 null→非 null 翻转）。
    const targets=useStableNativeData(useMemo(()=>{
        if(!model)return {} as Record<string,number>;
        const result:Record<string,number>={};
        const add=(url:string|undefined,size:number)=>{if(isWebManagedArtwork(url))result[url]=Math.max(size,result[url]??0);};
        const pixels=(typeof window==='undefined'?390:window.innerWidth)*.29*(typeof window==='undefined'?1:window.devicePixelRatio||1);
        const cardSize=pixels>500?600:pixels>300?500:300;
        for(const section of model.sections){
            for(const item of section.items??[])add(item.image,section.layout==='rows'?160:cardSize);
            // Only the single actual detail header requests original bytes; no whole-page/queue high staging.
            add(section.image,800);add(section.creatorImage,300);
        }
        for(const url of [...(model.document?.paints.map(paint=>paint.image)??[]),...flowImages(model.document?.flow)])add(url,96);
        return result;
    },[model]));
    const urls=useStableNativeData(useMemo(()=>Object.keys(targets),[targets]));
    const peek=(url:string)=>targets[url]===800?peekNativeOriginalArtwork(url)||peekNativeCoverThumbnail(url,600):peekNativeCoverThumbnail(url,targets[url]??96);
    useEffect(()=>{
        if(!NATIVE_FIRST||!active)return;
        const list=urls;if(!list.length)return;
        if(list.every(url=>Boolean(peek(url))))return;
        navigationMark('native-thumbnail-batch-start');const started=performance.timeOrigin+performance.now();
        let alive=true,timer=0,changed=false;const resolved:Record<string,string>={};
        const failed=new Set<string>();
        const publish=()=>{
            timer=0;
            if(!alive||!changed)return;
            changed=false;
            setImages({...resolved});
        };
        // Work follows model order. The shared device tier limits speculative list decoding.
        const process=(batch:string[]):Promise<void>=>{
            let index=0;
            const tier=getDevicePerformanceTier();
            const slots=tier==='low'?1:tier==='balanced'?2:4;
            const worker=async()=>{while(alive&&index<batch.length){const url=batch[index++];const size=targets[url]??96;const value=peek(url)||(size===800?await prewarmNativeOriginalArtwork(url)||await nativeCoverThumbnail(url,600):await nativeCoverThumbnail(url,size));
                if(!value){failed.add(url);continue}
                resolved[url]=value;
                changed=true;
                // Coalesce arrivals without making a fast cover wait for every slow cover in the page.
                if(alive&&!timer)timer=window.setTimeout(publish,48);
            }};
            return Promise.all(Array.from({length:Math.min(slots,batch.length)},worker)).then(()=>{});
        };
        void process(list).then(()=>{navigationMark('native-thumbnail-batch-end',started);clearTimeout(timer);publish()});
        // 封面失败自动恢复（2026-11-06 首页封面专项）：冷启动 Service Worker 未认领页面或
        // 封面资产尚未写入时首批 fetch 会落空。controllerchange 与封面落库事件是有界的真实
        // 就绪信号 —— 只对失败项补一轮（nativeCoverThumbnail 按 URL 合并请求并缓存，成功后
        // 自然命中）；成功项绝不重解，无固定延迟轮询，不整页刷新。
        const retry=()=>{
            if(!alive||!failed.size)return;
            const targets=[...failed].filter(url=>!resolved[url]);failed.clear();
            if(!targets.length)return;
            navigationMark('native-thumbnail-retry');
            void process(targets).then(()=>{clearTimeout(timer);publish()});
        };
        const container=typeof navigator==='undefined'?undefined:navigator.serviceWorker;
        container?.addEventListener?.('controllerchange',retry);
        if(typeof window!=='undefined')window.addEventListener('folia-local-music-updated',retry);
        return()=>{alive=false;clearTimeout(timer);container?.removeEventListener?.('controllerchange',retry);
            if(typeof window!=='undefined')window.removeEventListener('folia-local-music-updated',retry);};
    },[urls,targets,active]);
    return useMemo(()=>{if(!model)return model;if(!urls.length)return model;
    // The first pass already validated each managed URL (including origin).
    const managed=(url:string|undefined):url is string=>!!url&&Object.hasOwn(targets,url);
    const image=(url:string)=>peek(url)||images[url]||'';
    return {...model,document:model.document?{...model.document,flow:mapFlowImages(model.document.flow,image),paints:model.document.paints.map(paint=>managed(paint.image)?{...paint,image:image(paint.image)}:paint)}:undefined,
        sections:model.sections.map(section=>({...section,image:managed(section.image)?image(section.image):section.image,creatorImage:managed(section.creatorImage)?image(section.creatorImage):section.creatorImage,items:section.items?.map(item=>
        managed(item.image)?{...item,image:image(item.image)}:item)}))};
    },[model,images,urls,targets]);
}
