import catalog from '../generated/catalog.json';
import type { Line } from '@tingyu/types';

// The APK preview and Xiaomi's MAML shell implement the same request protocol.
export const { stages, defaultStage } = catalog;
export const host = new URLSearchParams(location.search).get('host') === 'desktop' ? 'desktop' : 'preview';
export const stageName = (id: string) => stages.find(stage => stage.id === id)?.name ?? id;
export const nextStage = (id: string) => stages[(stages.findIndex(stage => stage.id === id) + 1) % stages.length].id;

export interface LoadReport { stage: string; host: string; status: string; detail: string; time: number }
export interface Snapshot {
    stage: string;
    stamp: number;
    source: 'loop' | 'live';
    loopMs: number;
    reports?: LoadReport[];
    song?: string;
    epoch?: string;
    title?: string;
    artist?: string;
    positionMs?: number;
    durationMs?: number;
    capturedWallMs?: number;
    clockRevision?: string;
    rate?: number;
    playing?: boolean;
    lyricState?: string;
    lyricRevision?: number;
    lyricChunks?: number;
    coverRevision?: number;
    coverChunks?: number;
}

interface HostWindow extends Window {
    TingyuDesktop?: { request(query: string): string; openPlayer(): void };
    widgetRequest?: (query: string) => Promise<string>;
    widgetVisibility?: (visible: boolean) => void;
}

const shell = window as HostWindow;
const prefix = Math.random().toString(36).slice(2);
let requestSequence = 0;
let lastStamp = 0;
const decoder = new TextDecoder();
export const decodeBytes = (encoded: string) => Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
export const selectionStamp = () => lastStamp = Math.max(lastStamp + 1, Date.now() * 1000);
export const hasAndroidBridge = Boolean(shell.TingyuDesktop);
export const openPlayer = () => shell.TingyuDesktop?.openPlayer();

async function call<T>(op: string, values: Record<string, string | number> = {}): Promise<T> {
    const query = new URLSearchParams({ id: prefix + '-' + ++requestSequence, op });
    for (const [key, value] of Object.entries(values)) query.set(key, String(value));
    const raw = shell.TingyuDesktop
        ? shell.TingyuDesktop.request(query.toString())
        : await (window.parent as HostWindow).widgetRequest?.(query.toString());
    if (raw) {
        const response = JSON.parse(decoder.decode(decodeBytes(raw)));
        if (response.error) throw Error(response.error);
        return response as T;
    }
    if (host === 'desktop') throw Error('桌面宿主未返回 Demo 数据');
    return previewState(op, values) as T;
}

// Same-origin browser preview, used to check the full stage list without a Xiaomi device.
function previewState(op: string, values: Record<string, string | number>) {
    const selection = JSON.parse(localStorage.getItem('widget-selection') ?? '{}');
    const stored = localStorage.getItem('widget-loop-origin');
    if (stored === null) localStorage.setItem('widget-loop-origin', String(Date.now()));
    if (op === 'select' && Number(values.stamp) > (selection.stamp ?? 0)) {
        Object.assign(selection, { stage: values.value, stamp: values.stamp });
        localStorage.setItem('widget-selection', JSON.stringify(selection));
    }
    if (op === 'source') {
        selection.source = values.value;
        localStorage.setItem('widget-selection', JSON.stringify(selection));
    }
    const reports: Record<string, LoadReport> = JSON.parse(localStorage.getItem('widget-reports') ?? '{}');
    if (op === 'report') {
        reports[[values.host, values.stage, values.status].join(':')] = { ...values, time: Date.now() } as LoadReport;
        localStorage.setItem('widget-reports', JSON.stringify(reports));
    }
    return { stage: defaultStage, source: 'loop', stamp: 0, ...selection,
        loopMs: Date.now() - Number(stored ?? Date.now()), reports: Object.values(reports) };
}

export const readState = () => call<Snapshot>('state');
export const selectStage = (value: string, stamp = selectionStamp()) => call<Snapshot>('select', { value, stamp });
export const selectSource = (value: string) => call<Snapshot>('source', { value, stamp: selectionStamp() });
export const report = (stage: string, status: 'loaded' | 'failed', detail: string, surface = host) =>
    call('report', { stage, status, detail: detail.slice(0, 160), host: surface });

async function readResource(op: 'lyrics' | 'cover', revision: number, chunks: number, signal: AbortSignal) {
    const parts: Uint8Array[] = [];
    let size = 0;
    for (let index = 0; index < chunks; index++) {
        if (signal.aborted) return null;
        const part = await call<{ stale?: boolean; data?: string }>(op, { revision, chunk: index });
        if (part.stale || !part.data) return null;
        const bytes = decodeBytes(part.data);
        parts.push(bytes);
        size += bytes.length;
    }
    if (!size || signal.aborted) return null;
    const joined = new Uint8Array(size);
    let offset = 0;
    for (const part of parts) {
        joined.set(part, offset);
        offset += part.length;
    }
    return joined;
}

export async function readLyrics(snapshot: Snapshot, signal: AbortSignal) {
    const data = await readResource('lyrics', snapshot.lyricRevision ?? 0, snapshot.lyricChunks ?? 0, signal);
    if (!data) return null;
    const lyric = JSON.parse(decoder.decode(data)) as { songKey: string; epoch: string; lines: Line[]; isWordByWord: boolean };
    return lyric.songKey === snapshot.song && lyric.epoch === snapshot.epoch ? lyric : null;
}

export async function readCover(snapshot: Snapshot, signal: AbortSignal) {
    const data = await readResource('cover', snapshot.coverRevision ?? 0, snapshot.coverChunks ?? 0, signal);
    return data ? new Blob([data], { type: 'image/jpeg' }) : null;
}

export function observeVisibility(onChange: (visible: boolean) => void) {
    const fromDocument = () => onChange(!document.hidden);
    shell.widgetVisibility = onChange;
    document.addEventListener('visibilitychange', fromDocument);
    return () => {
        delete shell.widgetVisibility;
        document.removeEventListener('visibilitychange', fromDocument);
    };
}
