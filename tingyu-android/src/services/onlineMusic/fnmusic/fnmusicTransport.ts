import { OnlineProviderError } from '../../../types/onlineMusic';

// src/services/onlineMusic/fnmusic/fnmusicTransport.ts
// 飞牛音乐（飞牛 fnOS 官方音乐服务器）协议客户端。

export type FnMusicBridgeParams =
    | { base: string; username: string; password: string }
    | { path: string; method: 'GET' | 'POST'; params?: Record<string, string | number | boolean | undefined>; body?: Record<string, unknown> }
    | { trackId: string }
    | { coverId: string; size?: number }
    | {};

export type FnMusicBridgeResult =
    | { ok: true; data: unknown; status?: number }
    | { ok: false; status?: number; error?: { code?: string | number; message?: string } };

export interface FnMusicBridgeStatus {
    available: boolean;
    configured: boolean;
    authenticated: boolean;
    base: string | null;
    username: string | null;
    userId: string | null;
    nickname: string | null;
}

const text = (value: unknown): string => (value == null ? '' : String(value));

const hasElectronBridge = (): boolean => typeof window !== 'undefined' && Boolean((window as any).electron?.fnmusicRequest);
const hasAndroidBridge = (): boolean => typeof window !== 'undefined' && typeof (window as any).foliaFnMusicRequest === 'function';
const hasBridge = (): boolean => hasElectronBridge() || hasAndroidBridge();

const bridgeCall = (operation: string, params: FnMusicBridgeParams): Promise<FnMusicBridgeResult> => (
    hasElectronBridge()
        ? (window as any).electron.fnmusicRequest(operation, params) as Promise<FnMusicBridgeResult>
        : ((window as any).foliaFnMusicRequest(operation, params) as Promise<FnMusicBridgeResult>)
);

export const fnMusicBridgeStatus = async (): Promise<FnMusicBridgeStatus | null> => {
    if (!hasBridge()) return null;
    try {
        const result = await bridgeCall('getStatus', {} as FnMusicBridgeParams);
        if (!result.ok || !result.data) return null;
        return result.data as FnMusicBridgeStatus;
    } catch {
        return null;
    }
};

const bridgeError = (result: FnMusicBridgeResult & { ok: false }, operation: string): OnlineProviderError => {
    const msg = result.error?.message || `飞牛音乐 ${operation} 失败`;
    const code = text(result.error?.code);
    const status = Number(result.status ?? 0);
    if (status === 401 || status === 403 || code === '401' || code === '403' || code === 'auth-required') {
        return new OnlineProviderError('auth-required', `飞牛音乐登录已失效（HTTP ${result.status}），请重新登录`, 'fnmusic');
    }
    if (code === '120001') {
        return new OnlineProviderError('auth-required', `账号或密码错误（HTTP ${result.status}）。飞牛支持 NAS 账号与音乐独立账号两种，确认用对了账号类型`, 'fnmusic');
    }
    if (code === 'network') return new OnlineProviderError('network', msg, 'fnmusic');
    if (code === 'invalid-base') return new OnlineProviderError('unavailable', msg, 'fnmusic');
    if (code === 'unconfigured') return new OnlineProviderError('auth-required', msg, 'fnmusic');
    if (code && !Number.isNaN(Number(code))) {
        return new OnlineProviderError('invalid-response', `飞牛音乐 ${operation} 业务错误(code=${code}, HTTP ${result.status}): ${msg}`, 'fnmusic');
    }
    return new OnlineProviderError('invalid-response', msg, 'fnmusic');
};

export async function fnmusicRequest<T = unknown>(
    path: string,
    params?: Record<string, string | number | boolean | undefined>,
    options?: { method?: 'GET' | 'POST'; body?: Record<string, unknown>; signal?: AbortSignal },
): Promise<T> {
    if (!hasBridge()) {
        throw new OnlineProviderError('unavailable', '飞牛音乐缺少本机桥', 'fnmusic');
    }
    const result = await bridgeCall('request', {
        path, method: options?.method ?? 'GET', params, body: options?.body,
    } as FnMusicBridgeParams);
    if (!result.ok) throw bridgeError(result, path);
    return result.data as T;
}

export async function fnMusicStreamSource(trackId: string): Promise<string> {
    if (!hasBridge()) {
        throw new OnlineProviderError('unavailable', '飞牛音乐缺少本机桥', 'fnmusic');
    }
    const result = await bridgeCall('stream', { trackId } as FnMusicBridgeParams);
    if (!result.ok) throw bridgeError(result, 'track/stream');
    const data = result.data as { url?: string } | null;
    const url = text(data?.url);
    if (!url) throw new OnlineProviderError('not-playable', '飞牛音乐未返回播放地址', 'fnmusic');
    return url;
}

export function fnMusicCoverUrl(coverId: string, size = 600): string {
    if (!coverId) return '';
    const q = new URLSearchParams({ coverId, size: String(size) });
    const origin = typeof window === 'undefined'
        ? null
        : (window as unknown as { __foliaFnMusicOrigin?: string | null }).__foliaFnMusicOrigin;
    if (typeof origin === 'string' && origin) return `${origin}/cover?${q.toString()}`;
    return `folia-fnmusic://cover?${q.toString()}`;
}

export async function fnMusicLogin(config: { base: string; username: string; password: string }): Promise<{ user: unknown }> {
    if (!hasBridge()) {
        throw new OnlineProviderError('unavailable', '飞牛音乐缺少本机桥', 'fnmusic');
    }
    const result = await bridgeCall('login', config as FnMusicBridgeParams);
    if (!result.ok) throw bridgeError(result, 'user/password-login');
    const data = result.data as { user?: unknown } | null;
    if (!data?.user) throw new OnlineProviderError('invalid-response', '登录响应缺少用户信息', 'fnmusic');
    return { user: data.user };
}

export async function fnMusicLogout(): Promise<void> {
    if (!hasBridge()) return;
    try {
        await bridgeCall('logout', {} as FnMusicBridgeParams);
    } catch {
        // 登出失败不阻塞
    }
}
