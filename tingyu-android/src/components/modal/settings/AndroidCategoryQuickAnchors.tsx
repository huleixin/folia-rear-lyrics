import React, { useEffect, useState } from 'react';
import {
    AudioLines,
    Bell,
    Car,
    Captions,
    ChevronRight,
    Compass,
    FolderSearch,
    Monitor,
    Palette,
    Search,
    SlidersHorizontal,
    Smartphone,
    Sun,
    Timer,
    UserRound,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Theme } from '../../../types';
import { isAndroidNativeRuntime } from '../../../utils/platform';
import { useSettingsModalStore } from '../../../stores/useSettingsModalStore';
import { useAudioSettingsStore } from '../../../stores/useAudioSettingsStore';
import { resolveDisplaySoundEffectName } from '../../../audio/soundRecipe';
import { QUALITY_LABELS } from '../../../stores/useAudioToolsStore';
import { DEFAULT_SELECTABLE_QUALITY_PREFERENCES } from '../../../services/onlineMusic/qualityCapabilities';
import { useSleepTimerStore } from '../../../stores/useSleepTimerStore';
import { useAndroidLayoutSettingsStore } from '../../../stores/useAndroidLayoutSettingsStore';
import { useOnlineProviderAccountStore } from '../../../stores/useOnlineProviderAccountStore';
import { useDiscoverySettingsStore } from '../../../stores/useDiscoverySettingsStore';
import { useSearchSettingsStore } from '../../../stores/useSearchSettingsStore';
import { useSearchHistoryStore } from '../../../stores/useSearchHistoryStore';
import { useLocalMusicScanSettingsStore } from '../../../stores/useLocalMusicScanSettingsStore';
import { openNativeSleepTimer } from '../../../services/nativePlayerSleep';
import { openNativeToolPage } from '../../../services/nativeMinimalTools';
import { nativeLyricsAvailable, openNativeLyricsSettings } from '../../../services/nativeLyrics';
import { setStatusMessage } from '../../../stores/useStatusMessageStore';
import { CustomSelect } from '../../shared/CustomSelect';
import SettingsSectionHeading from './navigation/SettingsSectionHeading';
import { LyricStageIcon } from '../../icons/LyricStageIcon';
import SettingsRow, { SettingsToggle } from './SettingsRow';
import MobileRandomVisualizerSettings from './MobileRandomVisualizerSettings';
import AndroidImmersiveSetting from './AndroidImmersiveSetting';
import { settingsDividerClassFor } from './settingsCardClasses';
import { useRearSettingsController } from './useRearSettingsController';
import { rearEntrySubtitle, shouldShowRearLyricsEntry } from './rearControlModel';
import { isTabletSettingsDualPane } from '../../../utils/nativeShellState';
import { rearCardKeepAwakeCanToggle } from '../../../services/rearLyricsControl';

type AndroidCategoryQuickAnchorsProps = {
    isDaylight: boolean;
    settingsCardClass: string;
    toggleOffBackgroundClass: string;
    theme?: Theme;
    onOpenThemePark: () => void;
};

export const AndroidCategoryQuickAnchors: React.FC<AndroidCategoryQuickAnchorsProps> = ({
    isDaylight,
    settingsCardClass,
    toggleOffBackgroundClass,
    theme,
    onOpenThemePark,
}) => {
    const { t, i18n } = useTranslation();
    const zh = (i18n.resolvedLanguage ?? i18n.language ?? 'zh').startsWith('zh');
    const copy = (zhText: string, enText: string) => (zh ? zhText : enText);
    const dividerClass = settingsDividerClassFor(isDaylight);

    const sleepEnabled = useSleepTimerStore(state => state.sleepTimerEnabled);
    const sleepRemainingMs = useSleepTimerStore(state => state.sleepTimerRemainingMs);
    const sleepWaiting = useSleepTimerStore(state => state.sleepTimerWaiting);

    const audioQuality = useAudioSettingsStore(state => state.audioQuality);
    const setAudioQuality = useAudioSettingsStore(state => state.setAudioQuality);
    const eqSettings = useAudioSettingsStore(state => state.audioEqualizerSettings);
    const setEqSettings = useAudioSettingsStore(state => state.handleSetAudioEqualizerSettings);
    const soundRecipeCollection = useAudioSettingsStore(state => state.soundRecipeCollection);
    const activeSoundRecipe = soundRecipeCollection.recipes.find(
        r => r.id === soundRecipeCollection.activeRecipeId,
    ) ?? null;
    const displaySoundEffectName = resolveDisplaySoundEffectName(eqSettings, activeSoundRecipe);

    const lyricsAutoRotate = useAndroidLayoutSettingsStore(state => state.lyricsAutoRotate);
    const setLyricsAutoRotate = useAndroidLayoutSettingsStore(state => state.setLyricsAutoRotate);
    const keepScreenOnEnabled = useAndroidLayoutSettingsStore(state => state.keepScreenOnEnabled);
    const setKeepScreenOnEnabled = useAndroidLayoutSettingsStore(state => state.setKeepScreenOnEnabled);
    const minimalLyricsKeepOn = useAndroidLayoutSettingsStore(state => state.minimalLyricsKeepOnEnabled);
    const setMinimalLyricsKeepOn = useAndroidLayoutSettingsStore(state => state.setMinimalLyricsKeepOnEnabled);

    const rear = useRearSettingsController();
    const rearVisible = rear.available && shouldShowRearLyricsEntry(rear.snapshot, isTabletSettingsDualPane());
    const rearAwakeSupported = rearVisible && rear.snapshot?.backendMode === 'lsp' && rear.snapshot.nativeCardKeepAwakeAvailable === true;

    const accounts = useOnlineProviderAccountStore(state => state.accounts);
    const loggedInAccountsCount = Object.values(accounts).filter(acc => acc?.status === 'authenticated' && acc?.user).length;

    const scanSettings = useLocalMusicScanSettingsStore(state => state.settings);
    useEffect(() => {
        if (isAndroidNativeRuntime()) {
            void useLocalMusicScanSettingsStore.getState().initialize();
        }
    }, []);

    const discoverySettings = useDiscoverySettingsStore();
    const searchSettings = useSearchSettingsStore();
    const searchRecording = useSearchHistoryStore(state => state.recording);
    const setSearchRecording = useSearchHistoryStore(state => state.setRecording);

    const [unreadAnnouncements, setUnreadAnnouncements] = useState(0);
    useEffect(() => {
        if (!isAndroidNativeRuntime()) return;
        const plugin = (window as unknown as {
            Capacitor?: { Plugins?: { FoliaNative?: { getAnnouncementSummary?: () => Promise<{ unreadCount?: number }> } } };
        }).Capacitor?.Plugins?.FoliaNative;
        plugin?.getAnnouncementSummary?.().then(res => {
            if (typeof res?.unreadCount === 'number') setUnreadAnnouncements(res.unreadCount);
        }).catch(() => {});
    }, []);

    const openAudioTool = (tool: 'quality' | 'effects') => {
        void openNativeToolPage(tool).then(handled => {
            if (!handled) {
                setStatusMessage({
                    type: 'error',
                    text: copy('音频工具暂不可用，请重试', 'Audio tools are unavailable. Try again.'),
                });
            }
        });
    };

    const sleepSummary = sleepEnabled
        ? sleepWaiting
            ? copy('已启用 · 播完当前歌曲暂停', 'Active · Pause after current track')
            : copy(
                `倒计时进行中 · 剩余约 ${Math.max(1, Math.ceil(sleepRemainingMs / 60000))} 分钟`,
                `Active · ${Math.max(1, Math.ceil(sleepRemainingMs / 60000))} min remaining`,
            )
        : copy('设置定时关闭或播完当前歌曲后自动暂停', 'Schedule playback to pause automatically');

    const qualityEnglishLabels: Record<string, string> = {
        standard: 'Standard',
        high: 'High',
        lossless: 'Lossless',
        flac24bit: '24-bit FLAC',
        hires: 'Hi-Res',
        master: 'Master',
        atmos: 'Atmos',
        atmos_plus: 'Atmos Plus',
    };
    const qualityOptions = DEFAULT_SELECTABLE_QUALITY_PREFERENCES.map(value => ({
        value,
        label: QUALITY_LABELS[value] || copy(qualityEnglishLabels[value] ?? value, qualityEnglishLabels[value] ?? value),
    }));

    const durationValue = scanSettings.minDurationSec === null ? 'none' : String(scanSettings.minDurationSec);
    const durationOptions = [
        { value: 'none', label: t('localMusicScanSettings.unlimited', { defaultValue: copy('不限制', 'Unlimited') }) },
        { value: '15', label: t('localMusicScanSettings.secondsValue', { count: 15, defaultValue: '15s' }) },
        { value: '30', label: t('localMusicScanSettings.secondsValueDefault', { count: 30, defaultValue: '30s' }) },
        { value: '60', label: t('localMusicScanSettings.secondsValue', { count: 60, defaultValue: '60s' }) },
    ];
    if (scanSettings.minDurationSec !== null && !['15', '30', '60'].includes(String(scanSettings.minDurationSec))) {
        durationOptions.push({
            value: String(scanSettings.minDurationSec),
            label: `${scanSettings.minDurationSec}s`,
        });
    }

    const searchSortOptions = [
        { value: 'relevance', label: t('searchSettings.relevance', { defaultValue: copy('相关度优先', 'Relevance') }) },
        { value: 'local', label: t('searchSettings.local', { defaultValue: copy('本地音乐优先', 'Local first') }) },
        { value: 'provider', label: t('searchSettings.provider', { defaultValue: copy('按音源分组', 'By provider') }) },
    ];

    return (
        <div data-settings-layout="column" data-settings-style='{"gap":20}'>
            {/* 1. 睡眠定时（播放与队列分类直接吊起底部弹窗） */}
            <div data-settings-anchor="sleepTimerQuick" data-settings-layout="column">
                <SettingsSectionHeading icon={Timer} label={t('mobileStage.sleepTimer', { defaultValue: copy('睡眠定时', 'Sleep timer') })} />
                <div className={`rounded-xl border overflow-hidden ${settingsCardClass}`} data-settings-style='{"radius":12,"border":true}' data-settings-layout="card">
                    <button
                        type="button"
                        onClick={() => void openNativeSleepTimer()}
                        className="w-full p-4 text-left transition-colors hover:bg-white/5"
                        data-settings-style='{"padding":[16,14,16,14]}'
                        data-settings-layout="column"
                    >
                        <div className="flex items-center justify-between gap-4" data-settings-style='{"align":"between","gap":16}' data-settings-layout="row">
                            <div className="space-y-1 min-w-0" data-settings-style='{"gap":4,"grow":true}' data-settings-layout="column">
                                <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }} data-settings-style='{"font":14,"weight":500,"tone":"text"}' data-settings-layout="column">
                                    {t('mobileStage.sleepTimer', { defaultValue: copy('睡眠定时', 'Sleep timer') })}
                                </div>
                                <div className="text-xs opacity-60" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"font":12,"tone":"muted"}' data-settings-layout="column">
                                    {sleepSummary}
                                </div>
                            </div>
                            <ChevronRight size={18} className="shrink-0 opacity-55" />
                        </div>
                    </button>
                </div>
            </div>

            {/* 2. 音质偏好与当前歌曲（音质与音效分类） */}
            <div data-settings-anchor="audioQualityQuick" data-settings-layout="column">
                <SettingsSectionHeading icon={AudioLines} label={copy('音质偏好与当前歌曲', 'Quality preference & current track')} />
                <div className={`rounded-xl border overflow-hidden ${settingsCardClass}`} data-settings-style='{"radius":12,"border":true}' data-settings-layout="card">
                    <div className={`p-4 space-y-3 border-b ${dividerClass}`} data-settings-style='{"gap":10,"divider":true,"padding":[16,14,16,14]}' data-settings-layout="column">
                        <div className="space-y-1" data-settings-style='{"gap":4}' data-settings-layout="column">
                            <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }} data-settings-style='{"font":14,"weight":500,"tone":"text"}' data-settings-layout="column">
                                {copy('默认在线播放音质', 'Default streaming quality')}
                            </div>
                            <div className="text-xs opacity-55" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"font":12,"tone":"muted"}' data-settings-layout="column">
                                {copy('优先按所选音质请求在线音源，不支持时自动平滑降级', 'Request preferred quality first and fall back smoothly when unavailable')}
                            </div>
                        </div>
                        <CustomSelect
                            value={audioQuality}
                            onChange={val => setAudioQuality(val as typeof audioQuality)}
                            options={qualityOptions}
                            ariaLabel={copy('默认在线播放音质', 'Default streaming quality')}
                            isDaylight={isDaylight}
                            theme={theme}
                            nativeSelect
                        />
                    </div>
                    <button
                        type="button"
                        onClick={() => openAudioTool('quality')}
                        className="w-full p-4 text-left transition-colors hover:bg-white/5"
                        data-settings-style='{"padding":[16,14,16,14]}'
                        data-settings-layout="column"
                    >
                        <div className="flex items-center justify-between gap-4" data-settings-style='{"align":"between","gap":16}' data-settings-layout="row">
                            <div className="space-y-1 min-w-0" data-settings-style='{"gap":4,"grow":true}' data-settings-layout="column">
                                <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }} data-settings-style='{"font":14,"weight":500,"tone":"text"}' data-settings-layout="column">
                                    {copy('当前歌曲真实音质与规格详情', 'Current track audio quality & specs')}
                                </div>
                                <div className="text-xs opacity-60" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"font":12,"tone":"muted"}' data-settings-layout="column">
                                    {copy(`当前偏好：${QUALITY_LABELS[audioQuality] ?? audioQuality} · 点击查看实时解码规格与平台音质切换`, `Preferred: ${QUALITY_LABELS[audioQuality] ?? audioQuality} · View live codec specs`)}
                                </div>
                            </div>
                            <ChevronRight size={18} className="shrink-0 opacity-55" />
                        </div>
                    </button>
                </div>
            </div>

            {/* 3. 听屿音效（音质与音效分类：内联总开关 + 听屿音效入口） */}
            <div data-settings-anchor="audioEffectsQuick" data-settings-layout="column">
                <SettingsSectionHeading icon={SlidersHorizontal} label={copy('听屿音效', 'Tingyu Sound')} />
                <div className={`rounded-xl border overflow-hidden ${settingsCardClass}`} data-settings-style='{"radius":12,"border":true}' data-settings-layout="card">
                    <SettingsRow
                        title={copy('启用听屿音效', 'Enable Tingyu Sound')}
                        description={copy(`当前音效：${displaySoundEffectName}`, `Current effect: ${displaySoundEffectName}`)}
                        dividerClass={dividerClass}
                        control={
                            <SettingsToggle
                                checked={eqSettings.enabled}
                                onChange={() => setEqSettings({ ...eqSettings, enabled: !eqSettings.enabled })}
                                ariaLabel={copy('启用听屿音效', 'Enable Tingyu Sound')}
                                offClass={toggleOffBackgroundClass}
                                onColor={theme?.secondaryColor}
                            />
                        }
                    />
                    <button
                        type="button"
                        onClick={() => openAudioTool('effects')}
                        className="w-full p-4 text-left transition-colors hover:bg-white/5"
                        data-settings-style='{"padding":[16,14,16,14]}'
                        data-settings-layout="column"
                    >
                        <div className="flex items-center justify-between gap-4" data-settings-style='{"align":"between","gap":16}' data-settings-layout="row">
                            <div className="space-y-1 min-w-0" data-settings-style='{"gap":4,"grow":true}' data-settings-layout="column">
                                <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }} data-settings-style='{"font":14,"weight":500,"tone":"text"}' data-settings-layout="column">
                                    {copy('听屿音效', 'Tingyu Sound')}
                                </div>
                                <div className="text-xs opacity-60" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"font":12,"tone":"muted"}' data-settings-layout="column">
                                    {copy('查看官方 Pro 声境、AI 调音师、个人配方与十段均衡调节', 'Official Pro soundscapes, AI tuner, recipes & 10-band EQ')}
                                </div>
                            </div>
                            <ChevronRight size={18} className="shrink-0 opacity-55" />
                        </div>
                    </button>
                </div>
            </div>

            {/* 歌词与舞台分组标题与直达入口 */}
            <div
                data-settings-anchor="lyricsGroupDisplay"
                data-settings-layout="row"
                data-settings-style='{"align":"between","padding":[2,6,2,6],"divider":true}'
                className="pt-1 pb-1.5 border-b border-current/10"
            >
                <span
                    className="text-xs font-bold tracking-wide"
                    style={{ color: 'var(--accent-color)' }}
                    data-settings-style='{"font":12,"weight":700,"tone":"accent"}'
                    data-settings-layout="wrap"
                >
                    {copy('显示与扩展', 'Displays & extensions')}
                </span>
            </div>
            <div
                data-settings-anchor="lyricsGroupBasics"
                data-settings-layout="row"
                data-settings-style='{"align":"between","padding":[2,6,2,6],"divider":true}'
                className="pt-1 pb-1.5 border-b border-current/10"
            >
                <span
                    className="text-xs font-bold tracking-wide"
                    style={{ color: 'var(--accent-color)' }}
                    data-settings-style='{"font":12,"weight":700,"tone":"accent"}'
                    data-settings-layout="wrap"
                >
                    {copy('歌词基础', 'Lyrics basics')}
                </span>
            </div>
            <div
                data-settings-anchor="lyricsGroupStageMinimal"
                data-settings-layout="row"
                data-settings-style='{"align":"between","padding":[2,6,2,6],"divider":true}'
                className="pt-1 pb-1.5 border-b border-current/10"
            >
                <span
                    className="text-xs font-bold tracking-wide"
                    style={{ color: 'var(--accent-color)' }}
                    data-settings-style='{"font":12,"weight":700,"tone":"accent"}'
                    data-settings-layout="wrap"
                >
                    {copy('舞台与极简', 'Stage & minimal')}
                </span>
            </div>
            <div data-settings-anchor="lyricsStageQuick" data-settings-layout="column">
                <SettingsSectionHeading icon={LyricStageIcon} label={copy('歌词舞台', 'Lyric stage')} />
                <div className={`rounded-xl border overflow-hidden ${settingsCardClass}`} data-settings-style='{"radius":12,"border":true}' data-settings-layout="card">
                    <button
                        type="button"
                        onClick={() => useSettingsModalStore.getState().pushSettingsDestination({
                            initialSubview: 'visualizer',
                            initialVisualizerSection: 'visualizer',
                        })}
                        className="w-full p-4 text-left transition-colors hover:bg-white/5"
                        data-settings-style='{"padding":[16,14,16,14],"divider":true}'
                        data-settings-layout="column"
                    >
                        <div className="flex items-center justify-between gap-4" data-settings-style='{"align":"between","gap":16}' data-settings-layout="row">
                            <div className="space-y-1 min-w-0" data-settings-style='{"gap":4,"grow":true}' data-settings-layout="column">
                                <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }} data-settings-style='{"font":14,"weight":500,"tone":"text"}' data-settings-layout="column">
                                    {copy('歌词舞台样式与字体编辑器', 'Lyric stage appearance & font editor')}
                                </div>
                                <div className="text-xs opacity-60" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"font":12,"tone":"muted"}' data-settings-layout="column">
                                    {copy('自定义舞台字体、翻译音译排版、动态背景与配色方案', 'Customize stage fonts, subtitles, backgrounds and theme presets')}
                                </div>
                            </div>
                            <ChevronRight size={18} className="shrink-0 opacity-55" />
                        </div>
                    </button>
                    <MobileRandomVisualizerSettings embedded/>
                </div>
            </div>
            <div
                data-settings-anchor="lyricsGroupSystem"
                data-settings-layout="row"
                data-settings-style='{"align":"between","padding":[2,6,2,6],"divider":true}'
                className="pt-1 pb-1.5 border-b border-current/10"
            >
                <span
                    className="text-xs font-bold tracking-wide"
                    style={{ color: 'var(--accent-color)' }}
                    data-settings-style='{"font":12,"weight":700,"tone":"accent"}'
                    data-settings-layout="wrap"
                >
                    {copy('系统特性', 'System features')}
                </span>
            </div>

            {/* 4a. 歌词舞台行为 */}
            <div data-settings-anchor="stageBehaviorQuick" data-settings-layout="column">
                <SettingsSectionHeading icon={SlidersHorizontal} label={copy('歌词舞台行为', 'Lyric stage behavior')} />
                <div className={`rounded-xl border overflow-hidden ${settingsCardClass}`} data-settings-style='{"radius":12,"border":true}' data-settings-layout="card">
                    <div data-settings-anchor="stageLyricsAutoRotateQuick" data-settings-layout="column">
                        <SettingsRow
                            title={t('options.lyricsAutoRotate')}
                            description={t('options.lyricsAutoRotateDesc')}
                            dividerClass={dividerClass}
                            control={
                                <SettingsToggle
                                    checked={lyricsAutoRotate}
                                    onChange={() => setLyricsAutoRotate(!lyricsAutoRotate)}
                                    ariaLabel={t('options.lyricsAutoRotate')}
                                    offClass={toggleOffBackgroundClass}
                                    onColor={theme?.secondaryColor}
                                />
                            }
                        />
                    </div>
                    <div data-settings-anchor="stageKeepScreenOnQuick" data-settings-layout="column">
                        <SettingsRow
                            title={t('options.keepScreenOn')}
                            description={t('options.keepScreenOnDesc')}
                            dividerClass={dividerClass}
                            control={
                                <SettingsToggle
                                    checked={keepScreenOnEnabled}
                                    onChange={() => setKeepScreenOnEnabled(!keepScreenOnEnabled)}
                                    ariaLabel={t('options.keepScreenOn')}
                                    offClass={toggleOffBackgroundClass}
                                    onColor={theme?.secondaryColor}
                                />
                            }
                        />
                    </div>
                    <div data-settings-anchor="stageImmersiveQuick" data-settings-layout="column">
                        <SettingsRow
                            title={t('mobileSettings.immersiveTitle')}
                            description={t('mobileSettings.immersiveDescription')}
                            dividerClass={dividerClass}
                            isLast
                            control={
                                <AndroidImmersiveSetting isDaylight={isDaylight} theme={theme} />
                            }
                        />
                    </div>
                </div>
            </div>

            {/* 4b. 极简歌词页屏幕常亮（紧邻极简歌词分组，保持独立开关逻辑） */}
            <div data-settings-anchor="minimalLyricsKeepOnQuick" data-settings-layout="column">
                <SettingsSectionHeading icon={Sun} label={copy('极简歌词', 'Minimal lyrics')} />
                <div className={`rounded-xl border overflow-hidden ${settingsCardClass}`} data-settings-style='{"radius":12,"border":true}' data-settings-layout="card">
                    <SettingsRow
                        title={t('options.minimalLyricsKeepOn')}
                        description={t('options.minimalLyricsKeepOnDesc')}
                        dividerClass=""
                        isLast
                        control={
                            <SettingsToggle
                                checked={minimalLyricsKeepOn}
                                onChange={() => setMinimalLyricsKeepOn(!minimalLyricsKeepOn)}
                                ariaLabel={t('options.minimalLyricsKeepOn')}
                                offClass={toggleOffBackgroundClass}
                                onColor={theme?.secondaryColor}
                            />
                        }
                    />
                </div>
            </div>

            {/* 5. 背屏歌词与常亮显示（条件显示） */}
            {rearVisible && (
                <div data-settings-anchor="rearLyricsQuick" data-settings-layout="column">
                    <SettingsSectionHeading icon={Smartphone} label={t('rearControl.title')} />
                    <div className={`rounded-xl border overflow-hidden ${settingsCardClass}`} data-settings-style='{"radius":12,"border":true}' data-settings-layout="card">
                        <button
                            type="button"
                            onClick={() => useSettingsModalStore.getState().pushSettingsDestination({ rearPage: 'control' })}
                            className={`w-full p-4 text-left transition-colors hover:bg-white/5 ${rearAwakeSupported ? `border-b ${dividerClass}` : ''}`}
                            data-settings-style={JSON.stringify({ padding: [16, 14, 16, 14], divider: rearAwakeSupported })}
                            data-settings-layout="column"
                        >
                            <div className="flex items-center justify-between gap-4" data-settings-style='{"align":"between","gap":16}' data-settings-layout="row">
                                <div className="space-y-1 min-w-0" data-settings-style='{"gap":4,"grow":true}' data-settings-layout="column">
                                    <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }} data-settings-style='{"font":14,"weight":500,"tone":"text"}' data-settings-layout="column">
                                        {t('rearControl.title')}
                                    </div>
                                    <div className="text-xs opacity-60" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"font":12,"tone":"muted"}' data-settings-layout="column">
                                        {rearEntrySubtitle(rear.snapshot, rear.failed, t)}
                                    </div>
                                </div>
                                <ChevronRight size={18} className="shrink-0 opacity-55" />
                            </div>
                        </button>
                        {rearAwakeSupported && (
                            <SettingsRow
                                title={t('rearControl.keepAwake')}
                                description={t(
                                    rear.snapshot?.nativeCardKeepAwakeActive
                                        ? 'rearControl.keepAwakeActive'
                                        : rear.snapshot?.nativeCardKeepAwake
                                            ? 'rearControl.keepAwakeWaiting'
                                            : 'rearControl.keepAwakeHint',
                                )}
                                dividerClass=""
                                isLast
                                control={
                                    <SettingsToggle
                                        checked={rear.snapshot?.nativeCardKeepAwake === true}
                                        disabled={rear.busy || !rearCardKeepAwakeCanToggle(rear.snapshot)}
                                        onChange={() => void rear.change('keep-awake', '')}
                                        ariaLabel={t('rearControl.keepAwake')}
                                        offClass={toggleOffBackgroundClass}
                                        onColor={theme?.secondaryColor}
                                    />
                                }
                            />
                        )}
                    </div>
                </div>
            )}

            {/* 6. 桌面及车载蓝牙歌词（条件显示） */}
            {nativeLyricsAvailable() && (
                <div data-settings-anchor="externalLyricsQuick" data-settings-layout="column">
                    <SettingsSectionHeading icon={Captions} label={copy('桌面与车载歌词', 'Desktop & car lyrics')} />
                    <div className={`rounded-xl border overflow-hidden ${settingsCardClass}`} data-settings-style='{"radius":12,"border":true}' data-settings-layout="card">
                        <button
                            type="button"
                            onClick={() => void openNativeLyricsSettings('desktop')}
                            className={`w-full p-4 text-left transition-colors hover:bg-white/5 border-b ${dividerClass}`}
                            data-settings-style='{"padding":[16,14,16,14],"divider":true}'
                            data-settings-layout="column"
                        >
                            <div className="flex items-center justify-between gap-4" data-settings-style='{"align":"between","gap":16}' data-settings-layout="row">
                                <div className="space-y-1 min-w-0" data-settings-style='{"gap":4,"grow":true}' data-settings-layout="column">
                                    <div className="text-sm font-medium flex items-center gap-2" style={{ color: 'var(--text-primary)' }} data-settings-style='{"align":"center","font":14,"weight":500,"gap":8,"tone":"text"}' data-settings-layout="row">
                                        <Monitor size={14} />
                                        {t('lyricsOutput.desktop')}
                                    </div>
                                    <div className="text-xs opacity-60" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"font":12,"tone":"muted"}' data-settings-layout="column">
                                        {t('lyricsOutput.desktopHint')}
                                    </div>
                                </div>
                                <ChevronRight size={18} className="shrink-0 opacity-55" />
                            </div>
                        </button>
                        <button
                            type="button"
                            onClick={() => void openNativeLyricsSettings('bluetooth')}
                            className="w-full p-4 text-left transition-colors hover:bg-white/5"
                            data-settings-style='{"padding":[16,14,16,14]}'
                            data-settings-layout="column"
                        >
                            <div className="flex items-center justify-between gap-4" data-settings-style='{"align":"between","gap":16}' data-settings-layout="row">
                                <div className="space-y-1 min-w-0" data-settings-style='{"gap":4,"grow":true}' data-settings-layout="column">
                                    <div className="text-sm font-medium flex items-center gap-2" style={{ color: 'var(--text-primary)' }} data-settings-style='{"align":"center","font":14,"weight":500,"gap":8,"tone":"text"}' data-settings-layout="row">
                                        <Car size={14} />
                                        {t('lyricsOutput.bluetooth')}
                                    </div>
                                    <div className="text-xs opacity-60" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"font":12,"tone":"muted"}' data-settings-layout="column">
                                        {t('lyricsOutput.bluetoothHint')}
                                    </div>
                                </div>
                                <ChevronRight size={18} className="shrink-0 opacity-55" />
                            </div>
                        </button>
                    </div>
                </div>
            )}

            {/* 7. 主题编辑器直达入口（外观与交互分类） */}
            <div data-settings-anchor="themeEditorQuick" data-settings-layout="column">
                <div className={`rounded-xl border overflow-hidden ${settingsCardClass}`} data-settings-style='{"radius":12,"border":true}' data-settings-layout="card">
                    <button
                        type="button"
                        onClick={onOpenThemePark}
                        className="w-full p-4 text-left transition-colors hover:bg-white/5"
                        data-settings-style='{"padding":[16,14,16,14]}'
                        data-settings-layout="column"
                    >
                        <div className="flex items-center justify-between gap-4" data-settings-style='{"align":"between","gap":16}' data-settings-layout="row">
                            <div className="space-y-1 min-w-0" data-settings-style='{"gap":4,"grow":true}' data-settings-layout="column">
                                <div className="text-sm font-medium flex items-center gap-2" style={{ color: 'var(--text-primary)' }} data-settings-style='{"align":"center","font":14,"weight":500,"gap":8,"tone":"text"}' data-settings-layout="row">
                                    <Palette size={14} />
                                    {copy('主题编辑器', 'Theme editor')}
                                </div>
                                <div className="text-xs opacity-60" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"font":12,"tone":"muted"}' data-settings-layout="column">
                                    {copy('深度定制浅色与深色双主题色板、强调色及歌词舞台配色', 'Customize light & dark dual-theme color palettes and accents')}
                                </div>
                            </div>
                            <ChevronRight size={18} className="shrink-0 opacity-55" />
                        </div>
                    </button>
                </div>
            </div>

            <div data-settings-anchor="sourceRelayQuick" data-settings-layout="card" data-settings-style='{"radius":12,"border":true}'>
                <button type="button" data-settings-layout="row" data-settings-style='{"align":"between","padding":[16,14,16,14],"minHeight":52}'
                    onClick={()=>useSettingsModalStore.getState().pushSettingsDestination({initialSubview:'playback',catalogScopes:['sourceRelay'],catalogTitle:'智能音源接力'})}>
                    <span data-settings-style='{"grow":true,"font":14,"weight":500}'>智能音源接力</span><ChevronRight size={18}/>
                </button>
            </div>
            {/* 8. 音乐平台账号入口（音乐来源与资料库分类） */}
            <div data-settings-anchor="accountsQuick" data-settings-layout="column">
                <SettingsSectionHeading icon={UserRound} label={copy('音乐平台账号', 'Music platform accounts')} />
                <div className={`rounded-xl border overflow-hidden ${settingsCardClass}`} data-settings-style='{"radius":12,"border":true}' data-settings-layout="card">
                    <button
                        type="button"
                        onClick={() => useSettingsModalStore.getState().pushSettingsSubview('accounts')}
                        className="w-full p-4 text-left transition-colors hover:bg-white/5"
                        data-settings-style='{"padding":[16,14,16,14]}'
                        data-settings-layout="column"
                    >
                        <div className="flex items-center justify-between gap-4" data-settings-style='{"align":"between","gap":16}' data-settings-layout="row">
                            <div className="space-y-1 min-w-0" data-settings-style='{"gap":4,"grow":true}' data-settings-layout="column">
                                <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }} data-settings-style='{"font":14,"weight":500,"tone":"text"}' data-settings-layout="column">
                                    {copy('管理音乐平台账号与登录状态', 'Manage music platform accounts')}
                                </div>
                                <div className="text-xs opacity-60" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"font":12,"tone":"muted"}' data-settings-layout="column">
                                    {loggedInAccountsCount > 0
                                        ? copy(`已登录 ${loggedInAccountsCount} 个平台 · 同步个人歌单、收藏与高音质权限`, `${loggedInAccountsCount} platform(s) signed in · Sync playlists & high-quality audio`)
                                        : copy('支持网易云、QQ、酷狗、汽水、波点扫码登录与歌单同步', 'Sign in to NetEase, QQ, Kugou, Qishui and Bodian')}
                                </div>
                            </div>
                            <ChevronRight size={18} className="shrink-0 opacity-55" />
                        </div>
                    </button>
                </div>
            </div>

            <div data-settings-anchor="musicSourceOrderQuick" data-settings-layout="card" data-settings-style='{"radius":12,"border":true}'>
                <button type="button" data-settings-layout="row" data-settings-style='{"align":"between","padding":[16,14,16,14],"minHeight":52}'
                    onClick={()=>useSettingsModalStore.getState().pushSettingsDestination({initialSubview:'discovery',catalogScopes:['sourceOrder'],catalogTitle:'音乐来源排序'})}>
                    <span data-settings-style='{"grow":true,"font":14,"weight":500}'>音乐来源排序</span><ChevronRight size={18}/>
                </button>
            </div>
            {/* 9. 本地音乐扫描与常用过滤内联设置 + 目录管理入口（音乐来源与资料库分类） */}
            <div data-settings-anchor="localMusicQuick" data-settings-layout="column">
                <SettingsSectionHeading icon={FolderSearch} label={t('localMusicScanSettings.title', { defaultValue: copy('本地音乐扫描设置', 'Local music scan') })} />
                <div className={`rounded-xl border overflow-hidden ${settingsCardClass}`} data-settings-style='{"radius":12,"border":true}' data-settings-layout="card">
                    <SettingsRow
                        title={t('localMusicScanSettings.ignoreSystemAudio', { defaultValue: copy('忽略系统提示音与铃声', 'Ignore system audio & ringtones') })}
                        description={t('localMusicScanSettings.ignoreSystemAudioHint', { defaultValue: copy('自动排除通知音、闹钟、通话录音等非音乐文件', 'Exclude notifications, alarms and call recordings') })}
                        dividerClass={dividerClass}
                        control={
                            <SettingsToggle
                                checked={scanSettings.ignoreSystemAudio}
                                onChange={() => useLocalMusicScanSettingsStore.getState().setIgnoreSystemAudio(!scanSettings.ignoreSystemAudio)}
                                ariaLabel={t('localMusicScanSettings.ignoreSystemAudio', { defaultValue: copy('忽略系统提示音与铃声', 'Ignore system audio & ringtones') })}
                                offClass={toggleOffBackgroundClass}
                                onColor={theme?.secondaryColor}
                            />
                        }
                    />
                    <div className={`p-4 space-y-2 border-b ${dividerClass}`} data-settings-style='{"gap":8,"divider":true,"padding":[16,14,16,14]}' data-settings-layout="column">
                        <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }} data-settings-style='{"font":14,"weight":500,"tone":"text"}' data-settings-layout="column">
                            {t('localMusicScanSettings.minDuration', { defaultValue: copy('最短音频时长过滤', 'Minimum audio duration') })}
                        </div>
                        <CustomSelect
                            value={durationValue}
                            onChange={val => {
                                const store = useLocalMusicScanSettingsStore.getState();
                                if (val === 'none') store.setMinDurationSec(null);
                                else if (Number.isInteger(Number(val)) && Number(val) > 0) store.setMinDurationSec(Number(val));
                            }}
                            options={durationOptions}
                            ariaLabel={t('localMusicScanSettings.minDuration', { defaultValue: copy('最短音频时长过滤', 'Minimum audio duration') })}
                            isDaylight={isDaylight}
                            theme={theme}
                            nativeSelect
                        />
                    </div>
                    <button
                        type="button"
                        onClick={() => useSettingsModalStore.getState().pushSettingsSubview('localMusicScan')}
                        className="w-full p-4 text-left transition-colors hover:bg-white/5"
                        data-settings-style='{"padding":[16,14,16,14]}'
                        data-settings-layout="column"
                    >
                        <div className="flex items-center justify-between gap-4" data-settings-style='{"align":"between","gap":16}' data-settings-layout="row">
                            <div className="space-y-1 min-w-0" data-settings-style='{"gap":4,"grow":true}' data-settings-layout="column">
                                <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }} data-settings-style='{"font":14,"weight":500,"tone":"text"}' data-settings-layout="column">
                                    {copy('扫描文件夹管理与立即重扫', 'Manage scan folders & rescan now')}
                                </div>
                                <div className="text-xs opacity-60" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"font":12,"tone":"muted"}' data-settings-layout="column">
                                    {scanSettings.scopeMode === 'folders'
                                        ? copy(`指定 ${scanSettings.includeFolders.length} 个目录 · 排除 ${scanSettings.excludeFolders.length} 个目录`, `${scanSettings.includeFolders.length} included · ${scanSettings.excludeFolders.length} excluded`)
                                        : copy('全部可访问音频 · 点击配置文件夹白名单/黑名单或执行扫描', 'All accessible audio · Configure include/exclude folders or rescan')}
                                </div>
                            </div>
                            <ChevronRight size={18} className="shrink-0 opacity-55" />
                        </div>
                    </button>
                </div>
            </div>

            {/* 10. 推荐设置常用开关内联 + 高级排序与封面自定义入口（音乐来源与资料库分类） */}
            <div data-settings-anchor="discoveryQuick" data-settings-layout="column">
                <SettingsSectionHeading icon={Compass} label={copy('推荐设置', 'Discovery preferences')} />
                <div className={`rounded-xl border overflow-hidden ${settingsCardClass}`} data-settings-style='{"radius":12,"border":true}' data-settings-layout="card">
                    <SettingsRow
                        title={copy('个性化推荐记录', 'Personalized recommendation history')}
                        description={copy('仅保存在本机；关闭后不再记录新的收听偏好', 'Stored locally on device; turn off to pause preference learning')}
                        dividerClass={dividerClass}
                        control={
                            <SettingsToggle
                                checked={discoverySettings.record}
                                onChange={() => discoverySettings.patch({ record: !discoverySettings.record })}
                                ariaLabel={copy('个性化推荐记录', 'Personalized recommendation history')}
                                offClass={toggleOffBackgroundClass}
                                onColor={theme?.secondaryColor}
                            />
                        }
                    />
                    <SettingsRow
                        title={copy('综合推荐包含本地音乐', 'Include local music in discovery')}
                        description={copy('将本机曲库纳入综合推荐与漫游队列', 'Include local library tracks in mixed recommendations')}
                        dividerClass={dividerClass}
                        control={
                            <SettingsToggle
                                checked={discoverySettings.includeLocal}
                                onChange={() => discoverySettings.patch({ includeLocal: !discoverySettings.includeLocal })}
                                ariaLabel={copy('综合推荐包含本地音乐', 'Include local music in discovery')}
                                offClass={toggleOffBackgroundClass}
                                onColor={theme?.secondaryColor}
                            />
                        }
                    />
                    <SettingsRow
                        title={copy('隐藏未登录平台提示', 'Hide unlogged-in platform prompts')}
                        description={copy('综合推荐页不展示未登录平台的重复引导与空白占位', 'Suppress repeated sign-in prompts on the combined discovery page')}
                        dividerClass={dividerClass}
                        control={
                            <SettingsToggle
                                checked={discoverySettings.hideUnloggedInPrompts !== false}
                                onChange={() => discoverySettings.patch({ hideUnloggedInPrompts: discoverySettings.hideUnloggedInPrompts === false })}
                                ariaLabel={copy('隐藏未登录平台提示', 'Hide unlogged-in platform prompts')}
                                offClass={toggleOffBackgroundClass}
                                onColor={theme?.secondaryColor}
                            />
                        }
                    />
                    <button
                        type="button"
                        onClick={() => useSettingsModalStore.getState().pushSettingsSubview('discovery')}
                        className="w-full p-4 text-left transition-colors hover:bg-white/5"
                        data-settings-style='{"padding":[16,14,16,14]}'
                        data-settings-layout="column"
                    >
                        <div className="flex items-center justify-between gap-4" data-settings-style='{"align":"between","gap":16}' data-settings-layout="row">
                            <div className="space-y-1 min-w-0" data-settings-style='{"gap":4,"grow":true}' data-settings-layout="column">
                                <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }} data-settings-style='{"font":14,"weight":500,"tone":"text"}' data-settings-layout="column">
                                    {copy('推荐来源排序、模块布局与封面自定义', 'Discovery source order, modules & custom covers')}
                                </div>
                                <div className="text-xs opacity-60" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"font":12,"tone":"muted"}' data-settings-layout="column">
                                    {copy('调整平台权重顺序、探索比例滑块、首页模块显隐与漫游/雷达封面', 'Adjust platform weights, exploration sliders, home modules and radar covers')}
                                </div>
                            </div>
                            <ChevronRight size={18} className="shrink-0 opacity-55" />
                        </div>
                    </button>
                </div>
            </div>

            {/* 11. 搜索设置常用项内联 + 搜索音源管理入口（音乐来源与资料库分类） */}
            <div data-settings-anchor="searchQuick" data-settings-layout="column">
                <SettingsSectionHeading icon={Search} label={t('searchSettings.title', { defaultValue: copy('音乐搜索偏好', 'Search preferences') })} />
                <div className={`rounded-xl border overflow-hidden ${settingsCardClass}`} data-settings-style='{"radius":12,"border":true}' data-settings-layout="card">
                    <SettingsRow
                        title={t('searchSettings.record', { defaultValue: copy('记录搜索历史', 'Record search history') })}
                        description={t('searchSettings.recordHint', { defaultValue: copy('在搜索页展示最近搜索关键词，仅保存在本机', 'Show recent search queries on the search page') })}
                        dividerClass={dividerClass}
                        control={
                            <SettingsToggle
                                checked={searchRecording}
                                onChange={() => setSearchRecording(!searchRecording)}
                                ariaLabel={t('searchSettings.record', { defaultValue: copy('记录搜索历史', 'Record search history') })}
                                offClass={toggleOffBackgroundClass}
                                onColor={theme?.secondaryColor}
                            />
                        }
                    />
                    <div className={`p-4 space-y-2 border-b ${dividerClass}`} data-settings-style='{"gap":8,"divider":true,"padding":[16,14,16,14]}' data-settings-layout="column">
                        <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }} data-settings-style='{"font":14,"weight":500,"tone":"text"}' data-settings-layout="column">
                            {t('searchSettings.sort', { defaultValue: copy('搜索结果排序', 'Search result ordering') })}
                        </div>
                        <CustomSelect
                            value={searchSettings.sort}
                            onChange={val => {
                                if (val === 'relevance' || val === 'local' || val === 'provider') {
                                    searchSettings.setSort(val);
                                }
                            }}
                            options={searchSortOptions}
                            ariaLabel={t('searchSettings.sort', { defaultValue: copy('搜索结果排序', 'Search result ordering') })}
                            isDaylight={isDaylight}
                            theme={theme}
                            nativeSelect
                        />
                    </div>
                    <button
                        type="button"
                        onClick={() => useSettingsModalStore.getState().pushSettingsSubview('search')}
                        className="w-full p-4 text-left transition-colors hover:bg-white/5"
                        data-settings-style='{"padding":[16,14,16,14]}'
                        data-settings-layout="column"
                    >
                        <div className="flex items-center justify-between gap-4" data-settings-style='{"align":"between","gap":16}' data-settings-layout="row">
                            <div className="space-y-1 min-w-0" data-settings-style='{"gap":4,"grow":true}' data-settings-layout="column">
                                <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }} data-settings-style='{"font":14,"weight":500,"tone":"text"}' data-settings-layout="column">
                                    {copy('管理搜索音源开关与优先平台', 'Manage searchable providers & priority')}
                                </div>
                                <div className="text-xs opacity-60" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"font":12,"tone":"muted"}' data-settings-layout="column">
                                    {copy('单独启用或停用参与搜索的音乐平台，或清空本机搜索历史', 'Enable/disable individual search platforms or clear search history')}
                                </div>
                            </div>
                            <ChevronRight size={18} className="shrink-0 opacity-55" />
                        </div>
                    </button>
                </div>
            </div>

            {/* 12. 公告中心（关于与更新分类） */}
            <div data-settings-anchor="announcementsQuick" data-settings-layout="column">
                <button
                    type="button"
                    onClick={() => {
                        const plugin = (window as unknown as {
                            Capacitor?: { Plugins?: { FoliaNative?: { openAnnouncementCenter?: () => Promise<unknown> } } };
                        }).Capacitor?.Plugins?.FoliaNative;
                        if (plugin?.openAnnouncementCenter) {
                            void plugin.openAnnouncementCenter().catch(() => {
                                setStatusMessage({
                                    type: 'error',
                                    text: copy('公告中心暂不可用，请重试', 'Announcements are unavailable. Try again.'),
                                });
                            });
                        } else {
                            setStatusMessage({
                                type: 'error',
                                text: copy('公告中心暂不可用，请重试', 'Announcements are unavailable. Try again.'),
                            });
                        }
                    }}
                    className="flex w-full items-center gap-3 rounded-2xl p-4 text-left transition-colors"
                    style={{
                        color: 'var(--text-primary)',
                        background: 'color-mix(in srgb, currentColor 5%, transparent)',
                    }}
                    data-settings-style='{"align":"center","gap":12,"radius":16,"padding":[16,14,16,14],"tone":"text","fill":true}'
                    data-settings-layout="row"
                >
                    <Bell size={19} className="shrink-0 opacity-80" aria-hidden="true" />
                    <span className="min-w-0 flex-1" data-settings-style='{"grow":true}' data-settings-layout="column">
                        <span className="block text-sm font-semibold" data-settings-style='{"font":14,"weight":600}' data-settings-layout="column">
                            {copy('公告中心', 'Announcements')}
                        </span>
                        <span className="mt-0.5 block text-xs opacity-60" data-settings-style='{"font":12,"tone":"muted","margin":[0,2,0,0]}' data-settings-layout="column">
                            {unreadAnnouncements > 0
                                ? copy(`有 ${unreadAnnouncements} 条未读公告 · 点击查看历史官方公告与更新通知`, `${unreadAnnouncements} unread announcement(s)`)
                                : copy('查看历史官方公告、维护说明与服务状态通知', 'View official announcements and service status notices')}
                        </span>
                    </span>
                    <ChevronRight size={17} className="shrink-0 opacity-45" aria-hidden="true" />
                </button>
            </div>
        </div>
    );
};

export default AndroidCategoryQuickAnchors;
