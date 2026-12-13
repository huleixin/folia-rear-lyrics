import { Capacitor, registerPlugin } from '@capacitor/core';
import type { FnMusicBridgeParams, FnMusicBridgeResult, FnMusicBridgeStatus } from './fnmusicTransport';

type FnMusicPlugin = {
    api: (options: { operation: string; params?: Record<string, unknown> }) => Promise<FnMusicBridgeResult>;
};

const FnMusic = registerPlugin<FnMusicPlugin>('FoliaFnMusic');

// src/services/onlineMusic/fnmusic/fnmusicAndroidBridge.ts
// 飞牛音乐在安卓没有 Electron 主进程：把同一套桥操作（getStatus / login / logout / request /
// stream）转给原生插件 FoliaFnMusic。原生侧负责 Keystore 加密凭据、Cookie、CORS、私网自签名证书与
// 127.0.0.1 回环代理。

const rememberOrigin = (value: string | null): void => {
    if (typeof window === 'undefined') return;
    (window as unknown as { __foliaFnMusicOrigin?: string | null }).__foliaFnMusicOrigin = value;
};

const call = async (operation: string, params: FnMusicBridgeParams): Promise<FnMusicBridgeResult> => {
    const result = await FnMusic.api({ operation, params: params as Record<string, unknown> });
    if ((operation === 'getStatus' || operation === 'login') && result.ok) {
        const data = result.data as (FnMusicBridgeStatus & { proxyBase?: unknown }) | null;
        const proxyBase = data?.proxyBase;
        if (typeof proxyBase === 'string' && proxyBase) {
            rememberOrigin(proxyBase);
        } else if (operation === 'getStatus') {
            rememberOrigin(null);
        }
    } else if (operation === 'logout' && result.ok) {
        rememberOrigin(null);
    }
    return result;
};

export const installFnMusicAndroidBridge = (): void => {
    if (Capacitor.getPlatform() !== 'android' || typeof window === 'undefined') return;
    const target = window as Window & { foliaFnMusicRequest?: typeof call };
    if (typeof target.foliaFnMusicRequest === 'function') return;
    target.foliaFnMusicRequest = call;
    // 预热一次状态：已登录设备在冷启动时即准备回环代理端口，保证缓存歌单与封面立即可用。
    void call('getStatus', {}).catch(error => {
        console.warn('[FnMusic] Android bridge status failed', error);
    });
};
