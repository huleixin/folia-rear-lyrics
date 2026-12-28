import type { HanabiTuning } from './hanabi/types';
import type { NebbiaTuning } from './nebbia/types';
import type { MachiTuning,MachiSceneId } from './machi/types';
import type { MetaphorTuning } from './metaphor/types';
import type { TuneTuning } from './tune/types';
import type { MiroTuning } from './miro/types';
import React, { useEffect, useMemo, useState } from 'react';
import { selectWorkshopStage, useWorkshopSnapshot } from '../../services/stageWorkshopBridge';
import {canUseWorkshopTarget} from '../../utils/workshopRandomPool';
import { AlertTriangle, CaptionsOff, ChevronRight, Focus, Monitor, PanelTop, RotateCcw, type LucideIcon } from 'lucide-react';
import SafeRangeInput from '../shared/SafeRangeInput';
import {
    type CappellaAvatarImage,
    type CappellaEmojiImage,
    type CappellaTuning,
    type ClassicTuning,
    type CladdaghTuning,
    type FumeTuning,
    type LumiereTuning,
    type MonetPortraitImage,
    type MonetTuning,
    type PartitaTuning,
    type PendoloTuning,
    type SonnetTuning,
    type TemperaTuning,
    type Theme,
    type SubtitleContentMode,
    type SubtitleOverlayFollowRow,
    type SubtitleOverlayLayout,
    type TiltTuning,
    type DioramaTuning,
    type VisualizerMode,
} from '../../types';
import {
    DEFAULT_SUBTITLE_OVERLAY_LAYOUT,
    getSubtitleOverlayRowCount,
    getSubtitleOverlayRows,
    SUBTITLE_OVERLAY_FOLLOW_ROWS,
    SUBTITLE_OVERLAY_SINGLE_ROWS,
    subtitleOverlayLayoutFromContentMode,
    subtitleOverlayPreviewsUpcoming,
    withSubtitleOverlayRow,
    withSubtitleOverlayRowCount,
    withSubtitleOverlayUpcomingPreview,
    type SubtitleOverlayRowCount,
    type SubtitleOverlaySingleRow,
} from '../../utils/lyrics/subtitleOverlayLayout';
import { colorWithAlpha } from './colorMix';
import FontFallbackStackControl from './FontFallbackStackControl';
import { VISUALIZER_REGISTRY, getVisualizerModeLabel, type VisualizerRegistryEntry } from './registry';
import { type VisPlaygroundEditSection } from './VisPlaygroundPreviewHotspots';
import { FoliumTuningCards } from '@/mods/folium/registries/tunings';
import { visualizersRegistry } from '@/mods/folium/registries/visualizers';
import { backgroundsRegistry } from '@/mods/folium/registries/backgrounds';
import { useFoliumRegistryEntries } from '@/mods/folium/registry';
import { useMissingFoliumSelections } from '@/mods/folium/missingEntries';
import { type PreviewPlaceholderId } from './PreviewPlaceholder';
import type { VisualizerBackgroundActions, VisualizerBackgroundConfig } from './backgrounds/definition';
import {
    DEFAULT_VISUALIZER_BACKGROUND_MODE,
    getVisualizerBackgroundModeLabel,
    getVisualizerBackgroundRegistryEntry,
    VISUALIZER_BACKGROUND_REGISTRY,
} from './backgrounds/registry';
import { usePlayerChromeSettingsStore } from '../../stores/usePlayerChromeSettingsStore';

// src/components/visualizer/VisPlaygroundSettingsPanel.tsx
// Right-side settings panel for the click-to-edit visualizer playground.
interface PresetOption<T> {
    label: string;
    value: T;
    disabled?: boolean;
}

interface PresetGroupProps<T> {
    label: string;
    value: T;
    options: PresetOption<T>[];
    onChange: (next: T) => void;
    isDaylight: boolean;
    theme: Theme;
    isOptionActive?: (option: PresetOption<T>) => boolean;
    stageChoices?: boolean;
}

interface ToggleRowProps {
    label: string;
    description?: string;
    checked: boolean;
    onChange?: (checked: boolean) => void;
    theme: Theme;
    icon?: LucideIcon;
}

interface VisPlaygroundSettingsPanelProps {
    readOnlyExternalTunings?:boolean;
    machiRearScene?:MachiSceneId|null;
    onMachiRearRecalibrate?:()=>void;
    activeSection: VisPlaygroundEditSection;
    onSectionChange: (section: VisPlaygroundEditSection) => void;
    t: (key: string) => string;
    isDaylight: boolean;
    theme: Theme;
    visualizerMode: VisualizerMode;
    visualizerEntry: VisualizerRegistryEntry;
    blockedStageMode?: VisualizerMode;
    additionalBlockedStageMode?: VisualizerMode;
    blockedStageHint?: string;
    stageModePicker?: React.ReactNode;
    workshopScreen?: 'front' | 'rear';
    workshopManual?: boolean;
    onOpenWorkshop?: () => void;
    stageAppearanceTools?: React.ReactNode;
    hanabiTuning?: HanabiTuning;
    onHanabiTuningChange?: (patch: Partial<HanabiTuning>) => void;
    onVisualizerModeChange?: (mode: VisualizerMode) => void;
    onResetVisualizerTuning?: () => void;
    controlCardBg: string;
    rangeInputClass: string;
    visualizerOpacity: number;
    onVisualizerOpacityChange?: (opacity: number) => void;
    backgroundConfig?: VisualizerBackgroundConfig;
    backgroundActions?: VisualizerBackgroundActions;
    previewPlaceholderId: PreviewPlaceholderId;
    previewPlaceholderOptions: PresetOption<PreviewPlaceholderId>[];
    onPreviewPlaceholderChange: (id: PreviewPlaceholderId) => void;
    fontStyleValue: Theme['fontStyle'] | 'custom';
    builtinFontOptions: PresetOption<Theme['fontStyle']>[];
    fontStyleOptions: PresetOption<Theme['fontStyle'] | 'custom'>[];
    subtitleFontStyleOptions: PresetOption<Theme['fontStyle'] | 'custom'>[];
    onFontStyleChange: (fontStyle: Theme['fontStyle'] | 'custom') => void;
    fontScale: number;
    fontScaleOptions: PresetOption<number>[];
    onFontScaleChange: (fontScale: number) => void;
    subtitleFontScale: number;
    onSubtitleFontScaleChange: (fontScale: number) => void;
    fontWeight: number | null;
    fontWeightOptions: PresetOption<number>[];
    onFontWeightChange: (fontWeight: number | null) => void;
    onFontWeightFollowChange: (follow: boolean) => void;
    onResetCommonSettings?: () => void;
    classicTuning: ClassicTuning;
    onClassicTuningChange?: (patch: Partial<ClassicTuning>) => void;
    partitaTuning: PartitaTuning;
    onPartitaTuningChange?: (patch: Partial<PartitaTuning>) => void;
    fumeTuning: FumeTuning;
    onFumeTuningChange?: (patch: Partial<FumeTuning>) => void;
    claddaghTuning: CladdaghTuning;
    onCladdaghTuningChange?: (patch: Partial<CladdaghTuning>) => void;
    pendoloTuning?: PendoloTuning;
    onPendoloTuningChange?: (patch: Partial<PendoloTuning>) => void;
    sonnetTuning?: SonnetTuning;
    onSonnetTuningChange?: (patch: Partial<SonnetTuning>) => void;
    temperaTuning?: TemperaTuning;
    onTemperaTuningChange?: (patch: Partial<TemperaTuning>) => void;
    nebbiaTuning?: NebbiaTuning;
    machiTuning?: MachiTuning;
    metaphorTuning?: MetaphorTuning;
    tuneTuning?: TuneTuning;
    miroTuning?: MiroTuning;
    onNebbiaTuningChange?: (patch: Partial<NebbiaTuning>) => void;
    onMachiTuningChange?: (patch: Partial<MachiTuning>) => void;
    onMetaphorTuningChange?: (patch: Partial<MetaphorTuning>) => void;
    onTuneTuningChange?: (patch: Partial<TuneTuning>) => void;
    onMiroTuningChange?: (patch: Partial<MiroTuning>) => void;
    lumiereTuning?: LumiereTuning;
    onLumiereTuningChange?: (patch: Partial<LumiereTuning>) => void;
    cappellaTuning: CappellaTuning;
    cappellaCustomEmojiImages: CappellaEmojiImage[];
    onCappellaTuningChange?: (patch: Partial<CappellaTuning>) => void;
    isLoadingCappellaCustomEmojiPack: boolean;
    onImportCappellaCustomEmojiPack?: (files: File[]) => Promise<{ ok: boolean; error?: string; }>;
    onClearCappellaCustomEmojiPack?: () => Promise<void> | void;
    cappellaCustomAvatarImages?: CappellaAvatarImage[];
    onImportCappellaCustomAvatar?: (files: File[]) => Promise<{ ok: boolean; error?: string; }>;
    onClearCappellaCustomAvatar?: () => Promise<void> | void;
    isLoadingCappellaCustomAvatarPack?: boolean;
    tiltTuning: TiltTuning;
    onTiltTuningChange?: (patch: Partial<TiltTuning>) => void;
    dioramaTuning?: DioramaTuning;
    onDioramaTuningChange?: (patch: Partial<DioramaTuning>) => void;
    monetTuning: MonetTuning;
    onMonetTuningChange?: (patch: Partial<MonetTuning>) => void;
    onResetMonetTuning?: () => void;
    monetPortraitImage?: MonetPortraitImage | null;
    onUploadMonetPortraitImage?: (files: File[]) => Promise<{ ok: boolean; error?: string; }>;
    onClearMonetPortraitImage?: () => Promise<void> | void;
    isLoadingMonetPortraitImage?: boolean;
    hideTranslationSubtitle: boolean;
    onToggleHideTranslationSubtitle?: (hidden: boolean) => void;
    onToggleShowSubtitleTranslation?: (shown: boolean) => void;
    subtitleContentMode: SubtitleContentMode;
    onSubtitleContentModeChange?: (mode: SubtitleContentMode) => void;
    subtitleOverlayLayout?: SubtitleOverlayLayout;
    onSubtitleOverlayLayoutChange?: (layout: SubtitleOverlayLayout) => void;
    subtitleOverlayOpacity: number;
    onSubtitleOverlayOpacityChange?: (opacity: number) => void;
    subtitleOverlayBackground: boolean;
    onToggleSubtitleOverlayBackground?: (enabled: boolean) => void;
    subtitleUpcomingLyricsBlur: boolean;
    onToggleSubtitleUpcomingLyricsBlur?: (enabled: boolean) => void;
    showHarmonySubtitle: boolean;
    onToggleShowHarmonySubtitle?: (enabled: boolean) => void;
    harmonySubtitleBackground: boolean;
    onToggleHarmonySubtitleBackground?: (enabled: boolean) => void;
    subtitleFontInheritsLyrics: boolean;
    onSubtitleFontInheritsLyricsChange?: (inheritsLyrics: boolean) => void;
    subtitleFontStyle: Theme['fontStyle'];
    subtitleFontWeight: number | null;
    onSubtitleFontStyleChange?: (fontStyle: Theme['fontStyle']) => void;
    onSubtitleFontWeightChange?: (fontWeight: number | null) => void;
    onSubtitleFontWeightFollowChange?: (follow: boolean) => void;
    subtitleFontFamily?: string | null;
    onSubtitleFontFamilyChange?: (fontFamily: string | null) => void;
    subtitleFontFallbackFamilies: string[];
    onSubtitleFontFallbackFamiliesChange?: (families: string[]) => void;
    onOpenSubtitleFontPicker?: () => void;
    onResetSubtitleSettings?: () => void;
    onSliderPointerDown?: () => void;
    onSliderCommit?: () => void;
}

// Modes that size their own lyrics: the generic font-size controls are disabled and this notice explains why.
const LYRICS_FONT_SIZE_AUTO_NOTICE_KEYS: Partial<Record<string, string>> = {
    sonnet: 'options.sonnetFontSizeAutoNotice',
    tempera: 'options.temperaFontSizeAutoNotice',
    lumiere: 'options.lumiereFontSizeAutoNotice',
    hanabi: 'options.hanabiFontSizeAutoNotice',
};

const SECTION_OPTIONS: VisPlaygroundEditSection[] = ['common', 'background', 'visualizer', 'subtitle'];

const getSectionLabel = (section: VisPlaygroundEditSection, t: (key: string) => string) => {
    if (section === 'common') return t('options.previewCommonSettings');
    if (section === 'background') return t('options.previewBackgroundSettings');
    if (section === 'subtitle') return t('options.previewSubtitleSettings');
    return t('options.previewVisualizerSettings');
};

const getAccentOptionStyle = (selected: boolean, theme: Theme, isDaylight: boolean): React.CSSProperties => (
    selected
        ? {
            borderColor: theme.accentColor,
            boxShadow: `inset 0 0 0 1px ${theme.accentColor}`,
            backgroundColor: colorWithAlpha(theme.accentColor, isDaylight ? 0.1 : 0.16),
        }
        : {
            borderColor: colorWithAlpha(theme.secondaryColor, isDaylight ? 0.18 : 0.16),
            backgroundColor: colorWithAlpha(theme.backgroundColor, isDaylight ? 0.24 : 0.34),
        }
);

const PresetGroup = <T,>({
    label,
    value,
    options,
    onChange,
    isDaylight,
    theme,
    isOptionActive,
    stageChoices,
}: PresetGroupProps<T>) => (
    <div className="space-y-2.5" data-settings-style='{"gap":10}' data-settings-layout="column">
        <div className="text-xs font-medium uppercase tracking-[0.24em] opacity-60" style={{ color: theme.secondaryColor }} data-settings-style='{"font":12,"weight":500,"tone":"muted"}' data-settings-layout="column">
            {label}
        </div>
        <div className={stageChoices ? 'grid grid-cols-3 gap-2' : 'flex flex-wrap gap-2'}
            data-settings-style={stageChoices ? '{"columns":3,"gap":8,"tone":"stage-grid"}' : '{"tone":"choice","gap":8}'}
            data-settings-layout={stageChoices ? 'grid' : 'wrap'}>
            {options.map(option => {
                const isActive = isOptionActive ? isOptionActive(option) : option.value === value;

                return (
                    <button
                        key={String(option.value)}
                        type="button"
                        aria-pressed={isActive}
                        disabled={option.disabled}
                        onClick={() => onChange(option.value)}
                        className={(stageChoices ? 'min-h-12 px-1 py-2 rounded-xl' : 'px-3 py-2 rounded-full') + ' text-sm transition-colors border disabled:opacity-50'}
                        style={{
                            ...getAccentOptionStyle(isActive, theme, isDaylight),
                            color: stageChoices && isActive ? theme.secondaryColor : theme.primaryColor,
                            textAlign: 'center',
                        }}
                     data-settings-style={JSON.stringify({radius:stageChoices ? 13 : 64,tone:stageChoices ? "stage-grid-choice" : undefined,font:14,border:true,fill:true,minHeight:stageChoices ? 48 : 44,center:true,
                         padding:stageChoices ? [4,8,4,8] : [12,8,12,8]})} data-settings-layout="row">
                        {option.label}
                    </button>
                );
            })}
        </div>
    </div>
);

const ToggleRow: React.FC<ToggleRowProps> = ({
    label,
    description,
    checked,
    onChange,
    theme,
    icon: Icon = Monitor,
}) => (
    <div className="flex items-center justify-between gap-4" data-settings-style='{"align":"between","gap":16}' data-settings-layout="row">
        <div className="space-y-1" data-settings-style='{"gap":4,"grow":true}' data-settings-layout="column">
            <div className="text-sm font-medium flex items-center gap-2" style={{ color: theme.primaryColor }} data-settings-style='{"align":"center","font":14,"weight":500,"gap":8}' data-settings-layout="row">
                <Icon size={14} />
                {label}
            </div>
            {description && (
                <div className="text-xs opacity-70 max-w-[320px]" style={{ color: theme.secondaryColor }} data-settings-style='{"font":12}' data-settings-layout="column">
                    {description}
                </div>
            )}
        </div>
        <button
            type="button"
            aria-label={label}
            aria-pressed={checked}
            onClick={() => onChange?.(!checked)}
            className="w-12 h-6 rounded-full p-1 transition-colors shrink-0 disabled:opacity-45"
            disabled={!onChange}
            style={{
                backgroundColor: checked ? theme.secondaryColor : colorWithAlpha(theme.secondaryColor, 0.18),
            }}
         data-settings-style='{"width":48,"height":24,"radius":64,"padding":[4,4,4,4]}' data-settings-layout="column" data-settings-swatch={checked ? theme.secondaryColor : colorWithAlpha(theme.secondaryColor, 0.18)}>
            <div
                className={`w-4 h-4 rounded-full shadow-sm transition-transform ${checked ? 'translate-x-6' : 'translate-x-0'}`}
                style={{ backgroundColor: theme.backgroundColor }}
             data-settings-style='{"width":16,"height":16,"radius":64}' data-settings-layout="column" data-settings-swatch={theme.backgroundColor}/>
        </button>
    </div>
);

const ResetSectionButton: React.FC<{
    label: string;
    onClick?: () => void;
    theme: Theme;
}> = ({ label, onClick, theme }) => (
    <button
        type="button"
        onClick={onClick}
        disabled={!onClick}
        className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-45"
        style={{
            color: theme.secondaryColor,
            borderColor: colorWithAlpha(theme.secondaryColor, 0.16),
            backgroundColor: colorWithAlpha(theme.backgroundColor, 0.22),
        }}
     data-settings-style='{"align":"center","gap":6,"radius":64,"border":true,"font":12,"padding":[10,6,10,6]}' data-settings-layout="row">
        <RotateCcw size={12} />
        {label}
    </button>
);

const SectionTabs: React.FC<Pick<VisPlaygroundSettingsPanelProps, 'activeSection' | 'onSectionChange' | 't' | 'theme' | 'isDaylight'>> = ({
    activeSection,
    onSectionChange,
    t,
    theme,
    isDaylight,
}) => (
    <div className="grid w-full min-w-0 grid-cols-4 items-center gap-1 rounded-full p-1" style={{ backgroundColor: colorWithAlpha(theme.backgroundColor, isDaylight ? 0.34 : 0.52) }} data-settings-style='{"columns":4,"gap":4,"radius":64,"padding":[4,4,4,4]}' data-settings-layout="segment">
        {SECTION_OPTIONS.map(section => {
            const active = activeSection === section;
            return (
                <button
                    key={section}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSectionChange(section)}
                    className="min-w-0 whitespace-nowrap overflow-hidden text-ellipsis rounded-full border px-1 py-1.5 text-sm font-medium transition-colors"
                    style={{
                        ...getAccentOptionStyle(active, theme, isDaylight),
                        color: active ? theme.primaryColor : theme.secondaryColor,
                        fontWeight: active ? 600 : 500,
                    }}
                 data-settings-style='{"radius":64,"border":true,"font":14,"padding":[4,6,4,6],"center":true}' data-settings-layout="row">
                    {getSectionLabel(section, t)}
                </button>
            );
        })}
    </div>
);

const VisPlaygroundSettingsPanel: React.FC<VisPlaygroundSettingsPanelProps> = (props) => {
    const {
        readOnlyExternalTunings=false,
        machiRearScene,
        onMachiRearRecalibrate,
        activeSection,
        onSectionChange,
        t,
        isDaylight,
        theme,
        visualizerMode,
        visualizerEntry,
        stageModePicker,
        workshopScreen, workshopManual, onOpenWorkshop,
        stageAppearanceTools, hanabiTuning, onHanabiTuningChange,
        onVisualizerModeChange,
        blockedStageMode,
        additionalBlockedStageMode,
        blockedStageHint,
        onResetVisualizerTuning,
        controlCardBg,
        rangeInputClass,
        visualizerOpacity,
        onVisualizerOpacityChange,
        backgroundConfig,
        backgroundActions,
        previewPlaceholderId,
        previewPlaceholderOptions,
        onPreviewPlaceholderChange,
        fontStyleValue,
        builtinFontOptions,
        fontStyleOptions,
        subtitleFontStyleOptions,
        onFontStyleChange,
        fontScale,
        fontScaleOptions,
        onFontScaleChange,
        subtitleFontScale,
        onSubtitleFontScaleChange,
        fontWeight,
        fontWeightOptions,
        onFontWeightChange,
        onFontWeightFollowChange,
        onResetCommonSettings,
        classicTuning,
        onClassicTuningChange,
        partitaTuning,
        onPartitaTuningChange,
        fumeTuning,
        onFumeTuningChange,
        claddaghTuning,
        onCladdaghTuningChange,
        cappellaTuning,
        cappellaCustomEmojiImages,
        onCappellaTuningChange,
        isLoadingCappellaCustomEmojiPack,
        onImportCappellaCustomEmojiPack,
        onClearCappellaCustomEmojiPack,
        cappellaCustomAvatarImages = [],
        onImportCappellaCustomAvatar,
        onClearCappellaCustomAvatar,
        isLoadingCappellaCustomAvatarPack = false,
        tiltTuning,
        onTiltTuningChange,
        dioramaTuning,
        onDioramaTuningChange,
        monetTuning,
        onMonetTuningChange,
        pendoloTuning,
        onPendoloTuningChange,
        sonnetTuning,
        onSonnetTuningChange,
        temperaTuning,
        onTemperaTuningChange,
        nebbiaTuning,
        machiTuning,
        metaphorTuning,
        tuneTuning,
        miroTuning,
        onNebbiaTuningChange,
        onMachiTuningChange,
        onMetaphorTuningChange,
        onTuneTuningChange,
        onMiroTuningChange,
        lumiereTuning,
        onLumiereTuningChange,
        monetPortraitImage,
        onUploadMonetPortraitImage,
        onClearMonetPortraitImage,
        isLoadingMonetPortraitImage,
        hideTranslationSubtitle,
        onToggleHideTranslationSubtitle,
        onToggleShowSubtitleTranslation,
        subtitleContentMode,
        onSubtitleContentModeChange,
        subtitleOverlayLayout,
        onSubtitleOverlayLayoutChange,
        subtitleOverlayOpacity,
        onSubtitleOverlayOpacityChange,
        subtitleOverlayBackground,
        onToggleSubtitleOverlayBackground,
        subtitleUpcomingLyricsBlur,
        onToggleSubtitleUpcomingLyricsBlur,
        showHarmonySubtitle,
        onToggleShowHarmonySubtitle,
        harmonySubtitleBackground,
        onToggleHarmonySubtitleBackground,
        subtitleFontInheritsLyrics,
        onSubtitleFontInheritsLyricsChange,
        subtitleFontStyle,
        subtitleFontWeight,
        onSubtitleFontWeightChange,
        onSubtitleFontWeightFollowChange,
        onSubtitleFontStyleChange,
        subtitleFontFamily,
        onSubtitleFontFamilyChange,
        subtitleFontFallbackFamilies,
        onSubtitleFontFallbackFamiliesChange,
        onOpenSubtitleFontPicker,
        onResetSubtitleSettings,
        onSliderPointerDown,
        onSliderCommit,
    } = props;
    const lyricsFontSizeAutoNoticeKey = LYRICS_FONT_SIZE_AUTO_NOTICE_KEYS[visualizerMode] ?? null;
    const [fontWeightSliderValue, setFontWeightSliderValue] = useState(fontWeight ?? 400);
    const [subtitleFontWeightSliderValue, setSubtitleFontWeightSliderValue] = useState(subtitleFontWeight ?? 400);

    useEffect(() => {
        if (fontWeight !== null) setFontWeightSliderValue(fontWeight);
    }, [fontWeight]);
    useEffect(() => {
        if (subtitleFontWeight !== null) setSubtitleFontWeightSliderValue(subtitleFontWeight);
    }, [subtitleFontWeight]);

    // Mod modes and backgrounds come and go at runtime (Folium registries), so the
    // option lists recompute on registry changes, not only on language changes.
    const foliumVisualizerEntries = useFoliumRegistryEntries(visualizersRegistry);
    const foliumBackgroundEntries = useFoliumRegistryEntries(backgroundsRegistry);
    const missingFoliumSelections = useMissingFoliumSelections();
    const modeOptions = useMemo(() => (
        VISUALIZER_REGISTRY.map(entry => ({
            label: getVisualizerModeLabel(entry.mode, t),
            value: entry.mode,
            disabled: entry.mode===blockedStageMode||entry.mode===additionalBlockedStageMode,
        }))
        // eslint-disable-next-line react-hooks/exhaustive-deps
    ), [t, foliumVisualizerEntries, blockedStageMode, additionalBlockedStageMode]);
    const workshop = useWorkshopSnapshot(Boolean(workshopScreen));
    const workshopSupported = !!workshopScreen && (workshop.supportedTargets?.includes(workshopScreen) ?? workshopScreen === 'front');
    const fixedRearWorkshop = workshopScreen==='rear' && workshop.rearFixedDefaultOnly===true;
    const workshopOptions = workshopSupported && workshopScreen ? workshop.installed.filter(entry =>
        canUseWorkshopTarget(entry,workshopScreen) && (!fixedRearWorkshop || entry.availability?.rear?.canUse===true)
    ).map(entry => ({value:entry.manifest.id,label:entry.manifest.name,disabled:!workshopManual})) : [];
    const workshopMode = workshopManual && workshopSupported && workshopScreen &&
        workshopOptions.some(option => option.value === workshop.selections[workshopScreen])
        ? workshop.selections[workshopScreen] : undefined;
    const [subtitleFontFamilyDraft, setSubtitleFontFamilyDraft] = useState(subtitleFontFamily ?? '');

    useEffect(() => {
        setSubtitleFontFamilyDraft(subtitleFontFamily ?? '');
    }, [subtitleFontFamily]);

    const enablePlayerPageNativeBlur = usePlayerChromeSettingsStore(state => state.enablePlayerPageNativeBlur);
    const resolvedBackgroundMode = backgroundConfig?.mode ?? DEFAULT_VISUALIZER_BACKGROUND_MODE;
    const backgroundEntry = getVisualizerBackgroundRegistryEntry(resolvedBackgroundMode);
    const backgroundModeOptions = useMemo(() => (
        VISUALIZER_BACKGROUND_REGISTRY.map(entry => ({
            value: entry.mode,
            label: getVisualizerBackgroundModeLabel(entry.mode, t),
        }))
        // eslint-disable-next-line react-hooks/exhaustive-deps
    ), [t, foliumBackgroundEntries]);
    const renderMissingFoliumHint = (kind: 'visualizer' | 'background') => {
        const missing = missingFoliumSelections.find(entry => entry.kind === kind);
        return missing ? (
            <div className="text-xs opacity-70" style={{ color: theme.secondaryColor }} data-settings-style='{"font":12}' data-settings-layout="column">
                {t('options.foliumMissingSelection').replace('{{modId}}', missing.modId)}
            </div>
        ) : null;
    };

    return (
        <div className="min-h-0 flex flex-col gap-4" data-settings-style='{"minHeight":0,"gap":16}' data-settings-layout="column">
            <SectionTabs
                activeSection={activeSection}
                onSectionChange={onSectionChange}
                t={t}
                theme={theme}
                isDaylight={isDaylight}
            />

            <div className="flex-1 overflow-y-auto pr-1 custom-scrollbar space-y-4" data-settings-style='{"grow":true,"gap":16,"padding":[0,0,4,0]}' data-settings-layout="column">
                {activeSection === 'common' && (
                    <div className="rounded-[24px] border p-4 space-y-4" style={{ backgroundColor: controlCardBg, borderColor: colorWithAlpha(theme.secondaryColor, 0.16) }} data-settings-style='{"radius":24,"border":true,"gap":16,"padding":[16,16,16,16]}' data-settings-layout="card">
                        <div className="flex items-start justify-between gap-3" data-settings-style='{"align":"between","gap":12}' data-settings-layout="row">
                            <div className="space-y-1" data-settings-style='{"gap":4,"grow":true}' data-settings-layout="column">
                                <div className="text-sm font-medium" style={{ color: theme.primaryColor }} data-settings-style='{"font":14,"weight":500}' data-settings-layout="column">
                                    {t('options.previewCommonSettings')}
                                </div>
                                <div className="text-xs opacity-70" style={{ color: theme.secondaryColor }} data-settings-style='{"font":12}' data-settings-layout="column">
                                    {t('options.previewCommonSettingsDesc')}
                                </div>
                            </div>
                            <ResetSectionButton
                                label={t('ui.default')}
                                onClick={() => {
                                    onPreviewPlaceholderChange('default');
                                    onResetCommonSettings?.();
                                }}
                                theme={theme}
                            />
                        </div>

                        <PresetGroup
                            label={t('options.previewText')}
                            value={previewPlaceholderId}
                            options={previewPlaceholderOptions}
                            onChange={onPreviewPlaceholderChange}
                            isDaylight={isDaylight}
                            theme={theme}
                        />

                        <PresetGroup
                            label={t('options.fontFamily')}
                            value={fontStyleValue}
                            options={fontStyleOptions}
                            onChange={onFontStyleChange}
                            isDaylight={isDaylight}
                            theme={theme}
                            isOptionActive={(option) => option.value === fontStyleValue}
                        />

                        <fieldset
                            disabled={lyricsFontSizeAutoNoticeKey !== null}
                            className={`space-y-4 transition-opacity ${lyricsFontSizeAutoNoticeKey !== null ? 'opacity-40' : ''}`}
                         data-settings-style='{"gap":16}' data-settings-layout="column">
                            <PresetGroup
                                label={t('options.fontSize')}
                                value={fontScale}
                                options={fontScaleOptions}
                                onChange={onFontScaleChange}
                                isDaylight={isDaylight}
                                theme={theme}
                            />

                            <div className="space-y-2" data-settings-style='{"gap":8}' data-settings-layout="column">
                                <div className="flex items-center justify-between text-sm" style={{ color: theme.primaryColor }} data-settings-style='{"align":"between","font":14}' data-settings-layout="row">
                                    <span data-settings-style='{"grow":true}' data-settings-layout="wrap">{t('options.fontSize')}</span>
                                    <span className="font-mono opacity-70" style={{ color: theme.secondaryColor }} data-settings-layout="wrap">
                                        {Math.round(fontScale * 100)}%
                                    </span>
                                </div>
                                <SafeRangeInput
                                    aria-label={t('options.fontSize')}
                                    min={0.85}
                                    max={1.4}
                                    step={0.05}
                                    value={fontScale}
                                    valueText={`${Math.round(fontScale * 100)}%`}
                                    onValueChange={onFontScaleChange}
                                    onPointerDown={onSliderPointerDown}
                                    onCommit={onSliderCommit}
                                    className={rangeInputClass}
                                    data-settings-layout="column"
                                />
                            </div>
                        </fieldset>

                        {lyricsFontSizeAutoNoticeKey !== null && (
                            <div
                                className="rounded-2xl border px-3.5 py-3 text-xs leading-relaxed"
                                style={{
                                    color: theme.secondaryColor,
                                    borderColor: colorWithAlpha(theme.accentColor, isDaylight ? 0.22 : 0.28),
                                    backgroundColor: colorWithAlpha(theme.accentColor, isDaylight ? 0.06 : 0.1),
                                }}
                             data-settings-style='{"radius":16,"border":true,"font":12,"padding":[14,12,14,12]}' data-settings-layout="card">
                                {t(lyricsFontSizeAutoNoticeKey)}
                            </div>
                        )}

                        <ToggleRow
                            label={t('options.fontWeightAuto')}
                            description={t('options.fontWeightAutoDesc')}
                            checked={fontWeight === null}
                            onChange={onFontWeightFollowChange}
                            theme={theme}
                        />

                        {fontWeight !== null && (
                            <div className="space-y-4" data-settings-style='{"gap":16}' data-settings-layout="column">
                                <PresetGroup
                                    label={t('options.fontWeight')}
                                    value={fontWeightSliderValue}
                                    options={fontWeightOptions}
                                    onChange={(next) => {
                                        setFontWeightSliderValue(next);
                                        onFontWeightChange(next);
                                    }}
                                    isDaylight={isDaylight}
                                    theme={theme}
                                />
                                <div className="space-y-2" data-settings-style='{"gap":8}' data-settings-layout="column">
                                    <div className="flex items-center justify-between text-sm" style={{ color: theme.primaryColor }} data-settings-style='{"align":"between","font":14}' data-settings-layout="row">
                                        <span data-settings-style='{"grow":true}' data-settings-layout="wrap">{t('options.fontWeight')}</span>
                                        <span className="font-mono opacity-70" style={{ color: theme.secondaryColor }} data-settings-layout="wrap">
                                            {fontWeightSliderValue}
                                        </span>
                                    </div>
                                    <SafeRangeInput
                                        aria-label={t('options.fontWeight')}
                                        min={100}
                                        max={900}
                                        step={10}
                                        value={fontWeightSliderValue}
                                        onValueChange={(next) => {
                                            setFontWeightSliderValue(next);
                                            onFontWeightChange(next);
                                        }}
                                        onPointerDown={onSliderPointerDown}
                                        onCommit={onSliderCommit}
                                        className={rangeInputClass}
                                        data-settings-layout="column"
                                    />
                                </div>
                            </div>
                        )}

                        <div className="space-y-2" data-settings-style='{"gap":8}' data-settings-layout="column">
                            <div className="flex items-center justify-between text-sm" style={{ color: theme.primaryColor }} data-settings-style='{"align":"between","font":14}' data-settings-layout="row">
                                <span data-settings-style='{"grow":true}' data-settings-layout="wrap">{t('options.visualizerOpacity')}</span>
                                <span className="font-mono opacity-70" style={{ color: theme.secondaryColor }} data-settings-layout="wrap">
                                    {Math.round(visualizerOpacity * 100)}%
                                </span>
                            </div>
                            <SafeRangeInput
                                aria-label={t('options.visualizerOpacity')}
                                min={0.2}
                                max={1}
                                step={0.05}
                                value={visualizerOpacity}
                                valueText={`${Math.round(visualizerOpacity * 100)}%`}
                                onValueChange={next => onVisualizerOpacityChange?.(next)}
                                onPointerDown={onSliderPointerDown}
                                onCommit={onSliderCommit}
                                className={rangeInputClass}
                                data-settings-layout="column"
                            />
                        </div>
                    </div>
                )}

                {activeSection === 'background' && (
                    <>
                        {enablePlayerPageNativeBlur && (
                            <div className="flex items-center gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-500 dark:text-amber-400" data-settings-style='{"align":"center","gap":10,"radius":12,"border":true,"font":12,"padding":[16,12,16,12],"fill":true}' data-settings-layout="row">
                                <AlertTriangle size={16} className="shrink-0 text-amber-500" />
                                <span data-settings-layout="wrap">{t('options.nativeBlurBackgroundNotice')}</span>
                            </div>
                        )}
                        <div className="rounded-[24px] border p-4 space-y-4" style={{ backgroundColor: controlCardBg, borderColor: colorWithAlpha(theme.secondaryColor, 0.16) }} data-settings-style='{"radius":24,"border":true,"gap":16,"padding":[16,16,16,16]}' data-settings-layout="card">
                            <div className="flex items-start justify-between gap-3" data-settings-style='{"align":"between","gap":12}' data-settings-layout="row">
                                <div className="space-y-1" data-settings-style='{"gap":4,"grow":true}' data-settings-layout="column">
                                    <div className="text-sm font-medium" style={{ color: theme.primaryColor }} data-settings-style='{"font":14,"weight":500}' data-settings-layout="column">
                                        {t('options.previewBackgroundSettings')}
                                    </div>
                                    <div className="text-xs opacity-70" style={{ color: theme.secondaryColor }} data-settings-style='{"font":12}' data-settings-layout="column">
                                        {t('options.previewBackgroundSettingsDesc')}
                                    </div>
                                </div>
                                <ResetSectionButton
                                    label={t('ui.default')}
                                    onClick={backgroundEntry.resetSettings
                                        ? () => backgroundEntry.resetSettings?.(backgroundActions)
                                        : undefined}
                                    theme={theme}
                                />
                            </div>

                            <PresetGroup
                                label={t('options.visualizerBackgroundMode')}
                                value={resolvedBackgroundMode}
                                options={backgroundModeOptions}
                                onChange={(mode) => backgroundActions?.onModeChange?.(mode)}
                                isDaylight={isDaylight}
                                theme={theme}
                            />
                            {renderMissingFoliumHint('background')}
                        </div>

                        {backgroundEntry.renderSettingsPanel?.({
                            monetImageFramingEnabled: visualizerMode === 'monet',
                            config: backgroundConfig,
                            actions: backgroundActions,
                            t,
                            isDaylight,
                            theme,
                            controlCardBg,
                            rangeInputClass,
                            onSliderPointerDown,
                            onSliderCommit,
                        })}
                    </>
                )}

                {activeSection === 'visualizer' && (
                    <>
                        <div className="rounded-[24px] border p-4 space-y-4" style={{ backgroundColor: controlCardBg, borderColor: colorWithAlpha(theme.secondaryColor, 0.16) }} data-settings-style='{"radius":24,"border":true,"gap":16,"padding":[16,16,16,16]}' data-settings-layout="card">
                            <div className="flex items-start justify-between gap-3" data-settings-style='{"align":"between","gap":12}' data-settings-layout="row">
                                <div className="space-y-1" data-settings-style='{"gap":4,"grow":true}' data-settings-layout="column">
                                    <div className="text-sm font-medium" style={{ color: theme.primaryColor }} data-settings-style='{"font":14,"weight":500}' data-settings-layout="column">
                                        {t('options.lyricsRenderer')}
                                    </div>
                                    <div className="text-xs opacity-70" style={{ color: theme.secondaryColor }} data-settings-style='{"font":12}' data-settings-layout="column">
                                        {t('options.lyricsRendererDesc')}
                                    </div>
                                </div>
                                <ResetSectionButton
                                    label={t('ui.default')}
                                    onClick={visualizerEntry.resetSettings ? onResetVisualizerTuning : undefined}
                                    theme={theme}
                                />
                            </div>

                            {stageModePicker}
                            <PresetGroup
                                label={t('options.visualizerMode')} stageChoices
                                value={visualizerMode}
                                isOptionActive={option => !workshopMode && option.value === visualizerMode}
                                options={modeOptions}
                                onChange={(mode) => onVisualizerModeChange?.(mode)}
                                isDaylight={isDaylight}
                                theme={theme}
                            />
                            {workshopOptions.length > 0 && <PresetGroup label="扩展舞台" stageChoices
                                value={workshopMode ?? ''} options={workshopOptions}
                                onChange={id => {if(workshopManual && workshopScreen && workshopSupported) void selectWorkshopStage(id,workshopScreen);}} isDaylight={isDaylight} theme={theme}/>}
                            {fixedRearWorkshop && workshopOptions.length > 0 && <p data-settings-layout="wrap">LSP 背屏使用固定默认效果，暂不支持工坊参数调节。</p>}
                            {workshopOptions.length > 0 && !workshopManual && <p data-settings-layout="wrap">扩展舞台支持手动与普通随机；高级随机及智能导演暂仅内置舞台。</p>}
                            {onOpenWorkshop && <button type="button" onClick={onOpenWorkshop}
                                className="flex w-full items-center gap-2 py-2 text-left"
                                data-stage-setting-row data-settings-layout="row"
                                data-settings-style='{"align":"between","gap":8,"minHeight":54,"padding":[0,4,0,4],"font":14}'
                                aria-label="舞台工坊，发现与管理更多舞台">
                                <span className="flex min-w-0 flex-1 flex-col gap-1" data-settings-layout="column" data-settings-style='{"grow":true,"gap":3}'>
                                    <span data-settings-layout="wrap" data-settings-style='{"font":14,"weight":500,"tone":"text"}'>舞台工坊</span>
                                    <span data-settings-layout="wrap" data-settings-style='{"font":12,"tone":"muted"}'>发现与管理更多舞台</span>
                                </span>
                                <ChevronRight size={16}/>
                            </button>}
                            {blockedStageHint&&<p role="status" className="text-xs" data-settings-layout="wrap">{blockedStageHint}</p>}
                            {!workshopMode && stageAppearanceTools}
                            {renderMissingFoliumHint('visualizer')}
                        </div>

                        {!workshopMode && visualizerEntry.renderSettingsPanel?.({
                            t,
                            isDaylight,
                            theme,
                            readOnlyExternalTunings,
                            machiRearScene,
                            onMachiRearRecalibrate,
                            hanabiTuning, onHanabiTuningChange,
                            controlCardBg,
                            rangeInputClass,
                            classicTuning,
                            onClassicTuningChange,
                            partitaTuning,
                            onPartitaTuningChange,
                            fumeTuning,
                            onFumeTuningChange,
                            claddaghTuning,
                            onCladdaghTuningChange,
                            cappellaTuning,
                            cappellaCustomEmojiImages,
                            onCappellaTuningChange,
                            cappellaCustomEmojiCount: cappellaCustomEmojiImages.length,
                            hasCappellaCustomEmojiPack: cappellaCustomEmojiImages.length > 0,
                            isCappellaCustomEmojiPackLoading: isLoadingCappellaCustomEmojiPack,
                            onImportCappellaCustomEmojiPack,
                            onClearCappellaCustomEmojiPack,
                            cappellaCustomAvatarImages,
                            onImportCappellaCustomAvatar,
                            onClearCappellaCustomAvatar,
                            hasCappellaCustomAvatar: cappellaCustomAvatarImages.length > 0,
                            isCappellaCustomAvatarLoading: isLoadingCappellaCustomAvatarPack,
                            tiltTuning,
                            onTiltTuningChange,
                            dioramaTuning,
                            onDioramaTuningChange,
                            monetTuning,
                            onMonetTuningChange,
                            pendoloTuning,
                            onPendoloTuningChange,
                            sonnetTuning,
                            onSonnetTuningChange,
                            temperaTuning,
                            onTemperaTuningChange,
                            nebbiaTuning,
                            machiTuning,
                            metaphorTuning,
                            tuneTuning,
        miroTuning,
        onNebbiaTuningChange,
        onMachiTuningChange,
        onMetaphorTuningChange,
        onTuneTuningChange,
        onMiroTuningChange,
        lumiereTuning,
                            onLumiereTuningChange,
                            monetPortraitImage,
                            onUploadMonetPortraitImage,
                            onClearMonetPortraitImage,
                            isLoadingMonetPortraitImage,
                            onSliderPointerDown,
                            onSliderCommit,
                        })}

                        {/* Folium tunings other mods registered for this mode (registries.tunings). */}
                        {!workshopMode && !readOnlyExternalTunings&&<FoliumTuningCards
                            mode={visualizerMode}
                            theme={theme}
                            isDaylight={isDaylight}
                            controlCardBg={controlCardBg}
                            rangeInputClass={rangeInputClass}
                            description={t('options.foliumTuningDesc')}
                        />}
                    </>
                )}

                {activeSection === 'subtitle' && (
                    <div className="rounded-[24px] border p-4 space-y-4" style={{ backgroundColor: controlCardBg, borderColor: colorWithAlpha(theme.secondaryColor, 0.16) }} data-settings-style='{"radius":24,"border":true,"gap":16,"padding":[16,16,16,16]}' data-settings-layout="card">
                        <div className="flex items-start justify-between gap-3" data-settings-style='{"align":"between","gap":12}' data-settings-layout="row">
                            <div className="space-y-1" data-settings-style='{"gap":4,"grow":true}' data-settings-layout="column">
                                <div className="text-sm font-medium" style={{ color: theme.primaryColor }} data-settings-style='{"font":14,"weight":500}' data-settings-layout="column">
                                    {t('options.previewSubtitleSettings')}
                                </div>
                                <div className="text-xs opacity-70" style={{ color: theme.secondaryColor }} data-settings-style='{"font":12}' data-settings-layout="column">
                                    {t('options.previewSubtitleSettingsDesc')}
                                </div>
                            </div>
                            <ResetSectionButton
                                label={t('ui.default')}
                                onClick={onResetSubtitleSettings}
                                theme={theme}
                            />
                        </div>

                        <ToggleRow
                            label={t('options.hidePlayerTranslationSubtitle')}
                            description={t('options.hidePlayerTranslationSubtitleDesc')}
                            checked={hideTranslationSubtitle}
                            onChange={onToggleHideTranslationSubtitle}
                            theme={theme}
                            icon={CaptionsOff}
                        />

                        <PresetGroup
                            label={t('options.subtitleContentMode')}
                            value={subtitleContentMode}
                            options={[
                                { label: t('options.subtitleContentTranslation'), value: 'translation' },
                                { label: t('options.subtitleContentRomanization'), value: 'romanization' },
                                { label: t('options.subtitleContentBoth'), value: 'both' },
                                { label: t('options.subtitleContentNone'), value: 'none' },
                            ]}
                            onChange={onSubtitleContentModeChange ?? (mode => onToggleShowSubtitleTranslation?.(mode !== 'none'))}
                            isDaylight={isDaylight}
                            theme={theme}
                        />

                        {(() => {
                            const activeOverlayLayout = subtitleOverlayLayout ?? subtitleOverlayLayoutFromContentMode(subtitleContentMode ?? DEFAULT_SUBTITLE_OVERLAY_LAYOUT);
                            const rowCount = getSubtitleOverlayRowCount(activeOverlayLayout);
                            const overlayRows = getSubtitleOverlayRows(activeOverlayLayout);
                            const rowCountOptions: PresetOption<SubtitleOverlayRowCount>[] = [
                                { label: t('options.subtitleOverlayRowsOne'), value: 1 },
                                { label: t('options.subtitleOverlayRowsTwo'), value: 2 },
                                { label: t('options.subtitleOverlayRowsThree'), value: 3 },
                            ];
                            const sourceLabels: Record<SubtitleOverlaySingleRow | SubtitleOverlayFollowRow, string> = {
                                current: t('options.subtitleOverlaySourceCurrent'),
                                next: t('options.subtitleOverlaySourceNext'),
                                translation: t('options.subtitleContentTranslation'),
                                romanization: t('options.subtitleContentRomanization'),
                            };
                            const firstRowOptions = SUBTITLE_OVERLAY_SINGLE_ROWS.map(value => ({ label: sourceLabels[value], value }));
                            const followRowOptions = SUBTITLE_OVERLAY_FOLLOW_ROWS.map(value => ({ label: sourceLabels[value], value }));
                            return (
                                <>
                                    <PresetGroup
                                        label={t('options.subtitleOverlayRows')}
                                        value={rowCount}
                                        options={rowCountOptions}
                                        onChange={next => onSubtitleOverlayLayoutChange?.(withSubtitleOverlayRowCount(activeOverlayLayout, next))}
                                        isDaylight={isDaylight}
                                        theme={theme}
                                    />
                                    <PresetGroup
                                        label={t('options.subtitleOverlayRow1')}
                                        value={overlayRows[0] as SubtitleOverlaySingleRow}
                                        options={firstRowOptions}
                                        onChange={source => onSubtitleOverlayLayoutChange?.(withSubtitleOverlayRow(activeOverlayLayout, 0, source))}
                                        isDaylight={isDaylight}
                                        theme={theme}
                                    />
                                    {rowCount >= 2 && (
                                        <PresetGroup
                                            label={t('options.subtitleOverlayRow2')}
                                            value={(overlayRows[1] ?? 'next') as SubtitleOverlayFollowRow}
                                            options={followRowOptions}
                                            onChange={source => onSubtitleOverlayLayoutChange?.(withSubtitleOverlayRow(activeOverlayLayout, 1, source))}
                                            isDaylight={isDaylight}
                                            theme={theme}
                                        />
                                    )}
                                    {rowCount === 3 && (
                                        <PresetGroup
                                            label={t('options.subtitleOverlayRow3')}
                                            value={(overlayRows[2] ?? 'next') as SubtitleOverlayFollowRow}
                                            options={followRowOptions}
                                            onChange={source => onSubtitleOverlayLayoutChange?.(withSubtitleOverlayRow(activeOverlayLayout, 2, source))}
                                            isDaylight={isDaylight}
                                            theme={theme}
                                        />
                                    )}
                                    {overlayRows[0] !== 'current' && (
                                        <ToggleRow
                                            label={t('options.subtitleOverlayUpcomingFallback')}
                                            description={t('options.subtitleOverlayUpcomingFallbackDesc')}
                                            checked={subtitleOverlayPreviewsUpcoming(activeOverlayLayout)}
                                            onChange={next => onSubtitleOverlayLayoutChange?.(withSubtitleOverlayUpcomingPreview(activeOverlayLayout, next))}
                                            theme={theme}
                                            icon={Focus}
                                        />
                                    )}
                                </>
                            );
                        })()}

                        <ToggleRow
                            label={t('options.subtitleOverlayBackground')}
                            description={t('options.subtitleOverlayBackgroundDesc')}
                            checked={subtitleOverlayBackground}
                            onChange={onToggleSubtitleOverlayBackground}
                            theme={theme}
                            icon={PanelTop}
                        />

                        <ToggleRow
                            label={t('options.subtitleUpcomingLyricsBlur')}
                            checked={subtitleUpcomingLyricsBlur}
                            onChange={onToggleSubtitleUpcomingLyricsBlur}
                            theme={theme}
                            icon={Focus}
                        />

                        <ToggleRow
                            label={t('options.subtitleFontInheritsLyrics')}
                            description={t('options.subtitleFontInheritsLyricsDesc')}
                            checked={subtitleFontInheritsLyrics}
                            onChange={onSubtitleFontInheritsLyricsChange}
                            theme={theme}
                            icon={Monitor}
                        />

                        <div className="space-y-2" data-settings-style='{"gap":8}' data-settings-layout="column">
                            <div className="flex items-center justify-between text-sm" style={{ color: theme.primaryColor }} data-settings-style='{"align":"between","font":14}' data-settings-layout="row">
                                <span data-settings-style='{"grow":true}' data-settings-layout="wrap">{t('options.subtitleFontScale')}</span>
                                <span className="font-mono opacity-70" style={{ color: theme.secondaryColor }} data-settings-layout="wrap">
                                    {Math.round(subtitleFontScale * 100)}%
                                </span>
                            </div>
                            <SafeRangeInput
                                aria-label={t('options.subtitleFontScale')}
                                min={0.85}
                                max={1.4}
                                step={0.05}
                                value={subtitleFontScale}
                                valueText={`${Math.round(subtitleFontScale * 100)}%`}
                                onValueChange={onSubtitleFontScaleChange}
                                onPointerDown={onSliderPointerDown}
                                onCommit={onSliderCommit}
                                className={rangeInputClass}
                                data-settings-layout="column"
                            />
                        </div>

                        {!subtitleFontInheritsLyrics && (
                            <div className="space-y-4" data-settings-style='{"gap":16}' data-settings-layout="column">
                                <PresetGroup
                                    label={t('options.subtitleFontFamily')}
                                    value={subtitleFontFamily ? 'custom' : subtitleFontStyle}
                                    options={subtitleFontStyleOptions}
                                    onChange={(next) => {
                                        if (next === 'custom') {
                                            onOpenSubtitleFontPicker?.();
                                        } else {
                                            onSubtitleFontFamilyChange?.(null);
                                            onSubtitleFontStyleChange?.(next as Theme['fontStyle']);
                                        }
                                    }}
                                    isDaylight={isDaylight}
                                    theme={theme}
                                />
                                <ToggleRow
                                    label={t('options.fontWeightAuto')}
                                    description={t('options.fontWeightAutoDesc')}
                                    checked={subtitleFontWeight === null}
                                    onChange={onSubtitleFontWeightFollowChange}
                                    theme={theme}
                                />
                                {subtitleFontWeight !== null && (
                                    <div className="space-y-4" data-settings-style='{"gap":16}' data-settings-layout="column">
                                        <PresetGroup
                                            label={t('options.subtitleFontWeight')}
                                            value={subtitleFontWeightSliderValue}
                                            options={fontWeightOptions}
                                            onChange={(next) => {
                                                setSubtitleFontWeightSliderValue(next);
                                                onSubtitleFontWeightChange?.(next);
                                            }}
                                            isDaylight={isDaylight}
                                            theme={theme}
                                        />
                                        <div className="space-y-2" data-settings-style='{"gap":8}' data-settings-layout="column">
                                            <div className="flex items-center justify-between text-sm" style={{ color: theme.primaryColor }} data-settings-style='{"align":"between","font":14}' data-settings-layout="row">
                                                <span data-settings-style='{"grow":true}' data-settings-layout="wrap">{t('options.subtitleFontWeight')}</span>
                                                <span className="font-mono opacity-70" style={{ color: theme.secondaryColor }} data-settings-layout="wrap">
                                                    {subtitleFontWeightSliderValue}
                                                </span>
                                            </div>
                                            <SafeRangeInput
                                                aria-label={t('options.subtitleFontWeight')}
                                                min={100}
                                                max={900}
                                                step={10}
                                                value={subtitleFontWeightSliderValue}
                                                onValueChange={(next) => {
                                                    setSubtitleFontWeightSliderValue(next);
                                                    onSubtitleFontWeightChange?.(next);
                                                }}
                                                onPointerDown={onSliderPointerDown}
                                                onCommit={onSliderCommit}
                                                className={rangeInputClass}
                                                data-settings-layout="column"
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="space-y-2" data-settings-style='{"gap":8}' data-settings-layout="column">
                            <div className="flex items-center justify-between text-sm" style={{ color: theme.primaryColor }} data-settings-style='{"align":"between","font":14}' data-settings-layout="row">
                                <span data-settings-style='{"grow":true}' data-settings-layout="wrap">{t('options.subtitleOverlayOpacity')}</span>
                                <span className="font-mono opacity-70" style={{ color: theme.secondaryColor }} data-settings-layout="wrap">
                                    {Math.round(subtitleOverlayOpacity * 100)}%
                                </span>
                            </div>
                            <SafeRangeInput
                                aria-label={t('options.subtitleOverlayOpacity')}
                                min={0.2}
                                max={1}
                                step={0.05}
                                value={subtitleOverlayOpacity}
                                valueText={`${Math.round(subtitleOverlayOpacity * 100)}%`}
                                onValueChange={next => onSubtitleOverlayOpacityChange?.(next)}
                                onPointerDown={onSliderPointerDown}
                                onCommit={onSliderCommit}
                                className={rangeInputClass}
                                data-settings-layout="column"
                            />
                        </div>
                    </div>
                )}

                {activeSection === 'subtitle' && (
                    <div className="rounded-[24px] border p-4 space-y-4" style={{ backgroundColor: controlCardBg, borderColor: colorWithAlpha(theme.secondaryColor, 0.16) }} data-settings-style='{"radius":24,"border":true,"gap":16,"padding":[16,16,16,16]}' data-settings-layout="card">
                        <div className="space-y-1" data-settings-style='{"gap":4}' data-settings-layout="column">
                            <div className="text-sm font-medium" style={{ color: theme.primaryColor }} data-settings-style='{"font":14,"weight":500}' data-settings-layout="column">
                                {t('options.harmonySubtitleSettings')}
                            </div>
                            <div className="text-xs opacity-70" style={{ color: theme.secondaryColor }} data-settings-style='{"font":12}' data-settings-layout="column">
                                {t('options.harmonySubtitleSettingsDesc')}
                            </div>
                        </div>

                        <ToggleRow
                            label={t('options.showHarmonySubtitle')}
                            description={t('options.showHarmonySubtitleDesc')}
                            checked={showHarmonySubtitle}
                            onChange={onToggleShowHarmonySubtitle}
                            theme={theme}
                            icon={Monitor}
                        />

                        <ToggleRow
                            label={t('options.harmonySubtitleBackground')}
                            description={t('options.harmonySubtitleBackgroundDesc')}
                            checked={harmonySubtitleBackground}
                            onChange={onToggleHarmonySubtitleBackground}
                            theme={theme}
                            icon={PanelTop}
                        />
                    </div>
                )}
            </div>
        </div>
    );
};

export default VisPlaygroundSettingsPanel;
