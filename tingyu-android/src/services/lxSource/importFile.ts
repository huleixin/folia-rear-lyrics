import { getFoliaNative } from '../../platform/foliaNative';
import { isAndroidNativeRuntime } from '../../utils/platform';
import { LX_MAX_SCRIPT_BYTES, parseLxScript } from './contract';

// src/services/lxSource/importFile.ts
const native = getFoliaNative<{pickLxSourceFile(): Promise<{cancelled?: boolean; name?: string; text?: string;archive?:string}>;pasteLxSource():Promise<{cancelled?:boolean;text?:string}>}>();
export interface PickLxScriptOptions {
    signal?: AbortSignal;
    onPicked?: () => void;
    onArchive?: (entries:LxFile[])=>void;
}
function abortError() {
    return new DOMException('已取消导入', 'AbortError');
}
function withAbort<T>(work: Promise<T>, signal?: AbortSignal, timeoutMs = 120000): Promise<T> {
    if (signal?.aborted) return Promise.reject(abortError());
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('文件读取超时，请重试')), timeoutMs);
        const onAbort = () => { clearTimeout(timer); reject(abortError()); };
        signal?.addEventListener('abort', onAbort, { once: true });
        work.then(
            value => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); resolve(value); },
            error => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); reject(error); },
        );
    });
}
export interface LxFile {name:string;text:string}
const accepted=(name:string)=>!!name&&(!name.includes('.')||/\.(?:js|txt)$/i.test(name));

export async function pasteLxScript(signal?:AbortSignal){
    const result=isAndroidNativeRuntime()?await withAbort(native.pasteLxSource(),signal)
        :{text:await withAbort(navigator.clipboard.readText(),signal),cancelled:false};
    if(result.cancelled)return null;
    if(!result.text)throw Error('请粘贴 LX 脚本文本');
    return parseLxScript(result.text);
}

async function archive(bytes:Uint8Array,options?:PickLxScriptOptions) {
    if(!options?.onArchive)throw Error('ZIP 批量导入请使用新增音源入口');
    const {listLxArchive}=await import('./archive');
    const files=await listLxArchive(bytes,options.signal);
    if(options.signal?.aborted)throw abortError();
    options.onArchive(files);
    return null;
}

/** Native actions cannot activate an HTML file input. SAF needs no storage permission. */
export async function pickLxScript(options?: PickLxScriptOptions) {
    if (options?.signal?.aborted) throw abortError();
    if (isAndroidNativeRuntime()) {
        const result = await withAbort(native.pickLxSourceFile(), options?.signal);
        if (result.cancelled) return null;
        options?.onPicked?.();
        if(result.archive!=null)return archive(Uint8Array.from(atob(result.archive),v=>v.charCodeAt(0)),options);
        if (!accepted(result.name??'') || typeof result.text !== 'string') throw new Error('请选择 JS、TXT、无扩展名文本或 ZIP');
        return parseLxScript(result.text);
    }
    // Open synchronously within the browser click's user activation, before awaiting anything.
    const file = await withAbort(new Promise<File | null>(resolve => {
        const input = document.createElement('input');
        input.type = 'file';
        input.onchange = () => resolve(input.files?.[0] ?? null);
        input.addEventListener('cancel', () => resolve(null), {once: true});
        input.click();
    }), options?.signal);
    if (!file) return null;
    options?.onPicked?.();
    if (file.size > LX_MAX_SCRIPT_BYTES) throw new Error('音源脚本不能超过 5 MiB');
    if(/\.zip$/i.test(file.name))return archive(new Uint8Array(await file.arrayBuffer()),options);
    if(!accepted(file.name))throw Error('请选择 JS、TXT、无扩展名文本或 ZIP');
    return parseLxScript(file.arrayBuffer?new TextDecoder('utf-8',{ignoreBOM:true,fatal:true}).decode(await file.arrayBuffer()):await file.text());
}
