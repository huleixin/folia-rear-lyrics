import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { omni } from '../../../services/onlineMusic/omni';
import { useOnlineProviderAccountStore } from '../../../stores/useOnlineProviderAccountStore';
import { unifiedLibrary, libraryScope } from '../services/unifiedLibrarySource';
import type { LibraryPageState, LibraryResource } from '../services/unifiedLibrary';
import { libraryDirectoryKey, type DirectoryEntry } from '../services/libraryDirectoryCache';
import { libraryDirectories, requestLibraryDirectoryRefresh, subscribeLibraryDirectoryInvalidation } from '../services/libraryDirectoryStorage';

/** Per-provider directories shared by Recommendation and Library across page lifetimes. */
export function useUnifiedLibrary(active: boolean, source: string, resource: LibraryResource) {
    const accounts = useOnlineProviderAccountStore(state => state.accounts);
    const registry = useSyncExternalStore(omni.subscribeProviders, omni.getProviderRegistryVersion);
    const providers = useMemo(() => omni.getProviderSummaries().filter(item => item.availability.configured
        && Object.values(omni.getLibraryCapabilities(item.providerId)).some(Boolean)), [accounts, registry]);
    const ids = providers.filter(item => source === 'all' || item.providerId === source).map(item => item.providerId);
    const scopes = ids.map(id => libraryScope(id));
    const owner = JSON.stringify([source, resource, ids.map((id, index) => [id, scopes[index].authenticated ? scopes[index].userId : null])]);
    const plan = ids.map((id, index) => {
        const scope = scopes[index];
        const status = !scope.ready ? 'loading' : !scope.authenticated || scope.userId === null ? 'login'
            : !omni.getLibraryCapabilities(id)[resource] ? 'unsupported' : 'loading';
        const key = scope.ready && scope.authenticated && scope.userId !== null && status !== 'unsupported'
            ? libraryDirectoryKey(id, scope.userId, resource) : null;
        return { id, status, key } as const;
    });
    const planKey = JSON.stringify(plan);
    const view = useMemo(() => {
        const entries = plan.map(({ key }) => key ? libraryDirectories.get(key) : null);
        const defaults: LibraryPageState[] = plan.map(({ id, status }) =>
            ({ providerId: id, resource, status, items: [], hasMore: false, nextOffset: 0 }));
        let last: Array<DirectoryEntry | undefined> | undefined;
        let snapshot: { pages: LibraryPageState[]; failedIds: string[]; syncing: boolean; hasCached: boolean };
        return {
            entries,
            subscribe: (listener: () => void) => {
                const cleanups = entries.flatMap(entry => entry ? [entry.subscribe(listener)] : []);
                return () => cleanups.forEach(stop => stop());
            },
            get: () => {
                const states = entries.map(entry => entry?.get());
                if (last && states.every((value, i) => value === last?.[i])) return snapshot;
                last = states;
                const pages = states.map((state, i) => state?.page ?? (state?.failed ? { ...defaults[i], status: 'error' as const } : defaults[i]));
                const stablePages = snapshot?.pages && pages.every((page, i) => page === snapshot.pages[i]) ? snapshot.pages : pages;
                return snapshot = { pages: stablePages, failedIds: plan.filter((_, i) => states[i]?.failed).map(({ id }) => id),
                    syncing: states.some(state => state?.refreshing), hasCached: states.some(state => Boolean(state?.page)) };
            },
        };
    }, [planKey, resource]);
    const snapshot = useSyncExternalStore(view.subscribe, view.get);
    const scopeKey = JSON.stringify(scopes);
    const job = (index: number) => {
        const id = ids[index], key = plan[index].key;
        const captured = libraryScope(id);
        const identity = JSON.stringify(captured);
        const current = () => captured.userId !== null && libraryDirectoryKey(id, captured.userId, resource) === key
            && JSON.stringify(libraryScope(id)) === identity;
        return { identity, current, read: (options: { offset?: number; refresh?: boolean }) => unifiedLibrary.page(id, resource, options) };
    };
    useEffect(() => {
        if (!active) return;
        const refresh = (changed?: readonly string[], online = false) => view.entries.forEach((entry, index) => {
            if (!entry || changed && !changed.includes(ids[index])) return;
            const { identity, current, read } = job(index);
            void entry.refresh(identity, current, read, online);
        });
        const reconnected = () => refresh(undefined, true);
        window.addEventListener('online', reconnected);
        const stop = subscribeLibraryDirectoryInvalidation(refresh);
        refresh();
        return () => { stop(); window.removeEventListener('online', reconnected); };
    }, [active, view, scopeKey]);
    return { ...snapshot, providers, owner,
        accountKey: (id: string) => String(libraryScope(id).userId),
        more: (id: string) => {
            const index = ids.indexOf(id), entry = view.entries[index];
            if (!active || !entry) return;
            const { identity, current, read } = job(index);
            void entry.more(identity, current, read);
        },
        retry: () => requestLibraryDirectoryRefresh(ids),
    };
}
