import { useEffect, useState, useSyncExternalStore } from 'react';
import { formatListeningDurationCn, LISTENING_STATISTICS_CHANGED, readListeningSessions } from '../../../services/listeningStatistics';
import { useOnlineProviderAccountStore } from '../../../stores/useOnlineProviderAccountStore';
import { libraryAccountKey } from '../services/libraryAccountIdentity';
import { boundedLibraryResources, LibrarySnapshotResource } from '../services/librarySnapshot';
import { calendarOverviewWindow, summarizeOverview, type FootprintOverviewData } from '../model/footprintOverview';

export const formatOverviewDuration = formatListeningDurationCn;
const resources = boundedLibraryResources(3, () => new LibrarySnapshotResource<FootprintOverviewData>(
    (a, b) => a.todaySeconds === b.todaySeconds && a.todaySongs === b.todaySongs && a.monthSeconds === b.monthSeconds));
let observing = false;
const changes = new Set<() => void>();

/** Read from the existing durable session ledger, once per scope/revision for the whole app. */
export function useFootprintOverview(active: boolean) {
    const accounts = useOnlineProviderAccountStore(state => state.accounts);
    const ids = Object.keys(accounts).sort();
    const scope = libraryAccountKey(ids);
    const calendar = calendarOverviewWindow();
    const [, setClock] = useState(0);
    const resource = resources.get(JSON.stringify([scope, calendar.key]));
    const snapshot = useSyncExternalStore(resource.subscribe, resource.get);
    useEffect(() => {
        if (!active) return;
        if (!observing) {
            observing = true;
            window.addEventListener(LISTENING_STATISTICS_CHANGED, () => {
                for (const value of resources.values()) value.invalidate();
                changes.forEach(refresh => refresh());
            });
        }
        const refresh = () => {
            const bounds = calendarOverviewWindow();
            if (bounds.key !== calendar.key) { setClock(value => value + 1); return; }
            const accepts = ({ providerId, accountKey }: { providerId: string; accountKey: string }) => {
                if (providerId === 'local') return true;
                const account = accounts[providerId];
                if (account && account.hydration !== 'ready') return false;
                return accountKey === (account?.status === 'authenticated' && account.user?.id != null ? String(account.user.id) : 'anonymous');
            };
            void resource.refresh(async () => summarizeOverview(await readListeningSessions(
                bounds.monthFrom, bounds.to, 50_001, accepts), bounds), '加载失败',
            () => calendarOverviewWindow().key === calendar.key && libraryAccountKey(ids) === scope);
        };
        const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
        changes.add(refresh);
        refresh();
        const midnight = window.setTimeout(refresh, Math.max(0, calendar.nextDay - Date.now()));
        // Time-zone/clock changes while the WebView stays in the foreground have no browser event.
        // Check only the calendar key; this does not read the database or re-render the page.
        const clock = window.setInterval(onVisible, 60_000);
        document.addEventListener('visibilitychange', onVisible);
        window.addEventListener('focus', onVisible);
        return () => {
            changes.delete(refresh);
            window.clearTimeout(midnight); window.clearInterval(clock);
            document.removeEventListener('visibilitychange', onVisible);
            window.removeEventListener('focus', onVisible);
        };
    }, [active, resource]);
    return snapshot;
}
