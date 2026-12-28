import { OnlineProviderError, type MediaId, type ProviderCollection } from '../../types/onlineMusic';
import { requestQq } from './qqTransport';
import { normalizeQqSong } from './qqNormalize';
import { normalizeQqDescription } from './qqDescription';

// src/services/onlineMusic/qqCharts.ts
const PREFIX = 'new-chart:';
const CHART_PREFIX = 'chart:';
const fail = (message: string): never => { throw new OnlineProviderError('invalid-response', message, 'qq'); };

const normalizeChartCover = (raw: unknown): string => {
    const value = String(raw || '').trim();
    if (!value) return '';
    return value.replace(/^http:\/\//i, 'https://');
};

// The embedded bridge and the existing qq-music-api server wrap the same musicu response differently.
function unwrap(response: any): any {
    const body = response?.response ?? response;
    if (Number(body?.code) !== 0) return fail(`QQ chart business code: ${body?.code}`);
    const block = body.req_0 ?? body.req_1;
    if (block && Number(block.code) !== 0) return fail(`QQ chart detail code: ${block.code}`);
    return block ? block.data : body.data;
}
function chartsIn(value: any): any[] {
    if (!value || typeof value !== 'object') return [];
    return [...((value.topId != null || value.id != null) && (value.title || value.topTitle) ? [value] : []),
        ...Object.values(value).flatMap(chartsIn)];
}
export function parseQqChartId(id: MediaId) {
    const match = String(id).match(/^(new-chart|chart):(\d+):(.*)$/);
    return match ? { kind: match[1] as 'new-chart' | 'chart', topId: Number(match[2]), period: decodeURIComponent(match[3]) } : null;
}
export interface QqChartCatalogItem {
    collection: ProviderCollection;
    topId: number;
    period: string;
    updateTimeLabel: string;
}
export async function getQqChartCatalog(): Promise<QqChartCatalogItem[]> {
    const charts = chartsIn(unwrap(await requestQq('toplist_list')));
    const seen = new Set<number>();
    const items: QqChartCatalogItem[] = [];
    for (const chart of charts) {
        const topId = Number(chart?.topId ?? chart?.id);
        const title = String(chart?.title || chart?.topTitle || '').trim();
        if (!Number.isSafeInteger(topId) || topId <= 0 || !title || seen.has(topId)) continue;
        seen.add(topId);
        const period = String(chart.period || '');
        const coverUrl = normalizeChartCover(
            chart.frontPicUrl || chart.headPicUrl || chart.mbFrontPicUrl || chart.picUrl || chart.pic || '',
        );
        const updateTimeLabel = String(chart.updateTips || period || '').trim();
        const collection: ProviderCollection = {
            providerId: 'qq',
            type: 'playlist',
            id: `${CHART_PREFIX}${topId}:${encodeURIComponent(period)}`,
            name: title,
            ...(coverUrl ? { coverUrl } : {}),
            ...(Number(chart.totalNum || chart.songNum) > 0 ? { trackCount: Number(chart.totalNum || chart.songNum) } : {}),
            description: normalizeQqDescription(chart.intro),
            isOwned: false,
            providerData: {
                topId,
                period,
                ...(updateTimeLabel ? { updateTimeLabel } : {}),
            },
        };
        items.push({ collection, topId, period, updateTimeLabel });
    }
    return items;
}
export async function getQqNewReleaseCollection(): Promise<ProviderCollection> {
    const charts = chartsIn(unwrap(await requestQq('toplist_list')));
    const chart = charts.find(item => /^(?:QQ音乐)?新歌榜$/.test(String(item.title || item.topTitle).trim()));
    const topId = Number(chart?.topId ?? chart?.id);
    if (!Number.isSafeInteger(topId) || topId <= 0) return fail('QQ new-song chart was not found in the current chart list');
    const period = String(chart.period || '');
    const coverUrl = normalizeChartCover(chart.frontPicUrl || chart.picUrl || chart.pic);
    return { providerId: 'qq', type: 'playlist', id: `${PREFIX}${topId}:${encodeURIComponent(period)}`,
        name: String(chart.title || chart.topTitle), ...(coverUrl ? { coverUrl } : {}),
        trackCount: Number(chart.totalNum || chart.songNum) || undefined,
        description: normalizeQqDescription(chart.intro), isOwned: false };
}
export async function getQqChartTracks(id: MediaId, limit: number, offset: number) {
    const chart = parseQqChartId(id);
    if (!chart) return fail('Invalid QQ chart identity');
    const data = unwrap(await requestQq('toplist_detail', { topId: chart.topId, period: chart.period, limit, page: offset }));
    const info = data?.data;
    const title = String(info?.title || '').trim();
    if (Number(info?.topId) !== chart.topId || (chart.kind === 'new-chart' ? !/新歌榜/.test(title) : !title))
        return fail('QQ returned a different chart');
    if (!Array.isArray(data.songInfoList)) return fail('QQ chart returned no track metadata');
    const byId = new Map(data.songInfoList.map((song: any) => [String(song.id), song]));
    const ranked: any[] = Array.isArray(info.song) && info.song.length
        ? info.song.map((item: any) => byId.get(String(item.songId))) : data.songInfoList;
    if (ranked.some((song: any) => !song?.mid || !song?.name || !song?.singer?.length))
        return fail('QQ chart has incomplete track metadata');
    const items = ranked.map(normalizeQqSong);
    const nextOffset = offset + items.length;
    const total = Number(info.totalNum || info.total || nextOffset);
    return { items, total, hasMore: items.length > 0 && nextOffset < total, nextOffset };
}
