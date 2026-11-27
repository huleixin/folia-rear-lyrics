import { useCallback, useEffect, useRef } from 'react';
import { omni } from '../services/onlineMusic/omni';
import { clearProviderAccountSnapshot, loadProviderAccountSnapshot, saveProviderAccountSnapshot } from '../services/onlineMusic/providerAccountCache';
import { useOnlineProviderAccountStore } from '../stores/useOnlineProviderAccountStore';
import { OnlineProviderError } from '../types/onlineMusic';
import type { MediaId, ProviderCollection } from '../types/onlineMusic';

// src/hooks/useFnMusicLibrary.ts
// 飞牛音乐账户刷新与快照恢复，对齐 useBodianLibrary 语义。

export const useFnMusicLibrary = () => {
    const generation = useRef(0);
    const pendingSave = useRef<Promise<unknown>>(Promise.resolve());

    const refresh = useCallback(async () => {
        const current = ++generation.current;
        const store = useOnlineProviderAccountStore.getState();
        try {
            if (!omni.getProviderAvailability('fnmusic').configured || !omni.getProviderCapabilities('fnmusic').auth) {
                store.clearAccount('fnmusic');
                await pendingSave.current.catch(() => {});
                await clearProviderAccountSnapshot('fnmusic');
                return false;
            }
            const existing = store.accounts.fnmusic;
            if (existing?.user) {
                store.updateAccount('fnmusic', { freshness: 'refreshing', error: undefined });
            } else {
                const cached = await loadProviderAccountSnapshot('fnmusic').catch(() => null);
                if (generation.current !== current) return false;
                if (cached) {
                    store.updateAccount('fnmusic', {
                        status: 'authenticated',
                        user: cached.user,
                        collections: cached.collections,
                        likedSongIds: cached.likedSongIds,
                        hydration: 'ready',
                        freshness: 'refreshing',
                        lastUpdatedAt: cached.savedAt,
                        error: undefined,
                    });
                } else {
                    store.updateAccount('fnmusic', { freshness: 'refreshing', error: undefined });
                }
            }
            const hadAuthenticatedUser = Boolean(
                useOnlineProviderAccountStore.getState().accounts.fnmusic?.user,
            );
            const user = await omni.getLoginStatus('fnmusic');
            if (generation.current !== current) return false;
            if (!user) {
                store.clearAccount('fnmusic', hadAuthenticatedUser ? 'auth-required' : undefined);
                await pendingSave.current.catch(() => {});
                await clearProviderAccountSnapshot('fnmusic');
                return false;
            }
            const visibleUser = useOnlineProviderAccountStore.getState().accounts.fnmusic?.user;
            if (!visibleUser || String(visibleUser.id) !== String(user.id)) {
                store.clearAccount('fnmusic');
                const snapshot = await loadProviderAccountSnapshot('fnmusic').catch(() => null);
                if (generation.current !== current) return false;
                const matching = snapshot && String(snapshot.user.id) === String(user.id) ? snapshot : null;
                store.updateAccount('fnmusic', {
                    status: 'authenticated',
                    user,
                    collections: matching?.collections || [],
                    likedSongIds: matching?.likedSongIds || [],
                    hydration: 'ready',
                    freshness: 'refreshing',
                    lastUpdatedAt: matching?.savedAt,
                    error: undefined,
                });
            }
            const likesBeforeRefresh = useOnlineProviderAccountStore.getState().accounts.fnmusic?.likedSongIds;
            const collections: ProviderCollection[] = [];
            const capabilities = omni.getProviderCapabilities('fnmusic');
            let offset = 0;
            if (capabilities.userLibrary) {
                while (true) {
                    const page = await omni.getProviderUserPlaylists('fnmusic', user.id, { offset, limit: 50 });
                    if (generation.current !== current) return false;
                    collections.push(...page.items);
                    if (!page.hasMore || page.nextOffset <= offset) break;
                    offset = page.nextOffset;
                }
            }
            const fetchedLikedSongIds: MediaId[] = capabilities.likes ? await omni.getProviderLikedSongIds('fnmusic', user.id) : [];
            if (generation.current !== current) return false;
            const save = pendingSave.current.catch(() => {}).then(() => {
                if (generation.current !== current) return null;
                const latestLikes = useOnlineProviderAccountStore.getState().accounts.fnmusic?.likedSongIds;
                const likedSongIds = latestLikes === likesBeforeRefresh ? fetchedLikedSongIds : (latestLikes ?? fetchedLikedSongIds);
                store.updateAccount('fnmusic', {
                    status: 'authenticated',
                    user,
                    collections,
                    likedSongIds,
                    hydration: 'ready',
                    error: undefined,
                });
                return saveProviderAccountSnapshot('fnmusic', { user, collections, likedSongIds });
            });
            pendingSave.current = save;
            const saved = await save;
            if (generation.current !== current) return false;
            if (!saved) return false;
            store.updateAccount('fnmusic', { freshness: 'fresh', lastUpdatedAt: saved.savedAt });
            return true;
        } catch (error) {
            if (generation.current !== current) return false;
            if (error instanceof OnlineProviderError && error.code === 'auth-required') {
                store.clearAccount('fnmusic', 'auth-required');
                await pendingSave.current.catch(() => {});
                await clearProviderAccountSnapshot('fnmusic');
            } else {
                store.updateAccount('fnmusic', {
                    hydration: 'ready',
                    freshness: 'error',
                    status: useOnlineProviderAccountStore.getState().accounts.fnmusic?.user ? 'authenticated' : 'error',
                    error: 'fnmusic-refresh-failed',
                });
            }
            return false;
        }
    }, []);

    const logout = useCallback(async () => {
        generation.current++;
        useOnlineProviderAccountStore.getState().clearAccount('fnmusic');
        await pendingSave.current.catch(() => {});
        await Promise.all([omni.logout('fnmusic'), clearProviderAccountSnapshot('fnmusic')]);
    }, []);

    useEffect(() => {
        useOnlineProviderAccountStore.getState().clearAccount('fnmusic');
        void refresh();
        return () => { generation.current++; };
    }, [refresh]);

    return { refresh, logout };
};
