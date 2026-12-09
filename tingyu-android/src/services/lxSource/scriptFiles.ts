import { LX_MAX_SCRIPT_BYTES, type LxScript } from './contract';

// Keep the script list and consent state in the existing settings store. Bodies are loaded on demand.
let database: Promise<IDBDatabase> | undefined;
function openFiles() {
    if (!database) {
        database = new Promise<IDBDatabase>((resolve, reject) => {
            const request = indexedDB.open('tingyu-lx-script-files', 1);
            request.onupgradeneeded = () => request.result.createObjectStore('scripts');
            request.onerror = () => reject(new Error('无法打开音源存储'));
            request.onblocked = () => reject(new Error('音源存储暂时被占用'));
            request.onsuccess = () => resolve(request.result);
        });
        void database.catch(() => { database = undefined; });
    }
    return database;
}

export async function storeLxScriptCode(code: string): Promise<string> {
    const bytes = new TextEncoder().encode(code);
    if (!bytes.length || bytes.length > LX_MAX_SCRIPT_BYTES) throw new Error('音源脚本必须在 5 MiB 以内');
    const ref = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), byte => byte.toString(16).padStart(2, '0')).join('');
    const db = await openFiles();
    await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction('scripts', 'readwrite');
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(new Error('无法保存音源脚本，请检查可用存储空间'));
        transaction.objectStore('scripts').put(code, ref);
    });
    return ref;
}

export async function readLxScriptCode(script: Pick<LxScript, 'code' | 'codeRef'>): Promise<string> {
    if (!script.codeRef) return script.code;
    const db = await openFiles();
    return new Promise((resolve, reject) => {
        const request = db.transaction('scripts').objectStore('scripts').get(script.codeRef!);
        request.onsuccess = () => typeof request.result === 'string' ? resolve(request.result) : reject(new Error('脚本文件已丢失，请重新导入'));
        request.onerror = () => reject(new Error('无法读取音源脚本'));
    });
}

export async function removeUnusedLxScriptCode(ref: string, isReferenced: (ref: string) => boolean): Promise<void> {
    const db = await openFiles();
    if (!isReferenced(ref)) db.transaction('scripts', 'readwrite').objectStore('scripts').delete(ref);
}
