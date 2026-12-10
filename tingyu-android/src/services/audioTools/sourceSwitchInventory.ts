import type { SongResult } from '../../types';
import { useAudioSettingsStore } from '../../stores/useAudioSettingsStore';
import { useAudioToolsStore } from '../../stores/useAudioToolsStore';
import { useLxSourceStore } from '../../stores/useLxSourceStore';
import { useOnlineProviderAccountStore } from '../../stores/useOnlineProviderAccountStore';
import { usePlaybackStore } from '../../stores/usePlaybackStore';
import { getPlaybackSourceRef } from '../../utils/appPlaybackGuards';
import { doesManualPinMatchSong } from '../manualSourceOverride';
import { omni } from '../onlineMusic/omni';
import { GLOBAL_QUALITY_LABELS, getQualityLabelForProvider } from '../onlineMusic/qualityCapabilities';
import { confirmedPlaybackSource, playbackQualityDetails, playbackSourceLabel } from '../playingAudioFormat';

// src/services/audioTools/sourceSwitchInventory.ts
// Synchronous, zero-network inventory snapshot of platforms vs parser channels for manual source switching.

const LX_PLATFORM_LABELS: Record<string, string> = {
    wy: '网易云',
    tx: 'QQ',
    kg: '酷狗',
    kw: '酷我',
    mg: '咪咕',
    local: '本地',
};

export interface SourcePlatformItem {
    key: string;
    id: string;
    label: string;
    subtitle: string;
    badge: string;
    isOriginal: boolean;
    active: boolean;
    selected: boolean;
}

export interface SourceChannelItem {
    key: string;
    id: string;
    label: string;
    subtitle: string;
    badge: string;
    healthy: boolean;
    active: boolean;
    selected: boolean;
}

export interface SourceSwitchInventory {
    songTitle: string;
    artist: string;
    canSwitchSources: boolean;
    disabledReason: string;
    originalSourceLabel: string;
    actualSourceLabel: string;
    actualSourceKindLabel: '音乐平台' | '解析渠道' | '本地音源' | '';
    actualQualityLabel: string;
    mode: 'auto' | 'manual';
    activeChoiceKey: string;
    activeChoiceLabel: string;
    autoSubtitle: string;
    platforms: SourcePlatformItem[];
    channels: SourceChannelItem[];
    channelsHint: string;
}

function summarizeScriptCapabilities(capabilities: Record<string, unknown> | undefined): string {
    if (!capabilities) return '';
    const labels = Object.keys(capabilities)
        .filter(code => code !== 'local')
        .map(code => LX_PLATFORM_LABELS[code] || code);
    return labels.length > 0 ? `支持：${labels.join(' / ')}` : '支持解析在线歌曲';
}

export function buildSourceSwitchInventory(
    override?: { song?: SongResult | null; audioSrc?: string | null },
): SourceSwitchInventory {
    const playback = usePlaybackStore.getState();
    const song = override?.song !== undefined ? override.song : playback.currentSong;
    const audioSrc = override?.audioSrc !== undefined ? override.audioSrc : playback.audioSrc;
    const preferredQuality = useAudioSettingsStore.getState().audioQuality;
    const manualPin = useAudioToolsStore.getState().manualSource;
    const pinned = doesManualPinMatchSong(manualPin, song) ? manualPin : null;
    const accounts = useOnlineProviderAccountStore.getState().accounts;
    const lx = useLxSourceStore.getState();

    const songTitle = song?.name?.trim() || '';
    const artist = (song?.artists ?? [])
        .map(item => item?.name?.trim() || '')
        .filter(Boolean)
        .join(' / ');

    if (!song) {
        return {
            songTitle: '',
            artist: '',
            canSwitchSources: false,
            disabledReason: '当前没有正在播放的歌曲',
            originalSourceLabel: '',
            actualSourceLabel: '',
            actualSourceKindLabel: '',
            actualQualityLabel: '',
            mode: 'auto',
            activeChoiceKey: 'auto',
            activeChoiceLabel: '自动选择',
            autoSubtitle: '按听屿自动换源与音源优先级选源',
            platforms: [],
            channels: [],
            channelsHint: '',
        };
    }

    const ref = getPlaybackSourceRef(song);
    const canSwitchSources = ref.kind === 'online' && !ref.variant;
    const disabledReason = canSwitchSources
        ? ''
        : ref.kind === 'local'
            ? '本地曲库歌曲不支持切换在线音源'
            : ref.kind === 'navidrome'
                ? 'Navidrome 曲库歌曲不支持跨平台换源'
                : '当前音频类型不支持手动换源';

    const originalProviderId = ref.kind === 'online' ? ref.providerId : '';
    const originalSourceLabel = ref.kind === 'online'
        ? omni.getProviderLabel(originalProviderId)
        : ref.kind === 'local'
            ? '本地音频'
            : ref.kind === 'navidrome'
                ? 'Navidrome'
                : '';

    const confirmed = confirmedPlaybackSource(song, audioSrc);
    const actualSourceLabel = confirmed
        ? playbackSourceLabel(confirmed, id => omni.getProviderLabel(id))
        : originalSourceLabel;
    const actualSourceKindLabel: SourceSwitchInventory['actualSourceKindLabel'] = ref.kind !== 'online'
        ? '本地音源'
        : confirmed?.scriptId
            ? '解析渠道'
            : '音乐平台';

    const qualityDetails = playbackQualityDetails(song, audioSrc, preferredQuality);
    const fallbackPreferredLabel = getQualityLabelForProvider(preferredQuality, confirmed?.providerId ?? (originalProviderId || undefined))
        || GLOBAL_QUALITY_LABELS[preferredQuality];
    const actualQualityLabel = qualityDetails.actual?.trim()
        || qualityDetails.reportedLabel?.trim()
        || fallbackPreferredLabel
        || '默认音质';

    const activeChoiceKey = pinned
        ? `${pinned.choice.kind}:${pinned.choice.id}`
        : 'auto';
    const activeChoiceLabel = pinned ? pinned.label : '自动选择';

    const summaries = omni.getProviderSummaries();
    const platforms: SourcePlatformItem[] = [];
    if (canSwitchSources) {
        for (const summary of summaries) {
            if (summary.providerId.startsWith('lx-')) continue;
            const capabilities = omni.getProviderCapabilities(summary.providerId);
            if (!summary.availability.configured || !capabilities.playback) continue;
            if (!capabilities.search && summary.providerId !== originalProviderId) continue;

            const account = accounts[summary.providerId];
            if (
                summary.providerId === 'fnmusic'
                && account?.status !== 'authenticated'
                && summary.providerId !== originalProviderId
            ) {
                continue;
            }

            const key = `official:${summary.providerId}`;
            const isOriginal = summary.providerId === originalProviderId;
            const active = Boolean(confirmed && !confirmed.scriptId && confirmed.providerId === summary.providerId);
            let accountText = '免登录曲库';
            if (capabilities.auth) {
                if (account?.user?.nickname) {
                    accountText = `已登录 · ${account.user.nickname}`;
                } else if (account?.status === 'authenticated') {
                    accountText = '已登录';
                } else {
                    accountText = '未登录 · 按当前平台开放权限获取';
                }
            }

            platforms.push({
                key,
                id: summary.providerId,
                label: summary.displayName,
                subtitle: accountText,
                badge: active ? '当前播放' : isOriginal ? '原始来源' : '',
                isOriginal,
                active,
                selected: activeChoiceKey === key,
            });
        }
    }

    const enabledScripts = canSwitchSources && lx.extensionEnabled
        ? lx.scripts.filter(script => !script.disabled)
        : [];
    const channels: SourceChannelItem[] = enabledScripts.map(script => {
        const key = `script:${script.id}`;
        const active = Boolean(confirmed?.scriptId === script.id);
        const statusEntry = lx.scriptStatus?.[script.id];
        const healthy = statusEntry?.state !== 'failed';
        const capText = summarizeScriptCapabilities(script.capabilities as Record<string, unknown>);
        const subtitle = script.version ? `v${script.version} · ${capText}` : capText;
        return {
            key,
            id: script.id,
            label: script.name,
            subtitle,
            badge: active ? '当前播放' : statusEntry?.state === 'failed' ? '待检查' : '可用',
            healthy,
            active,
            selected: activeChoiceKey === key,
        };
    });

    const channelsHint = !canSwitchSources
        ? ''
        : !lx.extensionEnabled
            ? '第三方解析渠道尚未开启，可在「设置 → 音源设置」中开启并导入脚本'
            : channels.length === 0
                ? '暂无已启用的解析脚本，可在「设置 → 音源设置」中导入并启用'
                : '';

    const autoSubtitle = lx.extensionEnabled && channels.length > 0
        ? '优先按当前歌曲原始策略与已启用解析路由选源'
        : '优先原始平台，不可播时按自动换源顺序尝试其他平台';

    return {
        songTitle,
        artist,
        canSwitchSources,
        disabledReason,
        originalSourceLabel,
        actualSourceLabel,
        actualSourceKindLabel,
        actualQualityLabel,
        mode: pinned ? 'manual' : 'auto',
        activeChoiceKey,
        activeChoiceLabel,
        autoSubtitle,
        platforms,
        channels,
        channelsHint,
    };
}
