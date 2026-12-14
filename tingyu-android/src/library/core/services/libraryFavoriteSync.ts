import type { SongResult } from '../../../types';
import { OnlineProviderError } from '../../../types/onlineMusic';

export type FavoriteIssue = { kind: 'login' | 'network' | 'timeout' | 'platform'; code: string; status?: number; stage?: string; upstream?: string };
const safeCode = (value: unknown) => {
    const text = typeof value === 'number' || typeof value === 'string' ? String(value) : '';
    return /^[a-zA-Z0-9_.:-]{1,32}$/.test(text) ? text : undefined;
};
export function favoriteIssue(error: unknown, timedOut: boolean, online: boolean): FavoriteIssue | null {
    if (timedOut) return { kind: 'timeout', code: 'timeout' };
    if (error instanceof OnlineProviderError) {
        if (error.code === 'unsupported' || error.code === 'auth-required' && error.details?.auth === 'signed-out') return null;
        const kind = error.code === 'auth-required' ? 'login' : error.code === 'timeout' ? 'timeout'
            : error.code === 'network' ? 'network' : 'platform';
        return { kind, code: error.code, status: error.httpStatus, stage: safeCode(error.details?.stage), upstream: safeCode(error.details?.upstreamCode) };
    }
    return online ? { kind: 'platform', code: 'unclassified' } : { kind: 'network', code: 'offline' };
}

type Snapshot = { songs?: SongResult[]; issue?: FavoriteIssue; retrying?: boolean; ready?: boolean; version?: string };
const idle: Snapshot = {};
export class LibraryFavoriteSync {
    private snapshot = idle;
    private listeners = new Set<() => void>();
    private pending?: { version: string; controller: AbortController };
    private disk?: Promise<SongResult[] | undefined>;
    private expires = 0;
    get = () => this.snapshot;
    subscribe = (listener: () => void) => {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
    };
    private update(patch: Snapshot) {
        this.snapshot = { ...this.snapshot, ...patch };
        this.listeners.forEach(listener => listener());
    }
    async refresh({ version, current, read, request, failed, mode = 'visit', timeout = 30_000 }: {
        version: string;
        current: () => boolean;
        read: () => Promise<SongResult[] | undefined>;
        request: (signal: AbortSignal, force: boolean, progress: (songs?: SongResult[]) => void) => Promise<SongResult[]>;
        failed: (issue: FavoriteIssue) => void;
        mode?: 'visit' | 'online' | 'manual'; timeout?: number;
    }) {
        if (!current() || this.pending?.version === version) return;
        const previous = this.snapshot;
        if (previous.version === version && (mode === 'visit' && (this.expires > Date.now() || previous.issue)
            || mode === 'online' && (previous.issue?.kind === 'login' || this.expires > Date.now())
            || mode === 'manual' && previous.issue?.kind === 'login')) return;
        const controller = new AbortController();
        const task = { version, controller };
        this.pending?.controller.abort();
        this.pending = task;
        const valid = () => this.pending === task && current();
        const issue = previous.version === version ? previous.issue : undefined;
        if (mode === 'manual' || issue || previous.issue) this.update({ version, issue, retrying: mode === 'manual' || Boolean(issue) });
        let timer = setTimeout(() => controller.abort(), timeout);
        const progress = (songs?: SongResult[]) => {
            if (!valid() || controller.signal.aborted) return;
            clearTimeout(timer);
            timer = setTimeout(() => controller.abort(), timeout);
            if (songs && (!this.snapshot.songs || songs.length > this.snapshot.songs.length)) this.update({ songs, version });
        };
        try {
            if (this.snapshot.songs === undefined) {
                const saved = await (this.disk ??= read().catch(() => undefined));
                if (!valid()) return;
                if (saved !== undefined) this.update({ songs: saved, ready: true });
            }
            const songs = await request(controller.signal, mode === 'manual' || Boolean(issue), progress);
            if (!valid()) return;
            this.expires = Date.now() + 60_000;
            this.update({ songs, ready: true, version, issue: undefined, retrying: false });
        } catch (error) {
            if (!valid()) return;
            const reason = favoriteIssue(error, controller.signal.aborted, typeof navigator === 'undefined' || navigator.onLine !== false);
            if (reason) failed(reason);
            else this.expires = Date.now() + 60_000;
            this.update({ ready: true, version, issue: reason ?? undefined, retrying: false });
        } finally {
            clearTimeout(timer);
            if (this.pending === task) this.pending = undefined;
        }
    }
}

