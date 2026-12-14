import { useLxSourceStore } from '../../stores/useLxSourceStore';
import { createLxPlaybackRuntime, type LxPlaybackRuntime } from './client';
import type { LxScript, LxCapabilities } from './contract';
import { noteLx } from './diagnostics';
import { readLxScriptCode } from './scriptFiles';

// Never mutate activeId to try another script. Each script has an isolated runtime.
const sessions = new Map<string, { runtime: LxPlaybackRuntime; revision: number; calls: number; timer?: ReturnType<typeof setTimeout> }>();
useLxSourceStore.subscribe(state => {
    for (const [id, session] of sessions) if (session.revision !== state.revision) {
        clearTimeout(session.timer); session.runtime.stop(); sessions.delete(id);
    }
});
export async function withLxRuntime<T>(
    work: (active: LxPlaybackRuntime, state: ReturnType<typeof useLxSourceStore.getState>, current: () => void) => Promise<T>,
    script?: LxScript,
    recovery = 0,
): Promise<T | null> {
    const state = useLxSourceStore.getState();
    if (!state.extensionEnabled) return null;
    script ??= state.scripts.find(s => s.id === state.activeId);
    if (!script || script.disabled) return null;
    let session = sessions.get(script.id);
    if (!session || session.runtime.isClosed || session.revision !== state.revision) {
        session?.runtime.stop();
        const code = await readLxScriptCode(script);
        if (useLxSourceStore.getState().revision !== state.revision) throw new DOMException('Audio source changed', 'AbortError');
        const existing = sessions.get(script.id);
        session = existing && !existing.runtime.isClosed && existing.revision === state.revision ? existing
            : { runtime: createLxPlaybackRuntime({...script,code}), revision: state.revision, calls: 0 };
        sessions.set(script.id, session);
    }
    const id = script.id, live = session;
    noteLx('runtime-use','init',`script=${id} state=executing calls=${live.calls+1}`);
    clearTimeout(live.timer); live.calls++;
    const current = () => { if (useLxSourceStore.getState().revision !== state.revision) throw new DOMException('Audio source changed', 'AbortError'); };
    try { return await work(live.runtime, state, current); } catch (error) {
        current();
        // A native owner may have reclaimed a borrowed VM. Retry only that closed
        // environment once, within the caller's existing whole-track deadline.
        if (recovery === 0 && live.runtime.isClosed && (error as Error)?.name !== 'AbortError') {
            noteLx('runtime-recover','init',`script=${id} reason=closed attempt=1`);
            if (sessions.get(id) === live) sessions.delete(id);
            return await withLxRuntime(work, script, 1);
        }
        throw error;
    } finally {
        if (--live.calls === 0) live.timer = setTimeout(() => {
            if (!live.calls) { noteLx('runtime-release','init',`script=${id} reason=idle`); live.runtime.stop(); if (sessions.get(id) === live) sessions.delete(id); }
        }, 30000);
    }
}

/** A failed initialization terminates its worker and HTTP calls instead of leaking behind a timeout. */
export async function waitForLxReady(runtime:LxPlaybackRuntime,timeoutMs:number):Promise<LxCapabilities>{
    if(timeoutMs<=0)throw Error('音源初始化超时');
    let timer:ReturnType<typeof setTimeout>|undefined;
    try{return await Promise.race([runtime.ready,new Promise<never>((_resolve,reject)=>{
        timer=setTimeout(()=>{const error=Error('音源初始化超时');runtime.stop(error);reject(error);},timeoutMs);
    })]);}finally{clearTimeout(timer);}
}

/** Release a failed idle candidate without touching another in-flight request or the native audio proxy. */
export function releaseIdleLxRuntime(id:string) {
    const live=sessions.get(id);
    if(!live||live.calls)return;
    clearTimeout(live.timer);sessions.delete(id);live.runtime.stop();
}
