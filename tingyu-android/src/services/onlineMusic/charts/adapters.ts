import type { ChartPlatformId, UnifiedChartSummary, UnifiedPlatformChartsSnapshot } from '../../../types/charts';
import { OnlineProviderError } from '../../../types/onlineMusic';
import { neteaseApi } from '../../netease';
import { getBodianTransportAvailability, requestBodian } from '../bodianTransport';
import { getKugouTransportAvailability, requestKugou } from '../kugouTransport';
import { getQqChartCatalog } from '../qqCharts';
import { getChartPlatformDescriptor } from './platforms';

export interface ChartAdapterFetchOutcome {
    status: 'ready' | 'empty' | 'unsupported';
    charts: UnifiedChartSummary[];
    unsupportedReason?: string;
}

const httpsUrl = (raw: unknown): string => {
    const value = String(raw || '').trim();
    if (!value) return '';
    return value.replace(/^http:\/\//i, 'https://');
};

const compactDescription = (raw: unknown): string => (
    String(raw || '')
        .replace(/\r?\n+/g, ' · ')
        .replace(/\s+/g, ' ')
        .trim()
);

const formatDateMs = (raw: unknown): string => {
    const value = Number(raw);
    if (!Number.isFinite(value) || value <= 0) return '';
    try {
        const d = new Date(value);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    } catch {
        return '';
    }
};

function selectByTargets<T>(
    items: readonly T[],
    matchers: ReadonlyArray<{ test: (item: T) => boolean }>,
    getId: (item: T) => string,
): T[] {
    const chosen: T[] = [];
    const seen = new Set<string>();
    for (const matcher of matchers) {
        const match = items.find(item => !seen.has(getId(item)) && matcher.test(item));
        if (match) {
            seen.add(getId(match));
            chosen.push(match);
        }
    }
    return chosen;
}

async function fetchQqCharts(): Promise<ChartAdapterFetchOutcome> {
    const all = await getQqChartCatalog();
    const targets = selectByTargets(
        all,
        [
            { test: item => /^(?:QQ音乐)?热歌榜$/.test(item.collection.name.trim()) },
            { test: item => /^(?:QQ音乐)?新歌榜$/.test(item.collection.name.trim()) },
            { test: item => /^(?:QQ音乐)?飙升榜$/.test(item.collection.name.trim()) },
            { test: item => /^(?:QQ音乐)?流行指数榜$/.test(item.collection.name.trim()) },
        ],
        item => String(item.topId),
    );
    const charts: UnifiedChartSummary[] = targets.map(item => ({
        platformId: 'qq',
        providerId: 'qq',
        chartId: String(item.topId),
        collectionId: String(item.collection.id),
        name: item.collection.name,
        description: compactDescription(item.collection.description),
        coverUrl: httpsUrl(item.collection.coverUrl),
        updateTimeLabel: item.updateTimeLabel || item.period || '',
        ...(typeof item.collection.trackCount === 'number' ? { trackCount: item.collection.trackCount } : {}),
        collection: item.collection,
    }));
    return { status: charts.length ? 'ready' : 'empty', charts };
}

async function fetchNeteaseCharts(): Promise<ChartAdapterFetchOutcome> {
    const response = await neteaseApi.getToplists();
    if (Number(response?.code) !== 200 || !Array.isArray(response?.list)) {
        throw new OnlineProviderError('invalid-response', 'NetEase chart list is unavailable', 'netease');
    }
    const targets = selectByTargets<any>(
        response.list,
        [
            { test: item => /^(?:网易云|云音乐)?热歌榜$/.test(String(item?.name || '').trim()) },
            { test: item => /^(?:网易云|云音乐)?新歌榜$/.test(String(item?.name || '').trim()) },
            { test: item => /^(?:网易云|云音乐)?飙升榜$/.test(String(item?.name || '').trim()) },
            { test: item => /^(?:网易云|云音乐)?原创榜$/.test(String(item?.name || '').trim()) },
        ],
        item => String(item?.id ?? ''),
    );
    const charts: UnifiedChartSummary[] = targets.map(item => {
        const id = String(item.id);
        const name = String(item.name || '').trim();
        const coverUrl = httpsUrl(item.coverImgUrl);
        const description = compactDescription(item.description);
        const trackCount = Number(item.trackCount);
        const updateFreq = String(item.updateFrequency || '').trim();
        const dateLabel = formatDateMs(item.updateTime);
        const updateTimeLabel = updateFreq || dateLabel;
        const collection = {
            providerId: 'netease' as const,
            id,
            type: 'playlist' as const,
            name,
            ...(coverUrl ? { coverUrl } : {}),
            description,
            ...(Number.isFinite(trackCount) && trackCount > 0 ? { trackCount } : {}),
            isOwned: false,
            ...(updateTimeLabel ? { providerData: { updateTimeLabel } } : {}),
        };
        return {
            platformId: 'netease',
            providerId: 'netease',
            chartId: id,
            collectionId: id,
            name,
            description,
            coverUrl,
            updateTimeLabel,
            ...(typeof collection.trackCount === 'number' ? { trackCount: collection.trackCount } : {}),
            collection,
        };
    });
    return { status: charts.length ? 'ready' : 'empty', charts };
}

async function fetchKugouCharts(): Promise<ChartAdapterFetchOutcome> {
    if (!getKugouTransportAvailability().configured) {
        return {
            status: 'unsupported',
            charts: [],
            unsupportedReason: '当前环境未启用酷狗通道，请在 Android 客户端查看。',
        };
    }
    const response = await requestKugou<any>('rank_list', {});
    const list: any[] = Array.isArray(response?.data?.info) ? response.data.info : [];
    if (!list.length) {
        throw new OnlineProviderError('invalid-response', 'KuGou chart list is unavailable', 'kugou');
    }
    const targets = selectByTargets<any>(
        list,
        [
            { test: item => Number(item?.rankid) === 8888 || /^(?:酷狗)?TOP\s*500$/i.test(String(item?.rankname || '').trim()) },
            { test: item => Number(item?.rankid) === 6666 || /^(?:酷狗)?飙升榜$/.test(String(item?.rankname || '').trim()) },
            { test: item => Number(item?.rankid) === 52144 || /^(?:酷狗)?短视频热歌榜$/.test(String(item?.rankname || '').trim()) },
        ],
        item => String(item?.rankid ?? ''),
    );
    const charts: UnifiedChartSummary[] = targets.map(item => {
        const rankId = String(item.rankid);
        const collectionId = `chart:${rankId}`;
        const name = String(item.rankname || '').trim();
        const coverUrl = httpsUrl(item.imgurl || item.banner7url || item.bannerurl || '').replace(/\{size\}/g, '400');
        const description = compactDescription(item.intro);
        const updateTimeLabel = String(item.update_frequency || '').trim();
        const trackCount = Number(item.song_count ?? item.total);
        const collection = {
            providerId: 'kugou' as const,
            id: collectionId,
            type: 'playlist' as const,
            name,
            ...(coverUrl ? { coverUrl } : {}),
            description,
            ...(Number.isFinite(trackCount) && trackCount > 0 ? { trackCount } : {}),
            isOwned: false,
            providerData: { rankid: rankId, ...(updateTimeLabel ? { updateTimeLabel } : {}) },
        };
        return {
            platformId: 'kugou',
            providerId: 'kugou',
            chartId: rankId,
            collectionId,
            name,
            description,
            coverUrl,
            updateTimeLabel,
            ...(typeof collection.trackCount === 'number' ? { trackCount: collection.trackCount } : {}),
            collection,
        };
    });
    return { status: charts.length ? 'ready' : 'empty', charts };
}

async function fetchKuwoCharts(): Promise<ChartAdapterFetchOutcome> {
    if (!getBodianTransportAvailability().configured) {
        return {
            status: 'unsupported',
            charts: [],
            unsupportedReason: '当前环境未启用酷我榜单通道，请在 Android 客户端查看。',
        };
    }
    const data = await requestBodian<{ charts?: any[] }>('bang_list', {});
    const list = Array.isArray(data?.charts) ? data.charts : [];
    const targets = selectByTargets<any>(
        list,
        [
            { test: item => String(item?.id) === '16' || /^(?:酷我)?热歌榜$/.test(String(item?.name || '').trim()) },
            { test: item => String(item?.id) === '17' || /^(?:酷我)?新歌榜$/.test(String(item?.name || '').trim()) },
            { test: item => String(item?.id) === '93' || /^(?:酷我)?飙升榜$/.test(String(item?.name || '').trim()) },
        ],
        item => String(item?.id ?? ''),
    );
    const charts: UnifiedChartSummary[] = targets.map(item => {
        const rawId = String(item.id);
        const collectionId = `chart:${rawId}`;
        const rawName = String(item.name || '').trim();
        const name = rawName.startsWith('酷我') ? rawName : `酷我${rawName}`;
        const coverUrl = httpsUrl(item.pic);
        const pub = String(item.pub || '').trim();
        const description = pub ? `更新于 ${pub}` : '';
        const collection = {
            providerId: 'bodian' as const,
            id: collectionId,
            type: 'playlist' as const,
            name,
            ...(coverUrl ? { coverUrl } : {}),
            description,
            isOwned: false,
            providerData: { source: 4, chartId: rawId, ...(pub ? { pub } : {}) },
        };
        return {
            platformId: 'kuwo',
            providerId: 'bodian',
            chartId: rawId,
            collectionId,
            name,
            description,
            coverUrl,
            updateTimeLabel: pub,
            collection,
        };
    });
    return { status: charts.length ? 'ready' : 'empty', charts };
}

async function fetchQishuiCharts(): Promise<ChartAdapterFetchOutcome> {
    return {
        status: 'unsupported',
        charts: [],
        unsupportedReason: '汽水音乐开放协议暂未提供官方排行榜接口（热歌榜、新歌榜、欧美榜暂无法验证），暂不展示未验证榜单。',
    };
}

export async function fetchChartsForPlatform(platformId: ChartPlatformId): Promise<ChartAdapterFetchOutcome> {
    switch (platformId) {
        case 'qq': return fetchQqCharts();
        case 'netease': return fetchNeteaseCharts();
        case 'kugou': return fetchKugouCharts();
        case 'qishui': return fetchQishuiCharts();
        case 'kuwo': return fetchKuwoCharts();
    }
}

export function describeChartError(platformId: ChartPlatformId, error: unknown): Pick<UnifiedPlatformChartsSnapshot, 'errorCode' | 'errorMessage'> {
    const label = getChartPlatformDescriptor(platformId).label;
    if (error instanceof OnlineProviderError) {
        switch (error.code) {
            case 'auth-required':
                return { errorCode: 'auth-required', errorMessage: `${label}榜单需要登录后访问，请先前往账号管理登录。` };
            case 'timeout':
                return { errorCode: 'timeout', errorMessage: `${label}榜单加载超时，请检查网络后重试。` };
            case 'network':
                return { errorCode: 'network', errorMessage: `网络连接异常，暂时无法获取${label}榜单。` };
            case 'rate-limited':
                return { errorCode: 'rate-limited', errorMessage: `${label}请求过于频繁，请稍后再试。` };
            case 'unsupported':
                return { errorCode: 'unsupported', errorMessage: `当前运行环境暂不支持获取${label}榜单。` };
            default:
                return { errorCode: error.code, errorMessage: `${label}榜单数据暂时不可用，请点击重试。` };
        }
    }
    const msg = error instanceof Error ? error.message : String(error || '');
    if (/timeout|timed out/i.test(msg)) {
        return { errorCode: 'timeout', errorMessage: `${label}榜单加载超时，请重试。` };
    }
    if (/network|failed to fetch|offline|ECONN/i.test(msg)) {
        return { errorCode: 'network', errorMessage: `网络不可用，无法加载${label}榜单。` };
    }
    return { errorCode: 'unavailable', errorMessage: `${label}榜单暂时无法加载，请重试。` };
}
