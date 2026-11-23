import { useEffect, useState } from 'react';
import {
    LISTENING_STATISTICS_CHANGED,
    readListeningSessions,
    summarizeListening,
} from '../../../../services/listeningStatistics';
import { useOnlineProviderAccountStore } from '../../../../stores/useOnlineProviderAccountStore';
import { dayRange, monthRange } from '../../../core/model/listeningRange';
import { libraryScope } from '../../../core/services/unifiedLibrarySource';

export interface FootprintOverviewData {
    todaySeconds: number;
    todaySongs: number;
    monthSeconds: number;
}

export function formatOverviewDuration(seconds: number): string {
    const sec = Math.max(0, Math.round(seconds));
    if (sec === 0) return '0分钟';
    if (sec < 60) return `${sec}秒`;
    const mins = Math.floor(sec / 60);
    if (mins < 60) return `${mins}分钟`;
    const hours = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem > 0 ? `${hours}小时${rem}分钟` : `${hours}小时`;
}

/** All-source listening overview for the Library home card, invariant to the active source filter. */
export function useFootprintOverview(active: boolean): FootprintOverviewData {
    const [overview, setOverview] = useState<FootprintOverviewData>({
        todaySeconds: 0,
        todaySongs: 0,
        monthSeconds: 0,
    });
    const [revision, setRevision] = useState(0);
    const accounts = useOnlineProviderAccountStore(state => state.accounts);
    const accountSig = JSON.stringify(
        Object.entries(accounts).map(([id, acc]) => [id, acc.hydration, acc.status, acc.user?.id]),
    );

    useEffect(() => {
        if (!active) return;
        const onChanged = () => setRevision(v => v + 1);
        window.addEventListener(LISTENING_STATISTICS_CHANGED, onChanged);
        return () => window.removeEventListener(LISTENING_STATISTICS_CHANGED, onChanged);
    }, [active]);

    useEffect(() => {
        if (!active) return;
        let cancelled = false;
        const now = Date.now();
        const nowDate = new Date(now);
        const todayStr = nowDate.toLocaleDateString('sv-SE');
        const todayBounds = dayRange(todayStr, now);
        const monthBounds = monthRange(nowDate.getFullYear(), nowDate.getMonth() + 1, now);
        if (!todayBounds) return;

        const accountIds = new Map<string, string>();
        for (const id of Object.keys(accounts)) {
            const scope = libraryScope(id);
            if (scope.ready && scope.authenticated && scope.userId != null) {
                accountIds.set(id, String(scope.userId));
            }
        }
        const accepts = (record: { providerId: string; accountKey: string }) =>
            record.providerId === 'local' || (accountIds.get(record.providerId) ?? 'anonymous') === record.accountKey;

        const minFrom = Math.min(todayBounds.from, monthBounds.from);
        const maxTo = Math.max(todayBounds.to, monthBounds.to);

        void readListeningSessions(minFrom, maxTo, 50_001, accepts)
            .then(records => {
                if (cancelled) return;
                const todaySummary = summarizeListening(records, todayBounds);
                const monthSummary = summarizeListening(records, monthBounds);
                setOverview({
                    todaySeconds: Math.round(todaySummary.seconds),
                    todaySongs: todaySummary.songs,
                    monthSeconds: Math.round(monthSummary.seconds),
                });
            })
            .catch(() => {});

        return () => { cancelled = true; };
    }, [active, revision, accountSig]);

    return overview;
}
