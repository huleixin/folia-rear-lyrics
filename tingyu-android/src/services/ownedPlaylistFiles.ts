// src/services/ownedPlaylistFiles.ts
import { isAndroidNativeRuntime } from '../utils/platform';
import { getFoliaNative } from '../platform/foliaNative';
import { pickNativeSettingsFiles } from './nativeSettingsFilePicker';
import { prewarmNativePlayerArtwork } from './nativeCoverThumbnail';

const coverDataUrls = new WeakMap<Blob, string>();
const coverDataTasks = new WeakMap<Blob, Promise<string>>();

export function peekOwnedCoverDataUrl(blob?: Blob): string | undefined {
    return blob ? coverDataUrls.get(blob) : undefined;
}

/** Converts a stored custom cover Blob into a data URL so Compose AsyncImage can decode it without blob: scheme issues. */
export function readOwnedCoverDataUrl(blob?: Blob): Promise<string> {
    if (!blob) return Promise.resolve('');
    const cached = coverDataUrls.get(blob);
    if (cached) return Promise.resolve(cached);
    const pending = coverDataTasks.get(blob);
    if (pending) return pending;
    const task = (async () => {
        let dataUrl = '';
        if (typeof FileReader !== 'undefined') {
            dataUrl = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
                reader.onerror = () => reject(reader.error ?? new Error('cover-read-failed'));
                reader.readAsDataURL(blob);
            });
        } else {
            const bytes = new Uint8Array(await blob.arrayBuffer());
            let binary = '';
            for (let i = 0; i < bytes.length; i += 0x8000) {
                binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
            }
            const mime = blob.type && blob.type.startsWith('image/') ? blob.type : 'image/jpeg';
            dataUrl = `data:${mime};base64,${btoa(binary)}`;
        }
        if (dataUrl) coverDataUrls.set(blob, dataUrl);
        return dataUrl;
    })().catch(() => '').finally(() => { coverDataTasks.delete(blob); });
    coverDataTasks.set(blob, task);
    return task;
}

export async function pickOwnedPlaylistFile(accept: string): Promise<File | undefined> {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    if (isAndroidNativeRuntime()) return (await pickNativeSettingsFiles(input))?.[0];
    return new Promise(resolve => {
        input.addEventListener('change', () => resolve(input.files?.[0]), { once: true });
        input.addEventListener('cancel', () => resolve(undefined), { once: true });
        input.click();
    });
}

export async function playlistSourceThumbnail(file: File): Promise<Blob> {
    if (file.size > 20 * 1024 * 1024) throw new Error('请选择小于 20 MB 的图片');
    const url = URL.createObjectURL(file);
    try {
        const thumbnail = await prewarmNativePlayerArtwork(url);
        if (!thumbnail) throw new Error('无法读取封面图片');
        return await (await fetch(thumbnail)).blob();
    } finally { URL.revokeObjectURL(url); }
}

export async function saveOwnedPlaylistBackup(content: string): Promise<boolean> {
    const filename = 'tingyu-my-playlists.json';
    const mimeType = 'application/json';
    if (isAndroidNativeRuntime()) {
        const native = getFoliaNative<{ saveTextFile(options: { filename: string; content: string; mimeType: string }): Promise<{ saved: boolean }> }>();
        return (await native.saveTextFile({ filename, content, mimeType })).saved;
    }
    const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
}

