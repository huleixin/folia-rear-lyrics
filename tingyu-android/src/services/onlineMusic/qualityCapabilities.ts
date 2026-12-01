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

// src/services/onlineMusic/qualityCapabilities.ts
// Single source of truth for per-platform quality capabilities, labels, availability, and cross-provider mapping.

export const GLOBAL_QUALITY_LABELS: Record<AudioQualityPreference, string> = {
    standard: '标准',
    high: '高品质',
    lossless: '无损',
    hires: 'Hi-Res',
    master: '母带',
    jyeffect: '高清臻音',
    atmos_master: '臻品全景',
    sky: '沉浸环绕声',
    vivid: '臻音全景声',
    dolby: '杜比全景声',
};

export const ALL_AUDIO_QUALITY_PREFERENCES: readonly AudioQualityPreference[] = [
    'standard',
    'high',
    'lossless',
    'hires',
    'master',
    'jyeffect',
    'atmos_master',
    'sky',
    'vivid',
    'dolby',
];

export const QUALITY_DIMENSION_LABELS: Record<QualityDimension, string> = {
    conventional: '常规音质',
    lossless: '无损与高解析度',
    master: '母带及特色音质',
    spatial: '空间音频',
};

export interface PlatformQualityOption {
    id: AudioQualityPreference;
    label: string;
    subtitle: string;
    dimension: QualityDimension;
    availability: QualityOptionAvailability;
    availabilityText: string;
    selectable: boolean;
}

export interface QualityCapabilityContext {
    hasAccount?: boolean;
    isVip?: boolean;
    isSvip?: boolean;
    dolbySupported?: boolean;
    dolbyReport?: DolbyCapabilityReport | null;
    lxCapabilities?: Record<string, { name: string; qualitys: readonly string[] }>;
    lxPreferredSource?: string | null;
    lxAutoSwitch?: boolean;
}

const PROVIDER_TO_LX_SOURCE: Partial<Record<OnlineProviderId, string>> = {
    qq: 'tx',
    netease: 'wy',
    kugou: 'kg',
    bodian: 'kw',
};

function resolveLxQualityOptions(
    providerId: OnlineProviderId,
    ctx: QualityCapabilityContext,
): PlatformQualityOption[] | null {
    const caps = ctx.lxCapabilities;
    if (!caps || Object.keys(caps).length === 0) return null;
    const directSource = PROVIDER_TO_LX_SOURCE[providerId];
    const preferred = ctx.lxPreferredSource;
    const declaredSet = new Set<string>();
    const collect = (key?: string) => {
        if (!key || !caps[key]) return;
        for (const q of caps[key].qualitys) declaredSet.add(q);
    };
    if (preferred && caps[preferred]) {
        collect(preferred);
    } else if (directSource && caps[directSource]) {
        collect(directSource);
    }
    if (ctx.lxAutoSwitch || declaredSet.size === 0) {
        for (const [key, cap] of Object.entries(caps)) {
            if (key === 'local') continue;
            for (const q of cap.qualitys) declaredSet.add(q);
        }
    }
    const lxOptions: Array<{ lxKey: string; pref: AudioQualityPreference; dim: QualityDimension; label: string; subtitle: string }> = [
        { lxKey: '128k', pref: 'standard', dim: 'conventional', label: '标准 (128k)', subtitle: '128kbps MP3 / AAC（LX 自定义源）' },
        { lxKey: '320k', pref: 'high', dim: 'conventional', label: '高品质 (320k)', subtitle: '320kbps MP3（LX 自定义源）' },
        { lxKey: 'flac', pref: 'lossless', dim: 'lossless', label: '无损 FLAC', subtitle: 'FLAC 无损（LX 自定义源）' },
        { lxKey: 'flac24bit', pref: 'hires', dim: 'lossless', label: 'Hi-Res (24bit)', subtitle: '24bit FLAC 请求档位（以实际音轨为准）' },
    ];
    return lxOptions
        .filter(item => declaredSet.has(item.lxKey))
        .map(item => ({
            id: item.pref,
            label: item.label,
            subtitle: item.subtitle,
            dimension: item.dim,
            availability: 'available' as const,
            availabilityText: AVAILABILITY_TEXT.available,
            selectable: true,
        }));
}

function resolveDolbyOptionState(
    providerId: 'qq' | 'netease',
    hasCatalogSpec: boolean,
    catalogKnownEmpty: boolean,
    ctx: QualityCapabilityContext,
): { availability: QualityOptionAvailability; subtitle: string; customText?: string } {
    if (catalogKnownEmpty) {
        return { availability: 'song-unsupported', subtitle: 'E-AC-3 JOC 空间音频', customText: '当前歌曲无杜比音轨' };
    }
    const report = ctx.dolbyReport;
    if (report) {
        if (!report.canPlayDolby) {
            return {
                availability: 'device-unsupported',
                subtitle: report.summary,
                customText: '设备不支持 E-AC-3 / AC-4 解码',
            };
        }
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
    if (ctx.dolbySupported === false) {
        return { availability: 'device-unsupported', subtitle: 'E-AC-3 JOC 空间音频' };
    }
    return {
        availability: hasCatalogSpec ? 'available' : 'unverified',
        subtitle: providerId === 'qq' ? 'E-AC-3 JOC 空间音频' : '杜比全景声',
        customText: hasCatalogSpec ? undefined : '视歌曲与设备解码支持',
    };
}

const AVAILABILITY_TEXT: Record<QualityOptionAvailability, string> = {
    'available': '可用',
    'song-unsupported': '当前歌曲不支持',
    'entitlement-required': '当前账号无权限',
    'device-unsupported': '设备不支持',
    'api-unsupported': '音源接口暂不支持',
    'unverified': '尚未验证',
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
        if (quality === 'master') return '臻品母带';
        if (quality === 'atmos_master') return '臻品全景声';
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
    if (providerId === 'qq') {
        if (preferred === 'jyeffect') return 'hires';
        if (preferred === 'sky' || preferred === 'vivid') return 'atmos_master';
        return preferred;
    }
    if (providerId === 'netease') {
        if (preferred === 'atmos_master') return 'vivid';
        return preferred;
    }
    if (providerId === 'kugou') {
        if (preferred === 'master' || preferred === 'atmos_master') return 'hires';
        if (preferred === 'vivid' || preferred === 'dolby') return 'sky';
        return preferred;
    }
    if (providerId === 'qishui') {
        if (['master', 'jyeffect', 'atmos_master', 'sky', 'vivid', 'dolby'].includes(preferred)) {
            return 'hires';
        }
        return preferred;
    }
    if (providerId === 'bodian') {
        if (['hires', 'master', 'jyeffect', 'atmos_master', 'sky', 'vivid', 'dolby'].includes(preferred)) {
            return 'lossless';
        }
        return preferred;
    }
    if (providerId === 'fnmusic' || providerId === 'appleMusic') {
        return 'standard';
    }
    // LX / custom or unknown providers: keep basic 4-tier compatibility for non-4-tier preferences
    if (['master', 'jyeffect', 'atmos_master', 'sky', 'vivid', 'dolby'].includes(preferred)) {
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

    const providerId = ref.providerId;
    const lxOptions = resolveLxQualityOptions(providerId, ctx);
    if (lxOptions) return lxOptions;

    const specs = new Set(normalizeCatalogAudioSpecs(song.catalogAudioSpecs) ?? []);
    const hasCatalogSpecs = specs.size > 0;
    const providerData = ref.providerData as Record<string, unknown> | undefined;

    if (providerId === 'qq') {
        const file = (providerData?.file && typeof providerData.file === 'object')
            ? providerData.file as Record<string, unknown>
            : undefined;
        const hasDolbyCatalog = specs.has('dolby') || Number(file?.size_dolby ?? 0) > 0;
        const hasHiresCatalog = specs.has('hires') || Number(file?.size_hires ?? 0) > 0;
        const hasLosslessCatalog = hasHiresCatalog || specs.has('lossless')
            || Number(file?.size_flac ?? 0) > 0 || Number(file?.size_ape ?? 0) > 0;

        return [
            makeOption('standard', 'qq', 'conventional', '128kbps MP3 / AAC', 'available'),
            makeOption('high', 'qq', 'conventional', '320kbps MP3', 'available'),
            makeOption(
                'lossless', 'qq', 'lossless', 'FLAC · 16bit / 44.1kHz',
                hasCatalogSpecs && !hasLosslessCatalog && !file ? 'unverified' : 'available',
            ),
            makeOption(
                'hires', 'qq', 'lossless', 'FLAC · 24bit / 96kHz+',
                file && Number(file.size_hires ?? 0) === 0 ? 'song-unsupported' : 'available',
            ),
            makeOption(
                'master', 'qq', 'master', '臻品母带 AI00（需超级会员）',
                ctx.hasAccount === false ? 'entitlement-required' : 'unverified',
                ctx.hasAccount === false ? '未登录或无超级会员权限' : '需超级会员 · 视歌曲支持',
            ),
            makeOption(
                'atmos_master', 'qq', 'spatial', '臻品全景声（需超级会员）',
                ctx.hasAccount === false ? 'entitlement-required' : 'unverified',
                ctx.hasAccount === false ? '未登录或无超级会员权限' : '需超级会员 · 视歌曲支持',
            ),
            ...(function () {
                const d = resolveDolbyOptionState('qq', hasDolbyCatalog, Boolean(file && !hasDolbyCatalog), ctx);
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
                hasCatalogSpecs && !hasLossless ? 'song-unsupported' : 'available',
            ),
            makeOption(
                'hires', 'netease', 'lossless', '24bit / 96kHz+ FLAC',
                hasCatalogSpecs && !hasHires ? 'song-unsupported' : 'available',
            ),
            makeOption(
                'jyeffect', 'netease', 'master', '高清臻音（空间感增强）',
                hasCatalogSpecs && !hasJyeffect ? 'song-unsupported' : 'available',
            ),
            makeOption(
                'master', 'netease', 'master', '超清母带（最高 24bit / 192kHz）',
                hasCatalogSpecs && !hasMaster ? 'song-unsupported' : 'available',
            ),
            makeOption(
                'sky', 'netease', 'spatial', '沉浸环绕声（5.1 / 立体声）',
                hasCatalogSpecs && !hasSky ? 'song-unsupported' : 'available',
            ),
            makeOption(
                'vivid', 'netease', 'spatial', '臻音全景声',
                'unverified',
                '视歌曲与黑胶 VIP 权限',
            ),
            ...(function () {
                const d = resolveDolbyOptionState('netease', hasDolby, Boolean(hasCatalogSpecs && !hasDolby), ctx);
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
            makeOption('master', 'kugou', 'master', '蝰蛇母带需专用转码，暂不支持', 'api-unsupported'),
            makeOption('sky', 'kugou', 'spatial', '蝰蛇全景声（仅部分歌曲支持）', 'unverified', '视歌曲与设备支持'),
        ];
    }

    if (providerId === 'qishui') {
        return [
            makeOption('standard', 'qishui', 'conventional', '标准音频（明文流）', 'available'),
            makeOption('high', 'qishui', 'conventional', '高品质（明文流）', 'available'),
            makeOption('lossless', 'qishui', 'lossless', '无损（部分歌曲仅加密流）', 'available'),
            makeOption('hires', 'qishui', 'lossless', 'Hi-Res（仅明文可用曲目）', 'unverified', '仅部分曲目提供明文 Hi-Res'),
        ];
    }

    if (providerId === 'bodian') {
        return [
            makeOption('standard', 'bodian', 'conventional', '128kbps MP3', 'available'),
            makeOption('high', 'bodian', 'conventional', '320kbps MP3', 'available'),
            makeOption('lossless', 'bodian', 'lossless', '2000k FLAC 无损', 'available'),
            makeOption('hires', 'bodian', 'lossless', '波点接口最高提供无损 FLAC', 'api-unsupported'),
        ];
    }

    if (providerId === 'fnmusic') {
        return [
            makeOption('standard', 'fnmusic', 'conventional', '飞牛 NAS 原始音频流', 'available'),
            makeOption('high', 'fnmusic', 'conventional', '飞牛传输原始文件，不区分音质档位', 'api-unsupported'),
            makeOption('lossless', 'fnmusic', 'lossless', '飞牛传输原始文件，不区分音质档位', 'api-unsupported'),
            makeOption('hires', 'fnmusic', 'lossless', '飞牛传输原始文件，不区分音质档位', 'api-unsupported'),
        ];
    }

    if (providerId === 'appleMusic') {
        return [
            makeOption('standard', 'appleMusic', 'conventional', 'Apple Music 独立网页媒体通道（自适应流）', 'available'),
            makeOption('high', 'appleMusic', 'conventional', '由系统 Apple Music WebView 管理流质量', 'api-unsupported'),
            makeOption('lossless', 'appleMusic', 'lossless', 'DRM 外部播放器不开放音质档位切换', 'api-unsupported'),
            makeOption('hires', 'appleMusic', 'lossless', 'DRM 外部播放器不开放音质档位切换', 'api-unsupported'),
        ];
    }

    // Fallback for LX / custom providers
    return [
        makeOption('standard', providerId, 'conventional', '128kbps', 'available'),
        makeOption('high', providerId, 'conventional', '320kbps', 'available'),
        makeOption('lossless', providerId, 'lossless', 'FLAC 无损', 'available'),
        makeOption('hires', providerId, 'lossless', 'Hi-Res 高解析', 'available'),
    ];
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
    hires: 3,
    jyeffect: 3,
    master: 4,
    atmos_master: 4,
};

const SPATIAL_TIERS: ReadonlySet<AudioQualityPreference> = new Set(['sky', 'vivid', 'dolby', 'atmos_master']);

export function isQualityDowngraded(
    preferred: AudioQualityPreference,
    actualTier: AudioQualityPreference | undefined,
): boolean {
    if (!actualTier) return false;
    if (SPATIAL_TIERS.has(preferred)) {
        return !SPATIAL_TIERS.has(actualTier);
    }
    const prefRank = LINEAR_TIER_RANK[preferred];
    const actRank = LINEAR_TIER_RANK[actualTier];
    if (prefRank === undefined || actRank === undefined) return false;
    return actRank < prefRank;
}
