import type { ProviderCollection } from '../../types/onlineMusic';

export type DiscoveryRecommendationKind = 'playlist' | 'dynamic_card' | 'ai_playlist' | 'scene_radio';

export function getDiscoveryRecommendationKind(collection: ProviderCollection): DiscoveryRecommendationKind {
    const explicit = collection.providerData?.recommendationKind;
    if (explicit === 'scene_radio' || explicit === 'dynamic_card' || explicit === 'ai_playlist' || explicit === 'playlist') {
        return explicit;
    }
    if (collection.providerId === 'qishui' && (collection.type === 'radio' || String(collection.id).startsWith('scene-'))) {
        return 'scene_radio';
    }
    if (collection.providerId === 'kugou' && collection.providerData?.virtualRecommendation === true) {
        return 'dynamic_card';
    }
    if (collection.providerId === 'bodian' && typeof collection.providerData?.discoverIndex === 'number') {
        return 'ai_playlist';
    }
    return 'playlist';
}

export function getDiscoveryCollectionsSectionTitle(effectiveSource: string, collections: ProviderCollection[]): string {
    if (effectiveSource === 'appleMusic') return 'Apple Music 推荐';
    if (effectiveSource === 'qishui') return '汽水场景电台';
    if (effectiveSource === 'kugou') return '酷狗动态推荐';
    if (effectiveSource === 'bodian') return '精选歌单与 AI 推荐';
    if (effectiveSource === 'all') {
        const hasNonPlaylist = collections.some(c => getDiscoveryRecommendationKind(c) !== 'playlist');
        if (hasNonPlaylist) return '推荐歌单与电台';
    }
    return '为你精选歌单';
}

export function getDiscoveryCollectionsMoreTitle(effectiveSource: string): string {
    if (effectiveSource === 'appleMusic') return '全部 Apple Music 推荐';
    if (effectiveSource === 'qishui') return '全部场景电台';
    if (effectiveSource === 'kugou') return '全部动态推荐';
    if (effectiveSource === 'bodian') return '全部精选与 AI 推荐';
    return '全部推荐歌单与电台';
}

export function formatDiscoveryCollectionSubtitle(
    collection: ProviderCollection,
    providerLabel: string,
    effectiveSource?: string,
): string {
    const kind = getDiscoveryRecommendationKind(collection);
    if (kind === 'scene_radio') {
        if (effectiveSource === 'qishui') return '';
        return `${providerLabel} · 场景电台`;
    }
    if (kind === 'dynamic_card') {
        return `${providerLabel} · 动态推荐`;
    }
    const countSuffix = typeof collection.trackCount === 'number' && collection.trackCount > 0
        ? ` · ${collection.trackCount}首`
        : '';
    if (kind === 'ai_playlist') {
        return `${providerLabel} · AI 推荐${countSuffix}`;
    }
    return `${providerLabel}${countSuffix}`;
}
