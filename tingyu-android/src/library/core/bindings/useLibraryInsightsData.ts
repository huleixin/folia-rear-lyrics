import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { LibraryHomeSurfaceProps } from '../contracts/suite';
import type { SmartCandidate } from '../model/smartPlaylists';
import type { ListeningSessionRecord } from '../../../types/listeningStatistics';
import { LISTENING_STATISTICS_CHANGED, listeningStatisticsRevision, readListeningSessions } from '../../../services/listeningStatistics';
import { LOCAL_PLAY_HISTORY_UPDATED_EVENT, getLocalPlayHistory } from '../../../services/localPlayHistory';
import { useLibraryProviderFavorites } from './useLibraryProviderFavorites';
import { buildLocalQueue, LIST_ROW_COVER_SIZE } from '../../../services/playbackAdapters';
import { useOnlineProviderAccountStore } from '../../../stores/useOnlineProviderAccountStore';
import { libraryScope } from '../services/unifiedLibrarySource';
import { libraryAccountKey } from '../services/libraryAccountIdentity';
import { boundedLibraryResources, LibraryRefreshError, LibrarySnapshotResource } from '../services/librarySnapshot';
import { omni } from '../../../services/onlineMusic/omni';
import { getPlaybackSongKey } from '../../../utils/appPlaybackGuards';

// Reuse the derived view while a page is hidden and independently cache the expensive ledger read.
type LocalInput = Pick<LibraryHomeSurfaceProps, 'localSongs' | 'localPlaylists' | 'localLibraryCatalog'>;
type Snapshot = { sessions: ListeningSessionRecord[]; candidates: SmartCandidate[]; truncated: boolean };
const empty: Snapshot = { sessions: [], candidates: [], truncated: false };
type History = { revision: number; records: ListeningSessionRecord[] };
const resources = boundedLibraryResources(4, () => ({ resource: new LibrarySnapshotResource<Snapshot>(),
    inputs: undefined as unknown[] | undefined, history: undefined as History | undefined }));
let legacyHistory: ReturnType<typeof getLocalPlayHistory> | undefined;
let observing = false;
const changes = new Set<() => void>();

export function useLibraryInsightsData(props: LibraryHomeSurfaceProps, active: boolean, source: string) {
    const accounts = useOnlineProviderAccountStore(state => state.accounts);
    const registry = useSyncExternalStore(omni.subscribeProviders, omni.getProviderRegistryVersion);
    const ids = useMemo(() => source === 'local' ? [] : omni.getProviderSummaries().filter(provider =>
        provider.availability.configured && (source === 'all' || provider.providerId === source)).map(provider => provider.providerId).sort(), [source, accounts, registry]);
    const scope = libraryAccountKey(ids), owner = JSON.stringify([source, scope]);
    const entry = resources.get(owner), { resource } = entry;
    const snapshot = useSyncExternalStore(resource.subscribe, resource.get);
    const includesLocal = source === 'all' || source === 'local';
    const local: LocalInput | null = includesLocal ? props : null;
    const likedIds = useMemo(() => JSON.stringify(ids.map(id => [id, accounts[id]?.likedSongIds])), [ids, accounts]);
    const favorites = useLibraryProviderFavorites(ids, scope, active, likedIds);
    const refresh = () => {
        const current = () => libraryAccountKey(ids) === scope;
        if (!current()) return;
        void resource.refresh(async () => {
            const accountIds = new Map(ids.flatMap(id => {
                const account = libraryScope(id);
                return account.ready && account.authenticated && account.userId != null ? [[id, account.userId] as const] : [];
            }));
            const revision = listeningStatisticsRevision();
            const readHistory = entry.history?.revision === revision ? Promise.resolve(entry.history.records)
                : readListeningSessions(0, Date.now() + 1, 50_001,
                record => record.providerId === 'local' ? includesLocal
                    : accountIds.has(record.providerId) && String(accountIds.get(record.providerId)) === record.accountKey)
                    .then(records => { entry.history = { revision, records }; return records; });
            const readLegacy = () => {
                if (legacyHistory) return legacyHistory;
                const request = getLocalPlayHistory({ throwOnError: true }).catch(error => {
                    if (legacyHistory === request) legacyHistory = undefined;
                    throw error;
                });
                return legacyHistory = request;
            };
            const [records, legacy] = await Promise.all([readHistory, local ? readLegacy() : Promise.resolve([])]);
            if (!current()) throw new LibraryRefreshError('libraryV2.insightsFailed');
            const sessions = records.length > 50_000 ? records.slice(0, 50_000) : records;
            const candidates = new Map<string, SmartCandidate>();
            sessions.forEach(record => candidates.set(record.songKey, { song: record.song }));
            if (local) {
                const history = new Map(legacy.map(record => [record.songId, record.lastPlayedAt]));
                const favorite = new Set(local.localPlaylists.find(playlist => playlist.isFavorite)?.songIds || []);
                const queue = buildLocalQueue(local.localSongs, undefined, local.localLibraryCatalog, LIST_ROW_COVER_SIZE);
                const localById = new Map(local.localSongs.map(song => [song.id, song]));
                queue.forEach(song => {
                    const track = song.localRef?.songId ? localById.get(song.localRef.songId) : undefined;
                    if (!track) return;
                    candidates.set(getPlaybackSongKey(song), { song, liked: favorite.has(track.id), addedAt: track.addedAt,
                        folder: track.folderName, legacyLastPlayed: history.get(track.id) });
                });
            }
            return { sessions, candidates: [...candidates.values()], truncated: records.length > 50_000 };
        }, 'libraryV2.insightsFailed', current);
    };
    useEffect(() => {
        if (!active) return;
        if (!observing) {
            observing = true;
            const onChange = () => {
                for (const entry of resources.values()) entry.resource.invalidate();
                changes.forEach(update => update());
            };
            window.addEventListener(LISTENING_STATISTICS_CHANGED, onChange);
            window.addEventListener(LOCAL_PLAY_HISTORY_UPDATED_EVENT, () => { legacyHistory = undefined; onChange(); });
            window.addEventListener('online', onChange);
        }
        const inputs = [local?.localSongs, local?.localPlaylists, local?.localLibraryCatalog];
        if (!entry.inputs || inputs.some((value, i) => entry.inputs?.[i] !== value)) {
            entry.inputs = inputs;
            resource.invalidate();
        }
        changes.add(refresh);
        refresh();
        return () => { changes.delete(refresh); };
    }, [active, resource, local?.localSongs, local?.localPlaylists, local?.localLibraryCatalog]);
    const data = snapshot.data ?? empty;
    const candidates = useMemo(() => {
        if (!favorites.songs.some(items => items?.length)) return data.candidates;
        const merged = new Map(data.candidates.map(item => [getPlaybackSongKey(item.song), item]));
        for (const favorite of favorites.songs) for (const song of favorite ?? []) {
            const key = getPlaybackSongKey(song);
            merged.set(key, { ...merged.get(key), song, liked: true });
        }
        return [...merged.values()];
    }, [data.candidates, favorites.songs]);
    return { ...data, candidates, queryOwner: owner, ready: snapshot.data !== undefined,
        loading: active && ((!snapshot.error && !snapshot.data) || favorites.states.some(item => !item.ready)),
        error: snapshot.error, favoriteStates: favorites.states,
        retryFavorite: (id: string) => favorites.retry(id),
        retry: () => { resource.invalidate(); refresh(); } };
}
