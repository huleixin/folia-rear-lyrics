import { pinyin } from 'pinyin-pro';
import { normalizeSearchText } from '../../../command-palette/search/normalize';
import { searchSettingsNav } from './settingsNavSearch';
import type { SettingsNavGroup } from './settingsNavModel';
import type { SettingsSubviewId } from '../../../../stores/useSettingsModalStore';

type Copy = readonly [zh: string, en: string];
type Capability = 'rear' | 'rearAwake' | 'lyricsOutput' | 'colorOs' | 'localWatch' | 'suiteChoice' | 'bravais';
export type CatalogTarget =
    | { subview: SettingsSubviewId | 'help'; scopes?: string[]; visualizer?: 'visualizer'; standalone?: boolean }
    | { action: 'rear' | 'rear-awake' | 'desktop' | 'bluetooth' | 'effects' | 'quality' | 'sleep' | 'announcements' | 'usb-audio' | 'entitlements' };
export type CatalogEntry = {
    id: string;
    label: Copy | string;
    target: CatalogTarget;
    aliases?: string;
    capability?: Capability;
    search?: boolean;
    controls?: readonly CatalogEntry[];
};
export type CatalogCategoryId =
    | 'playback-queue'
    | 'audio'
    | 'lyrics-stage'
    | 'appearance-interaction'
    | 'sources-library'
    | 'storage-sync'
    | 'system-support'
    | 'about-updates';
export type Category = {
    id: CatalogCategoryId;
    title: Copy;
    description: Copy;
    icon: string;
    primarySubview: SettingsSubviewId;
    inlineScopes: readonly string[];
    entries: readonly CatalogEntry[];
};

const section = (subview: SettingsSubviewId | 'help', ...scopes: string[]): CatalogTarget => ({ subview, scopes });
const standalone = (subview: SettingsSubviewId | 'help', extra?: Partial<Extract<CatalogTarget, { subview: unknown }>>): CatalogTarget =>
    ({ subview, standalone: true, ...extra });
const action = (name: Extract<CatalogTarget, { action: unknown }>['action']): CatalogTarget => ({ action: name });
const entry = (id: string, label: CatalogEntry['label'], target: CatalogTarget, aliases?: string, extra?: Partial<CatalogEntry>): CatalogEntry =>
    ({ id, label, target, aliases, ...extra });

export const ANDROID_SETTINGS_CATALOG: readonly Category[] = [
    {
        id: 'playback-queue',
        title: ['播放与队列', 'Playback & queue'],
        description: ['启动、切歌、混音与睡眠定时', 'Startup, tracks, mixing and sleep timer'],
        icon: 'list-music',
        primarySubview: 'playback',
        inlineScopes: [
            'playbackStartup',
            'playbackFade',
            'queueSettings',
            'sourceRelayQuick',
            'transitionSettings',
            'sleepTimerQuick',
            'scrobbleSettings',
        ],
        entries: [
            entry('playback-basics', ['播放基础', 'Playback basics'], section('playback', 'playbackStartup', 'playbackFade'), '自动播放 恢复播放 fade autoplay 播放引擎 media3', {
                controls: [
                    entry('playback-startup', 'mobileSettings.playbackStartup', section('playback', 'playbackStartup'), '自动播放 启动播放 autoplay launch'),
                    entry('playback-fade', 'options.playbackFade', section('playback', 'playbackFade'), '淡入淡出 暂停淡出 fade'),
                ],
            }),
            entry('source-relay', ['智能音源接力', 'Smart source relay'], standalone('playback', {scopes:['sourceRelay']}), '官方平台 备用音源 自动换源'),
            entry('queue-behavior', ['队列与切歌', 'Queue & tracks'], section('playback', 'queueSettings'), 'queue next 队列切歌', {
                controls: [
                    entry('queue-add', 'options.queueDefaultBehavior', section('playback', 'queueAddition'), '加入队列 下一首 队尾 append next'),
                    entry('queue-auto-skip', 'options.autoSkipUnplayable', section('playback', 'autoSkipUnplayable'), '自动跳过 无法播放 灰色歌曲 skip'),
                    entry('simultaneous-playback', 'options.allowSimultaneousPlayback', section('playback', 'allowSimultaneousPlayback'), '音频焦点 共存 同时播放 audio focus simultaneous'),
                ],
            }),
            entry('mixing', ['过渡与混音', 'Transitions & mixing'], section('playback', 'transitionSettings'), 'automix crossfade 交叉淡化 混音时长 无缝切歌 过渡动画'),
            entry('sleep', 'mobileStage.sleepTimer', action('sleep'), '倒计时 定时关闭 播完当前歌曲 sleep timer'),
            entry('scrobble', ['播放记录回传', 'Playback reporting'], section('playback', 'scrobbleSettings'), '网易云 听歌排行 播放打卡 scrobble'),
        ],
    },
    {
        id: 'audio',
        title: ['音质与音效', 'Quality & effects'],
        description: ['音质、均衡器、响度与输出设备', 'Quality, equalizer, loudness and output'],
        icon: 'sliders-horizontal',
        primarySubview: 'playback',
        inlineScopes: [
            'audioQualityQuick',
            'audioEffectsQuick',
            'replayGainSettings',
        ],
        entries: [
            entry('quality', ['音质偏好与当前歌曲', 'Quality preference & current track'], action('quality'), '音质选择 无损 FLAC HiRes Dolby 标准 高品 解码规格 quality'),
            entry('effects', ['听屿音效', 'Tingyu Sound'], action('effects'), 'EQ 均衡器 预设 听屿音效 声境 声场 宽度 空间 混响 动态增强 高低通 低音 人声 equalizer sound effects'),
            entry('usb-audio', ['USB 音频输出', 'USB audio output'], action('usb-audio'), 'USB 独占 DAC Bit-Perfect Hi-Fi Pro UAC 直通 采样率 位深'),
            entry('entitlements', ['权益与兑换', 'Entitlements & redemption'], action('entitlements'), '卡密 激活 有效期 音效 Pro USB 独占 AI 调音师 灵感配色 通用次数 voucher activation benefits'),
            entry('loudness', ['音量与响度', 'Loudness'], section('playback', 'replayGainSettings'), 'ReplayGain 响度均衡 音量平衡 单曲响度 专辑响度'),
        ],
    },
    {
        id: 'lyrics-stage',
        title: ['歌词与舞台', 'Lyrics & stage'],
        description: ['歌词显示、舞台配色、画质与扩展输出', 'Lyrics, stage themes, quality and extended displays'],
        icon: 'captions',
        primarySubview: 'appearance',
        inlineScopes: [
            'lyricsStageQuick',
            'stageBehaviorQuick',
            'lyricsGroupBasics',
            'lyrics',
            'mobilePlayerDisplay',
            'lyricsRenderer',
            'videoLayerSettings',
            'themePresets',
            'themeEditorQuick',
            'mobileAiProvider',
            'graphicsPerformance',
            'importExportTitle',
            'lyricsGroupStageMinimal',
            'minimalLyricsKeepOnQuick',
            'lyricsGroupDisplay',
            'rearLyricsQuick',
            'externalLyricsQuick',
            'lyricsGroupSystem',
            'colorOsLyrics',
        ],
        entries: [
            entry('rear-entry', 'rearControl.title', action('rear'), '后屏 背屏 Shizuku LSP rear', { capability: 'rear' }),
            entry('rear-awake', 'rearControl.keepAwake', action('rear-awake'), '背屏常亮 背屏AOD AOD', { capability: 'rearAwake' }),
            entry('desktop-lyrics', 'lyricsOutput.desktop', action('desktop'), '桌面歌词 悬浮窗 状态栏 歌词颜色 描边 floating', { capability: 'lyricsOutput' }),
            entry('bluetooth-lyrics', 'lyricsOutput.bluetooth', action('bluetooth'), '车载 蓝牙 车机 仪表盘 歌词投送 bluetooth', { capability: 'lyricsOutput' }),
            entry('stage-renderer', 'options.lyricsRenderer', section('appearance', 'lyricsRenderer'), '歌词动画 透明背景 renderer', {
                controls: [
                    entry('transparent-stage-bg', 'options.transparentPlayerBackground', section('appearance', 'lyricsRenderer'), '透明播放器背景 transparent background'),
                ],
            }),
            entry('player-display', 'mobileSettings.playerDisplay', section('appearance', 'mobilePlayerDisplay'), '播放页显示 播放器风格 默认播放页 经典极简 沉浸画布 隐藏翻译字幕', {}),
            entry('lyric-match', ['歌词获取与匹配', 'Lyric sources & matching'], section('playback', 'autoUseBestLyric', 'lyricVariantSimplified', 'localLyricPriority', 'lyricFormatOrder', 'lyricMatchPriority'), '歌词来源 priority format matching', {
                controls: [
                    entry('best-lyric', 'options.autoUseBestLyric', section('playback', 'autoUseBestLyric'), '最佳歌词 自动匹配 best lyric'),
                    entry('simplified-lyric', 'options.lyricVariantSimplified', section('playback', 'lyricVariantSimplified'), '简体 繁体 简繁转换 t2s'),
                    entry('local-lyric-priority', 'options.localLyricsPriority', section('playback', 'localLyricPriority'), '本地歌词 在线歌词 优先级'),
                    entry('lyric-formats', ['歌词格式顺序', 'Lyric format order'], section('playback', 'lyricFormatOrder'), 'LRC ASS TTML YRC QRC KRC 逐字歌词 format'),
                    entry('lyric-source-priority', 'settings.lyricMatchPriority', section('playback', 'lyricMatchPriority'), '歌词来源 备选歌词源 网易云 QQ 酷狗 汽水 优先级'),
                ],
            }),
            entry('lyric-offset', ['歌词时间偏移', 'Lyric timing offset'], standalone('globalLyricOffset'), '歌词偏移 同步 时间轴 延迟 提前 校准 offset'),
            entry('lyric-filter', ['歌词过滤', 'Lyric filters'], standalone('lyricFilter'), '过滤 正则 演职员 作词 作曲 制作人 filter regex'),
            entry('stage-editor', ['歌词舞台', 'Lyric stage'], standalone('visualizer', { visualizer: 'visualizer' }), '舞台外观 动画背景 字体 翻译 音译 罗马音 字号 字重 舞台导演 舞台 Pro 智能舞台 频谱联动 节奏联动 高级调节 我的预设 stage pro visualizer stage', {
                controls: [
                    entry('random-stage-style', 'options.randomStyleRange', standalone('visualizer', { visualizer: 'visualizer' }), '每首歌随机切换风格 随机舞台 智能舞台 自定义舞台池 random style'),
                ],
            }),
            entry('stage-behavior', ['歌词舞台行为', 'Lyric stage behavior'], section('appearance', 'stageBehaviorQuick'), '歌词舞台屏幕常亮 歌词舞台自动隐藏 防息屏 沉浸 keep screen on immersive', {
                controls: [
                    entry('lyrics-auto-rotate', 'options.lyricsAutoRotate', section('appearance', 'stageLyricsAutoRotateQuick'), '歌词自动旋转 横屏 竖屏 跟随系统 auto rotate portrait landscape'),
                    entry('keep-screen-on', 'options.keepScreenOn', section('appearance', 'stageKeepScreenOnQuick'), '歌词舞台屏幕常亮 播放期间屏幕常亮 防息屏 keep screen on'),
                    entry('immersive', 'mobileSettings.immersiveTitle', section('appearance', 'stageImmersiveQuick'), '底部控制栏 智能显隐 5秒 始终显示 歌词舞台自动隐藏 系统栏 immersive controls smart always'),
                ],
            }),
            entry('stage-resources', ['舞台工坊', 'Stage Workshop'], section('appearance', 'stageResourcesQuick'),
                '舞台工坊 舞台商店 扩展舞台 舞台资源管理 舞台导演资源 下载 更新 删除 离线 资源包 stage workshop resource pack'),
            entry('minimal-lyrics', ['极简歌词', 'Minimal lyrics'], section('appearance', 'minimalLyricsKeepOnQuick'), '极简 极简歌词常亮 播放器样式 经典极简 沉浸画布 minimal keep awake', {
                controls: [
                    entry('minimal-lyrics-keep-on', 'options.minimalLyricsKeepOn', section('appearance', 'minimalLyricsKeepOnQuick'), '极简歌词常亮 歌词页常亮 minimal keep awake'),
                ],
            }),
            entry('stage-quality', 'options.labPerformanceSection', section('graphics', 'graphicsPerformance'), '舞台画质 渲染分辨率 抗锯齿 静态模式 帧率限制 FPS 性能检测'),
            entry('theme-management', ['舞台主题与备份', 'Stage themes & backup'], section('appearance', 'themePresets', 'mobileAiProvider', 'importExportTitle'), 'AI主题 自定义主题 导入导出 主题备份 封面取色 Gemini OpenAI DeepSeek theme', {
                controls: [
                    entry('stage-theme-presets', 'options.themePresets', section('appearance', 'themePresets'), '舞台配色预设 封面提取 自动切换主题'),
                    entry('ai-theme-provider', 'ui.aiTheme', section('appearance', 'mobileAiProvider'), 'AI主题 API密钥 Gemini OpenAI DeepSeek'),
                    entry('appearance-import-export', 'options.importExportTitle', section('appearance', 'importExportTitle'), '舞台配置 导入导出 短码 JSON 配置分享'),
                ],
            }),
            entry('theme-editor', ['舞台主题编辑器', 'Stage theme editor'], standalone('themePark'), '自定义色板 主题公园 双主题 调色盘 theme editor park'),
            entry('coloros', 'options.colorOsLyrics', section('integration', 'colorOsLyrics'), '系统歌词 灵动岛 流体云 锁屏歌词 ColorOS', { capability: 'colorOs' }),
            entry('video-layer', 'options.videoLayerSettings', section('appearance', 'videoLayerSettings'), '视频层 视频图层 视频背景 本地视频 MP4 video layer'),
        ],
    },
    {
        id: 'appearance-interaction',
        title: ['外观与交互', 'Appearance & interaction'],
        description: ['应用主题、底栏样式、点击去向与界面动效', 'App theme, dock style, tap behavior and motion'],
        icon: 'palette',
        primarySubview: 'appearance',
        inlineScopes: [
            'interfaceAppearance',
            'dockStyle',
            'playbackEntryView',
            'graphicsMotion',
        ],
        entries: [
            entry('interface-theme', ['主题与外观', 'Interface theme'], section('appearance', 'interfaceAppearance'), '冰川 经典 浅色 深色 跟随系统 明暗模式 自定义主题 配色 glacier theme custom palette'),
            entry('dock-style', ['导航与播放器样式', 'Navigation & player style'], section('appearance', 'dockStyle'), '浮岛 归屿 悬浮控件样式 液态玻璃 澎湃 鸿蒙 liquid glass hyperos harmonyos 导航与播放器样式 底栏样式 一体式 悬浮 迷你播放器 侧边导航 导航栏 dock style bottom bar island guiyu'),
            entry('interface-layout', 'mobileSettings.playbackDestination', section('general', 'playbackEntryView'), '点击歌曲后的去向 打开歌词 留在当前页面 播放后去哪 跳转 playback entry'),
            entry('motion', ['动画与交互', 'Motion & interaction'], section('graphics', 'graphicsMotion'), '降低动态效果 减少动画 界面动画 跟随系统 motion', {
                controls: [
                    entry('reduce-motion', 'options.reduceMotionSection', section('graphics', 'graphicsMotion'), '降低动态效果 减少动画 微动效 莫奈背景 motion'),
                ],
            }),
        ],
    },
    {
        id: 'sources-library',
        title: ['音乐来源与资料库', 'Music sources & library'],
        description: ['平台账号、本地音乐与发现偏好', 'Accounts, local music and discovery'],
        icon: 'library',
        primarySubview: 'general',
        inlineScopes: [
            'accountsQuick',
            'musicSourceOrderQuick',
            'navidrome',
            'localMusicQuick',
            'localLibraryWatch',
            'homeTabsVisibility',
            'ownedPlaylists',
            'librarySuite',
            'bravaisSettings',
            'discoveryQuick',
            'searchQuick',
            'sourceExtensions',
        ],
        entries: [
            entry('accounts', ['音乐平台账号', 'Music platform accounts'], standalone('accounts'), 'QQ 网易云 汽水 酷狗 波点 扫码登录 账号同步 account'),
            entry('music-source-order', ['音乐来源排序', 'Music source order'], standalone('discovery', {scopes:['sourceOrder']}), '来源排序 推荐来源 显示 顺序'),
            entry('navidrome', 'navidrome.settings', section('integration', 'navidrome'), '服务器 Subsonic 自建 NAS 私有云音乐'),
            entry('local-scan', 'localMusicScanSettings.title', standalone('localMusicScan'), '本地音乐 导入 文件夹 扫描 过滤 忽略系统音 最短时长 文件大小 local scan'),
            entry('local-watch', 'options.localLibraryWatch', section('storage', 'localLibraryWatch'), '自动监控 文件夹 自动重扫 watch', { capability: 'localWatch' }),
            entry('owned-playlists', ['听屿自建歌单', 'My playlists'], section('general', 'ownedPlaylists'), '歌单 创建 导入'),
            entry('library-display', ['资料库显示设置', 'Library display settings'], section('general', 'homeTabsVisibility'), '歌单 分组 我的歌单 智能歌单 专辑 电台 本地分类 显示 隐藏 library'),
            entry('library-suite', 'options.librarySuite', section('general', 'librarySuite'), '资料库界面套件 suite', { capability: 'suiteChoice' }),
            entry('bravais', 'options.bravaisSettings', section('general', 'bravaisSettings'), 'Bravais 墙面 叠页边 透光', { capability: 'bravais' }),
            entry('discovery', ['推荐设置', 'Discovery preferences'], standalone('discovery'), '推荐来源 推荐封面 个性化记录 漫游 雷达 首页模块 探索比例 discovery'),
            entry('search-preferences', 'searchSettings.title', standalone('search'), '音乐搜索来源 搜索结果偏好 搜索历史 搜索排序 优先音源'),
            entry('advanced-source', ['高级来源管理', 'Advanced source management'], section('integration', 'sourceExtensions'), '', { search: false }),
        ],
    },
    {
        id: 'storage-sync',
        title: ['存储与同步', 'Storage & sync'],
        description: ['缓存、备份与跨设备同步', 'Cache, backups and device sync'],
        icon: 'database',
        primarySubview: 'storage',
        inlineScopes: [
            'androidOffline',
            'cacheDetails',
            'syncEnable',
            'syncConfiguration',
            'syncActions',
            'libraryBackup',
            'syncStatus',
        ],
        entries: [
            entry('cache', ['缓存与离线数据', 'Cache & offline data'], section('storage', 'androidOffline', 'cacheDetails'), '缓存管理 离线下载 仅WiFi 歌词缓存 封面缓存 音频缓存 分析数据 清理缓存 cache offline'),
            entry('sync', ['数据同步', 'Data sync'], section('storage', 'syncEnable', 'syncConfiguration', 'syncActions', 'syncStatus'), 'R2 同步服务器 跨设备同步 立即同步 Worker Token sync'),
            entry('data-backup', ['导入导出', 'Import & export'], section('storage', 'libraryBackup'), '数据备份 恢复 本地备份 同步库 ZIP backup'),
        ],
    },
    {
        id: 'system-support',
        title: ['系统与支持', 'System & support'],
        description: ['语言、屏幕适配与操作指南', 'Language, display fit and playback guide'],
        icon: 'settings2',
        primarySubview: 'general',
        inlineScopes: [
            'languageSettings',
            'androidPhoneFit',
            'mobilePlaybackHelp',
        ],
        entries: [
            entry('language', 'options.languageSettings', section('general', 'languageSettings'), '应用语言 中文 English 印尼语 language'),
            entry('compatibility', ['显示与兼容', 'Display & compatibility'], section('general', 'androidPhoneFit'), '手机适配 紧凑布局 屏幕方向 横屏 竖屏 orientation', {
                controls: [
                    entry('phone-fit', 'options.phoneFit', section('general', 'androidPhoneFit'), '手机适配 紧凑布局 屏幕方向 横屏 竖屏'),
                ],
            }),
        ],
    },
    {
        id: 'about-updates',
        title: ['关于与更新', 'About & updates'],
        description: ['版本、更新、反馈与开源许可', 'Version, updates, feedback and licenses'],
        icon: 'info',
        primarySubview: 'general',
        inlineScopes: [
            'helpCurrentVersion',
            'helpUpdates',
            'helpReleaseNotes',
            'announcementsQuick',
            'helpAttribution',
            'helpDiagnostics',
            'performanceEntry',
            'helpAnonymousTelemetry',
            'helpVersion',
        ],
        entries: [
            entry('version', ['版本与更新', 'Version & updates'], section('help', 'helpUpdates', 'helpCurrentVersion', 'helpReleaseNotes', 'helpVersion'), '升级 检查更新 更新日志 内测通道 版本号 update beta'),
            entry('announcements', ['公告中心', 'Announcements'], action('announcements'), '系统公告 通知 维护说明 历史公告 announcement'),
            entry('about', ['开源许可与源码', 'Licenses & source'], section('help', 'helpAttribution'), 'Folia 开源许可与源码 开源声明 对应源码 内测源码 许可证 第三方许可 署名 AGPL license source'),
            entry('diagnostics', ['问题反馈与诊断', 'Diagnostics & feedback'], section('help', 'helpDiagnostics'), '诊断与反馈 问题反馈 故障上报 日志 导出 feedback diagnostics'),
            entry('performance-diagnostics',['性能诊断','Performance diagnostics'],
                {subview:'general',scopes:['performanceDiagnostics'],standalone:true},'卡顿 掉帧 性能 页面响应 performance jank'),
            entry('privacy', ['匿名使用统计', 'Anonymous usage statistics'], section('help', 'helpAnonymousTelemetry'), 'telemetry 运营统计 匿名统计 隐私'),
        ],
    },
];

export const LEGACY_CATEGORY_ALIASES: Record<string, CatalogCategoryId> = {
    'system-about': 'system-support',
};

export function resolveCatalogCategory(id?: string | null): Category | undefined {
    if (!id) return undefined;
    const resolved = LEGACY_CATEGORY_ALIASES[id] ?? id;
    return ANDROID_SETTINGS_CATALOG.find(item => item.id === resolved);
}

export const SETTINGS_CATALOG_EDITOR_ONLY = 'advanced-audio-entitlements';
export type SettingsCatalogPage = string;
export type CatalogCapabilities = Partial<Record<Capability, boolean>>;
export const catalogCopy = (copy: Copy, locale: string) => copy[locale.startsWith('zh') ? 0 : 1];
export const availableCatalogEntries = (category: Category, capabilities: CatalogCapabilities) =>
    category.entries.filter(item => !item.capability || capabilities[item.capability]);
export const catalogLabel = (entry: CatalogEntry, t: (key: string) => string, locale: string) =>
    typeof entry.label === 'string' ? t(entry.label) : catalogCopy(entry.label, locale);

export function getCategoryInlineScopes(category: Category, capabilities: CatalogCapabilities): string[] {
    return category.inlineScopes.filter(scope => {
        if (scope === 'rearLyricsQuick') return Boolean(capabilities.rear);
        if (scope === 'externalLyricsQuick') return Boolean(capabilities.lyricsOutput);
        if (scope === 'colorOsLyrics' || scope === 'lyricsGroupSystem') return Boolean(capabilities.colorOs);
        if (scope === 'localLibraryWatch') return Boolean(capabilities.localWatch);
        if (scope === 'librarySuite') return Boolean(capabilities.suiteChoice);
        if (scope === 'bravaisSettings') return Boolean(capabilities.bravais);
        return true;
    });
}

export function searchAndroidSettings(
    query: string,
    locale: string,
    t: (key: string) => string,
    capabilities: CatalogCapabilities,
    legacy: SettingsNavGroup[],
) {
    const normalized = normalizeSearchText(query);
    if (!normalized) return [];
    const matchedLegacy = searchSettingsNav(legacy, query, locale).groups.flatMap(group => group.items);
    const matchedAnchors = new Set(matchedLegacy.flatMap(section => section.anchors.map(anchor => anchor.id as string)));
    function matches(text: string) {
        if (normalizeSearchText(text).includes(normalized)) return true;
        return /[\u3400-\u9fff]/.test(text) && /^[a-z ]+$/.test(normalized)
            && [pinyin(text, { toneType: 'none' }), pinyin(text, { pattern: 'first', toneType: 'none' })]
                .some(value => normalizeSearchText(value).replace(/\s/g, '').includes(normalized.replace(/\s/g, '')));
    }
    return ANDROID_SETTINGS_CATALOG.flatMap(category => {
        const title = catalogCopy(category.title, locale);
        const entries = availableCatalogEntries(category, capabilities).filter(item => item.search !== false);
        return [
            ...(matches(title) ? [{ category, item: null, title, breadcrumb: '' }] : []),
            ...entries.flatMap(item => {
                const label = catalogLabel(item, t, locale);
                return [item, ...(item.controls ?? [])].flatMap(candidate => {
                    const candidateTitle = catalogLabel(candidate, t, locale);
                    const scopes = 'scopes' in candidate.target ? candidate.target.scopes : undefined;
                    return matches(`${candidateTitle} ${candidate.aliases ?? ''}`) || scopes?.some(scope => matchedAnchors.has(scope))
                        ? [{ category, item: candidate, title: candidateTitle, breadcrumb: candidate === item ? title : `${title} / ${label}` }]
                        : [];
                });
            }),
        ];
    });
}
