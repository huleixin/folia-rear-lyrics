import { describe, expect, it } from 'vitest';
import { resolveAccountDisplayState } from '../../../src/components/modal/settings/PlatformAccountsPage';
import { handleLoginStatusFailure } from '../../../src/services/onlineMusic/loginStatusFailure';
import { OnlineProviderError } from '../../../src/types/onlineMusic';

describe('PlatformAccountsPage status distinction & concise copy', () => {
    it('distinguishes resolving, authenticated, network-error (with/without user), auth-required, and anonymous clearly', () => {
        const resolving = resolveAccountDisplayState(undefined);
        expect(resolving.phase).toBe('resolving');
        expect(resolving.statusText).toBe('正在校验登录状态');
        expect(resolving.statusText.length).toBeLessThanOrEqual(12);
        expect(resolving.canManage).toBe(false);

        const authenticated = resolveAccountDisplayState({
            status: 'authenticated',
            user: { id: 'u1', nickname: '小6呀' },
            collections: [],
            likedSongIds: [],
            likedSongFileIds: {},
            hydration: 'ready',
            freshness: 'fresh',
        });
        expect(authenticated.phase).toBe('authenticated');
        expect(authenticated.statusText).toBe('小6呀');
        expect(authenticated.buttonLabel).toBe('管理');
        expect(authenticated.isLoggedIn).toBe(true);
        expect(authenticated.canManage).toBe(true);

        const cachedNetworkErr = resolveAccountDisplayState({
            status: 'authenticated',
            user: { id: 'u1', nickname: '小6呀' },
            collections: [],
            likedSongIds: [],
            likedSongFileIds: {},
            hydration: 'ready',
            freshness: 'error',
            error: 'network',
        });
        expect(cachedNetworkErr.phase).toBe('network-error');
        expect(cachedNetworkErr.isLoggedIn).toBe(true);
        expect(cachedNetworkErr.canManage).toBe(true);
        expect(cachedNetworkErr.buttonLabel).toBe('管理');

        const anonymousNetworkErr = resolveAccountDisplayState({
            status: 'error',
            user: null,
            collections: [],
            likedSongIds: [],
            likedSongFileIds: {},
            hydration: 'ready',
            freshness: 'error',
            error: 'appleMusic-refresh-failed',
        });
        expect(anonymousNetworkErr.phase).toBe('network-error');
        expect(anonymousNetworkErr.isLoggedIn).toBe(false);
        expect(anonymousNetworkErr.canManage).toBe(true);
        expect(anonymousNetworkErr.buttonLabel).toBe('管理');
        expect(anonymousNetworkErr.statusText).toBe('网络异常，校验失败');
        expect(anonymousNetworkErr.statusText.length).toBeLessThanOrEqual(12);

        const expired = resolveAccountDisplayState({
            status: 'anonymous',
            user: null,
            collections: [],
            likedSongIds: [],
            likedSongFileIds: {},
            error: 'auth-required',
            hydration: 'ready',
            freshness: 'fresh',
        });
        expect(expired.phase).toBe('auth-required');
        expect(expired.buttonLabel).toBe('重登');
        expect(expired.statusText).toBe('凭证过期，请重登');
        expect(expired.statusText.length).toBeLessThanOrEqual(12);

        const anonymous = resolveAccountDisplayState({
            status: 'anonymous',
            user: null,
            collections: [],
            likedSongIds: [],
            likedSongFileIds: {},
            hydration: 'ready',
            freshness: 'fresh',
        });
        expect(anonymous.phase).toBe('anonymous');
        expect(anonymous.buttonLabel).toBe('登录');
        expect(anonymous.statusText).toBe('未登录 · 可用公开内容');
        expect(anonymous.statusText.length).toBeLessThanOrEqual(12);
    });

    it('never clears valid credentials on temporary network error in handleLoginStatusFailure', async () => {
        let cleared = false;
        let patched: unknown = null;
        await handleLoginStatusFailure(
            new OnlineProviderError('network', 'Apple Music companion request failed', 'appleMusic'),
            {
                providerId: 'appleMusic',
                cachedUser: { id: 'u1', nickname: '小6呀' },
                fallbackMessage: 'network-error',
                clearAuthState: async () => { cleared = true; },
                updateAccount: patch => { patched = patch; },
            },
        );
        expect(cleared).toBe(false);
        expect(patched).toMatchObject({ status: 'authenticated', freshness: 'error', hydration: 'ready' });
    });
});
