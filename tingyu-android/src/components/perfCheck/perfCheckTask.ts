import type { CpuProbeResult } from '../../utils/frameTimingDiagnostics';

export class PerfCheckCancelled extends Error {
    constructor() {
        super('performance check cancelled');
        this.name = 'PerfCheckCancelled';
    }
}

export function isPerfCheckCancelled(error: unknown): boolean {
    if (error instanceof PerfCheckCancelled) return true;
    if (error instanceof Error && (error.name === 'AbortError' || error.name === 'PerfCheckCancelled')) return true;
    return typeof DOMException !== 'undefined' && error instanceof DOMException && error.name === 'AbortError';
}

/** A stage must finish even if the bridge or frame channel stops sending callbacks. */
export function perfStage<T>(name: string, ms: number, signal: AbortSignal, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
    if (signal.aborted) return Promise.reject(new PerfCheckCancelled());
    return new Promise((resolve, reject) => {
        const controller = new AbortController();
        let settled = false;
        const finish = (error?: unknown, value?: T) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            signal.removeEventListener('abort', cancel);
            if (error) {
                controller.abort();
                reject(error);
            } else {
                resolve(value as T);
            }
        };
        const cancel = () => finish(new PerfCheckCancelled());
        const timer = setTimeout(() => finish(Error(`${name}超时`)), ms);
        signal.addEventListener('abort', cancel, { once: true });
        Promise.resolve().then(() => {
            if (controller.signal.aborted) throw new PerfCheckCancelled();
            return work(controller.signal);
        }).then(value => finish(undefined, value), error => finish(error));
    });
}

export function createPerfCpu(signal: AbortSignal) {
    let worker: Worker | undefined;
    let pending = false;
    const terminateWorker = () => {
        if (worker) {
            worker.onmessage = null;
            worker.onerror = null;
            worker.onmessageerror = null;
            worker.terminate();
            worker = undefined;
        }
    };
    const dispose = () => {
        signal.removeEventListener('abort', dispose);
        terminateWorker();
    };
    if (!signal.aborted) signal.addEventListener('abort', dispose, { once: true });

    return {
        async run(budget = 45, stepSignal?: AbortSignal): Promise<CpuProbeResult> {
            if (signal.aborted || stepSignal?.aborted) throw new PerfCheckCancelled();
            if (pending) throw Error('检测计算任务重复');
            pending = true;
            const combined = new AbortController();
            const relay = () => combined.abort();
            signal.addEventListener('abort', relay, { once: true });
            stepSignal?.addEventListener('abort', relay, { once: true });
            try {
                return await perfStage('计算检测', 5000, combined.signal, child => new Promise((resolve, reject) => {
                    if (typeof Worker === 'undefined') {
                        reject(Error('检测计算环境无法启动'));
                        return;
                    }
                    try {
                        if (!worker) {
                            worker = new Worker(new URL('./perfCheckCpu.worker.ts', import.meta.url), { type: 'module' });
                            signal.addEventListener('abort', dispose, { once: true });
                        }
                    } catch {
                        terminateWorker();
                        reject(Error('检测计算环境无法启动'));
                        return;
                    }
                    const instance = worker;
                    const cleanup = () => {
                        instance.onmessage = null;
                        instance.onerror = null;
                        instance.onmessageerror = null;
                        child.removeEventListener('abort', abort);
                    };
                    const abort = () => {
                        cleanup();
                        terminateWorker();
                        reject(new PerfCheckCancelled());
                    };
                    child.addEventListener('abort', abort, { once: true });
                    instance.onmessage = event => { cleanup(); resolve(event.data as CpuProbeResult); };
                    instance.onmessageerror = () => { cleanup(); terminateWorker(); reject(Error('检测计算数据异常')); };
                    instance.onerror = () => { cleanup(); terminateWorker(); reject(Error('检测计算环境无法启动')); };
                    try {
                        instance.postMessage(budget);
                    } catch {
                        cleanup();
                        terminateWorker();
                        reject(Error('检测计算环境无法启动'));
                    }
                }));
            } finally {
                pending = false;
                signal.removeEventListener('abort', relay);
                stepSignal?.removeEventListener('abort', relay);
            }
        },
        dispose,
    };
}
