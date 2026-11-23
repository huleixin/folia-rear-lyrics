import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChartPlatformId, UnifiedChartSummary, UnifiedPlatformChartsSnapshot } from '../../../../../types/charts';
import {
    CHART_PLATFORMS,
    getCachedPlatformCharts,
    loadPlatformCharts,
    resolveDefaultChartPlatform,
} from '../../../../../services/onlineMusic/charts';

export interface ChartsSheetState {
    open: boolean;
    activePlatform: ChartPlatformId;
    snapshots: Partial<Record<ChartPlatformId, UnifiedPlatformChartsSnapshot>>;
    loadingPlatform: ChartPlatformId | null;
    refreshing: boolean;
}

export function useChartsSheetController(preferredProviderId?: string | null) {
    const [open, setOpen] = useState(false);
    const [activePlatform, setActivePlatform] = useState<ChartPlatformId>(() => resolveDefaultChartPlatform(preferredProviderId));
    const [snapshots, setSnapshots] = useState<Partial<Record<ChartPlatformId, UnifiedPlatformChartsSnapshot>>>({});
    const [loadingPlatform, setLoadingPlatform] = useState<ChartPlatformId | null>(null);
    const [refreshing, setRefreshing] = useState(false);

    const generationRef = useRef(0);
    const controllerRef = useRef<AbortController | null>(null);

    const cancelActiveRequest = useCallback(() => {
        generationRef.current += 1;
        controllerRef.current?.abort();
        controllerRef.current = null;
        setLoadingPlatform(null);
        setRefreshing(false);
    }, []);

    const loadPlatform = useCallback(async (platformId: ChartPlatformId, refresh = false) => {
        const generation = ++generationRef.current;
        controllerRef.current?.abort();
        const controller = new AbortController();
        controllerRef.current = controller;

        const cached = !refresh ? getCachedPlatformCharts(platformId) : null;
        if (cached) {
            setSnapshots(prev => ({ ...prev, [platformId]: cached }));
        }

        setLoadingPlatform(platformId);
        setRefreshing(refresh);

        try {
            const snapshot = await loadPlatformCharts(platformId, { refresh, signal: controller.signal });
            if (generation !== generationRef.current || controller.signal.aborted) return;
            setSnapshots(prev => ({ ...prev, [platformId]: snapshot }));
        } catch (error) {
            if ((error as Error)?.name === 'AbortError' || generation !== generationRef.current) return;
        } finally {
            if (generation === generationRef.current) {
                if (controllerRef.current === controller) controllerRef.current = null;
                setLoadingPlatform(null);
                setRefreshing(false);
            }
        }
    }, []);

    const openSheet = useCallback((initialPlatform?: ChartPlatformId) => {
        const target = initialPlatform ?? resolveDefaultChartPlatform(preferredProviderId);
        setActivePlatform(target);
        setOpen(true);
        void loadPlatform(target, false);
    }, [loadPlatform, preferredProviderId]);

    const closeSheet = useCallback(() => {
        setOpen(false);
        cancelActiveRequest();
    }, [cancelActiveRequest]);

    const selectPlatform = useCallback((platformId: ChartPlatformId) => {
        setActivePlatform(platformId);
        void loadPlatform(platformId, false);
    }, [loadPlatform]);

    const refreshCurrent = useCallback(() => {
        void loadPlatform(activePlatform, true);
    }, [activePlatform, loadPlatform]);

    useEffect(() => () => {
        controllerRef.current?.abort();
    }, []);

    const currentSnapshot: UnifiedPlatformChartsSnapshot = snapshots[activePlatform] ?? {
        platformId: activePlatform,
        platformLabel: CHART_PLATFORMS.find(p => p.platformId === activePlatform)?.label ?? activePlatform,
        providerId: CHART_PLATFORMS.find(p => p.platformId === activePlatform)?.providerId ?? 'qq',
        status: loadingPlatform === activePlatform ? 'loading' : 'idle',
        charts: [],
    };

    const findChart = useCallback((collectionId: string): UnifiedChartSummary | undefined => (
        currentSnapshot.charts.find(chart => chart.collectionId === collectionId)
    ), [currentSnapshot.charts]);

    return {
        open,
        activePlatform,
        snapshots,
        currentSnapshot,
        isLoading: loadingPlatform === activePlatform,
        refreshing,
        openSheet,
        closeSheet,
        selectPlatform,
        refreshCurrent,
        findChart,
    };
}
