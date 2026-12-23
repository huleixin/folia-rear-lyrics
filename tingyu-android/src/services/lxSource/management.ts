import { getTingyuPlayback } from '../../platform/tingyuPlayback';
import { isAndroidNativeRuntime } from '../../utils/platform';
import { parseLxScript, validateCapabilities, validateRemoteUrl, type LxScript } from './contract';
import { lxHttp } from './http';
import { LxRuntime } from './client';
import { classifyLx, noteLx } from './diagnostics';
import { assertLxImportPermit, useLxSourceStore, type LxImportPermit } from '../../stores/useLxSourceStore';
import { readLxScriptCode } from './scriptFiles';

// src/services/lxSource/management.ts
export async function loadLxScriptUrl(input:string,signal?:AbortSignal) {
    const importUrl=validateRemoteUrl(input.trim());
    const response=await lxHttp(importUrl,{timeout:30000},signal??new AbortController().signal,true);
    try {
    if(response.statusCode<200||response.statusCode>=300)throw Error(`下载音源失败：服务器返回 HTTP ${response.statusCode}，请检查地址或稍后重试`);
    if(typeof response.body!=='string')throw Error('地址没有返回 JavaScript 文本');
    if(/^\s*<(?:!doctype|html|head|body)\b/i.test(response.body))throw Error('下载地址返回了网页内容而非 .js 音源脚本，请检查链接是否为直链');
    return {...parseLxScript(response.body),importUrl};
    } catch(error) {
        throw Object.assign(error instanceof Error?error:Error('脚本校验失败'),{diagnostic:response.diagnostic?{
            ...response.diagnostic,phase:response.statusCode>=200&&response.statusCode<300?'validation':'response',category:'import',httpStatus:response.statusCode,
        }:undefined});
    }
}
function raceAbort<T>(work:Promise<T>,signal?:AbortSignal):Promise<T> {
    if(!signal)return work;
    if(signal.aborted)return Promise.reject(signal.reason);
    return new Promise<T>((resolve,reject)=>{
        const onAbort=()=>reject(signal.reason);
        signal.addEventListener('abort',onAbort,{once:true});
        work.then(
            value=>{signal.removeEventListener('abort',onAbort);resolve(value);},
            error=>{signal.removeEventListener('abort',onAbort);reject(error);},
        );
    });
}
/** Validate the candidate in the runtime used for playback before saving it. */
export async function checkLxScript(script:Omit<LxScript,'capabilities'>,permit?:LxImportPermit,options?:{signal?:AbortSignal;timeoutMs?:number}) {
    const state=useLxSourceStore.getState();
    if(!state.extensionEnabled)throw Error('第三方音源扩展已关闭');
    if(options?.signal?.aborted)throw new DOMException('已取消导入','AbortError');
    const installed=state.scripts.some(s=>s.id===script.id&&s.code===script.code&&s.codeRef===script.codeRef);
    if(!installed){if(!permit)throw Error('请先确认实验性功能风险');assertLxImportPermit(permit);}
    const timeoutMs=Math.max(1000,Math.min(60000,options?.timeoutMs??60000));
    const code = await readLxScriptCode(script);
    if (options?.signal?.aborted) throw new DOMException('已取消导入','AbortError');
    if (permit) assertLxImportPermit(permit);
    const requestId=crypto.randomUUID();
    const native=isAndroidNativeRuntime()?getTingyuPlayback<{
        validateLxScript(value:typeof script & {requestId:string;timeoutMs:number}):Promise<{
            valid:boolean;reason?:string;capabilities?:unknown;updateAlert?:{log:string;updateUrl?:string};
        }>;
        cancelLxValidation(value:{requestId:string}):Promise<void>;
    }>():null;
    const runtime=native?null:new LxRuntime({...script,code},timeoutMs);
    const controller=new AbortController();
    const stop=(reason:Error)=>{
        controller.abort(reason);
        void native?.cancelLxValidation({requestId}).catch(()=>{});
        runtime?.stop(reason);
    };
    const onAbort=()=>stop(new DOMException('已取消导入','AbortError'));
    options?.signal?.addEventListener('abort',onAbort,{once:true});
    const unsubscribe=useLxSourceStore.subscribe(next=>{
        if(!next.extensionEnabled){stop(new Error('第三方音源扩展已关闭'));return;}
        if(permit)try{assertLxImportPermit(permit);}catch(error){stop(error as Error);}
    });
    try{
        const result=native
            ?await raceAbort(native.validateLxScript({...script,code,requestId,timeoutMs}),controller.signal).then(answer=>{
                if(!answer.valid)throw Error(`原生 JS 初始化失败：${answer.reason||'未知错误'}`);
                return {capabilities:validateCapabilities(answer.capabilities),updateAlert:answer.updateAlert??null};
            })
            :{capabilities:await runtime!.ready,updateAlert:runtime!.updateAlert};
        if(!useLxSourceStore.getState().extensionEnabled)throw Error('第三方音源扩展已关闭');
        if(options?.signal?.aborted)throw new DOMException('已取消导入','AbortError');
        if(permit)assertLxImportPermit(permit);
        return result;
    }catch(error){noteLx('import',classifyLx(error),error);throw error;}finally{options?.signal?.removeEventListener('abort',onAbort);unsubscribe();runtime?.stop();}
}
