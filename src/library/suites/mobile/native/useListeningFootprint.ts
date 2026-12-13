import React, { useEffect, useMemo, useState } from 'react';
import {
    buildMonthlyRecapCopy,
    computeLongestContinuousListeningSeconds,
    computeNewDiscoveries,
    LISTENING_STATISTICS_CHANGED,
    LISTENING_STATISTICS_SYNC,
    readListeningSessions,
    summarizeListening,
} from '../../../../services/listeningStatistics';
import type { ListeningSessionRecord } from '../../../../types/listeningStatistics';
import { useOnlineProviderAccountStore } from '../../../../stores/useOnlineProviderAccountStore';
import { useListeningCatalogNavigation } from '../../../core/bindings/useListeningCatalogNavigation';
import type { LibraryHomeSurfaceProps } from '../../../core/contracts/suite';
import { dayRange, monthRange } from '../../../core/model/listeningRange';
import { libraryScope } from '../../../core/services/unifiedLibrarySource';
import { useModalBackHandler } from '../../../../hooks/useModalBackHandler';
import type { SongResult } from '../../../../types';
import ListeningFootprintPage, { type FootprintTab } from './ListeningFootprintPage';
import { useHomeSourceStore } from '../../../../stores/useHomeSourceStore';

const FOOTPRINT_TAB_STORAGE_KEY = 'tingyu_footprint_tab_v1';

function loadInitialTab(): FootprintTab {
    try {
        const saved = window.localStorage?.getItem(FOOTPRINT_TAB_STORAGE_KEY);
        if (saved === 'today' || saved === 'month') return saved;
    } catch { /* ignore */ }
    return 'month';
}

/** Formal secondary Listening Footprint page bound to real effective listening sessions. */
export function useListeningFootprint(
    _source: string,
    _scopeOwner: string,
    active: boolean,
    play: (song: SongResult, queue?: SongResult[]) => void,
    clear: () => void,
    owner: string,
    navigation: Pick<LibraryHomeSurfaceProps, 'localSongs' | 'localLibraryCatalog' | 'onOpenGridView'>,
) {
    const nowInit = new Date();
    const [opened, setOpened] = useState(false);
    const [tab, setTabState] = useState<FootprintTab>(loadInitialTab);
    const [selectedDay, setSelectedDay] = useState<string>(() => nowInit.toLocaleDateString('sv-SE'));
    const [selectedMonth, setSelectedMonth] = useState<{ year: number; month: number }>(() => ({
        year: nowInit.getFullYear(),
        month: nowInit.getMonth() + 1,
    }));
    const [calendarMonth, setCalendarMonth] = useState<{ year: number; month: number }>(() => ({
        year: nowInit.getFullYear(),
        month: nowInit.getMonth() + 1,
    }));
    const [revision, setRevision] = useState(0);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(false);
    const [periodRecords, setPeriodRecords] = useState<ListeningSessionRecord[]>([]);
    const [priorRecords, setPriorRecords] = useState<ListeningSessionRecord[]>([]);
    const [calendarRecordedDays, setCalendarRecordedDays] = useState<Set<string>>(() => new Set());

    const accounts = useOnlineProviderAccountStore(state => state.accounts);
    const accountSig = JSON.stringify(
        Object.entries(accounts).map(([id, acc]) => [id, acc.hydration, acc.status, acc.user?.id]),
    );

    const setTab = (next: FootprintTab) => {
        setTabState(next);
        try {
            window.localStorage?.setItem(FOOTPRINT_TAB_STORAGE_KEY, next);
        } catch { /* ignore */ }
    };

    const { openEntity } = useListeningCatalogNavigation(owner, active, opened, navigation);
    useModalBackHandler(opened && active, () => setOpened(false));

    useEffect(() => {
        if (!opened || !active) return;
        const onChanged = () => setRevision(v => v + 1);
        window.addEventListener(LISTENING_STATISTICS_CHANGED, onChanged);
        window.dispatchEvent(new Event(LISTENING_STATISTICS_SYNC));
        return () => window.removeEventListener(LISTENING_STATISTICS_CHANGED, onChanged);
    }, [opened, active]);

    const bounds = useMemo(() => {
        const now = Date.now();
        if (tab === 'today') {
            return dayRange(selectedDay, now);
        }
        return monthRange(selectedMonth.year, selectedMonth.month, now);
    }, [tab, selectedDay, selectedMonth, revision]);

    useEffect(() => {
        if (!opened || !active || !bounds) return;
        let cancelled = false;
        setLoading(true);
        setError(false);

        const accountIds = new Map<string, string>();
        for (const id of Object.keys(accounts)) {
            const scope = libraryScope(id);
            if (scope.ready && scope.authenticated && scope.userId != null) {
                accountIds.set(id, String(scope.userId));
            }
        }
        const accepts = (record: ListeningSessionRecord) =>
            record.providerId === 'local' || (accountIds.get(record.providerId) ?? 'anonymous') === record.accountKey;

        Promise.all([
            readListeningSessions(bounds.from, bounds.to, 50_001, accepts),
            readListeningSessions(0, bounds.from, 50_001, accepts),
        ])
            .then(([cur, prior]) => {
                if (cancelled) return;
                setPeriodRecords(cur.slice(0, 50_000));
                setPriorRecords(prior.slice(0, 50_000));
                setLoading(false);
            })
            .catch(() => {
                if (cancelled) return;
                setPeriodRecords([]);
                setPriorRecords([]);
                setError(true);
                setLoading(false);
            });

        return () => { cancelled = true; };
    }, [opened, active, bounds, accountSig, revision]);

    useEffect(() => {
        if (!opened || !active) return;
        let cancelled = false;
        const calBounds = monthRange(calendarMonth.year, calendarMonth.month, Date.now());
        const accountIds = new Map<string, string>();
        for (const id of Object.keys(accounts)) {
            const scope = libraryScope(id);
            if (scope.ready && scope.authenticated && scope.userId != null) {
                accountIds.set(id, String(scope.userId));
            }
        }
        const accepts = (record: ListeningSessionRecord) =>
            record.providerId === 'local' || (accountIds.get(record.providerId) ?? 'anonymous') === record.accountKey;

        void readListeningSessions(calBounds.from, calBounds.to, 50_001, accepts)
            .then(records => {
                if (cancelled) return;
                const summary = summarizeListening(records, calBounds);
                const days = new Set<string>();
                for (const d of summary.daily) {
                    if (d.seconds > 0) days.add(d.day);
                }
                setCalendarRecordedDays(days);
            })
            .catch(() => {});
        return () => { cancelled = true; };
    }, [opened, active, calendarMonth, accountSig, revision]);

    const report = useMemo(() => {
        if (!opened || !active || !bounds) {
            return {
                summary: summarizeListening([]),
                longestStreakSeconds: 0,
                newDiscoveries: [],
                activeDays: 0,
                recapLines: [] as string[],
            };
        }
        const summary = summarizeListening(periodRecords, bounds);
        const longestStreakSeconds = computeLongestContinuousListeningSeconds(periodRecords, bounds);
        const newDiscoveries = computeNewDiscoveries(periodRecords, priorRecords, 10);
        const activeDays = summary.daily.filter(d => d.seconds > 0).length;
        const recapLines = buildMonthlyRecapCopy({
            year: selectedMonth.year,
            month: selectedMonth.month,
            summary,
            activeDays,
            longestStreakSeconds,
            newDiscoveriesCount: newDiscoveries.length,
        });
        return { summary, longestStreakSeconds, newDiscoveries, activeDays, recapLines };
    }, [opened, active, bounds, periodRecords, priorRecords, selectedMonth]);

    const page = React.createElement(ListeningFootprintPage, {
        open: opened && active,
        onClose: () => setOpened(false),
        tab,
        onTabChange: setTab,
        selectedDay,
        onSelectDay: setSelectedDay,
        selectedMonth,
        onSelectMonth: setSelectedMonth,
        calendarMonth,
        onCalendarMonthChange: setCalendarMonth,
        calendarRecordedDays,
        summary: report.summary,
        longestStreakSeconds: report.longestStreakSeconds,
        newDiscoveries: report.newDiscoveries,
        activeDays: report.activeDays,
        recapLines: report.recapLines,
        loading,
        error,
        onRetry: () => setRevision(v => v + 1),
        onPlaySong: play,
        onOpenEntity: (entry, kind) => { void openEntity(entry, kind); },
        onClearStats: clear,
        onGoDiscover: () => {
            setOpened(false);
            useHomeSourceStore.getState().setSource('online');
            window.dispatchEvent(new CustomEvent('tingyu-navigate-tab', { detail: { tab: 'home' } }));
        },
    });

    return { opened, open: () => setOpened(true), close: () => setOpened(false), page };
}
