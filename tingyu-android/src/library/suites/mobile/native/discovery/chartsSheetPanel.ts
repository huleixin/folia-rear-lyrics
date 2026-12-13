import type { ChartsSheetState } from './useChartsSheetController';
import type { NativePanelModel } from '../../../../../types/nativePanels';
import type { ChartPlatformId } from '../../../../../types/charts';
import { CHART_PLATFORMS } from '../../../../../services/onlineMusic/charts';

export interface ChartsSheetPanelInput {
    open: boolean;
    activePlatform: ChartPlatformId;
    currentSnapshot: NonNullable<ChartsSheetState['snapshots'][ChartPlatformId]>;
    isLoading: boolean;
    refreshing: boolean;
}

export function buildChartsSheetPanel(input: ChartsSheetPanelInput): NativePanelModel | null {
    if (!input.open) return null;
    const { activePlatform, currentSnapshot: snapshot, isLoading, refreshing } = input;
    const charts = snapshot?.charts ?? [];

    let emptyText = '';
    let emptyTone: 'muted' | 'error' = 'muted';
    let retryActionId: string | undefined;
    let retryLabel: string | undefined;

    if (!isLoading && charts.length === 0) {
        if (snapshot.status === 'unsupported') {
            emptyText = snapshot.unsupportedReason || '该平台暂未提供可验证的官方排行榜接口。';
            emptyTone = 'muted';
        } else if (snapshot.status === 'auth-required') {
            emptyText = snapshot.errorMessage || '该平台榜单需要登录后查看。';
            emptyTone = 'error';
            retryActionId = 'charts:retry';
            retryLabel = '重试';
        } else if (snapshot.status === 'error') {
            emptyText = snapshot.errorMessage || '榜单暂时无法加载，请重试。';
            emptyTone = 'error';
            retryActionId = 'charts:retry';
            retryLabel = '重新加载';
        } else {
            emptyText = `${snapshot.platformLabel} 暂无可展示的官方排行榜。`;
            emptyTone = 'muted';
            retryActionId = 'charts:retry';
            retryLabel = '刷新';
        }
    }

    return {
        kind: 'sheet',
        title: '排行榜',
        subtitle: '发现此刻正在流行的音乐',
        heightFraction: 0.88,
        headerAction: {
            id: 'charts:refresh',
            label: isLoading || refreshing ? '刷新中' : '刷新',
            icon: 'refresh-cw',
            spinning: isLoading || refreshing,
            disabled: isLoading || refreshing,
        },
        blocks: [
            {
                kind: 'tabs',
                id: 'charts:platform',
                items: CHART_PLATFORMS.map(platform => ({
                    id: platform.platformId,
                    label: platform.shortLabel,
                    selected: platform.platformId === activePlatform,
                })),
            },
            {
                kind: 'cards',
                id: 'charts:cards',
                groupKey: activePlatform,
                loading: isLoading && charts.length === 0,
                items: charts.map(chart => ({
                    id: `chart:${chart.collectionId}`,
                    title: chart.name,
                    subtitle: chart.description || (chart.trackCount ? `共 ${chart.trackCount} 首热门歌曲` : '官方排行榜'),
                    badge: [
                        chart.updateTimeLabel,
                        typeof chart.trackCount === 'number' && chart.trackCount > 0 ? `${chart.trackCount} 首` : '',
                    ].filter(Boolean).join(' · ') || undefined,
                    coverUrl: chart.coverUrl || undefined,
                    icon: 'list-ordered',
                })),
                ...(emptyText ? { emptyText, emptyTone } : {}),
                ...(retryActionId ? { retryActionId, retryLabel } : {}),
            },
            ...(snapshot.status === 'stale' && snapshot.errorMessage
                ? [{
                    kind: 'note' as const,
                    id: 'charts:stale-note',
                    text: snapshot.errorMessage,
                    tone: 'error' as const,
                }]
                : []),
        ],
    };
}
