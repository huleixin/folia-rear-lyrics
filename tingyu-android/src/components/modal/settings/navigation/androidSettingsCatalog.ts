import { pinyin } from 'pinyin-pro';
import { normalizeSearchText } from '../../../command-palette/search/normalize';
import { searchSettingsNav } from './settingsNavSearch';
import type { SettingsNavGroup } from './settingsNavModel';
import type { SettingsSubviewId } from '../../../../stores/useSettingsModalStore';

type Copy = readonly [zh: string, en: string];
type Capability = 'rear' | 'rearAwake' | 'lyricsOutput' | 'colorOs' | 'localWatch' | 'suiteChoice' | 'bravais';
export type CatalogTarget =
    | { subview: SettingsSubviewId | 'help'; scopes?: string[]; visualizer?: 'visualizer' }
    | { action: 'rear' | 'rear-awake' | 'desktop' | 'bluetooth' | 'effects' | 'quality' | 'sleep' | 'announcements' };
export type CatalogEntry = {
    id: string;
    label: Copy | string;
    target: CatalogTarget;
    aliases?: string;
    capability?: Capability;
    search?: boolean;
    controls?: readonly CatalogEntry[];
};
type Category = { id: string; title: Copy; description: Copy; icon: string; entries: readonly CatalogEntry[] };
const section = (subview: SettingsSubviewId | 'help', ...scopes: string[]): CatalogTarget => ({ subview, scopes });
const action = (name: Extract<CatalogTarget, { action: unknown }>['action']): CatalogTarget => ({ action: name });
const entry = (id: string, label: CatalogEntry['label'], target: CatalogTarget, aliases?: string, extra?: Partial<CatalogEntry>): CatalogEntry =>
    ({ id, label, target, aliases, ...extra });

export const ANDROID_SETTINGS_CATALOG: readonly Category[] = [
    { id: 'playback-queue', title: ['播放与队列', 'Playback & queue'], description: ['启动、切歌、混音与睡眠定时', 'Startup, tracks, mixing and sleep timer'], icon: 'list-music', entries: [
        entry('playback-basics', ['播放基础', 'Playback basics'], section('playback', 'playbackStartup', 'playbackFade'), '自动播放 恢复播放 fade autoplay', { controls: [
            entry('playback-startup', 'mobileSettings.playbackStartup', section('playback', 'playbackStartup'), '自动播放 autoplay'),
            entry('playback-fade', 'options.playbackFade', section('playback', 'playbackFade'), '淡入淡出 fade'),
        ] }),
        entry('queue-behavior', ['队列与切歌', 'Queue & tracks'], section('playback', 'queueSettings'), 'queue next', { controls: [
            entry('queue-add', 'options.queueDefaultBehavior', section('playback', 'queueAddition'), '加入队列 append next'),
            entry('queue-auto-skip', 'options.autoSkipUnplayable', section('playback', 'autoSkipUnplayable'), '自动跳过 无法播放 skip'),
            entry('simultaneous-playback', 'options.allowSimultaneousPlayback', section('playback', 'allowSimultaneousPlayback'), '音频焦点 共存 audio focus simultaneous'),
        ] }),
        entry('mixing', ['过渡与混音', 'Transitions & mixing'], section('playback', 'transitionSettings'), 'automix crossfade 交叉淡化 混音时长'),
        entry('sleep', 'mobileStage.sleepTimer', action('sleep'), '倒计时 定时关闭 sleep timer'),
        entry('scrobble', ['播放记录回传', 'Playback reporting'], section('playback', 'scrobbleSettings'), '网易云 scrobble'),
    ] },
    { id: 'audio', title: ['音质与音效', 'Quality & effects'], description: ['音质、均衡器、响度与输出设备', 'Quality, equalizer, loudness and output'], icon: 'sliders-horizontal', entries: [
        entry('quality', ['音质偏好与当前歌曲', 'Quality preference & current track'], action('quality'), '音质选择 无损 FLAC HiRes Dolby quality'),
        entry('effects', ['均衡器与听屿音效', 'Equalizer & effects'], action('effects'), 'EQ 均衡器 预设 听屿音效 声场 宽度 动态增强 高低通 equalizer sound effects'),
        entry('loudness', ['音量与响度', 'Loudness'], section('playback', 'replayGainSettings'), 'ReplayGain 响度均衡'),
        entry('output', 'options.audioOutputSettings', section('playback', 'audioOutputDevice', 'audioOutputSelection'), 'USB DAC 耳机 输出设备 刷新'),
    ] },
    { id: 'lyrics-stage', title: ['歌词与舞台', 'Lyrics & stage'], description: ['歌词来源、同步与各类歌词界面', 'Sources, timing and lyric displays'], icon: 'captions', entries: [
        entry('lyric-match', ['歌词获取与匹配', 'Lyric sources & matching'], section('playback', 'autoUseBestLyric', 'lyricVariantSimplified', 'localLyricPriority', 'lyricFormatOrder', 'lyricMatchPriority'), '歌词来源 priority format matching', { controls: [
            entry('best-lyric', 'options.autoUseBestLyric', section('playback', 'autoUseBestLyric'), '最佳歌词'),
            entry('simplified-lyric', 'options.lyricVariantSimplified', section('playback', 'lyricVariantSimplified'), '简体 繁体'),
            entry('local-lyric-priority', 'options.localLyricsPriority', section('playback', 'localLyricPriority'), '本地歌词 在线歌词'),
            entry('lyric-formats', ['歌词格式顺序', 'Lyric format order'], section('playback', 'lyricFormatOrder'), 'LRC ASS TTML YRC format'),
            entry('lyric-source-priority', 'settings.lyricMatchPriority', section('playback', 'lyricMatchPriority'), '歌词来源 优先级'),
        ] }),
        entry('lyric-offset', ['歌词时间偏移', 'Lyric timing offset'], section('globalLyricOffset'), '歌词偏移 同步 offset'),
        entry('lyric-filter', ['歌词过滤', 'Lyric filters'], section('lyricFilter'), '过滤 filter'),
        entry('stage-editor', ['歌词舞台', 'Lyric stage'], {subview:'visualizer',visualizer:'visualizer'}, '舞台外观 动画背景 visualizer stage'),
        entry('stage-renderer', 'options.lyricsRenderer', section('appearance', 'lyricsRenderer', 'randomStyleRange', 'videoLayerSettings'), '随机风格 视频图层 renderer'),
        entry('minimal-lyrics', ['极简歌词', 'Minimal lyrics'], section('appearance', 'mobilePlayerDisplay'), '极简 播放器样式 minimal'),
        entry('rear-entry', 'rearControl.title', action('rear'), '后屏 Shizuku LSP rear', {capability:'rear'}),
        entry('rear-awake', 'rearControl.keepAwake', action('rear-awake'), '背屏常亮 背屏AOD AOD', {capability:'rearAwake'}),
        entry('desktop-lyrics', 'lyricsOutput.desktop', action('desktop'), '桌面歌词 悬浮 floating', {capability:'lyricsOutput'}),
        entry('bluetooth-lyrics', 'lyricsOutput.bluetooth', action('bluetooth'), '车载 蓝牙 bluetooth', {capability:'lyricsOutput'}),
        entry('coloros', 'options.colorOsLyrics', section('integration', 'colorOsLyrics'), '系统歌词 灵动岛 ColorOS', {capability:'colorOs'}),
    ] },
    { id: 'appearance-interaction', title: ['外观与交互', 'Appearance & interaction'], description: ['界面主题、布局与动效', 'Themes, layout and motion'], icon: 'palette', entries: [
        entry('interface-theme', ['主题与外观', 'Interface theme'], section('appearance', 'interfaceAppearance'), '冰川 经典 浅色 深色 跟随系统 glacier theme'),
        entry('theme-management', ['主题管理', 'Theme management'], section('appearance', 'themePresets', 'mobileAiProvider', 'importExportTitle'), 'AI主题 自定义主题 导入导出 主题备份 theme'),
        entry('theme-editor', ['主题编辑器', 'Theme editor'], section('themePark'), '自定义 theme editor'),
        entry('interface-layout', ['界面布局', 'Interface layout'], section('general', 'playbackEntryView'), '播放后去哪 点击歌曲 播放器显示 layout'),
        entry('motion', ['动画与性能', 'Motion & performance'], section('graphics', 'graphicsPerformance', 'graphicsMotion'), '帧率 FPS 静态模式 减少动态效果 原生模糊 性能'),
    ] },
    { id: 'sources-library', title: ['音乐来源与资料库', 'Music sources & library'], description: ['平台账号、本地音乐与发现偏好', 'Accounts, local music and discovery'], icon: 'library', entries: [
        entry('accounts', ['音乐平台账号', 'Music platform accounts'], section('accounts'), 'QQ 网易云 汽水 酷狗 登录 account'),
        entry('navidrome', 'navidrome.settings', section('integration', 'navidrome'), '服务器 Subsonic 自建'),
        entry('local-scan', 'localMusicScanSettings.title', section('localMusicScan'), '本地音乐 导入 文件夹 扫描 过滤 local scan'),
        entry('local-watch', 'options.localLibraryWatch', section('storage', 'localLibraryWatch'), '自动监控 文件夹 watch', {capability:'localWatch'}),
        entry('library-display', ['资料库显示', 'Library display'], section('general', 'homeTabsVisibility'), '歌单 专辑 电台 本地分类 library'),
        entry('library-suite', 'options.librarySuite', section('general', 'librarySuite'), '', {capability:'suiteChoice'}),
        entry('bravais', 'options.bravaisSettings', section('general', 'bravaisSettings'), '', {capability:'bravais'}),
        entry('discovery', ['推荐设置', 'Discovery preferences'], section('discovery'), '推荐来源 推荐封面 discovery'),
        entry('search-preferences', 'searchSettings.title', section('search'), '音乐搜索来源 搜索结果偏好'),
        entry('advanced-source', ['高级来源管理', 'Advanced source management'], section('integration', 'sourceExtensions'), '', {search:false}),
    ] },
    { id: 'storage-sync', title: ['存储与同步', 'Storage & sync'], description: ['缓存、备份与跨设备同步', 'Cache, backups and device sync'], icon: 'database', entries: [
        entry('cache', ['缓存与离线数据', 'Cache & offline data'], section('storage', 'cacheDetails', 'androidOffline'), '缓存管理 离线 歌词 封面 音乐 分析 cache offline'),
        entry('sync', ['数据同步', 'Data sync'], section('storage', 'syncEnable', 'syncConfiguration', 'syncActions', 'syncStatus'), 'R2 同步服务器 立即同步 sync'),
        entry('data-backup', ['导入导出', 'Import & export'], section('storage', 'libraryBackup'), '数据备份 恢复 ZIP backup'),
    ] },
    { id: 'system-about', title: ['系统与关于', 'System & about'], description: ['语言、设备适配、反馈与更新', 'Language, compatibility, feedback and updates'], icon: 'settings2', entries: [
        entry('language', 'options.languageSettings', section('general', 'languageSettings'), '应用语言 language'),
        entry('compatibility', ['显示与兼容', 'Display & compatibility'], section('general', 'androidPhoneFit', 'androidKeepScreenOn'), '手机适配 屏幕方向 屏幕常亮 orientation'),
        entry('immersive', ['系统栏与沉浸显示', 'System bars & immersive display'], section('appearance', 'androidImmersive'), '全屏 状态栏 沉浸 immersive'),
        entry('diagnostics', ['诊断与反馈', 'Diagnostics & feedback'], section('help', 'helpDiagnostics'), '问题反馈 日志 导出 feedback diagnostics'),
        entry('version', ['版本与更新', 'Version & updates'], section('help', 'helpCurrentVersion', 'helpUpdates', 'helpReleaseNotes', 'helpVersion'), '升级 更新日志 内测 update beta'),
        entry('about', ['关于与开源', 'About & open source'], section('help', 'helpAttribution'), 'Folia 许可证 署名 license'),
        entry('privacy', ['匿名使用统计', 'Anonymous usage statistics'], section('help', 'helpAnonymousTelemetry'), 'telemetry 运营统计 隐私'),
        entry('announcements', ['公告中心', 'Announcements'], action('announcements')),
    ] },
];

export const SETTINGS_CATALOG_EDITOR_ONLY = 'advanced-audio-entitlements';
export type SettingsCatalogPage = string;
export type CatalogCapabilities = Partial<Record<Capability, boolean>>;
export const catalogCopy = (copy: Copy, locale: string) => copy[locale.startsWith('zh') ? 0 : 1];
export const availableCatalogEntries = (category: Category, capabilities: CatalogCapabilities) =>
    category.entries.filter(item => !item.capability || capabilities[item.capability]);
export const catalogLabel = (entry: CatalogEntry, t: (key: string) => string, locale: string) =>
    typeof entry.label === 'string' ? t(entry.label) : catalogCopy(entry.label, locale);

export function searchAndroidSettings(query: string, locale: string, t: (key: string) => string,
    capabilities: CatalogCapabilities, legacy: SettingsNavGroup[]) {
    const normalized = normalizeSearchText(query);
    if (!normalized) return [];
    const matchedLegacy = searchSettingsNav(legacy, query, locale).groups.flatMap(group => group.items);
    const matchedAnchors = new Set(matchedLegacy.flatMap(section => section.anchors.map(anchor => anchor.id as string)));
    function matches(text: string) {
        if (normalizeSearchText(text).includes(normalized)) return true;
        return /[\u3400-\u9fff]/.test(text) && /^[a-z ]+$/.test(normalized)
            && [pinyin(text, {toneType:'none'}), pinyin(text, {pattern:'first',toneType:'none'})]
                .some(value => normalizeSearchText(value).replace(/\s/g,'').includes(normalized.replace(/\s/g,'')));
    }
    return ANDROID_SETTINGS_CATALOG.flatMap(category => {
        const title = catalogCopy(category.title, locale);
        const entries = availableCatalogEntries(category, capabilities).filter(item => item.search !== false);
        return [
            ...(matches(title) ? [{category, item: null, title, breadcrumb: ''}] : []),
            ...entries.flatMap(item => {
                const label = catalogLabel(item, t, locale);
                return [item, ...(item.controls ?? [])].flatMap(candidate => {
                    const candidateTitle = catalogLabel(candidate, t, locale);
                    const scopes = 'scopes' in candidate.target ? candidate.target.scopes : undefined;
                    return matches(`${candidateTitle} ${candidate.aliases ?? ''}`) || scopes?.some(scope => matchedAnchors.has(scope))
                        ? [{category, item: candidate, title: candidateTitle, breadcrumb: candidate === item ? title : `${title} / ${label}`}]
                        : [];
                });
            }),
        ];
    });
}
