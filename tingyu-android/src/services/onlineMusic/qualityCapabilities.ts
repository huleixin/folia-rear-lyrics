import type { SongResult } from '../../types';
import type {
    AudioQualityPreference,
    OnlineProviderId,
    QualityDimension,
    QualityOptionAvailability,
} from '../../types/onlineMusic';
import { getPlaybackSourceRef } from '../../utils/appPlaybackGuards';
import { normalizeCatalogAudioSpecs } from '../../types/catalogAudioSpecs';
import type { DolbyCapabilityReport } from '../nativeDolbyCapabilities';
import { normalizeCatalogFileSize } from './catalogAudioSpecs';

// src/services/onlineMusic/qualityCapabilities.ts
// Single source of truth for per-platform quality capabilities, labels, availability, and cross-provider mapping.

export const GLOBAL_QUALITY_LABELS: Record<AudioQualityPreference, string> = {
    standard: '标准',
    high: '高品质',
    lossless: '无损',
    flac24bit: '24bit 无损',
    hires: 'Hi-Res',
    master: '母带',
    jyeffect: '高清臻音',
    atmos: '全景声',
    atmos_plus: '全景声 2.0',
    atmos_master: '臻品全景',
    sky: '沉浸环绕声',
    vivid: '臻音全景声',
    qq_premium: '臻品音质 2.0',
    dolby: '杜比全景声',
};

export const ALL_AUDIO_QUALITY_PREFERENCES: readonly AudioQualityPreference[] = [
    'standard',
    'high',
    'lossless',
    'flac24bit',
    'hires',
    'master',
    'jyeffect',
    'atmos',
    'atmos_plus',
    'atmos_master',
    'sky',
    'vivid',
    'qq_premium',
    'dolby',
];

export const DEFAULT_SELECTABLE_QUALITY_PREFERENCES: readonly AudioQualityPreference[] = [
    'standard',
    'high',
    'lossless',
    'flac24bit',
    'hires',
    'master',
    'atmos',
    'atmos_plus',
];

export const QUALITY_DIMENSION_LABELS: Record<QualityDimension, string> = {
    conventional: '常规音质',
    lossless: '无损与高解析度',
    master: '母带及特色音质',
    spatial: '空间音频',
};

export interface PlatformQualityOption {
    id: AudioQualityPreference | 'qq_nac' | 'qq_atmos3';
    label: string;
    subtitle: string;
    dimension: QualityDimension;
    availability: QualityOptionAvailability;
    availabilityText: string;
    selectable: boolean;
    integrationBlock?: 'missing-decoder' | 'unknown-request' | 'missing-adapter' | 'fixed-stream';
}

export interface QualityCapabilityContext {
    hasAccount?: boolean;
    isVip?: boolean;
    isSvip?: boolean;
    dolbySupported?: boolean;
    dolbyReport?: DolbyCapabilityReport | null;
    providerIdOverride?: OnlineProviderId;
    playingQuality?: AudioQualityPreference;
    providerMediaId?: string;
    lxCapabilities?: Record<string, { name: string; qualitys: readonly string[] }>;
    lxPreferredSource?: string | null;
    lxAutoSwitch?: boolean;
}

const PROVIDER_TO_LX_SOURCE: Partial<Record<OnlineProviderId, string>> = {
    qq: 'tx',
    netease: 'wy',
    kugou: 'kg',
    kuwo: 'kw',
    migu: 'mg',
    bodian: 'kw',
};

const OFFICIAL_PROVIDER_LABELS: Record<string, string> = {
    netease: '网易云',
    qq: 'QQ音乐',
    kugou: '酷狗音乐',
    bodian: '波点音乐',
    qishui: '汽水音乐',
    fnmusic: '飞牛音乐',
    appleMusic: 'Apple Music',
    kuwo: '酷我音乐',
    migu: '咪咕音乐',
};

export function getProviderDisplayLabel(providerId: OnlineProviderId | string | undefined): string {
    if (!providerId) return '';
    return OFFICIAL_PROVIDER_LABELS[providerId] ?? providerId;
}

function lxSourceKeyForProvider(providerId: OnlineProviderId): string | undefined {
    if (providerId.startsWith('lx-')) return providerId.slice(3);
    return PROVIDER_TO_LX_SOURCE[providerId];
}

function canPlayDolbyTrack(report: DolbyCapabilityReport): boolean {
    return report.canPlayDolby && (report.codecs.eac3.supported || report.codecs.eac3Joc.supported || report.codecs.ac4.supported
        || report.directEac3Supported || report.directJocSupported || report.directAc4Supported);
}

function resolveLxSpatialState(
    pref: AudioQualityPreference,
    report: DolbyCapabilityReport | null | undefined,
): { availability: QualityOptionAvailability; subtitle: string; customText?: string } {
    const baseSub = pref === 'atmos_plus' || pref === 'atmos_master'
        ? '增强全景声（LX 扩展）'
        : '空间音频 / 全景声（LX 扩展）';
    if (report && pref === 'dolby') {
        if (!canPlayDolbyTrack(report)) {
            return {
                availability: 'device-unsupported',
                subtitle: baseSub,
                customText: '当前设备或输出不支持空间音频',
            };
        }
        if (report.renderMode === 'compatible-stereo') {
            return {
                availability: 'unverified',
                subtitle: `${baseSub}（立体声兼容）`,
                customText: '立体声兼容路径 · 请求与解码以音源和设备为准',
            };
        }
        return {
            availability: 'unverified',
            subtitle: `${baseSub}（${report.outputRoute || '空间路径'}）`,
            customText: '请求成功与实际解码以音源返回和设备能力为准',
        };
    }
    return {
        availability: 'unverified',
        subtitle: baseSub,
        customText: '请求成功与实际解码取决于音源返回与设备能力',
    };
}

function resolveLxQualityOptions(
    providerId: OnlineProviderId,
    ctx: QualityCapabilityContext,
): PlatformQualityOption[] | null {
    const caps = ctx.lxCapabilities;
    if (!caps || Object.keys(caps).length === 0) return null;
    const directSource = lxSourceKeyForProvider(providerId);
    const preferred = ctx.lxPreferredSource;
    const declaredSet = new Set<string>();
    const collect = (key?: string) => {
        if (!key || !caps[key]) return;
        for (const q of caps[key].qualitys) declaredSet.add(q);
    };
    if (preferred && caps[preferred]) {
        collect(preferred);
    } else if (directSource && caps[directSource]) {
        // Strictly scope to the song's own platform when the script declares it; never leak other platforms' qualities here.
        collect(directSource);
    } else if (!directSource && ctx.lxAutoSwitch) {
        for (const [key, cap] of Object.entries(caps)) {
            if (key === 'local') continue;
            for (const q of cap.qualitys) declaredSet.add(q);
        }
    }
    const lxOptions: Array<{
        lxKey: string;
        pref: AudioQualityPreference;
        dim: QualityDimension;
        label: string;
        subtitle: string;
        availability?: QualityOptionAvailability;
        availabilityText?: string;
    }> = [
        { lxKey: '128k', pref: 'standard', dim: 'conventional', label: '标准 (128k)', subtitle: '128kbps MP3 / AAC（LX 自定义源）' },
        { lxKey: '320k', pref: 'high', dim: 'conventional', label: '高品质 (320k)', subtitle: '320kbps MP3（LX 自定义源）' },
        { lxKey: 'flac', pref: 'lossless', dim: 'lossless', label: '无损 FLAC', subtitle: 'FLAC 无损（LX 自定义源）' },
        { lxKey: 'flac24bit', pref: 'flac24bit', dim: 'lossless', label: '24bit 无损', subtitle: '24bit FLAC 请求档位（以实际音轨为准）' },
        {
            lxKey: 'hires',
            pref: 'hires',
            dim: 'lossless',
            label: 'Hi-Res',
            subtitle: '高解析 24bit/96kHz+ 请求（LX 扩展）',
            availability: 'unverified',
            availabilityText: '请求成功与实际解码取决于音源返回与设备能力',
        },
        { lxKey: 'jyeffect', pref: 'jyeffect', dim: 'master', label: '高清臻音', subtitle: '特色音效（LX 扩展）', availability: 'unverified', availabilityText: '需音源支持并由实测音轨确认' },
        {
            lxKey: 'master',
            pref: 'master',
            dim: 'master',
            label: '母带 Master',
            subtitle: '母带级音质（LX 扩展）',
            availability: 'unverified',
            availabilityText: '请求成功与实际解码取决于音源返回与设备能力',
        },
        { lxKey: 'atmos', pref: 'atmos', dim: 'spatial', label: '全景声', subtitle: 'Atmos 空间音频（LX 扩展）' },
        { lxKey: 'atmos_plus', pref: 'atmos_plus', dim: 'spatial', label: '全景声 2.0', subtitle: 'Atmos Plus 增强空间音频（LX 扩展）' },
        { lxKey: 'dolby', pref: 'dolby', dim: 'spatial', label: '杜比全景声', subtitle: 'Dolby 空间音频（LX 扩展）' },
        { lxKey: 'atmos_master', pref: 'atmos_master', dim: 'spatial', label: '臻品全景声', subtitle: '增强全景声（LX 扩展）' },
        { lxKey: 'sky', pref: 'sky', dim: 'spatial', label: '沉浸环绕声', subtitle: '环绕空间音频（LX 扩展）' },
        { lxKey: 'vivid', pref: 'vivid', dim: 'spatial', label: '臻音全景声', subtitle: 'Vivid 空间音频（LX 扩展）' },
    ];
    return lxOptions
        .filter(item => declaredSet.has(item.lxKey))
        .map(item => {
            if (item.dim === 'spatial') {
                const spatial = resolveLxSpatialState(item.pref, ctx.dolbyReport);
                return {
                    id: item.pref,
                    label: item.label,
                    subtitle: spatial.subtitle,
                    dimension: item.dim,
                    availability: spatial.availability,
                    availabilityText: spatial.customText ?? AVAILABILITY_TEXT[spatial.availability],
                    selectable: spatial.availability === 'available' || spatial.availability === 'unverified',
                };
            }
            const availability = item.availability ?? 'unverified';
            return {
                id: item.pref,
                label: item.label,
                subtitle: item.subtitle,
                dimension: item.dim,
                availability,
                availabilityText: item.availabilityText ?? AVAILABILITY_TEXT[availability],
                selectable: true,
            };
        });
}

function resolveDolbyOptionState(
    providerId: 'qq' | 'netease',
    hasCatalogSpec: boolean,
    catalogKnownEmpty: boolean,
    ctx: QualityCapabilityContext,
): { availability: QualityOptionAvailability; subtitle: string; customText?: string } {
    const report = ctx.dolbyReport;
    if ((report && !canPlayDolbyTrack(report)) || ctx.dolbySupported === false) {
        return { availability: 'device-unsupported', subtitle: 'E-AC-3 JOC 空间音频' };
    }
    if (catalogKnownEmpty) {
        return { availability: 'song-unsupported', subtitle: 'E-AC-3 JOC 空间音频' };
    }
    if (report) {
        if (report.atmosRendering) {
            return {
                availability: hasCatalogSpec ? 'available' : 'unverified',
                subtitle: `支持 Atmos 渲染（${report.outputRoute}）`,
                customText: hasCatalogSpec ? undefined : '设备就绪 · 视歌曲提供',
            };
        }
        return {
            availability: hasCatalogSpec ? 'available' : 'unverified',
            subtitle: `兼容立体声下混（${report.outputRoute}，非 Atmos 渲染）`,
            customText: hasCatalogSpec ? undefined : '兼容下混播放 · 视歌曲提供',
        };
    }
    return {
        availability: hasCatalogSpec ? 'available' : 'unverified',
        subtitle: providerId === 'qq' ? 'E-AC-3 JOC 空间音频' : '杜比全景声',
        customText: hasCatalogSpec ? undefined : '视歌曲与设备解码支持',
    };
}

const AVAILABILITY_TEXT: Record<QualityOptionAvailability, string> = {
    'available': '可用',
    'song-unsupported': '本曲暂无',
    'entitlement-required': '当前账号无该音质权限',
    'device-unsupported': '设备不支持',
    'api-unsupported': '当前接入暂不支持',
    'unverified': '',
};

export function isAudioQualityPreference(value: unknown): value is AudioQualityPreference {
    return typeof value === 'string' && (ALL_AUDIO_QUALITY_PREFERENCES as readonly string[]).includes(value);
}

/**
 * Returns a platform-appropriate label for a quality ID.
 */
export function getQualityLabelForProvider(
    quality: AudioQualityPreference,
    providerId?: OnlineProviderId | string,
): string {
    if (providerId === 'qq') {
        if (quality === 'high') return 'HQ 高品质';
        if (quality === 'lossless') return 'SQ 无损';
        if (quality === 'hires') return 'QQ 高解析 FLAC';
        if (quality === 'master') return '臻品母带 4.0';
        if (quality === 'atmos_master') return '臻品全景声 5.1';
        if (quality === 'dolby') return '杜比全景声';
    } else if (providerId === 'netease') {
        if (quality === 'high') return '极高';
        if (quality === 'master') return '超清母带';
        if (quality === 'jyeffect') return '高清臻音';
        if (quality === 'sky') return '沉浸环绕声';
        if (quality === 'vivid') return '臻音全景声';
        if (quality === 'dolby') return '杜比全景声';
    } else if (providerId === 'kugou') {
        if (quality === 'jyeffect') return '蝰蛇超清';
        if (quality === 'sky') return '蝰蛇全景声';
        if (quality === 'master') return '蝰蛇母带';
    }
    return GLOBAL_QUALITY_LABELS[quality] ?? quality;
}

/**
 * Maps any global user preference into the closest valid tier that a given online provider understands,
 * without mutating the user's persisted global preference.
 */
export function resolvePlatformTargetQuality(
    providerId: OnlineProviderId | string | undefined,
    preferred: AudioQualityPreference,
): AudioQualityPreference {
    if (!providerId) return preferred;
    if (providerId.startsWith('lx-')) {
        return preferred;
    }
    if (preferred === 'qq_premium' && providerId !== 'qq') return 'lossless';
    if (providerId === 'qq') {
        if (preferred === 'flac24bit' || preferred === 'jyeffect') return 'hires';
        if (preferred === 'atmos_plus') return 'atmos_master';
        if (preferred === 'atmos') return 'dolby';
        if (preferred === 'sky' || preferred === 'vivid') return 'atmos_master';
        return preferred;
    }
    if (providerId === 'netease') {
        if (preferred === 'flac24bit') return 'hires';
        if (preferred === 'atmos_master' || preferred === 'atmos_plus') return 'vivid';
        if (preferred === 'atmos') return 'dolby';
        return preferred;
    }
    if (providerId === 'kugou') {
        if (preferred === 'master' || preferred === 'atmos_master' || preferred === 'flac24bit') return 'hires';
        if (preferred === 'vivid' || preferred === 'dolby' || preferred === 'atmos' || preferred === 'atmos_plus') return 'sky';
        return preferred;
    }
    if (providerId === 'qishui') {
        if (['flac24bit', 'master', 'jyeffect', 'atmos', 'atmos_plus', 'atmos_master', 'sky', 'vivid', 'dolby'].includes(preferred)) {
            return 'hires';
        }
        return preferred;
    }
    if (providerId === 'bodian') {
        if (['flac24bit', 'hires', 'master', 'jyeffect', 'atmos', 'atmos_plus', 'atmos_master', 'sky', 'vivid', 'dolby'].includes(preferred)) {
            return 'lossless';
        }
        return preferred;
    }
    if (providerId === 'fnmusic' || providerId === 'appleMusic') {
        return 'standard';
    }
    if (['flac24bit', 'master', 'jyeffect', 'atmos', 'atmos_plus', 'atmos_master', 'sky', 'vivid', 'dolby'].includes(preferred)) {
        return 'hires';
    }
    return preferred;
}

function makeOption(
    id: AudioQualityPreference,
    providerId: OnlineProviderId | string | undefined,
    dimension: QualityDimension,
    subtitle: string,
    availability: QualityOptionAvailability,
    customAvailabilityText?: string,
): PlatformQualityOption {
    return {
        id,
        label: getQualityLabelForProvider(id, providerId),
        subtitle,
        dimension,
        availability,
        availabilityText: customAvailabilityText ?? AVAILABILITY_TEXT[availability],
        selectable: availability === 'available' || availability === 'unverified',
    };
}

/**
 * Builds the capability list for the currently playing song & provider.
 */
export function getPlatformQualityOptions(
    song: SongResult | null | undefined,
    ctx: QualityCapabilityContext = {},
): PlatformQualityOption[] {
    if (!song) return [];
    const ref = getPlaybackSourceRef(song);
    if (ref.kind !== 'online') return [];

    const providerId = ctx.providerIdOverride ?? ref.providerId;
    const lxOptions = resolveLxQualityOptions(providerId, ctx);
    if (lxOptions) return lxOptions;

    const sameAsCatalog = providerId === ref.providerId
        && (ctx.providerMediaId === undefined || ctx.providerMediaId === String(ref.mediaId));
    const specs = new Set(sameAsCatalog ? (normalizeCatalogAudioSpecs(song.catalogAudioSpecs) ?? []) : []);
    const providerData = sameAsCatalog ? (ref.providerData as Record<string, unknown> | undefined) : undefined;

    if (providerId === 'qq') {
        const file = (providerData?.file && typeof providerData.file === 'object')
            ? providerData.file as Record<string, unknown>
            : undefined;
        const dolbySize = normalizeCatalogFileSize(providerData?.dolbyFileSize ?? file?.size_dolby);
        const hasDolbyCatalog = specs.has('dolby') || (dolbySize ?? 0) > 0;
        const hiresSize = normalizeCatalogFileSize(providerData?.hiresFileSize ?? file?.size_hires);
        const hasHiresCatalog = hiresSize === undefined ? specs.has('hires') : hiresSize > 0;
        const hasLosslessCatalog = hasHiresCatalog || specs.has('lossless')
            || Number(file?.size_flac ?? 0) > 0 || Number(file?.size_ape ?? 0) > 0;
        return [
            makeOption('standard', 'qq', 'conventional', '128kbps MP3 / AAC', 'available'),
            makeOption('high', 'qq', 'conventional', '320kbps MP3', 'available'),
            { id: 'qq_nac', label: 'NAC 品质', dimension: 'conventional', subtitle: 'QQ 音乐自研编码',
                integrationBlock: 'missing-decoder', availability: 'api-unsupported', availabilityText: 'Android 暂未接入 NAC 解码', selectable: false },
            makeOption(
                'lossless', 'qq', 'lossless', 'FLAC 无损',
                ctx.playingQuality === 'lossless' || hasLosslessCatalog ? 'available' : 'unverified',
            ),
            makeOption('hires', 'qq', 'lossless', '高解析 FLAC',
                ctx.playingQuality === 'hires' || hasHiresCatalog ? 'available' : hiresSize === 0 ? 'song-unsupported' : 'unverified'),
            makeOption(
                'master', 'qq', 'master', '高解析母带',
                ctx.playingQuality === 'master' ? 'available' : 'unverified',
            ),
            makeOption('qq_premium', 'qq', 'master', 'QQ 音乐品质增强',
                ctx.playingQuality === 'qq_premium' ? 'available' : 'unverified'),
            { id: 'qq_atmos3', label: '臻品全景声 3.0', dimension: 'spatial', subtitle: 'QQ 音乐空间音频',
                integrationBlock: 'unknown-request', availability: 'api-unsupported', availabilityText: '缺少 3.0 取流标识', selectable: false },
            makeOption(
                'atmos_master', 'qq', 'spatial', 'QQ 音乐空间音频',
                ctx.playingQuality === 'atmos_master' ? 'available' : 'unverified',
            ),
            ...(function () {
                const d = resolveDolbyOptionState('qq', hasDolbyCatalog || ctx.playingQuality === 'dolby',
                    dolbySize === 0 && ctx.playingQuality !== 'dolby', ctx);
                return [makeOption('dolby', 'qq', 'spatial', d.subtitle, d.availability, d.customText)];
            })(),
        ];
    }

    if (providerId === 'netease') {
        const hasMaster = specs.has('master');
        const hasHires = hasMaster || specs.has('hires');
        const hasLossless = hasHires || specs.has('lossless');
        const hasJyeffect = specs.has('jyeffect');
        const hasSky = specs.has('sky');
        const hasDolby = specs.has('dolby');

        return [
            makeOption('standard', 'netease', 'conventional', '128kbps MP3', 'available'),
            makeOption('high', 'netease', 'conventional', '320kbps MP3 / AAC', 'available'),
            makeOption(
                'lossless', 'netease', 'lossless', 'FLAC 无损',
                hasLossless || ctx.playingQuality === 'lossless' ? 'available' : 'unverified',
            ),
            makeOption(
                'hires', 'netease', 'lossless', '24bit / 96kHz+ FLAC',
                ctx.playingQuality === 'hires' || hasHires ? 'available' : 'unverified',
            ),
            makeOption(
                'jyeffect', 'netease', 'master', '高清臻音（空间感增强）',
                hasJyeffect || ctx.playingQuality === 'jyeffect' ? 'available' : 'unverified',
            ),
            makeOption(
                'master', 'netease', 'master', '超清母带（最高 24bit / 192kHz）',
                hasMaster || ctx.playingQuality === 'master' ? 'available' : 'unverified',
            ),
            makeOption(
                'sky', 'netease', 'spatial', '沉浸环绕声（5.1 / 立体声）',
                hasSky || ctx.playingQuality === 'sky' ? 'available' : 'unverified',
            ),
            makeOption(
                'vivid', 'netease', 'spatial', '臻音全景声',
                'unverified',
                '视歌曲与黑胶 VIP 权限',
            ),
            ...(function () {
                const d = resolveDolbyOptionState('netease', hasDolby || ctx.playingQuality === 'dolby', false, ctx);
                return [makeOption('dolby', 'netease', 'spatial', d.subtitle, d.availability, d.customText)];
            })(),
        ];
    }

    if (providerId === 'kugou') {
        return [
            makeOption('standard', 'kugou', 'conventional', '128kbps MP3', 'available'),
            makeOption('high', 'kugou', 'conventional', '320kbps MP3', 'available'),
            makeOption('lossless', 'kugou', 'lossless', 'FLAC 无损', 'available'),
            makeOption('hires', 'kugou', 'lossless', 'Hi-Res 高解析（视歌曲支持）', 'unverified', '视歌曲与 VIP 权限'),
            makeOption('jyeffect', 'kugou', 'master', '蝰蛇超清（视歌曲支持）', 'unverified', '视歌曲与 VIP 权限'),
            { ...makeOption('master', 'kugou', 'master', '蝰蛇母带需专用转码', 'api-unsupported'), integrationBlock: 'missing-adapter' },
            makeOption('sky', 'kugou', 'spatial', '蝰蛇全景声（仅部分歌曲支持）', 'unverified', '视歌曲与设备支持'),
        ];
    }

    if (providerId === 'qishui') {
        return [
            makeOption('standard', 'qishui', 'conventional', '标准音频（明文流）', 'available'),
            makeOption('high', 'qishui', 'conventional', '高品质（明文流）', 'available'),
            ...(['lossless', 'hires', 'atmos'] as const).map(tier => makeOption(tier, 'qishui',
                tier === 'atmos' ? 'spatial' : 'lossless', '需完整且可解码的音轨',
                ctx.playingQuality === tier ? 'available' : 'unverified')),
        ];
    }

    if (providerId === 'bodian') {
        return [
            makeOption('standard', 'bodian', 'conventional', '128kbps MP3', 'available'),
            makeOption('high', 'bodian', 'conventional', '320kbps MP3', 'available'),
            makeOption('lossless', 'bodian', 'lossless', '2000k FLAC 无损', 'available'),
        ];
    }

    if (providerId === 'fnmusic') {
        return [
            { ...makeOption('standard', 'fnmusic', 'conventional', '飞牛 NAS 原始音频流', 'api-unsupported'), integrationBlock: 'fixed-stream' },
        ];
    }

    if (providerId === 'appleMusic') {
        return [
            { ...makeOption('standard', 'appleMusic', 'conventional', 'Apple Music 自适应流', 'api-unsupported'), integrationBlock: 'fixed-stream' },
        ];
    }

    // A source must declare a request path before the picker offers it.
    return [];
}

/**
 * Compares requested vs actual quality to detect downgrades.
 * Spatial formats live on an orthogonal axis: getting a stereo track when spatial was requested
 * is considered a fallback, whereas getting a spatial track when spatial was requested is not.
 */
const LINEAR_TIER_RANK: Partial<Record<AudioQualityPreference, number>> = {
    standard: 0,
    high: 1,
    lossless: 2,
    flac24bit: 3,
    hires: 4,
    qq_premium: 4,
    jyeffect: 4,
    master: 5,
    atmos_master: 5,
};

const SPATIAL_TIERS: ReadonlySet<AudioQualityPreference> = new Set([
    'atmos', 'atmos_plus', 'sky', 'vivid', 'dolby', 'atmos_master',
]);
const ENHANCED_SPATIAL_TIERS: ReadonlySet<AudioQualityPreference> = new Set([
    'atmos_plus', 'atmos_master',
]);

export function isQualityDowngraded(
    preferred: AudioQualityPreference,
    actualTier: AudioQualityPreference | undefined,
): boolean {
    if (!actualTier) return false;
    if (SPATIAL_TIERS.has(preferred)) {
        if (!SPATIAL_TIERS.has(actualTier)) return true;
        if (ENHANCED_SPATIAL_TIERS.has(preferred) && !ENHANCED_SPATIAL_TIERS.has(actualTier)) return true;
        return false;
    }
    const prefRank = LINEAR_TIER_RANK[preferred];
    const actRank = LINEAR_TIER_RANK[actualTier];
    if (prefRank === undefined || actRank === undefined) return false;
    return actRank < prefRank;
}
