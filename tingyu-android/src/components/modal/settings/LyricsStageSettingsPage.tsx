import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import { useNativeSettingsDocument } from '../../../hooks/useNativeSettingsDocument';
import { nativeLyricsAvailable, openNativeLyricsSettings } from '../../../services/nativeLyrics';
import { useAndroidLayoutSettingsStore } from '../../../stores/useAndroidLayoutSettingsStore';
import { useLyricSettingsStore } from '../../../stores/useLyricSettingsStore';
import { usePlayerChromeSettingsStore } from '../../../stores/usePlayerChromeSettingsStore';
import { openPlayerStyles, snapshotPlayerStyle, usePlayerStyleStore } from '../../../stores/usePlayerStyleStore';
import { usePlayerViewModeStore } from '../../../stores/usePlayerViewModeStore';
import { useSettingsModalStore, type SettingsSubviewHistoryEntry } from '../../../stores/useSettingsModalStore';
import { useTypographySettingsStore } from '../../../stores/useTypographySettingsStore';
import { useVisualizerSettingsStore } from '../../../stores/useVisualizerSettingsStore';
import type { NativeSettingsFlowNode } from '../../../types/nativeSettingsDocument';
import {
    scopedSettingsPageStyle, settingsRowContentStyle, settingsRowCopyStyle, settingsRowStyle, settingsSectionHeadingStyle,
    type SettingsLayoutNode,
} from '../../../types/settingsLayout';
import { LYRIC_MATCH_SOURCES } from '../../../utils/lyrics/lyricMatchSources';
import { getLyricProviderPreferenceLabel } from '../../../utils/lyrics/lyricSourceLabels';
import { VISUALIZER_REGISTRY, getVisualizerModeLabel } from '../../visualizer/registry';
import { lyricAnimationEditorDestination, lyricsStageSettingsKey } from './navigation/settingsCatalogRoute';
import { handleSettingsPaneBack } from './settingsSplitNavigation';
import { useRearSettingsController } from './useRearSettingsController';
import { rearEntrySubtitle } from './rearControlModel';
import { rearCardKeepAwakeCanToggle } from '../../../services/rearLyricsControl';

type ToggleAction = (enabled: boolean) => unknown;

export default function LyricsStageSettingsPage({ onClose, onToggleTransparent }: {
    onClose: () => void;
    onToggleTransparent?: ToggleAction;
}) {
    const { t, i18n } = useTranslation();
    const copy = (zh: string, en: string) => i18n.language.startsWith('zh') ? zh : en;
    const root = useRef<HTMLDivElement>(null);
    const destination = useSettingsModalStore(state => state.settingsModalState);
    const rear = useRearSettingsController(destination.catalogScopes?.includes('rearLyricsQuick') === true);
    const stageBehavior = useAndroidLayoutSettingsStore(useShallow(s => ({
        rotate: s.lyricsAutoRotate, awake: s.keepScreenOnEnabled, immersive: s.immersiveModeEnabled,
        minimalAwake: s.minimalLyricsKeepOnEnabled,
    })));
    const randomStyle = useVisualizerSettingsStore(useShallow(s => ({
        enabled: s.randomVisualizerModePerSong, modes: s.randomVisualizerModes,
    })));
    const lyrics = useLyricSettingsStore(useShallow(s => ({
        auto: s.autoUseBestLyric, variant: s.lyricVariant, priority: s.localLyricsPriority,
        source: s.preferredAlternativeLyricSource, offset: s.globalLyricTimelineOffsetMs,
    })));
    const chrome = usePlayerChromeSettingsStore(useShallow(s => ({
        transparent: s.transparentPlayerBackground, nativeBlur: s.enablePlayerPageNativeBlur, hide: s.autoHidePlayerChrome,
    })));
    const playerMode = usePlayerViewModeStore(s => s.mode);
    const playerStyle = usePlayerStyleStore(s => s.style);
    const hideSubtitle = useTypographySettingsStore(s => s.hidePlayerTranslationSubtitle);
    const [styleError, setStyleError] = useState('');
    useEffect(() => {
        let current = true;
        void snapshotPlayerStyle().catch(error => { if (current) setStyleError(String(error)); });
        return () => { current = false; };
    }, []);

    const open = (next: Partial<SettingsSubviewHistoryEntry>) => useSettingsModalStore.getState().pushSettingsDestination(next);
    const scoped = (initialSubview: SettingsSubviewHistoryEntry['initialSubview'], id: string, title: string) =>
        open({ initialSubview, catalogScopes: [id], catalogTitle: title });
    const openAnimation = () => open(lyricAnimationEditorDestination);
    const layoutActions = useAndroidLayoutSettingsStore.getState();
    const lyricActions = useLyricSettingsStore.getState();
    const renderActions = useVisualizerSettingsStore.getState();
    const chromeActions = usePlayerChromeSettingsStore.getState();
    const handlers = new Map<string, (text?: string) => unknown>();
    const link = (id: string, title: string, action: () => unknown, hint?: string): NativeSettingsFlowNode => {
        handlers.set(id, action);
        return { id, kind: 'action', title, hint };
    };
    const toggle = (id: string, title: string, hint: string, checked: boolean, action: ToggleAction, disabled = false): NativeSettingsFlowNode => {
        handlers.set(id, text => { if (!disabled && (text === '1' || text === '0')) return action(text === '1'); });
        return { id, kind: 'switch', title, hint, value: checked ? '1' : '0', disabled };
    };
    const select = <Choice extends string,>(id: string, title: string, value: Choice, options: readonly Choice[],
        label: (option: Choice) => string, action: (option: Choice) => unknown, hint?: string): NativeSettingsFlowNode => {
        handlers.set(id, text => { if (options.includes(text as Choice)) return action(text as Choice); });
        return { id, kind: 'select', title, hint, value, inputType: 'standard',
            options: options.map(option => ({ value: option, label: label(option) })) };
    };
    const nodes: NativeSettingsFlowNode[] = [];
    const groups: SettingsLayoutNode[] = [];
    const focus = destination.catalogFocusScope;
    const group = (id: string, title: string, rows: NativeSettingsFlowNode[], icon?: string) => {
        nodes.push(...rows);
        groups.push({ id, kind: 'column', style: { gap: 8 }, children: [
            { id: `${id}:heading`, kind: 'row', style: settingsSectionHeadingStyle, children: [
                ...(icon ? [{ id: `${id}:icon`, kind: 'icon' as const, icon, style: { width: 14, height: 14 } }] : []),
                { id: `${id}:title`, kind: 'text', text: title },
            ] },
            { id: `${id}:card`, kind: 'card', style: { border: true, radius: 12 }, children: rows.map((row, index) => {
                const rowId = `${focus === row.id || focus === id && index === 0 ? 'focus:' : ''}row:${row.id}`;
                const style = { divider: index < rows.length - 1 };
                if (row.kind === 'note') return { id: rowId, kind: 'text', text: row.title,
                    style: { ...style, tone: 'warning', font: 12, padding: [16, 12, 16, 12] } };
                if (row.kind !== 'action' && row.kind !== 'switch') return { id: rowId, kind: 'control', ref: row.id, style };
                const labels: SettingsLayoutNode[] = [{ id: `${row.id}:label`, kind: 'text', text: row.title,
                    style: { font: 14, weight: 500, tone: 'text' } }];
                if (row.hint) labels.push({ id: `${row.id}:hint`, kind: 'text', text: row.hint, style: { font: 12, tone: 'muted' } });
                const content: SettingsLayoutNode = { id: `${row.id}:body`, kind: 'row', style: settingsRowContentStyle, children: [
                    { id: `${row.id}:copy`, kind: 'column', style: settingsRowCopyStyle, children: labels },
                    row.kind === 'switch'
                        ? { id: `${row.id}:toggle`, kind: 'control', ref: row.id }
                        : { id: `${row.id}:arrow`, kind: 'icon', icon: 'chevron-right', style: { tone: 'muted' } },
                ] };
                return row.kind === 'switch'
                    ? { ...content, id: rowId, style: { ...content.style, ...settingsRowStyle, gap: settingsRowContentStyle.gap, ...style } }
                    : { id: rowId, kind: 'control', ref: row.id, style: { ...settingsRowStyle, ...style }, children: [content] };
            }) },
        ] });
    };
    const randomModes = VISUALIZER_REGISTRY.map(entry => entry.mode);
    const randomRows: NativeSettingsFlowNode[] = [];
    if (randomStyle.enabled) {
        handlers.set('randomStylePool', text => {
            let modes: unknown;
            try { modes = JSON.parse(text ?? ''); } catch { return; }
            if (Array.isArray(modes) && modes.length > 0 && new Set(modes).size === modes.length
                && modes.every(mode => randomModes.includes(mode))) renderActions.handleSetRandomVisualizerModes(modes);
        });
        randomRows.push({ id: 'randomStylePool', kind: 'multiSelect', title: copy('参与随机的样式', 'Styles included in shuffle'),
            value: JSON.stringify(randomStyle.modes), options: randomModes.map(mode => ({ value: mode, label: getVisualizerModeLabel(mode, t) })) });
    }
    group('lyricsStageQuick', copy('歌词舞台', 'Lyric stage'), [
        link('stage-editor', copy('歌词舞台样式与字体编辑器', 'Lyric stage appearance & font editor'),
            openAnimation,
            copy('自定义舞台字体、翻译音译排版、动态背景与配色方案', 'Customize stage fonts, subtitles, backgrounds and theme presets')),
        toggle('randomStyleRange', t('options.randomStylePerSong'), copy('切歌时自动更换舞台样式。', 'Change the stage style when the song changes.'),
            randomStyle.enabled, renderActions.handleToggleRandomVisualizerModePerSong),
        ...randomRows,
    ], 'captions');
    group('stageBehaviorQuick', copy('歌词舞台行为', 'Lyric stage behavior'), [
        toggle('stageLyricsAutoRotateQuick', t('options.lyricsAutoRotate'), t('options.lyricsAutoRotateDesc'), stageBehavior.rotate, layoutActions.setLyricsAutoRotate),
        toggle('stageKeepScreenOnQuick', t('options.keepScreenOn'), t('options.keepScreenOnDesc'), stageBehavior.awake, layoutActions.setKeepScreenOnEnabled),
        select('stageImmersiveQuick', t('mobileSettings.immersiveTitle'), stageBehavior.immersive ? 'smart' : 'always',
            ['smart', 'always'], value => t(value === 'smart' ? 'mobileSettings.stageControlsSmart' : 'mobileSettings.stageControlsAlways'),
            value => layoutActions.setImmersiveModeEnabled(value === 'smart'), t('mobileSettings.immersiveDescription')),
    ], 'monitor');
    group('lyrics', copy('歌词基础', 'Lyrics basics'), [
        toggle('autoUseBestLyric', t('options.autoUseBestLyric'), t('options.autoUseBestLyricDesc'), lyrics.auto, lyricActions.handleToggleAutoUseBestLyric),
        toggle('lyricVariantSimplified', t('options.lyricVariantSimplified'), t('options.lyricVariantSimplifiedDesc'), lyrics.variant === 't2s',
            value => lyricActions.handleSetLyricVariant(value ? 't2s' : 'off')),
        select('localLyricPriority', t('options.localLyricsPriority'), lyrics.priority, ['local', 'online'],
            value => t(value === 'local' ? 'options.localLyricsPriorityLocal' : 'options.localLyricsPriorityOnline'),
            lyricActions.handleSetLocalLyricsPriority, t('options.localLyricsPriorityDesc')),
        link('lyricFormatOrder', t('options.localLyricFormatOrder'), () => scoped('playback', 'lyricFormatOrder', t('options.localLyricFormatOrder'))),
        select('lyricMatchPriority', t('settings.lyricMatchPriority'), lyrics.source, LYRIC_MATCH_SOURCES,
            getLyricProviderPreferenceLabel, lyricActions.handleSetPreferredAlternativeLyricSource, t('settings.lyricMatchPriorityDesc')),
        link('globalLyricOffset', t('options.globalLyricTimelineOffset'), () => open({ initialSubview: 'globalLyricOffset' }),
            `${lyrics.offset > 0 ? '+' : ''}${lyrics.offset} ms`),
        link('lyricFilter', t('options.lyricFilterRegex'), () => open({ initialSubview: 'lyricFilter' }), t('options.lyricFilterRegexDesc')),
    ], 'captions');
    group('mobilePlayerDisplay', t('mobileSettings.playerDisplay'), [
        link('playerStyles', t('playerStyles.title'),
            () => void openPlayerStyles().catch(error => setStyleError(String(error))), styleError || t(`playerStyles.${playerStyle}`)),
        select('playerView', t('minimalStage.view'), playerMode, ['minimal', 'stage'],
            value => t(value === 'minimal' ? 'minimalStage.viewMinimal' : 'minimalStage.viewStage'),
            usePlayerViewModeStore.getState().setMode, t('minimalStage.viewDescription')),
        toggle('hideSubtitle', t('options.hidePlayerTranslationSubtitle'), t('mobileSettings.subtitleDescription'),
            hideSubtitle, useTypographySettingsStore.getState().handleToggleHidePlayerTranslationSubtitle),
    ], 'captions');
    group('lyricsRenderer', t('options.lyricsRenderer'), [
        ...(chrome.nativeBlur ? [{ id: 'nativeBlurNotice', kind: 'note' as const, title: t('options.nativeBlurBackgroundNotice') }] : []),
        link('animation', t('options.lyricsAnimationAdjust'), openAnimation, t('options.lyricsRendererDesc')),
        toggle('transparent', t('options.transparentPlayerBackground'), t('options.transparentPlayerBackgroundDesc'),
            chrome.transparent, onToggleTransparent ?? chromeActions.handleToggleTransparentPlayerBackground),
        toggle('autoHidePlayerChrome', t('options.autoHidePlayerChrome'), t('options.autoHidePlayerChromeDesc'),
            chrome.hide, chromeActions.handleToggleAutoHidePlayerChrome),
    ], 'monitor');
    group('stageAppearance', copy('舞台外观', 'Stage appearance'), [
        ...([
            ['appearance', 'videoLayerSettings', 'options.videoLayerSettings'], ['appearance', 'themePresets', 'options.themePresets'],
            ['appearance', 'mobileAiProvider', 'ui.aiTheme'], ['graphics', 'graphicsPerformance', 'options.labPerformanceSection'],
            ['appearance', 'importExportTitle', 'options.importExportTitle'],
        ] as const).map(([page, id, label]) => link(id, t(label), () => scoped(page, id, t(label)))),
        link('themeEditorQuick', copy('主题编辑器', 'Theme editor'), () => open({ initialSubview: 'themePark' })),
    ], 'palette');
    group('minimalLyricsKeepOnQuick', copy('极简歌词', 'Minimal lyrics'), [
        toggle('minimalLyricsKeepOn', t('options.minimalLyricsKeepOn'), t('options.minimalLyricsKeepOnDesc'),
            stageBehavior.minimalAwake, layoutActions.setMinimalLyricsKeepOnEnabled),
    ], 'sun');
    const extended = [];
    if (destination.catalogScopes?.includes('rearLyricsQuick')) {
        extended.push(link('rearLyricsQuick', t('rearControl.title'), () => open({ rearPage: 'control' }), rearEntrySubtitle(rear.snapshot, rear.failed, t)));
        if (rear.snapshot?.backendMode === 'lsp' && rear.snapshot.nativeCardKeepAwakeAvailable) {
            const hint = rear.snapshot.nativeCardKeepAwakeActive ? 'rearControl.keepAwakeActive'
                : rear.snapshot.nativeCardKeepAwake ? 'rearControl.keepAwakeWaiting' : 'rearControl.keepAwakeHint';
            extended.push(toggle('rearAwake', t('rearControl.keepAwake'), t(hint),
                rear.snapshot.nativeCardKeepAwake === true,
                () => rear.change('keep-awake', ''), rear.busy || !rearCardKeepAwakeCanToggle(rear.snapshot)));
        }
    }
    if (nativeLyricsAvailable()) {
        extended.push(link('desktopLyrics', t('lyricsOutput.desktop'), () => openNativeLyricsSettings('desktop'), t('lyricsOutput.desktopHint')));
        extended.push(link('bluetoothLyrics', t('lyricsOutput.bluetooth'), () => openNativeLyricsSettings('bluetooth'), t('lyricsOutput.bluetoothHint')));
    }
    if (destination.catalogScopes?.includes('colorOsLyrics')) {
        extended.push(link('colorOsLyrics', t('options.colorOsLyrics'), () => scoped('integration', 'colorOsLyrics', t('options.colorOsLyrics'))));
    }
    if (extended.length) group('displays', copy('显示与扩展', 'Displays & extensions'), extended, 'monitor');

    const title = destination.catalogTitle ?? copy('歌词与舞台', 'Lyrics & stage');
    useNativeSettingsDocument(root, true, lyricsStageSettingsKey, title, {
        key: lyricsStageSettingsKey, title, nodes,
        layout: { id: lyricsStageSettingsKey, kind: 'column', style: scopedSettingsPageStyle, children: groups },
    }, (id, event) => { void handlers.get(id)?.(event.text); },
    () => handleSettingsPaneBack(destination.returnToIndex, onClose));
    return <div ref={root} className="fixed inset-0" data-folia-settings-overlay="true" />;
}
