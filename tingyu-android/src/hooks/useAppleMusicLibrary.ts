import { useCallback, useEffect, useRef } from 'react';
import { omni } from '../services/onlineMusic/omni';
import { clearProviderAccountSnapshot, loadProviderAccountSnapshot, saveProviderAccountSnapshot } from '../services/onlineMusic/providerAccountCache';
import { useOnlineProviderAccountStore } from '../stores/useOnlineProviderAccountStore';
import { OnlineProviderError } from '../types/onlineMusic';
import type { MediaId, ProviderCollection } from '../types/onlineMusic';

// src/hooks/useAppleMusicLibrary.ts
// Apple Music 账户刷新、歌单/资料库专辑与快照恢复，对齐 useFnMusicLibrary / useBodianLibrary 契约。

export const useAppleMusicLibrary = () => {
    const generation = useRef(0);
    const pendingSave = useRef<Promise<unknown>>(Promise.resolve());

    const refresh = useCallback(async () => {
        const current = ++generation.current;
        const store = useOnlineProviderAccountStore.getState();
        try {
            if (!omni.getProviderAvailability('appleMusic').configured || !omni.getProviderCapabilities('appleMusic').auth) {
                store.clearAccount('appleMusic');
                await pendingSave.current.catch(() => {});
                await clearProviderAccountSnapshot('appleMusic');
                return false;
            }
            const existing = store.accounts.appleMusic;
            if (existing?.user) {
                store.updateAccount('appleMusic', { freshness: 'refreshing', error: undefined });
            } else {
                const cached = await loadProviderAccountSnapshot('appleMusic').catch(() => null);
                if (generation.current !== current) return false;
                if (cached) {
                    store.updateAccount('appleMusic', {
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
                    store.updateAccount('appleMusic', { freshness: 'refreshing', error: undefined });
                }
            }
            const hadAuthenticatedUser = Boolean(
                useOnlineProviderAccountStore.getState().accounts.appleMusic?.user,
            );
            const user = await omni.getLoginStatus('appleMusic');
            if (generation.current !== current) return false;
            if (!user) {
                await omni.signInRanOut?.('appleMusic');
                store.clearAccount('appleMusic', hadAuthenticatedUser ? 'auth-required' : undefined);
                await pendingSave.current.catch(() => {});
                await clearProviderAccountSnapshot('appleMusic');
                return false;
            }
            const visibleUser = useOnlineProviderAccountStore.getState().accounts.appleMusic?.user;
            if (!visibleUser || String(visibleUser.id) !== String(user.id)) {
                store.clearAccount('appleMusic');
                const snapshot = await loadProviderAccountSnapshot('appleMusic').catch(() => null);
                if (generation.current !== current) return false;
                const matching = snapshot && String(snapshot.user.id) === String(user.id) ? snapshot : null;
                store.updateAccount('appleMusic', {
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
            const likesBeforeRefresh = useOnlineProviderAccountStore.getState().accounts.appleMusic?.likedSongIds;
            const collections: ProviderCollection[] = [];
            const capabilities = omni.getProviderCapabilities('appleMusic');
            if (capabilities.userLibrary) {
                let offset = 0;
                while (offset < 10000) {
                    const page = await omni.getProviderUserPlaylists('appleMusic', user.id, { offset, limit: 100 });
                    if (generation.current !== current) return false;
                    collections.push(...page.items);
                    if (!page.hasMore || page.nextOffset <= offset) break;
                    offset = page.nextOffset;
                }
            }
            if (capabilities.userAlbums) {
                let offset = 0;
                while (offset < 10000) {
                    const page = await omni.getProviderUserAlbums('appleMusic', user.id, { offset, limit: 100 });
                    if (generation.current !== current) return false;
                    collections.push(...page.items);
                    if (!page.hasMore || page.nextOffset <= offset) break;
                    offset = page.nextOffset;
                }
            }
            const fetchedLikedSongIds: MediaId[] = capabilities.likes ? await omni.getProviderLikedSongIds('appleMusic', user.id) : [];
            if (generation.current !== current) return false;
            const save = pendingSave.current.catch(() => {}).then(() => {
                if (generation.current !== current) return null;
                const latestLikes = useOnlineProviderAccountStore.getState().accounts.appleMusic?.likedSongIds;
                const likedSongIds = latestLikes === likesBeforeRefresh ? fetchedLikedSongIds : (latestLikes ?? fetchedLikedSongIds);
                store.updateAccount('appleMusic', {
                    status: 'authenticated',
                    user,
                    collections,
                    likedSongIds,
                    hydration: 'ready',
                    error: undefined,
                });
                return saveProviderAccountSnapshot('appleMusic', { user, collections, likedSongIds });
            });
            pendingSave.current = save;
            const saved = await save;
            if (generation.current !== current) return false;
            if (!saved) return false;
            store.updateAccount('appleMusic', { freshness: 'fresh', lastUpdatedAt: saved.savedAt });
            return true;
        } catch (error) {
            if (generation.current !== current) return false;
            if (error instanceof OnlineProviderError && error.code === 'auth-required') {
                await omni.signInRanOut?.('appleMusic');
                store.clearAccount('appleMusic', 'auth-required');
                await pendingSave.current.catch(() => {});
                await clearProviderAccountSnapshot('appleMusic');
            } else {
                store.updateAccount('appleMusic', {
                    hydration: 'ready',
                    freshness: 'error',
                    status: useOnlineProviderAccountStore.getState().accounts.appleMusic?.user ? 'authenticated' : 'error',
                    error: 'appleMusic-refresh-failed',
                });
            }
            return false;
        }
    }, []);

    const logout = useCallback(async () => {
        generation.current++;
        useOnlineProviderAccountStore.getState().clearAccount('appleMusic');
        await pendingSave.current.catch(() => {});
        await Promise.all([omni.logout('appleMusic'), clearProviderAccountSnapshot('appleMusic')]);
    }, []);

    useEffect(() => {
        void refresh();
        if (typeof window === 'undefined') return () => { generation.current++; };
        const onWindowClosed = () => { void refresh(); };
        window.addEventListener('tingyu-apple-music-window-closed', onWindowClosed);
        return () => {
            generation.current++;
            window.removeEventListener('tingyu-apple-music-window-closed', onWindowClosed);
        };
    }, [refresh]);

    return { refresh, logout };
};
