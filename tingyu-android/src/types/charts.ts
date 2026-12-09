import type { OnlineProviderId, ProviderCollection, ProviderErrorCode } from './onlineMusic';

export type ChartPlatformId = 'qq' | 'netease' | 'kugou' | 'qishui' | 'kuwo';

export type ChartFetchStatus =
    | 'idle'
    | 'loading'
    | 'ready'
    | 'stale'
    | 'empty'
    | 'error'
    | 'auth-required'
    | 'unsupported';

export interface ChartPlatformDescriptor {
    platformId: ChartPlatformId;
    providerId: OnlineProviderId;
    label: string;
    shortLabel: string;
}

export interface UnifiedChartSummary {
    platformId: ChartPlatformId;
    providerId: OnlineProviderId;
    chartId: string;
    collectionId: string;
    name: string;
    description: string;
    coverUrl: string;
    updateTimeLabel: string;
    trackCount?: number;
    collection: ProviderCollection;
}

export interface UnifiedPlatformChartsSnapshot {
    platformId: ChartPlatformId;
    platformLabel: string;
    providerId: OnlineProviderId;
    status: ChartFetchStatus;
    charts: UnifiedChartSummary[];
    fetchedAt?: number;
    fromCache?: boolean;
    errorCode?: ProviderErrorCode | 'runtime-unavailable' | 'unsupported';
    errorMessage?: string;
    unsupportedReason?: string;
}
