import { isAndroidNativeRuntime } from '../../../../utils/platform';
import type { SettingsSubviewId } from '../../../../stores/useSettingsModalStore';

// src/components/modal/settings/navigation/settingsAnchorModel.ts
// Which options-tab section each <SettingsAnchor> lives in and which translated label its expanded
// sidebar entry uses. Commands and inactive sidebar sections both need this information before the
// destination panel exists, so it is declared once here. settingsAnchorCoverage.test.ts holds the
// table against the anchors actually rendered, so a section cannot silently drift away from its
// navigation destination.

export const SETTINGS_ANCHOR_DEFINITIONS = {
    randomStyleRange: { section: 'appearance', labelKey: 'options.randomStyleRange' },
    // AppearanceSettingsSubview
    mobilePlayerDisplay: { section: 'appearance', labelKey: 'mobileSettings.playerDisplay', androidOnly: true },
    lyricsRenderer: { section: 'appearance', labelKey: 'options.lyricsRenderer' },
    themePresets: { section: 'appearance', labelKey: 'options.themePresets' },
    mobileAiProvider: { section: 'appearance', labelKey: 'ui.aiTheme', androidOnly: true },
    stageTrackPill: { section: 'appearance', labelKey: 'options.stageTrackPill', androidHidden: true },
    grid3dCardStyle: { section: 'appearance', labelKey: 'options.grid3dCardStyle', androidHidden: true },
    latticeSettings: { section: 'appearance', labelKey: 'options.latticeSettings', androidHidden: true },
    gridViewCardSettings: { section: 'appearance', labelKey: 'options.gridViewCardSettings', androidHidden: true },
    videoLayerSettings: { section: 'appearance', labelKey: 'options.videoLayerSettings' },
    importExportTitle: { section: 'appearance', labelKey: 'options.importExportTitle' },

    // GeneralSettingsSubview (PinnedCommandSettings and PonderHintSettingsSection render inside it)
    languageSettings: { section: 'general', labelKey: 'options.languageSettings' },
    ownedPlaylists: { section: 'general', labelKey: 'libraryV2.ownedPlaylistSetting' },
    homeTabsVisibility: { section: 'general', labelKey: 'options.homeTabsVisibility' },
    rememberHomeCardPosition: { section: 'general', labelKey: 'options.rememberHomeCardPosition', androidHidden: true },
    playbackEntryView: { section: 'general', labelKey: 'options.playbackEntryView' },
    // Rendered only when more than one library suite is available (hasLibrarySuiteChoice).
    librarySuite: { section: 'general', labelKey: 'options.librarySuite', requiresLibrarySuiteChoice: true },
    // bravais 独有的设置（透光、每块窗数、集合叠页边）：只在生效 suite 是 bravais 时渲染（isBravaisLibraryActive）。
    bravaisSettings: { section: 'general', labelKey: 'options.bravaisSettings', requiresBravaisSuite: true },
    bottomUiSettings: { section: 'general', labelKey: 'options.bottomUiSettings', androidHidden: true },
    pinnedCommands: { section: 'general', labelKey: 'options.pinnedCommands', androidHidden: true },

    // PlaybackSettingsSubview (TransitionSettingsSection renders inside it)
    playbackStartup: { section: 'playback', labelKey: 'mobileSettings.playbackStartup', androidOnly: true },
    queueSettings: { section: 'playback', labelKey: 'options.queueSettings' },
    sourceRelay: { section: 'playback', labelKey: '智能音源接力', androidOnly: true },
    scrobbleSettings: { section: 'playback', labelKey: 'options.scrobbleSettings' },
    transitionSettings: { section: 'playback', labelKey: 'options.transitionSettings' },
    replayGainSettings: { section: 'playback', labelKey: 'options.replayGainSettings' },
    lyrics: { section: 'playback', labelKey: 'options.lyrics' },
    audioOutputSettings: { section: 'playback', labelKey: 'options.audioOutputSettings' },

    // InteractionSettingsSubview
    gridActionButton: { section: 'interaction', labelKey: 'options.gridActionButton', androidHidden: true },
    gridPaletteHotkey: { section: 'interaction', labelKey: 'options.gridPaletteHotkey', androidHidden: true },
    customShortcut: { section: 'interaction', labelKey: 'options.customShortcut', androidHidden: true },

    // 听屿 Android 只保留 Navidrome 与系统歌词；Discord / OBS / Stage / 歌词 API 面板已随桌面功能移除。
    colorOsLyrics: { section: 'integration', labelKey: 'options.colorOsLyrics' },
    navidrome: { section: 'integration', labelKey: 'navidrome.settings' },

    // StorageSettingsSection (LocalLibraryWatchSection renders inside it)
    cacheDetails: { section: 'storage', labelKey: 'options.cacheDetails' },
    androidOffline: { section: 'storage', labelKey: 'audioCache.title', androidOnly: true },
    r2Sync: { section: 'storage', labelKey: 'options.r2Sync' },
    localLibraryWatch: { section: 'storage', labelKey: 'options.localLibraryWatch' },
    localMusicScan: { section: 'storage', labelKey: 'localMusicScanSettings.title' },
    mediaCache: { section: 'storage', labelKey: 'options.mediaCache' },

    // DesktopSettingsSubview
    desktopTrayBehavior: { section: 'desktop', labelKey: 'options.desktopTrayBehavior', electronOnly: true },
    wallpaperMode: { section: 'desktop', labelKey: 'options.wallpaperMode', electronOnly: true },
    updateCheck: { section: 'desktop', labelKey: 'options.updateCheck', electronOnly: true },
    electronSettings: { section: 'desktop', labelKey: 'options.electronSettings', electronOnly: true },

    // GraphicsSettingsSubview
    graphicsPerformance: { section: 'graphics', labelKey: 'options.labPerformanceSection' },
    graphicsMotion: { section: 'graphics', labelKey: 'options.reduceMotionSection' },

    // ModsSettingsSubview
    modSystem: { section: 'mods', labelKey: 'options.enableModSystem', electronOnly: true },
    modList: { section: 'mods', labelKey: 'mods.title', electronOnly: true },

    // LabSettingsModal
    labPlayerUi: { section: 'lab', labelKey: 'options.labPlayerUiSection', androidHidden: true },
    labWindowAndTools: { section: 'lab', labelKey: 'options.labWindowAndToolsSection', androidHidden: true },
} as const satisfies Record<string, { section: SettingsSubviewId; labelKey: string; electronOnly?: boolean; requiresLibrarySuiteChoice?: boolean; requiresBravaisSuite?: boolean; androidHidden?: boolean; androidOnly?: boolean }>;

export type SettingsAnchorId = keyof typeof SETTINGS_ANCHOR_DEFINITIONS;

export const SETTINGS_ANCHOR_SECTION = Object.fromEntries(
    Object.entries(SETTINGS_ANCHOR_DEFINITIONS).map(([id, definition]) => [id, definition.section]),
) as Record<SettingsAnchorId, SettingsSubviewId>;

export const settingsAnchorSubview = (anchorId: SettingsAnchorId): SettingsSubviewId => (
    SETTINGS_ANCHOR_SECTION[anchorId]
);

/** One platform policy for navigation, remembered routes and settings commands. */
export const isSettingsSubviewAvailable = (subview: string | null | undefined, android = isAndroidNativeRuntime()): boolean => (
    !android || (subview !== 'interaction' && subview !== 'lab' && subview !== 'developer')
);

export const isSettingsAnchorAvailable = (anchorId: SettingsAnchorId, android = isAndroidNativeRuntime()): boolean => {
    const definition = SETTINGS_ANCHOR_DEFINITIONS[anchorId];
    return !(android && 'androidHidden' in definition && definition.androidHidden)
        && !(!android && 'androidOnly' in definition && definition.androidOnly);
};
