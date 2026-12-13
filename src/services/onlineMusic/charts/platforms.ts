import type { ChartPlatformDescriptor, ChartPlatformId } from '../../../types/charts';

export const CHART_PLATFORMS: readonly ChartPlatformDescriptor[] = [
    { platformId: 'qq', providerId: 'qq', label: 'QQ 音乐', shortLabel: 'QQ 音乐' },
    { platformId: 'netease', providerId: 'netease', label: '网易云音乐', shortLabel: '网易云' },
    { platformId: 'kugou', providerId: 'kugou', label: '酷狗音乐', shortLabel: '酷狗' },
    { platformId: 'qishui', providerId: 'qishui', label: '汽水音乐', shortLabel: '汽水' },
    { platformId: 'kuwo', providerId: 'bodian', label: '酷我音乐', shortLabel: '酷我' },
] as const;

export const getChartPlatformDescriptor = (platformId: ChartPlatformId): ChartPlatformDescriptor => (
    CHART_PLATFORMS.find(item => item.platformId === platformId) ?? CHART_PLATFORMS[0]
);

export const resolveDefaultChartPlatform = (preferredProviderId?: string | null): ChartPlatformId => {
    if (!preferredProviderId || preferredProviderId === 'all') return 'qq';
    if (preferredProviderId === 'bodian' || preferredProviderId === 'lx-kw') return 'kuwo';
    if (preferredProviderId === 'lx-tx') return 'qq';
    if (preferredProviderId === 'lx-wy') return 'netease';
    if (preferredProviderId === 'lx-kg') return 'kugou';
    const matched = CHART_PLATFORMS.find(
        item => item.platformId === preferredProviderId || item.providerId === preferredProviderId,
    );
    return matched?.platformId ?? 'qq';
};
