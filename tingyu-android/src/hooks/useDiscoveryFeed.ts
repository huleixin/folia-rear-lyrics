import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { omni } from '../services/onlineMusic/omni';
import { useOnlineProviderAccountStore } from '../stores/useOnlineProviderAccountStore';
import {
    useDiscoverySettingsStore,
    computeVisibleDiscoverySources,
    resolveEffectiveDiscoverySource,
    type DiscoverySettings,
} from '../stores/useDiscoverySettingsStore';
import { discoveryDay, discoveryOwner, discoverySources, isDiscoveryProviderExcluded, readDiscovery } from '../services/discovery/service';
import { discoveryFeedSnapshots } from '../services/discovery/feedSnapshot';

export function useDiscoveryFeed(active: boolean, settingsOverride?: DiscoverySettings) {
    const accounts = useOnlineProviderAccountStore(state => state.accounts);
    const registry = useSyncExternalStore(omni.subscribeProviders, omni.getProviderRegistryVersion);
    const storeSettings = useDiscoverySettingsStore();
    const settings = settingsOverride ?? storeSettings;
    const sources = useMemo(() => discoverySources(), [accounts, registry]);
    const allSourceTabs = useMemo(
        () => [...sources, { providerId: 'local', displayName: '本地音乐' }],
        [sources],
    );
    const visibleSourceTabs = useMemo(
        () => computeVisibleDiscoverySources(allSourceTabs, settings),
        [allSourceTabs, settings.sourceOrder, settings.enabled],
    );
    const visibleSources = useMemo(
        () => computeVisibleDiscoverySources(sources, settings),
        [sources, settings.sourceOrder, settings.enabled],
    );
    const effectiveSource = resolveEffectiveDiscoverySource(settings);
    const selected = useMemo(
        () => effectiveSource === 'all'
            ? visibleSources
            : visibleSources.filter(source => source.providerId === effectiveSource),
        [visibleSources, effectiveSource],
    );

    // Canonical owner key sorted by providerId so reordering sourceOrder updates UI immediately
    // without invalidating cached results or re-fetching all providers.
    const owner = useMemo(
        () => JSON.stringify(
            [...selected]
                .sort((a, b) => a.providerId.localeCompare(b.providerId))
                .map(source => [source.providerId, source.user?.id, source.status, source.hydration]),
        ),
        [selected],
    );

    const songsVisible = ['roam', 'shortcuts', 'radars', 'songs'].some(module => !settings.hidden.includes(module as 'songs'));
    const collectionsVisible = !settings.hidden.includes('collections');
    const [day, setDay] = useState(discoveryDay);
    useEffect(() => {
        if (!active) return;
        const updateDay = () => setDay(discoveryDay());
        updateDay();
        const midnight = new Date();
        midnight.setHours(24, 0, 0, 100);
        const timer = setTimeout(updateDay, Math.max(0, midnight.getTime() - Date.now()));
        document.addEventListener('visibilitychange', updateDay);
        return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', updateDay); };
    }, [active, day]);
    const isMixed = effectiveSource === 'all';
    const selectedOwners = useMemo(() => selected.map(source => discoveryOwner(source.providerId)), [selected]);
    const key = JSON.stringify([effectiveSource, day, songsVisible, collectionsVisible, [...selectedOwners].sort()]);
    const snapshot = useMemo(() => discoveryFeedSnapshots.get(key), [key]);
    const state = useSyncExternalStore(snapshot.subscribe, snapshot.get, snapshot.get);
    const current = () => selected.every((source, index) => discoveryOwner(source.providerId) === selectedOwners[index]);

    const load = (force = false) => snapshot.load(async (publish, refresh) => {
        const readOptions = isMixed ? { requireAuthenticated: true } : undefined;
        let mixedSongCount = 0;
        const fetchedKinds = new Map<string, 'daily' | 'fm' | 'charts'>();
        if (songsVisible) {
            for (const source of selected) {
                if (!current()) return;
                const capability = omni.getRecommendationCapabilities(source.providerId);
                const kind = capability.daily ? 'daily' : capability.charts ? 'charts' : 'fm';
                if (!capability[kind]) continue;
                fetchedKinds.set(source.providerId, kind);
                if (isMixed && isDiscoveryProviderExcluded(source.providerId, accounts)) {
                    publish({ providerId: source.providerId, kind, songs: [], collections: [], status: 'login' });
                    continue;
                }
                const result = publish(await readDiscovery(source.providerId, kind, undefined, kind !== 'daily' && refresh, readOptions));
                if (result.status === 'ready') mixedSongCount += result.songs.length;
            }
        }
        if (songsVisible && isMixed && mixedSongCount < 12) {
            for (const source of selected) {
                if (!current()) return;
                if (source.status !== 'authenticated') continue;
                const capability = omni.getRecommendationCapabilities(source.providerId);
                if (!capability.fm || fetchedKinds.get(source.providerId) === 'fm') continue;
                publish(await readDiscovery(source.providerId, 'fm', undefined, refresh, readOptions));
            }
        }
        if (collectionsVisible) {
            for (const source of selected) {
                if (!current()) return;
                if (!omni.getRecommendationCapabilities(source.providerId).collections) continue;
                if (isMixed && isDiscoveryProviderExcluded(source.providerId, accounts)) continue;
                publish(await readDiscovery(source.providerId, 'collections', undefined, refresh, readOptions));
            }
        }
    }, current, force);

    useEffect(() => {
        if (active) void load();
        // The snapshot identifies source/account/module scope; playback does not invalidate it.
    }, [snapshot, active]);

    const orderedResults = useMemo(() => {
        const rank = new Map(visibleSources.map((s, idx) => [s.providerId, idx]));
        return [...state.results].sort((a, b) => (rank.get(a.providerId) ?? 999) - (rank.get(b.providerId) ?? 999));
    }, [state.results, visibleSources]);

    return {
        sources,
        visibleSources,
        visibleSourceTabs,
        results: orderedResults,
        busy: effectiveSource !== 'local' && state.busy,
        retry: () => { void load(true); },
        owner,
    };
}
