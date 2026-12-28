import { PlayerState } from '../../types';
import { selectDisplayCoverUrl, selectDisplayLyrics, selectDisplayPlayerState, selectDisplaySong, usePlaybackStore } from '../../stores/usePlaybackStore';
import { lyricCurrentTime } from '../../stores/motionSignals';
import { DEFAULT_HANABI_TUNING, type HanabiTuning } from './hanabi/types';
import { useRearStageAppearanceStore } from '../../stores/useRearStageAppearanceStore';
import type { EditorStageConfig } from './editorStageConfig';
import { useWorkshopActive, useWorkshopSnapshot } from '../../services/stageWorkshopBridge';
import { useVisualizerSettingsStore } from '../../stores/useVisualizerSettingsStore';
import { DEFAULT_NEBBIA_TUNING, type NebbiaTuning } from './nebbia/types';
import { DEFAULT_MACHI_TUNING, type MachiTuning, type MachiSceneId } from './machi/types';
import { DEFAULT_METAPHOR_TUNING, type MetaphorTuning } from './metaphor/types';
import { DEFAULT_TUNE_TUNING, type TuneTuning } from './tune/types';
import { DEFAULT_MIRO_TUNING, mergeMiroTuning, type MiroTuning } from './miro/types';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useMotionValue } from 'framer-motion';
import { ChevronLeft, ChevronRight, Palette, Loader2, Pause, Play, Search, Sparkles, Upload, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { List, useListRef } from 'react-window';
import { StageModePicker, StageAppearanceTools, useStageProAppearance } from './StageAppearanceEnhancements';
import { applyStageProTuning, captureOrdinaryStageTuning, stageProModulation } from './stageProVisual';
import VisualizerRenderer from './VisualizerRenderer';
import {useInterfaceLight} from '../../hooks/useInterfaceAppearance';
import {
    DEFAULT_CADENZA_TUNING,
    DEFAULT_CAPPELLA_TUNING,
    DEFAULT_CLASSIC_TUNING,
    DEFAULT_CLADDAGH_TUNING,
    DEFAULT_DIORAMA_TUNING,
    DEFAULT_FUME_TUNING,
    DEFAULT_LATENT_BACKGROUND_TUNING,
    DEFAULT_MONET_BACKGROUND_TUNING,
    DEFAULT_MONET_TUNING,
    DEFAULT_NOMAND_BACKGROUND_TUNING,
    DEFAULT_PARTITA_TUNING,
    DEFAULT_PENDOLO_TUNING,
    DEFAULT_SONNET_TUNING,
    DEFAULT_TEMPERA_TUNING,
    DEFAULT_TILT_TUNING,
    DEFAULT_LUMIERE_TUNING,
    type AudioBands,
    type CappellaAvatarImage,
    type CappellaEmojiImage,
    type CappellaTuning,
    type CadenzaTuning,
    type ClassicTuning,
    type CladdaghTuning,
    type FumeTuning,
    type LatentBackgroundTuning,
    type LumiereTuning,
    type MonetBackgroundTuning,
    type MonetPortraitImage,
    type MonetTuning,
    type NomandBackgroundTuning,
    type PartitaTuning,
    type PendoloTuning,
    type SonnetTuning,
    type TemperaTuning,
    type StoredCustomLyricsFont,
    type SubtitleContentMode,
    type SubtitleOverlayLayout,
    type Theme,
    type TiltTuning,
    type DioramaTuning,
    type VisualizerMode,
} from '../../types';
import { resolveThemeFontStack } from '../../utils/fontStacks';
import { colorWithAlpha } from './colorMix';
import FontFallbackStackControl from './FontFallbackStackControl';
import {
    VIS_PLAYGROUND_PREVIEW_PLACEHOLDERS,
    type PreviewPlaceholderId,
} from './PreviewPlaceholder';
import { getVisualizerModeLabel, getVisualizerRegistryEntry, getVisualizerScopedSeed } from './registry';
import VisPlaygroundPreviewHotspots, { type VisPlaygroundEditSection } from './VisPlaygroundPreviewHotspots';
import VisPlaygroundSettingsPanel from './VisPlaygroundSettingsPanel';
import type { VisualizerBackgroundActions, VisualizerBackgroundConfig } from './backgrounds/definition';
import { usePreviewLineIndex } from './usePreviewLineIndex';
import { useVisPlaygroundPreviewPlayback } from './useVisPlaygroundPreviewPlayback';
import {useNativePreviewVisible} from './useNativePreviewVisible';
import { NATIVE_FIRST } from '../../services/nativePages';
import { resolveRearReadingBox } from '../../utils/visualizerSurface';
import type { RearRect } from '../../utils/rearCameraSafeArea';

interface VisPlaygroundProps {
    rearScope?:boolean;
    machiRearScene?: MachiSceneId|null;
    onMachiRearPreview?: (value?: Partial<MachiTuning>) => void;
    onMachiRearRecalibrate?: () => void;
    blockedStageMode?:VisualizerMode;
    additionalBlockedStageMode?:VisualizerMode;
    blockedStageHint?:string;
    presentation?:'modal'|'page';
    onOpenTheme?:()=>void;
    theme?: Theme;
    isDaylight: boolean;
    visualizerMode: VisualizerMode;
    initialEditSection?: VisPlaygroundEditSection;
    visualizerOpacity?: number;
    staticMode?: boolean;
    backgroundConfig?: VisualizerBackgroundConfig;
    backgroundActions?: VisualizerBackgroundActions;
    hideTranslationSubtitle?: boolean;
    showSubtitleTranslation?: boolean;
    subtitleContentMode?: SubtitleContentMode;
    subtitleOverlayLayout?: SubtitleOverlayLayout;
    subtitleOverlayOpacity?: number;
    subtitleOverlayBackground?: boolean;
    subtitleUpcomingLyricsBlur?: boolean;
    showHarmonySubtitle?: boolean;
    harmonySubtitleBackground?: boolean;
    classicTuning?: ClassicTuning;
    cadenzaTuning?: CadenzaTuning;
    partitaTuning?: PartitaTuning;
    fumeTuning?: FumeTuning;
    claddaghTuning?: CladdaghTuning;
    cappellaTuning?: CappellaTuning;
    tiltTuning?: TiltTuning;
    dioramaTuning?: DioramaTuning;
    monetTuning?: MonetTuning;
    pendoloTuning?: PendoloTuning;
    sonnetTuning?: SonnetTuning;
    temperaTuning?: TemperaTuning;
    lumiereTuning?: LumiereTuning;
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
    onResetNebbiaTuning?: () => void;
    onResetMachiTuning?: () => void;
    onResetMetaphorTuning?: () => void;
    onResetTuneTuning?: () => void;
    onResetMiroTuning?: () => void;
    cappellaCustomEmojiImages?: CappellaEmojiImage[];
    cappellaCustomAvatarImages?: CappellaAvatarImage[];
    monetPortraitImage?: MonetPortraitImage | null;
    fontStyle: Theme['fontStyle'];
    fontScale: number;
    subtitleFontScale?: number;
    fontWeight: number | null;
    customFontFamily: string | null;
    customFontLabel: string | null;
    fontFallbackFamilies?: string[];
    subtitleFontInheritsLyrics?: boolean;
    subtitleFontStyle?: Theme['fontStyle'];
    subtitleFontWeight?: number | null;
    subtitleFontFamily?: string | null;
    subtitleFontFallbackFamilies?: string[];
    onFontStyleChange: (fontStyle: Theme['fontStyle']) => void;
    onFontScaleChange: (fontScale: number) => void;
    onSubtitleFontScaleChange?: (fontScale: number) => void;
    onFontWeightChange: (fontWeight: number | null) => void;
    onCustomFontChange: (font: StoredCustomLyricsFont | null) => void;
    onUploadCustomFont?: (file: File) => Promise<{ ok: boolean; error?: string; }>;
    onFontFallbackFamiliesChange?: (families: string[]) => void;
    onSubtitleFontInheritsLyricsChange?: (inheritsLyrics: boolean) => void;
    onSubtitleFontStyleChange?: (fontStyle: Theme['fontStyle']) => void;
    onSubtitleFontWeightChange?: (fontWeight: number | null) => void;
    onSubtitleFontFamilyChange?: (fontFamily: string | null) => void;
    onSubtitleFontFallbackFamiliesChange?: (families: string[]) => void;
    onVisualizerModeChange?: (mode: VisualizerMode) => void;
    onVisualizerOpacityChange?: (opacity: number) => void;
    onToggleHideTranslationSubtitle?: (hidden: boolean) => void;
    onToggleShowSubtitleTranslation?: (shown: boolean) => void;
    onSubtitleContentModeChange?: (mode: SubtitleContentMode) => void;
    onSubtitleOverlayLayoutChange?: (layout: SubtitleOverlayLayout) => void;
    onSubtitleOverlayOpacityChange?: (opacity: number) => void;
    onToggleSubtitleOverlayBackground?: (enabled: boolean) => void;
    onToggleSubtitleUpcomingLyricsBlur?: (enabled: boolean) => void;
    onToggleShowHarmonySubtitle?: (enabled: boolean) => void;
    onToggleHarmonySubtitleBackground?: (enabled: boolean) => void;
    onClassicTuningChange?: (patch: Partial<ClassicTuning>) => void;
    onResetClassicTuning?: () => void;
    onPartitaTuningChange?: (patch: Partial<PartitaTuning>) => void;
    onResetPartitaTuning?: () => void;
    onFumeTuningChange?: (patch: Partial<FumeTuning>) => void;
    onResetFumeTuning?: () => void;
    onCladdaghTuningChange?: (patch: Partial<CladdaghTuning>) => void;
    onResetCladdaghTuning?: () => void;
    onCappellaTuningChange?: (patch: Partial<CappellaTuning>) => void;
    onResetCappellaTuning?: () => void;
    onTiltTuningChange?: (patch: Partial<TiltTuning>) => void;
    onResetTiltTuning?: () => void;
    onDioramaTuningChange?: (patch: Partial<DioramaTuning>) => void;
    onResetDioramaTuning?: () => void;
    onMonetTuningChange?: (patch: Partial<MonetTuning>) => void;
    onResetMonetTuning?: () => void;
    onPendoloTuningChange?: (patch: Partial<PendoloTuning>) => void;
    onResetPendoloTuning?: () => void;
    onSonnetTuningChange?: (patch: Partial<SonnetTuning>) => void;
    onResetSonnetTuning?: () => void;
    onTemperaTuningChange?: (patch: Partial<TemperaTuning>) => void;
    onResetTemperaTuning?: () => void;
    onLumiereTuningChange?: (patch: Partial<LumiereTuning>) => void;
    onResetLumiereTuning?: () => void;
    onUploadMonetPortraitImage?: (files: File[]) => Promise<{ ok: boolean; error?: string; }>;
    onClearMonetPortraitImage?: () => Promise<void> | void;
    isLoadingMonetPortraitImage?: boolean;
    onImportCappellaCustomEmojiPack?: (files: File[]) => Promise<{ ok: boolean; error?: string; }>;
    onClearCappellaCustomEmojiPack?: () => Promise<void> | void;
    isLoadingCappellaCustomEmojiPack?: boolean;
    onImportCappellaCustomAvatar?: (files: File[]) => Promise<{ ok: boolean; error?: string; }>;
    onClearCappellaCustomAvatar?: () => Promise<void> | void;
    isLoadingCappellaCustomAvatarPack?: boolean;
    onClose: () => void;
}

interface PresetOption<T> {
    label: string;
    value: T;
}

interface LocalFontDataLike {
    family: string;
    fullName?: string;
    postscriptName?: string;
    style?: string;
}

interface LocalFontEntry {
    family: string;
    label: string;
}

type QueryLocalFontsWindow = Window & {
    queryLocalFonts?: () => Promise<LocalFontDataLike[]>;
};

const PREVIEW_THEME: Theme = {
    name: 'Preview Theme',
    backgroundColor: '#09090b',
    primaryColor: '#f4f4f5',
    accentColor: '#f4f4f5',
    secondaryColor: '#71717a',
    fontStyle: 'sans',
    animationIntensity: 'normal',
};

const FONT_SCALE_OPTIONS: PresetOption<number>[] = [
    { label: '90%', value: 0.9 },
    { label: '100%', value: 1 },
    { label: '110%', value: 1.1 },
    { label: '125%', value: 1.25 },
];

const FONT_WEIGHT_PRESETS = [
    { value: 300, labelKey: 'options.fontWeightThin' },
    { value: 400, labelKey: 'options.fontWeightRegular' },
    { value: 700, labelKey: 'options.fontWeightBold' },
] as const;

const FONT_ROW_HEIGHT = 94;

const clampFontScale = (value: number) => Math.min(1.4, Math.max(0.85, value));
const clampPartitaStagger = (value: number) => Math.min(180, Math.max(0, value));
const clampFumeCameraSpeed = (value: number) => Math.min(1.85, Math.max(0.55, value));
const clampFumeGlowIntensity = (value: number) => Math.min(1.8, Math.max(0, value));
const clampFumeBackgroundObjectOpacity = (value: number) => Math.min(1, Math.max(0, value));
const clampFumeHeroScale = (value: number) => Math.min(1.32, Math.max(0.82, value));
const clampFumeTextHoldRatio = (value: number) => Math.min(1, Math.max(0, value));
const clampCladdaghFocusScaleRatio = (val: number) => Math.min(1.5, Math.max(0.0, val));
const clampCladdaghRadiusScale = (val: number) => Math.min(1.5, Math.max(0.5, val));
const clampCladdaghEllipseTiltDeg = (val: number) => Math.min(60, Math.max(0, val));
const clampCladdaghLetterSpacingOffset = (val: number) => Math.min(20, Math.max(-5, val));
const isMobileBrowser = () => {
    if (typeof navigator === 'undefined') {
        return false;
    }

    const userAgent = navigator.userAgent;
    const platform = navigator.platform;
    const maxTouchPoints = navigator.maxTouchPoints ?? 0;
    const userAgentData = (navigator as Navigator & { userAgentData?: { mobile?: boolean; }; }).userAgentData;
    if (typeof userAgentData?.mobile === 'boolean') {
        return userAgentData.mobile;
    }

    if (/Android|iPhone|iPad|iPod|Mobile/i.test(userAgent)) {
        return true;
    }

    if (/Macintosh/i.test(userAgent) && /Mac/i.test(platform) && maxTouchPoints > 1) {
        return true;
    }

    const hasCoarsePointer = typeof window !== 'undefined'
        && typeof window.matchMedia === 'function'
        && window.matchMedia('(pointer: coarse)').matches;
    const compactTouchScreen = typeof screen !== 'undefined'
        && Math.min(screen.width, screen.height) <= 820
        && maxTouchPoints > 0;

    return hasCoarsePointer && compactTouchScreen;
};
const resolveFumeCameraTrackingMode = (value: FumeTuning['cameraTrackingMode'] | undefined): FumeTuning['cameraTrackingMode'] => (
    value === 'stepped' || value === 'smooth'
        ? value
        : DEFAULT_FUME_TUNING.cameraTrackingMode
);

const resolvePartitaTuningPatch = (
    previous: PartitaTuning,
    patch: Partial<PartitaTuning>
): PartitaTuning => {
    const rawMin = clampPartitaStagger(patch.staggerMin ?? previous.staggerMin ?? DEFAULT_PARTITA_TUNING.staggerMin);
    const rawMax = clampPartitaStagger(patch.staggerMax ?? previous.staggerMax ?? DEFAULT_PARTITA_TUNING.staggerMax);

    return {
        showGuideLines: patch.showGuideLines ?? previous.showGuideLines ?? DEFAULT_PARTITA_TUNING.showGuideLines,
        useSemanticLayout: patch.useSemanticLayout ?? previous.useSemanticLayout ?? DEFAULT_PARTITA_TUNING.useSemanticLayout,
        staggerMin: Math.min(rawMin, rawMax),
        staggerMax: Math.max(rawMin, rawMax),
    };
};

const dedupeLocalFonts = (fonts: LocalFontDataLike[]) => {
    const entries = new Map<string, LocalFontEntry>();

    fonts.forEach(font => {
        const family = font.family?.trim();
        if (!family) {
            return;
        }

        const key = family.toLocaleLowerCase();
        if (!entries.has(key)) {
            entries.set(key, {
                family,
                label: family,
            });
        }
    });

    return Array.from(entries.values()).sort((left, right) => left.label.localeCompare(right.label));
};

const VisPlayground: React.FC<VisPlaygroundProps> = ({
    rearScope=false,
    machiRearScene,
    onMachiRearPreview,
    onMachiRearRecalibrate,
    blockedStageMode,
    additionalBlockedStageMode,
    blockedStageHint,
    presentation='modal',
    onOpenTheme,
    theme,
    isDaylight,
    visualizerMode: legacyVisualizerMode,
    initialEditSection = 'common',
    visualizerOpacity = 1,
    staticMode = false,
    backgroundConfig,
    backgroundActions,
    hideTranslationSubtitle = false,
    showSubtitleTranslation = true,
    subtitleContentMode,
    subtitleOverlayLayout,
    subtitleOverlayOpacity = 0.6,
    subtitleOverlayBackground = true,
    subtitleUpcomingLyricsBlur = true,
    showHarmonySubtitle = true,
    harmonySubtitleBackground = true,
    classicTuning = DEFAULT_CLASSIC_TUNING,
    cadenzaTuning = DEFAULT_CADENZA_TUNING,
    partitaTuning = DEFAULT_PARTITA_TUNING,
    fumeTuning = DEFAULT_FUME_TUNING,
    claddaghTuning = DEFAULT_CLADDAGH_TUNING,
    cappellaTuning = DEFAULT_CAPPELLA_TUNING,
    tiltTuning = DEFAULT_TILT_TUNING,
    dioramaTuning = DEFAULT_DIORAMA_TUNING,
    monetTuning = DEFAULT_MONET_TUNING,
    pendoloTuning = DEFAULT_PENDOLO_TUNING,
    sonnetTuning = DEFAULT_SONNET_TUNING,
    temperaTuning = DEFAULT_TEMPERA_TUNING,
    lumiereTuning = DEFAULT_LUMIERE_TUNING,
    nebbiaTuning: controlledNebbiaTuning,
    machiTuning: controlledMachiTuning,
    metaphorTuning: controlledMetaphorTuning,
    tuneTuning: controlledTuneTuning,
    miroTuning: controlledMiroTuning,
    onNebbiaTuningChange: controlledNebbiaChange,
    onMachiTuningChange: controlledMachiChange,
    onMetaphorTuningChange: controlledMetaphorChange,
    onTuneTuningChange: controlledTuneChange,
    onMiroTuningChange: controlledMiroChange,
    onResetNebbiaTuning,
    onResetMachiTuning,
    onResetMetaphorTuning,
    onResetTuneTuning,
    onResetMiroTuning,
    cappellaCustomEmojiImages = [],
    cappellaCustomAvatarImages = [],
    monetPortraitImage = null,
    fontStyle,
    fontScale,
    subtitleFontScale = 1,
    fontWeight,
    customFontFamily,
    customFontLabel,
    fontFallbackFamilies = [],
    subtitleFontInheritsLyrics = true,
    subtitleFontStyle = 'sans',
    subtitleFontWeight = null,
    subtitleFontFamily = null,
    subtitleFontFallbackFamilies = [],
    onFontStyleChange,
    onFontScaleChange,
    onSubtitleFontScaleChange,
    onFontWeightChange,
    onCustomFontChange,
    onUploadCustomFont,
    onFontFallbackFamiliesChange,
    onSubtitleFontInheritsLyricsChange,
    onSubtitleFontStyleChange,
    onSubtitleFontWeightChange,
    onSubtitleFontFamilyChange,
    onSubtitleFontFallbackFamiliesChange,
    onVisualizerModeChange,
    onVisualizerOpacityChange,
    onToggleHideTranslationSubtitle,
    onToggleShowSubtitleTranslation,
    onSubtitleContentModeChange,
    onSubtitleOverlayLayoutChange,
    onSubtitleOverlayOpacityChange,
    onToggleSubtitleOverlayBackground,
    onToggleSubtitleUpcomingLyricsBlur,
    onToggleShowHarmonySubtitle,
    onToggleHarmonySubtitleBackground,
    onClassicTuningChange,
    onResetClassicTuning,
    onPartitaTuningChange,
    onResetPartitaTuning,
    onFumeTuningChange,
    onResetFumeTuning,
    onCladdaghTuningChange,
    onResetCladdaghTuning,
    onCappellaTuningChange,
    onResetCappellaTuning,
    onTiltTuningChange,
    onResetTiltTuning,
    onDioramaTuningChange,
    onResetDioramaTuning,
    onMonetTuningChange,
    onResetMonetTuning,
    onPendoloTuningChange,
    onResetPendoloTuning,
    onSonnetTuningChange,
    onResetSonnetTuning,
    onTemperaTuningChange,
    onResetTemperaTuning,
    onLumiereTuningChange,
    onResetLumiereTuning,
    onUploadMonetPortraitImage,
    onClearMonetPortraitImage,
    isLoadingMonetPortraitImage = false,
    onImportCappellaCustomEmojiPack,
    onClearCappellaCustomEmojiPack,
    isLoadingCappellaCustomEmojiPack = false,
    onImportCappellaCustomAvatar,
    onClearCappellaCustomAvatar,
    isLoadingCappellaCustomAvatarPack = false,
    onClose,
}) => {
    const resolvedSubtitleContentMode = subtitleContentMode
        ?? (showSubtitleTranslation ? 'translation' : 'none');
    const { t } = useTranslation();
    const backgroundOpacity = backgroundConfig?.common?.opacity ?? 0.75;
    const monetBackgroundTuning = backgroundConfig?.monet?.tuning ?? DEFAULT_MONET_BACKGROUND_TUNING;
    const nomandBackgroundTuning = backgroundConfig?.nomand?.tuning ?? DEFAULT_NOMAND_BACKGROUND_TUNING;
    const latentBackgroundTuning = backgroundConfig?.latent?.tuning ?? DEFAULT_LATENT_BACKGROUND_TUNING;
    const currentTime = useMotionValue(0);
    const audioPower = useMotionValue(0.24);
    const bass = useMotionValue(0.18);
    const lowMid = useMotionValue(0.15);
    const mid = useMotionValue(0.12);
    const vocal = useMotionValue(0.2);
    const treble = useMotionValue(0.1);
    const spectrum = useMotionValue(new Uint8Array(64));
    const [previewPlaceholderId, setPreviewPlaceholderId] = useState<PreviewPlaceholderId>('default');
    const previewPlaceholder = VIS_PLAYGROUND_PREVIEW_PLACEHOLDERS[previewPlaceholderId];
    const previewRoot=useRef<HTMLDivElement>(null);
    const previewCanvas=useRef<HTMLDivElement>(null);
    const [rearPreviewArea,setRearPreviewArea]=useState<RearRect>();
    const appearance = useStageProAppearance(rearScope ? 'rear' : 'front', legacyVisualizerMode,
        NATIVE_FIRST && presentation === 'page', onVisualizerModeChange);
    const workshopPreview = useWorkshopActive(NATIVE_FIRST && appearance.mode === 'fixed','manual',undefined,rearScope?'rear':'front');
    const [activeEditSection, setActiveEditSection] = useState<VisPlaygroundEditSection>(initialEditSection);
    const tuningPreviewInline = appearance.enabled && appearance.enhanced && !!appearance.config &&
        appearance.showTuning && activeEditSection === 'visualizer';
    const [isPreviewPaused, setIsPreviewPaused] = useState(false);
    const previewSong = usePlaybackStore(selectDisplaySong);
    const previewLyrics = usePlaybackStore(selectDisplayLyrics);
    const previewCover = usePlaybackStore(selectDisplayCoverUrl);
    const previewPlaying = usePlaybackStore(selectDisplayPlayerState) === PlayerState.PLAYING;
    const [liveAnchor, setLiveAnchor] = useState({seconds:0, clockMs:0, song:null as typeof previewSong});
    useEffect(() => {
        if (!NATIVE_FIRST || !previewSong) return;
        let anchor = {seconds:lyricCurrentTime.get(), clockMs:Date.now(), song:previewSong};
        const sync = (seconds:number) => {
            anchor = {seconds, clockMs:Date.now(), song:previewSong};
            setLiveAnchor(anchor);
        };
        sync(anchor.seconds);
        return lyricCurrentTime.on('change', seconds => {
            const elapsed = Date.now() - anchor.clockMs;
            const expected = anchor.seconds + (previewPlaying ? elapsed / 1000 : 0);
            // Coarse drift/seek feedback. Never capture or serialize the page per frame.
            if ((!previewPlaying || elapsed >= 100) && Math.abs(seconds - expected) >= .35) sync(seconds);
        });
    }, [previewSong,previewPlaying,isPreviewPaused]);
    useEffect(()=>{
        const element=previewCanvas.current;
        if(!rearScope||!element)return;
        const measure=()=>{
            const next=resolveRearReadingBox(element.clientWidth,element.clientHeight);
            setRearPreviewArea(previous=>previous&&previous.left===next.left&&previous.top===next.top&&previous.width===next.width&&previous.height===next.height?previous:next);
        };
        measure();
        const observer=new ResizeObserver(measure);
        observer.observe(element);
        return()=>observer.disconnect();
    },[rearScope,tuningPreviewInline]);
    const previewVisible=useNativePreviewVisible(previewRoot);
    const previewReady = !NATIVE_FIRST;
    const visualizerMode = appearance.style;
    const currentLineIndex = usePreviewLineIndex(currentTime, previewPlaceholder, visualizerMode);
    const [fontPickerTarget, setFontPickerTarget] = useState<'lyrics' | 'subtitle' | 'none'>('none');
    const isFontPickerOpen = fontPickerTarget !== 'none';
    const setIsFontPickerOpen = (open: boolean) => setFontPickerTarget(open ? 'lyrics' : 'none');
    const [isLoadingSystemFonts, setIsLoadingSystemFonts] = useState(false);
    const [systemFonts, setSystemFonts] = useState<LocalFontEntry[]>([]);
    const [fontSearchQuery, setFontSearchQuery] = useState('');
    const [fontPickerError, setFontPickerError] = useState<string | null>(null);
    const [fontListHeight, setFontListHeight] = useState(420);
    const [isUploadingCustomFont, setIsUploadingCustomFont] = useState(false);
    const [draftBackgroundOpacity, setDraftBackgroundOpacity] = useState(backgroundOpacity);
    const [draftVisualizerOpacity, setDraftVisualizerOpacity] = useState(visualizerOpacity);
    const [draftSubtitleOverlayOpacity, setDraftSubtitleOverlayOpacity] = useState(subtitleOverlayOpacity);
    const [draftFontScale, setDraftFontScale] = useState(fontScale);
    const [draftSubtitleFontScale, setDraftSubtitleFontScale] = useState(subtitleFontScale);
    const [draftFontWeight, setDraftFontWeight] = useState<number | null>(fontWeight);
    const [draftSubtitleFontWeight, setDraftSubtitleFontWeight] = useState<number | null>(subtitleFontWeight);
    const [draftClassicTuning, setDraftClassicTuning] = useState<ClassicTuning>(classicTuning);
    const [draftPartitaTuning, setDraftPartitaTuning] = useState<PartitaTuning>(partitaTuning);
    const [draftFumeTuning, setDraftFumeTuning] = useState<FumeTuning>(fumeTuning);
    const [draftCladdaghTuning, setDraftCladdaghTuning] = useState<CladdaghTuning>(claddaghTuning);
    const [draftTiltTuning, setDraftTiltTuning] = useState<TiltTuning>(tiltTuning);
    const [draftDioramaTuning, setDraftDioramaTuning] = useState<DioramaTuning>(dioramaTuning);
    const [draftMonetBackgroundTuning, setDraftMonetBackgroundTuning] = useState<MonetBackgroundTuning>(monetBackgroundTuning);
    const [draftNomandBackgroundTuning, setDraftNomandBackgroundTuning] = useState<NomandBackgroundTuning>(nomandBackgroundTuning);
    const [draftLatentBackgroundTuning, setDraftLatentBackgroundTuning] = useState<LatentBackgroundTuning>(latentBackgroundTuning);
    const [draftMonetTuning, setDraftMonetTuning] = useState<MonetTuning>(monetTuning);
    const [draftPendoloTuning, setDraftPendoloTuning] = useState<PendoloTuning>(pendoloTuning);
    const [draftSonnetTuning, setDraftSonnetTuning] = useState<SonnetTuning>(sonnetTuning);
    const [draftTemperaTuning, setDraftTemperaTuning] = useState<TemperaTuning>(temperaTuning);
    const storedNebbiaTuning = useVisualizerSettingsStore(state => state.nebbiaTuning);
    const storedMachiTuning = useVisualizerSettingsStore(state => state.machiTuning);
    const storedMetaphorTuning = useVisualizerSettingsStore(state => state.metaphorTuning);
    const storedTuneTuning = useVisualizerSettingsStore(state => state.tuneTuning);
    const storedMiroTuning = useVisualizerSettingsStore(state => state.miroTuning);
    const nebbiaTuning = controlledNebbiaTuning ?? (rearScope ? DEFAULT_NEBBIA_TUNING : storedNebbiaTuning);
    const machiTuning = controlledMachiTuning ?? (rearScope ? DEFAULT_MACHI_TUNING : storedMachiTuning);
    const metaphorTuning = controlledMetaphorTuning ?? (rearScope ? DEFAULT_METAPHOR_TUNING : storedMetaphorTuning);
    const tuneTuning = controlledTuneTuning ?? (rearScope ? DEFAULT_TUNE_TUNING : storedTuneTuning);
    const miroTuning = controlledMiroTuning ?? (rearScope ? DEFAULT_MIRO_TUNING : storedMiroTuning);
    const onMiroTuningChange = (patch:Partial<MiroTuning>) => {if(controlledMiroChange)controlledMiroChange(patch);else if(!rearScope)useVisualizerSettingsStore.getState().handleSetMiroTuning(patch);};
    const onNebbiaTuningChange = (patch: Partial<NebbiaTuning>) => { if(controlledNebbiaChange)controlledNebbiaChange(patch);else if (!rearScope) useVisualizerSettingsStore.getState().handleSetNebbiaTuning(patch); };
    const onMachiTuningChange = (patch: Partial<MachiTuning>) => { if(controlledMachiChange)controlledMachiChange(patch);else if (!rearScope) useVisualizerSettingsStore.getState().handleSetMachiTuning(patch); };
    const onMetaphorTuningChange = (patch: Partial<MetaphorTuning>) => { if(controlledMetaphorChange)controlledMetaphorChange(patch);else if (!rearScope) useVisualizerSettingsStore.getState().handleSetMetaphorTuning(patch); };
    const onTuneTuningChange = (patch: Partial<TuneTuning>) => { if(controlledTuneChange)controlledTuneChange(patch);else if (!rearScope) useVisualizerSettingsStore.getState().handleSetTuneTuning(patch); };
    const [draftNebbiaTuning, setDraftNebbiaTuning] = useState(nebbiaTuning);
    const [draftMachiTuning, setDraftMachiTuning] = useState(machiTuning);
    const latestMachiRearPreview=useRef(onMachiRearPreview);
    latestMachiRearPreview.current=onMachiRearPreview;
    const [draftMetaphorTuning, setDraftMetaphorTuning] = useState(metaphorTuning);
    const [draftTuneTuning, setDraftTuneTuning] = useState(tuneTuning);
    const [draftMiroTuning,setDraftMiroTuning]=useState(miroTuning);
    const [draftLumiereTuning, setDraftLumiereTuning] = useState<LumiereTuning>(lumiereTuning);
    const fontListRef = React.useRef<HTMLDivElement>(null);
    const fontVirtualListRef = useListRef(null);
    const fontUploadInputRef = React.useRef<HTMLInputElement>(null);
    const isDraggingSlider = useRef(false);
    const pendingCommitRef = useRef<(() => void) | null>(null);

    const audioBands = useMemo<AudioBands>(() => ({
        bass,
        lowMid,
        mid,
        vocal,
        treble,
        spectrum,
    }), [bass, lowMid, mid, spectrum, treble, vocal]);

    const normalizedFontScale = clampFontScale(draftFontScale);
    const normalizedSubtitleFontScale = clampFontScale(draftSubtitleFontScale);
    const builtinFontOptions: PresetOption<Theme['fontStyle']>[] = useMemo(() => ([
        { value: 'sans', label: t('options.fontSans') },
        { value: 'serif', label: t('options.fontSerif') },
        { value: 'mono', label: t('options.fontMono') },
    ]), [t]);
    const fontWeightOptions: PresetOption<number>[] = useMemo(() => (
        FONT_WEIGHT_PRESETS.map(preset => ({
            value: preset.value,
            label: t(preset.labelKey),
        }))
    ), [t]);
    const baseTheme = theme ?? PREVIEW_THEME;
    const previewTheme = useMemo<Theme>(() => ({
        ...baseTheme,
        fontStyle,
        fontFamily: customFontFamily ?? undefined,
        fontFamilyStack: fontFallbackFamilies,
        fontWeight: fontWeight ?? undefined,
    }), [baseTheme, customFontFamily, fontFallbackFamilies, fontStyle, fontWeight]);
    const previewSubtitleTheme = useMemo<Theme>(() => (
        subtitleFontInheritsLyrics
            ? previewTheme
            : {
                ...baseTheme,
                fontStyle: subtitleFontStyle,
                fontFamily: subtitleFontFamily ?? undefined,
                fontFamilyStack: subtitleFontFallbackFamilies,
                fontWeight: subtitleFontWeight ?? undefined,
            }
    ), [
        baseTheme,
        previewTheme,
        subtitleFontFallbackFamilies,
        subtitleFontFamily,
        subtitleFontInheritsLyrics,
        subtitleFontStyle,
        subtitleFontWeight,
    ]);
    const activePickerFontFamily = fontPickerTarget === 'subtitle' ? subtitleFontFamily : customFontFamily;
    const activePickerTheme = fontPickerTarget === 'subtitle' ? previewSubtitleTheme : previewTheme;
    const resolvedPartitaTuning = useMemo<PartitaTuning>(() => {
        const rawMin = clampPartitaStagger(draftPartitaTuning.staggerMin ?? DEFAULT_PARTITA_TUNING.staggerMin);
        const rawMax = clampPartitaStagger(draftPartitaTuning.staggerMax ?? DEFAULT_PARTITA_TUNING.staggerMax);

        return {
            showGuideLines: draftPartitaTuning.showGuideLines ?? DEFAULT_PARTITA_TUNING.showGuideLines,
            useSemanticLayout: draftPartitaTuning.useSemanticLayout ?? DEFAULT_PARTITA_TUNING.useSemanticLayout,
            staggerMin: Math.min(rawMin, rawMax),
            staggerMax: Math.max(rawMin, rawMax),
        };
    }, [draftPartitaTuning]);
    const resolvedFumeTuning = useMemo<FumeTuning>(() => ({
        hidePrintSymbols: draftFumeTuning.hidePrintSymbols,
        disableGeometricBackground: draftFumeTuning.disableGeometricBackground,
        backgroundObjectOpacity: clampFumeBackgroundObjectOpacity(
            draftFumeTuning.backgroundObjectOpacity ?? DEFAULT_FUME_TUNING.backgroundObjectOpacity,
        ),
        textHoldRatio: clampFumeTextHoldRatio(draftFumeTuning.textHoldRatio ?? DEFAULT_FUME_TUNING.textHoldRatio),
        cameraTrackingMode: resolveFumeCameraTrackingMode(draftFumeTuning.cameraTrackingMode),
        cameraSpeed: clampFumeCameraSpeed(draftFumeTuning.cameraSpeed),
        glowIntensity: clampFumeGlowIntensity(draftFumeTuning.glowIntensity),
        heroScale: clampFumeHeroScale(draftFumeTuning.heroScale),
    }), [draftFumeTuning]);
    const resolvedCladdaghTuning = useMemo<CladdaghTuning>(() => ({
        focusScaleRatio: clampCladdaghFocusScaleRatio(
            draftCladdaghTuning.focusScaleRatio ?? DEFAULT_CLADDAGH_TUNING.focusScaleRatio
        ),
        radiusScale: clampCladdaghRadiusScale(
            draftCladdaghTuning.radiusScale ?? DEFAULT_CLADDAGH_TUNING.radiusScale
        ),
        ellipseTiltDeg: clampCladdaghEllipseTiltDeg(
            draftCladdaghTuning.ellipseTiltDeg ?? DEFAULT_CLADDAGH_TUNING.ellipseTiltDeg
        ),
        showAxisLine: draftCladdaghTuning.showAxisLine ?? DEFAULT_CLADDAGH_TUNING.showAxisLine,
        letterSpacingOffset: clampCladdaghLetterSpacingOffset(
            draftCladdaghTuning.letterSpacingOffset ?? DEFAULT_CLADDAGH_TUNING.letterSpacingOffset
        ),
    }), [draftCladdaghTuning]);
    // Renderer resolution reallocates the Pixi backing surface, so keep the preview on the
    // persisted value while the slider is moving and apply the draft only after release.
    const previewTemperaTuning = useMemo<TemperaTuning>(() => ({
        ...draftTemperaTuning,
        textureResolution: temperaTuning.textureResolution,
    }), [draftTemperaTuning, temperaTuning.textureResolution]);
    const frontHanabi = useVisualizerSettingsStore(state => rearScope ? undefined : state.hanabiTuning);
    const rearHanabi = useRearStageAppearanceStore(state => rearScope ? state.profile?.visual.visualizerTunings?.hanabi : undefined);
    const hanabiTuning = (rearScope ? rearHanabi : frontHanabi) ?? DEFAULT_HANABI_TUNING;
    const [draftHanabiTuning,setDraftHanabiTuning] = useState(hanabiTuning);
    useEffect(() => setDraftHanabiTuning(hanabiTuning), [hanabiTuning]);
    const draftVisualizerTunings = useMemo(() => ({
        classic: draftClassicTuning,
        cadenza: cadenzaTuning,
        partita: resolvedPartitaTuning,
        fume: resolvedFumeTuning,
        claddagh: resolvedCladdaghTuning,
        cappella: cappellaTuning,
        tilt: draftTiltTuning,
        diorama: draftDioramaTuning,
        monet: draftMonetTuning,
        pendolo: draftPendoloTuning,
        sonnet: draftSonnetTuning,
        tempera: previewTemperaTuning,
        lumiere: draftLumiereTuning,
        hanabi: draftHanabiTuning,
        nebbia: draftNebbiaTuning,
        machi: draftMachiTuning,
        metaphor: draftMetaphorTuning,
        tune: draftTuneTuning,
        miro: draftMiroTuning,
    }), [draftHanabiTuning, cadenzaTuning, cappellaTuning, draftClassicTuning, draftDioramaTuning, draftLumiereTuning, draftNebbiaTuning, draftMachiTuning, draftMetaphorTuning, draftMonetTuning, draftPendoloTuning, draftSonnetTuning, draftTiltTuning, draftTuneTuning, draftMiroTuning, previewTemperaTuning, resolvedCladdaghTuning, resolvedFumeTuning, resolvedPartitaTuning]);
    const currentFontLabel = customFontLabel || customFontFamily || t('options.customFont');
    const fontStyleOptions: PresetOption<Theme['fontStyle'] | 'custom'>[] = useMemo(() => ([
        ...builtinFontOptions,
        { value: 'custom', label: currentFontLabel },
    ]), [builtinFontOptions, currentFontLabel]);
    const currentSubtitleFontLabel = subtitleFontFamily || t('options.customFont');
    const subtitleFontStyleOptions: PresetOption<Theme['fontStyle'] | 'custom'>[] = useMemo(() => ([
        ...builtinFontOptions,
        { value: 'custom', label: currentSubtitleFontLabel },
    ]), [builtinFontOptions, currentSubtitleFontLabel]);
    const filteredSystemFonts = useMemo(() => {
        const query = fontSearchQuery.trim().toLocaleLowerCase();
        if (!query) {
            return systemFonts;
        }

        return systemFonts.filter(font => font.label.toLocaleLowerCase().includes(query));
    }, [fontSearchQuery, systemFonts]);
    const canQueryLocalFonts = typeof window !== 'undefined' && Boolean((window as QueryLocalFontsWindow).queryLocalFonts);
    const shouldShowUploadedFontFallback = !canQueryLocalFonts && isMobileBrowser() && Boolean(onUploadCustomFont);

    useEffect(() => { setDraftBackgroundOpacity(backgroundOpacity); }, [backgroundOpacity]);
    useEffect(() => { setDraftVisualizerOpacity(visualizerOpacity); }, [visualizerOpacity]);
    useEffect(() => { setDraftSubtitleOverlayOpacity(subtitleOverlayOpacity); }, [subtitleOverlayOpacity]);
    useEffect(() => { setDraftFontScale(fontScale); }, [fontScale]);
    useEffect(() => { setDraftSubtitleFontScale(subtitleFontScale); }, [subtitleFontScale]);
    useEffect(() => { setDraftFontWeight(fontWeight); }, [fontWeight]);
    useEffect(() => { setDraftSubtitleFontWeight(subtitleFontWeight); }, [subtitleFontWeight]);
    const lastFontWeightRef = useRef(fontWeight ?? 400);
    const lastSubtitleFontWeightRef = useRef(subtitleFontWeight ?? 400);
    useEffect(() => {
        if (fontWeight !== null) lastFontWeightRef.current = fontWeight;
    }, [fontWeight]);
    useEffect(() => {
        if (subtitleFontWeight !== null) lastSubtitleFontWeightRef.current = subtitleFontWeight;
    }, [subtitleFontWeight]);
    useEffect(() => { setDraftClassicTuning(classicTuning); }, [classicTuning]);
    useEffect(() => { setDraftPartitaTuning(partitaTuning); }, [partitaTuning]);
    useEffect(() => { setDraftFumeTuning(fumeTuning); }, [fumeTuning]);
    useEffect(() => { setDraftCladdaghTuning(claddaghTuning); }, [claddaghTuning]);
    useEffect(() => { setDraftTiltTuning(tiltTuning); }, [tiltTuning]);
    useEffect(() => { setDraftDioramaTuning(dioramaTuning); }, [dioramaTuning]);
    useEffect(() => { setDraftMonetBackgroundTuning(monetBackgroundTuning); }, [monetBackgroundTuning]);
    useEffect(() => { setDraftNomandBackgroundTuning(nomandBackgroundTuning); }, [nomandBackgroundTuning]);
    useEffect(() => { setDraftLatentBackgroundTuning(latentBackgroundTuning); }, [latentBackgroundTuning]);
    useEffect(() => { setDraftMonetTuning(monetTuning); }, [monetTuning]);
    useEffect(() => { setDraftPendoloTuning(pendoloTuning); }, [pendoloTuning]);
    useEffect(() => { setDraftSonnetTuning(sonnetTuning); }, [sonnetTuning]);
    useEffect(() => { setDraftTemperaTuning(temperaTuning); }, [temperaTuning]);
    useEffect(() => { setDraftNebbiaTuning(nebbiaTuning); }, [nebbiaTuning]);
    useEffect(() => { setDraftMachiTuning(machiTuning); }, [machiTuning]);
    useEffect(() => () => latestMachiRearPreview.current?.(), [visualizerMode]);
    useEffect(() => { setDraftMetaphorTuning(metaphorTuning); }, [metaphorTuning]);
    useEffect(() => { setDraftTuneTuning(tuneTuning); }, [tuneTuning]);
    useEffect(() => { setDraftMiroTuning(miroTuning); }, [miroTuning]);
    useEffect(() => { setDraftLumiereTuning(lumiereTuning); }, [lumiereTuning]);
    useEffect(() => { setActiveEditSection(initialEditSection); }, [initialEditSection]);

    useVisPlaygroundPreviewPlayback({
        audioPower,
        bass,
        lowMid,
        mid,
        vocal,
        treble,
        spectrum,
        currentTime,
        visualizerMode,
        loopDuration: previewPlaceholder.loopDuration,
        playbackKey: previewPlaceholderId,
        isPaused: isPreviewPaused||!previewReady||!previewVisible,
    });

    const visualizerEntry = getVisualizerRegistryEntry(visualizerMode);
    const workshopPreviewSnapshot = useWorkshopSnapshot(Boolean(workshopPreview));
    const modeLabel = workshopPreview ? (workshopPreviewSnapshot.installed.find(entry => entry.manifest.id === workshopPreview.id)?.manifest.name ?? workshopPreview.id) : getVisualizerModeLabel(visualizerMode, t);
    const hotspotLabels = useMemo<Record<Exclude<VisPlaygroundEditSection, 'common'>, string>>(() => ({
        background: t('options.previewBackgroundHotspot'),
        visualizer: t('options.previewVisualizerHotspot'),
        subtitle: t('options.previewSubtitleHotspot'),
    }), [t]);
    const appLight=useInterfaceLight();
    const chromeDaylight=presentation==='page'?appLight:isDaylight;
    const glassBg = isDaylight ? 'bg-white/70' : 'bg-zinc-950/88';
    const borderColor = isDaylight ? 'border-black/5' : 'border-white/10';
    // The lyric preview keeps its own stage theme. Settings controls use the app
    // appearance so a dark stage preset cannot make the light settings unreadable.
    const settingsChromeTheme = useMemo<Theme>(() => chromeDaylight ? ({
        ...previewTheme,
        backgroundColor: '#F1F4ED',
        primaryColor: '#213E34',
        secondaryColor: '#536D61',
        accentColor: '#246E55',
    }) : presentation==='page'?({...previewTheme,backgroundColor:'#0b261e',primaryColor:'#e8f4ed',secondaryColor:'#9eb3aa',accentColor:'#74d9ba'}):previewTheme, [chromeDaylight,presentation,previewTheme]);
    const controlCardBg = chromeDaylight ? 'rgba(255,255,255,0.78)' : colorWithAlpha(settingsChromeTheme.backgroundColor, 0.52);
    const overlayBackground = isDaylight ? 'rgba(255,255,255,0.72)' : 'rgba(0,0,0,0.65)';
    const rangeInputClass = [
        'w-full h-1.5 rounded-full appearance-none cursor-pointer',
        '[&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:hover:scale-125 [&::-webkit-slider-thumb]:transition-transform',
        '[&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:transition-transform',
        isDaylight
            ? 'bg-black/15 [&::-webkit-slider-thumb]:bg-zinc-700 [&::-moz-range-thumb]:bg-zinc-700'
            : 'bg-white/10 [&::-webkit-slider-thumb]:bg-white [&::-moz-range-thumb]:bg-white',
    ].join(' ');

    const handleResetVisualizerTuning = () => {
        if (!visualizerEntry.resetSettings) return;
        appearance.releaseBaseOverrides(visualizerMode,
            captureOrdinaryStageTuning(visualizerMode, draftVisualizerTunings[visualizerMode as keyof typeof draftVisualizerTunings]) ?? {});
        visualizerEntry.resetSettings({
            resetClassicTuning: onResetClassicTuning,
            resetPartitaTuning: onResetPartitaTuning,
            resetFumeTuning: onResetFumeTuning,
            resetCladdaghTuning: onResetCladdaghTuning,
            resetCappellaTuning: onResetCappellaTuning,
            resetTiltTuning: onResetTiltTuning,
            resetDioramaTuning: onResetDioramaTuning,
            resetMonetTuning: onResetMonetTuning,
            resetPendoloTuning: onResetPendoloTuning,
            resetSonnetTuning: onResetSonnetTuning,
            resetTemperaTuning: onResetTemperaTuning,
            resetNebbiaTuning: () => { if(onResetNebbiaTuning)onResetNebbiaTuning();else if (!rearScope) useVisualizerSettingsStore.getState().handleResetNebbiaTuning(); },
            resetMachiTuning: () => { if(onResetMachiTuning)onResetMachiTuning();else if (!rearScope) useVisualizerSettingsStore.getState().handleResetMachiTuning(); },
            resetMetaphorTuning: () => { if(onResetMetaphorTuning)onResetMetaphorTuning();else if (!rearScope) useVisualizerSettingsStore.getState().handleResetMetaphorTuning(); },
            resetTuneTuning: () => { if(onResetTuneTuning)onResetTuneTuning();else if (!rearScope) useVisualizerSettingsStore.getState().handleResetTuneTuning(); },
            resetMiroTuning:()=>{if(onResetMiroTuning)onResetMiroTuning();else if(!rearScope)useVisualizerSettingsStore.getState().handleResetMiroTuning();},
            setDraftNebbiaTuning,
            setDraftMachiTuning,
            setDraftMetaphorTuning,
            setDraftTuneTuning,
            setDraftMiroTuning,
            resetLumiereTuning: onResetLumiereTuning,
            resetHanabiTuning: () => {
                if (!rearScope) useVisualizerSettingsStore.getState().handleResetHanabiTuning();
                else {
                    const rear = useRearStageAppearanceStore.getState();
                    rear.patch({visualizerTunings:{...rear.profile?.visual.visualizerTunings,hanabi:DEFAULT_HANABI_TUNING}});
                }
            },
            setDraftHanabiTuning,
            setDraftFumeTuning,
            setDraftCladdaghTuning,
            setDraftPendoloTuning,
            setDraftSonnetTuning,
            setDraftTemperaTuning,
            setDraftLumiereTuning,
        });
    };

    const handleSelectBuiltinFont = (next: Theme['fontStyle']) => {
        onCustomFontChange(null);
        onFontStyleChange(next);
    };

    const loadSystemFonts = async (target: 'lyrics' | 'subtitle' = 'lyrics') => {
        setFontPickerTarget(target);
        setFontPickerError(null);

        if (systemFonts.length > 0 || isLoadingSystemFonts) {
            return;
        }

        const localFontWindow = window as QueryLocalFontsWindow;
        if (!localFontWindow.queryLocalFonts) {
            if (shouldShowUploadedFontFallback) {
                return;
            }

            setFontPickerError(t('options.systemFontUnsupported'));
            return;
        }

        setIsLoadingSystemFonts(true);
        try {
            const fonts = await localFontWindow.queryLocalFonts();
            const nextFonts = dedupeLocalFonts(fonts);
            setSystemFonts(nextFonts);
            if (nextFonts.length === 0) {
                setFontPickerError(t('options.systemFontEmpty'));
            }
        } catch (error) {
            console.error('[VisPlayground] Failed to query local fonts:', error);
            setFontPickerError(
                error instanceof Error && error.message
                    ? error.message
                    : t('options.systemFontPermissionDenied')
            );
        } finally {
            setIsLoadingSystemFonts(false);
        }
    };

    const handleChooseSystemFont = (font: LocalFontEntry) => {
        if (fontPickerTarget === 'lyrics') {
            onCustomFontChange({
                source: 'system',
                family: font.family,
                label: font.label,
            });
        } else if (fontPickerTarget === 'subtitle') {
            onSubtitleFontFamilyChange?.(font.family);
        }
    };

    const handleUploadFontFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = '';

        if (!file || !onUploadCustomFont) {
            return;
        }

        setFontPickerError(null);
        setIsUploadingCustomFont(true);
        try {
            const result = await onUploadCustomFont(file);
            if (result.ok) {
                setIsFontPickerOpen(false);
            } else {
                setFontPickerError(result.error || (t('options.uploadFontFailed')));
            }
        } finally {
            setIsUploadingCustomFont(false);
        }
    };

    useEffect(() => {
        if (!isFontPickerOpen || !fontListRef.current) {
            return;
        }

        const updateHeight = () => {
            if (fontListRef.current) {
                setFontListHeight(fontListRef.current.clientHeight);
            }
        };

        updateHeight();
        const observer = new ResizeObserver(updateHeight);
        observer.observe(fontListRef.current);
        return () => observer.disconnect();
    }, [isFontPickerOpen]);

    useEffect(() => {
        if (!isFontPickerOpen || !fontVirtualListRef.current) {
            return;
        }

        fontVirtualListRef.current.scrollToRow({ index: 0, align: 'start', behavior: 'instant' });
    }, [filteredSystemFonts.length, fontSearchQuery, isFontPickerOpen, fontVirtualListRef]);

    const FontRow = React.useCallback(({ index, style, ariaAttributes }: {
        index: number;
        style: React.CSSProperties;
        ariaAttributes: { "aria-posinset": number; "aria-setsize": number; role: "listitem"; };
    }) => {
        const font = filteredSystemFonts[index];
        const isActive = activePickerFontFamily?.toLocaleLowerCase() === font.family.toLocaleLowerCase();

        return (
            <div style={style} {...ariaAttributes} data-settings-layout="column">
                <button
                    type="button"
                    onClick={() => handleChooseSystemFont(font)}
                    className="w-full rounded-2xl border p-4 text-left transition-all"
                    style={{
                        color: 'var(--text-primary)',
                        borderColor: isActive ? 'var(--text-accent)' : (isDaylight ? 'rgba(24,24,27,0.08)' : 'rgba(255,255,255,0.08)'),
                        backgroundColor: isActive
                            ? (isDaylight ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.08)')
                            : (isDaylight ? 'rgba(255,255,255,0.58)' : 'rgba(255,255,255,0.03)'),
                        height: FONT_ROW_HEIGHT - 8,
                        marginBottom: 8,
                    }}
                 data-settings-style='{"radius":16,"border":true,"padding":[16,16,16,16],"tone":"text"}' data-settings-layout="column">
                    <div
                        className="text-lg font-medium"
                        style={{
                            fontFamily: resolveThemeFontStack({
                                fontStyle: activePickerTheme.fontStyle,
                                fontFamily: font.family,
                            }),
                        }}
                     data-settings-style='{"font":18,"weight":500}' data-settings-layout="column">
                        {font.label}
                    </div>
                    <div className="text-xs opacity-50 mt-1" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"font":12,"tone":"muted","margin":[0,4,0,0]}' data-settings-layout="column">
                        {font.family}
                    </div>
                </button>
            </div>
        );
    }, [activePickerFontFamily, activePickerTheme.fontStyle, filteredSystemFonts, handleChooseSystemFont, isDaylight]);

    const handleSelectFontStyle = (next: Theme['fontStyle'] | 'custom') => {
        if (next === 'custom') {
            void loadSystemFonts('lyrics');
            return;
        }

        handleSelectBuiltinFont(next);
    };

    const stageBaseChange = <P extends object,>(mode: VisualizerMode, patch: P, persist?: (value:P)=>void) => {
        if (!persist) return;
        appearance.previewBase(mode,patch);
        const commit = () => {
            persist(patch);
            appearance.releaseBaseOverrides(mode,patch);
        };
        if (isDraggingSlider.current) pendingCommitRef.current = commit;
        else commit();
    };
    const handleHanabiTuningDraft = (patch: Partial<HanabiTuning>) => {
        setDraftHanabiTuning(previous => ({...previous,...patch}));
        stageBaseChange('hanabi',patch,value => {
            if (rearScope) {
                const rear = useRearStageAppearanceStore.getState();
                const bundle = rear.profile?.visual.visualizerTunings;
                rear.patch({visualizerTunings:{...bundle,hanabi:{...(bundle?.hanabi ?? DEFAULT_HANABI_TUNING),...value}}});
            } else useVisualizerSettingsStore.getState().handleSetHanabiTuning(value);
        });
    };

    /** Update draft only during slider drag; commit immediately for buttons. */
    const handleFumeTuningChange = (patch: Partial<FumeTuning>) => {
        setDraftFumeTuning(previous => ({ ...previous, ...patch }));
        stageBaseChange('fume',patch,onFumeTuningChange);
    };

    const handleCladdaghTuningChange = (patch: Partial<CladdaghTuning>) => {
        setDraftCladdaghTuning(previous => ({ ...previous, ...patch }));
        stageBaseChange('claddagh',patch,onCladdaghTuningChange);
    };

    const handleBackgroundOpacityDraft = (opacity: number) => {
        setDraftBackgroundOpacity(opacity);
        if (!isDraggingSlider.current) {
            backgroundActions?.common?.onOpacityChange?.(opacity);
        } else {
            pendingCommitRef.current = () => backgroundActions?.common?.onOpacityChange?.(opacity);
        }
    };

    const handleVisualizerOpacityDraft = (opacity: number) => {
        setDraftVisualizerOpacity(opacity);
        if (!isDraggingSlider.current) {
            onVisualizerOpacityChange?.(opacity);
        } else {
            pendingCommitRef.current = () => onVisualizerOpacityChange?.(opacity);
        }
    };

    const handleSubtitleOverlayOpacityDraft = (opacity: number) => {
        setDraftSubtitleOverlayOpacity(opacity);
        if (!isDraggingSlider.current) {
            onSubtitleOverlayOpacityChange?.(opacity);
        } else {
            pendingCommitRef.current = () => onSubtitleOverlayOpacityChange?.(opacity);
        }
    };

    const handleFontScaleDraft = (scale: number) => {
        setDraftFontScale(scale);
        if (!isDraggingSlider.current) {
            onFontScaleChange(scale);
        } else {
            pendingCommitRef.current = () => onFontScaleChange(scale);
        }
    };

    const handleSubtitleFontScaleDraft = (scale: number) => {
        setDraftSubtitleFontScale(scale);
        if (!isDraggingSlider.current) {
            onSubtitleFontScaleChange?.(scale);
        } else {
            pendingCommitRef.current = () => onSubtitleFontScaleChange?.(scale);
        }
    };

    const handleFontWeightDraft = (weight: number | null) => {
        if (weight !== null) lastFontWeightRef.current = weight;
        setDraftFontWeight(weight);
        if (isDraggingSlider.current) {
            pendingCommitRef.current = () => onFontWeightChange(weight);
            return;
        }

        onFontWeightChange(weight);
    };

    const handleSubtitleFontWeightDraft = (weight: number | null) => {
        if (weight !== null) lastSubtitleFontWeightRef.current = weight;
        setDraftSubtitleFontWeight(weight);
        if (isDraggingSlider.current) {
            pendingCommitRef.current = () => onSubtitleFontWeightChange?.(weight);
            return;
        }

        onSubtitleFontWeightChange?.(weight);
    };

    const handleFontWeightFollowChange = (follow: boolean) => {
        handleFontWeightDraft(follow ? null : lastFontWeightRef.current);
    };

    const handleSubtitleFontWeightFollowChange = (follow: boolean) => {
        handleSubtitleFontWeightDraft(follow ? null : lastSubtitleFontWeightRef.current);
    };

    const handleClassicTuningDraft = (patch: Partial<ClassicTuning>) => {
        setDraftClassicTuning(prev => ({ ...prev, ...patch }));
        stageBaseChange('classic',patch,onClassicTuningChange);
    };

    const handlePartitaTuningDraft = (patch: Partial<PartitaTuning>) => {
        const nextTuning = resolvePartitaTuningPatch(draftPartitaTuning, patch);
        setDraftPartitaTuning(nextTuning);
        if (!isDraggingSlider.current) {
            onPartitaTuningChange?.(nextTuning);
        } else {
            pendingCommitRef.current = () => onPartitaTuningChange?.(nextTuning);
        }
    };

    const handleTiltTuningDraft = (patch: Partial<TiltTuning>) => {
        setDraftTiltTuning(prev => ({ ...prev, ...patch }));
        if (!isDraggingSlider.current) {
            onTiltTuningChange?.(patch);
        } else {
            pendingCommitRef.current = () => onTiltTuningChange?.(patch);
        }
    };

    const handleDioramaTuningDraft = (patch: Partial<DioramaTuning>) => {
        setDraftDioramaTuning(prev => ({ ...prev, ...patch }));
        stageBaseChange('diorama',patch,onDioramaTuningChange);
    };

    const handleMonetBackgroundTuningDraft = (patch: Partial<MonetBackgroundTuning>) => {
        const next = { ...draftMonetBackgroundTuning, ...patch };
        setDraftMonetBackgroundTuning(next);
        if (!isDraggingSlider.current) {
            backgroundActions?.monet?.onTuningChange?.(patch);
        } else {
            pendingCommitRef.current = () => backgroundActions?.monet?.onTuningChange?.(patch);
        }
    };

    const handleNomandBackgroundTuningDraft = (patch: Partial<NomandBackgroundTuning>) => {
        const next = { ...draftNomandBackgroundTuning, ...patch };
        setDraftNomandBackgroundTuning(next);
        if (!isDraggingSlider.current) {
            backgroundActions?.nomand?.onTuningChange?.(patch);
        } else {
            pendingCommitRef.current = () => backgroundActions?.nomand?.onTuningChange?.(patch);
        }
    };

    const handleLatentBackgroundTuningDraft = (patch: Partial<LatentBackgroundTuning>) => {
        setDraftLatentBackgroundTuning(prev => ({ ...prev, ...patch }));
        if (!isDraggingSlider.current) {
            backgroundActions?.latent?.onTuningChange?.(patch);
        } else {
            pendingCommitRef.current = () => backgroundActions?.latent?.onTuningChange?.(patch);
        }
    };

    const handleMonetTuningDraft = (patch: Partial<MonetTuning>) => {
        const next = { ...draftMonetTuning, ...patch };
        setDraftMonetTuning(next);
        if (!isDraggingSlider.current) {
            onMonetTuningChange?.(patch);
        } else {
            pendingCommitRef.current = () => onMonetTuningChange?.(patch);
        }
    };

    const handlePendoloTuningDraft = (patch: Partial<PendoloTuning>) => {
        const next = { ...draftPendoloTuning, ...patch };
        setDraftPendoloTuning(next);
        stageBaseChange('pendolo',patch,onPendoloTuningChange);
    };

    const handleSonnetTuningDraft = (patch: Partial<SonnetTuning>) => {
        const next = { ...draftSonnetTuning, ...patch };
        setDraftSonnetTuning(next);
        if (!isDraggingSlider.current) {
            onSonnetTuningChange?.(patch);
        } else {
            pendingCommitRef.current = () => onSonnetTuningChange?.(patch);
        }
    };

    const handleTemperaTuningDraft = (patch: Partial<TemperaTuning>) => {
        const next = { ...draftTemperaTuning, ...patch };
        setDraftTemperaTuning(next);
        stageBaseChange('tempera',patch,onTemperaTuningChange);
    };

    const handleLumiereTuningDraft = (patch: Partial<LumiereTuning>) => {
        setDraftLumiereTuning(prev => ({ ...prev, ...patch }));
        stageBaseChange('lumiere',patch,onLumiereTuningChange);
    };
    const handleNebbiaTuningDraft = (patch: Partial<NebbiaTuning>) => {
        setDraftNebbiaTuning(prev => ({ ...prev, ...patch }));
        stageBaseChange('nebbia',patch,onNebbiaTuningChange);
    };
    const handleMachiTuningDraft = (patch: Partial<MachiTuning>) => {
        setDraftMachiTuning(prev => ({ ...prev, ...patch }));
        if(rearScope && isDraggingSlider.current)onMachiRearPreview?.(patch);
        stageBaseChange('machi',patch,onMachiTuningChange);
    };
    const handleMetaphorTuningDraft = (patch: Partial<MetaphorTuning>) => {
        setDraftMetaphorTuning(prev => ({ ...prev, ...patch }));
        stageBaseChange('metaphor',patch,onMetaphorTuningChange);
    };
    const handleMiroTuningDraft=(patch:Partial<MiroTuning>)=>{
        setDraftMiroTuning(prev=>mergeMiroTuning(prev,patch));
        if(!isDraggingSlider.current)onMiroTuningChange(patch);else pendingCommitRef.current=()=>onMiroTuningChange(patch);
    };
    const handleTuneTuningDraft = (patch: Partial<TuneTuning>) => {
        setDraftTuneTuning(prev => ({ ...prev, ...patch }));
        if (!isDraggingSlider.current) {
            onTuneTuningChange?.(patch);
        } else {
            pendingCommitRef.current = () => onTuneTuningChange?.(patch);
        }
    };

    const handleResetSubtitleSettings = () => {
        setDraftSubtitleOverlayOpacity(0.6);
        setDraftSubtitleFontScale(1);
        onToggleHideTranslationSubtitle?.(false);
        if (onSubtitleContentModeChange) {
            onSubtitleContentModeChange('translation');
        } else {
            onToggleShowSubtitleTranslation?.(true);
        }
        onSubtitleOverlayLayoutChange?.('translation');
        onToggleSubtitleOverlayBackground?.(true);
        onToggleSubtitleUpcomingLyricsBlur?.(true);
        onToggleShowHarmonySubtitle?.(true);
        onToggleHarmonySubtitleBackground?.(true);
        onSubtitleOverlayOpacityChange?.(0.6);
        onSubtitleFontScaleChange?.(1);
        onSubtitleFontInheritsLyricsChange?.(true);
        onSubtitleFontStyleChange?.('sans');
        setDraftSubtitleFontWeight(null);
        onSubtitleFontWeightChange?.(null);
        onSubtitleFontFamilyChange?.(null);
        onSubtitleFontFallbackFamiliesChange?.([]);
    };

    const handleResetCommonSettings = () => {
        setDraftFontScale(1);
        setDraftFontWeight(null);
        setDraftVisualizerOpacity(1);
        onCustomFontChange(null);
        onFontFallbackFamiliesChange?.([]);
        onFontStyleChange('sans');
        onFontScaleChange(1);
        onFontWeightChange(null);
        onVisualizerOpacityChange?.(1);
    };

    /** Mark slider drag start so onChange only updates local draft. */
    const handleSliderPointerDown = useCallback(() => {
        isDraggingSlider.current = true;
    }, []);

    /** Commit pending draft value to persistent store on slider release. */
    const handleSliderCommit = useCallback(() => {
        if (!isDraggingSlider.current) return;
        isDraggingSlider.current = false;
        pendingCommitRef.current?.();
        pendingCommitRef.current = null;
    }, []);
    const draftBackgroundConfig: VisualizerBackgroundConfig = {
        ...backgroundConfig,
        common: {
            ...backgroundConfig?.common,
            opacity: draftBackgroundOpacity,
        },
        monet: {
            ...backgroundConfig?.monet,
            tuning: draftMonetBackgroundTuning,
        },
        nomand: {
            ...backgroundConfig?.nomand,
            tuning: draftNomandBackgroundTuning,
        },
        latent: {
            ...backgroundConfig?.latent,
            tuning: draftLatentBackgroundTuning,
        },
    };
    // One source for the original web preview and the isolated Android document.
    // Lyrics, artwork fixtures and the per-frame clock stay inside the renderer.
    const editorStage: EditorStageConfig = {
        ...(workshopPreview ? {workshopPreview} : {}),
        label: modeLabel, caption: NATIVE_FIRST ? (previewSong && liveAnchor.song === previewSong ? '当前歌曲预览' : '示例预览') : t('ui.livePreview'), text: previewPlaceholderId,
        ...(NATIVE_FIRST && previewSong && liveAnchor.song === previewSong ? {
            live: {lines:previewLyrics?.lines ?? [], title:previewSong.name, coverUrl:previewCover ?? undefined,
                seconds:liveAnchor.seconds, clockMs:liveAnchor.clockMs, playing:previewPlaying},
        } : {}),
        paused: isPreviewPaused, rear: rearScope,
        props: {
            showText: true, isPreviewMode: true,
            mode: visualizerMode,
            theme: previewTheme,
            subtitleTheme: previewSubtitleTheme,
            isDaylight,
            staticMode,
            visualizerOpacity: draftVisualizerOpacity,
            background: draftBackgroundConfig,
            lyricsFontScale: normalizedFontScale,
            subtitleFontScale: normalizedSubtitleFontScale,
            subtitleOverlayOpacity: draftSubtitleOverlayOpacity,
            subtitleOverlayBackground,
            subtitleUpcomingLyricsBlur,
            showHarmonySubtitle,
            harmonySubtitleBackground,
            hideTranslationSubtitle,
            showSubtitleTranslation,
            subtitleContentMode: resolvedSubtitleContentMode,
            subtitleOverlayLayout,
            visualizerTunings: applyStageProTuning(visualizerMode, draftVisualizerTunings, appearance.params),
            stageProModulation: stageProModulation(visualizerMode, appearance.params),
            cappellaCustomEmojiImages,
            cappellaCustomAvatarImages,
            monetPortraitImage,
            seed: getVisualizerScopedSeed(visualizerMode, 'vis-playground'),
        },
    };
    const draftBackgroundActions: VisualizerBackgroundActions = {
        ...backgroundActions,
        common: {
            ...backgroundActions?.common,
            onOpacityChange: handleBackgroundOpacityDraft,
        },
        monet: {
            ...backgroundActions?.monet,
            onTuningChange: handleMonetBackgroundTuningDraft,
            onResetTuning: () => {
                setDraftMonetBackgroundTuning(DEFAULT_MONET_BACKGROUND_TUNING);
                backgroundActions?.monet?.onResetTuning?.();
            },
        },
        nomand: {
            ...backgroundActions?.nomand,
            onTuningChange: handleNomandBackgroundTuningDraft,
            onResetTuning: () => {
                setDraftNomandBackgroundTuning(DEFAULT_NOMAND_BACKGROUND_TUNING);
                backgroundActions?.nomand?.onResetTuning?.();
            },
        },
        latent: {
            ...backgroundActions?.latent,
            onTuningChange: handleLatentBackgroundTuningDraft,
            onResetTuning: () => {
                setDraftLatentBackgroundTuning(DEFAULT_LATENT_BACKGROUND_TUNING);
                backgroundActions?.latent?.onResetTuning?.();
            },
        },
    };

    // Exactly one preview slot. Reuse the existing renderer contract and clock.
    const stagePreview = (
        <div data-folia-stage-preview="true" data-settings-style={rearScope?'{"preview":"rear-stage"}':'{"preview":"stage"}'}
                        data-ty-editor-color={previewTheme.backgroundColor}
                        data-ty-editor-scene={visualizerMode + '/' + previewPlaceholderId}
                        data-ty-editor-stage={NATIVE_FIRST ? JSON.stringify(editorStage) : undefined} style={{contain:'layout paint',isolation:'isolate',...(rearScope?{aspectRatio:'976 / 596'}:{})}} className={'relative '+(rearScope?'':'min-h-[320px] ')+'overflow-hidden rounded-[28px] border border-white/10 bg-black/20'} data-settings-layout="card">
                        <div className="absolute left-4 top-4 z-20 inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/25 px-3 py-1.5 text-xs uppercase tracking-[0.22em] backdrop-blur-md" style={{ color: 'rgba(255,255,255,0.78)' }} data-settings-style='{"align":"center","gap":8,"radius":64,"border":true,"fill":true,"font":12,"padding":[12,6,12,6]}' data-settings-layout="row">
                            <Sparkles size={13} />
                            <span data-settings-layout="wrap">{t('ui.livePreview')}</span>
                        </div>
                        <div className="absolute right-4 top-4 z-20 rounded-full border border-white/10 bg-black/25 px-3 py-1.5 text-xs backdrop-blur-md" style={{ color: 'rgba(255,255,255,0.78)' }} data-settings-style='{"radius":64,"border":true,"fill":true,"font":12,"padding":[12,6,12,6]}' data-settings-layout="card">
                            {modeLabel}
                        </div>

                        <div ref={previewCanvas} className="absolute inset-0" data-settings-layout="column">
                            {previewReady&&previewVisible&&(!rearScope||rearPreviewArea)&&<VisualizerRenderer
                                {...editorStage.props}
                                sceneOwner={rearScope ? 'rear-editor' : 'stage-editor'} key={visualizerMode}
                                rearSafeArea={rearScope?rearPreviewArea:undefined}
                                currentTime={currentTime}
                                currentLineIndex={currentLineIndex}
                                lines={previewPlaceholder.lines}
                                audioPower={audioPower}
                                audioBands={audioBands}
                                songTitle={previewPlaceholder.title}
                                coverUrl={previewPlaceholder.coverUrl}
                                onMonetTuningChange={handleMonetTuningDraft}
                            />}
                        </div>
                        <VisPlaygroundPreviewHotspots
                            activeSection={activeEditSection}
                            onSectionChange={setActiveEditSection}
                            theme={previewTheme}
                            labels={hotspotLabels}
                        />
                        <button
                            type="button"
                            onClick={(event) => {
                                event.stopPropagation();
                                setIsPreviewPaused(previous => !previous);
                            }}
                            aria-label={t(isPreviewPaused ? 'options.resumePreview' : 'options.pausePreview')}
                            title={t(isPreviewPaused ? 'options.resumePreview' : 'options.pausePreview')}
                            className="absolute bottom-4 right-4 z-40 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white shadow-lg backdrop-blur-md transition-colors hover:bg-black/65 focus:outline-none focus:ring-2 focus:ring-white/70"
                         data-settings-style='{"align":"center","center":true,"height":40,"width":40,"radius":64,"border":true,"fill":true}' data-settings-layout="row">
                            {isPreviewPaused ? <Play size={17} fill="currentColor" /> : <Pause size={17} fill="currentColor" />}
                        </button>
                    </div>
    );

    return (
        <motion.div ref={previewRoot}
            initial={NATIVE_FIRST||presentation==='page'?false:{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            data-stage-presentation={presentation}
            className={presentation==='page'?"ty-rear-stage-editor":"fixed inset-0 z-[140] backdrop-blur-xl p-3 sm:p-5"}
            style={presentation==='page'?undefined:{ backgroundColor: overlayBackground }}
            onClick={onClose}
         data-settings-style='{"padding":[12,12,12,12]}' data-settings-layout="column">
            <motion.div
                initial={NATIVE_FIRST||presentation==='page'?false:{ opacity: 0, y: 18, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 18, scale: 0.98 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                onClick={(event) => event.stopPropagation()}
                data-ponder="vis-playground"
                className={`mx-auto flex h-full max-w-[1600px] flex-col overflow-hidden rounded-[32px] border ${borderColor} ${glassBg} shadow-[0_24px_80px_rgba(0,0,0,0.28)]`}
             data-settings-style='{"radius":32,"border":true}' data-settings-layout="card">
                {presentation!=='page'&&<div className={`flex items-center justify-between border-b px-4 py-4 sm:px-6 ${isDaylight ? 'border-black/10' : 'border-white/10'}`} data-settings-style='{"align":"between","divider":true,"padding":[16,16,16,16]}' data-settings-layout="row">
                    <div className="flex items-center gap-3 min-w-0" data-settings-style='{"align":"center","gap":12,"grow":true}' data-settings-layout="row">
                        <button
                            type="button"
                            onClick={onClose}
                            className={`h-10 w-10 rounded-full border flex items-center justify-center transition-colors ${isDaylight ? 'border-black/10 bg-black/[0.035] hover:bg-black/[0.07]' : 'border-white/10 bg-white/5 hover:bg-white/10'}`}
                            style={{ color: isDaylight ? '#213E34' : 'var(--text-primary)' }}
                         data-settings-style='{"align":"center","center":true,"height":40,"width":40,"radius":64,"border":true}' data-settings-layout="row">
                            <ChevronLeft size={18} />
                        </button>
                        <div className="min-w-0" data-settings-layout="column">
                            <div className="text-lg sm:text-xl font-semibold truncate" style={{ color: isDaylight ? '#213E34' : 'var(--text-primary)' }} data-settings-style='{"font":18,"weight":600}' data-settings-layout="column">
                                {t('options.lyricsStyleSettings')}
                            </div>
                        </div>
                    </div>
                </div>}

                <div data-settings-page-body data-settings-layout="column" data-settings-style='{"padding":[18,0,18,0],"gap":16}' className="ty-stage-editor-content grid min-h-0 flex-1 gap-4 p-4 sm:p-6 lg:grid-cols-[minmax(0,1.25fr)_360px]">
                    {!tuningPreviewInline && stagePreview}

                    {onOpenTheme&&<button type="button" className="ty-stage-theme-entry ty-settings-card ty-settings-row" onClick={onOpenTheme} data-settings-style='{"gap":12,"padding":[14,8,14,8],"minHeight":48,"border":true,"radius":14,"align":"center"}' data-settings-layout="row">
                        <Palette size={20}/><span className="ty-settings-row-copy" data-settings-style='{"gap":4,"grow":true}' data-settings-layout="column"><strong data-settings-layout="wrap">{t('rearAppearance.theme')}</strong></span><ChevronRight size={20}/>
                    </button>}
                    <VisPlaygroundSettingsPanel
                        readOnlyExternalTunings={rearScope}
                        machiRearScene={machiRearScene}
                        onMachiRearRecalibrate={onMachiRearRecalibrate}
                        activeSection={activeEditSection}
                        onSectionChange={setActiveEditSection}
                        t={t}
                        isDaylight={chromeDaylight}
                        theme={settingsChromeTheme}
                        visualizerMode={visualizerMode}
                        visualizerEntry={visualizerEntry}
                        blockedStageMode={blockedStageMode}
                        additionalBlockedStageMode={additionalBlockedStageMode}
                        blockedStageHint={blockedStageHint}
                        onVisualizerModeChange={mode=>{if(mode!==blockedStageMode&&mode!==additionalBlockedStageMode)(appearance.enabled ? appearance.selectStyle : onVisualizerModeChange)?.(mode);}}
                        stageModePicker={<StageModePicker stage={appearance} t={t}/>}
                        workshopScreen={appearance.enabled ? appearance.screen : undefined}
                        workshopManual={appearance.mode === 'fixed'}
                        onOpenWorkshop={appearance.enabled ? appearance.openWorkshop : undefined}
                        stageAppearanceTools={<StageAppearanceTools stage={{...appearance,open:(target) => appearance.open(target,
                            target === 'presets' ? captureOrdinaryStageTuning(visualizerMode,
                                draftVisualizerTunings[visualizerMode as keyof typeof draftVisualizerTunings]) : undefined)}} previewSlot={tuningPreviewInline ? stagePreview : undefined}/>}
                        onResetVisualizerTuning={handleResetVisualizerTuning}
                        controlCardBg={controlCardBg}
                        rangeInputClass={rangeInputClass}
                        backgroundConfig={draftBackgroundConfig}
                        backgroundActions={draftBackgroundActions}
                        previewPlaceholderId={previewPlaceholderId}
                        previewPlaceholderOptions={[
                            { value: 'default', label: t('options.previewTextDefault') },
                            { value: 'reserved', label: t('options.previewTextReserved') },
                        ]}
                        onPreviewPlaceholderChange={setPreviewPlaceholderId}
                        visualizerOpacity={draftVisualizerOpacity}
                        onVisualizerOpacityChange={handleVisualizerOpacityDraft}
                        fontStyleValue={customFontFamily ? 'custom' : fontStyle}
                        builtinFontOptions={builtinFontOptions}
                        fontStyleOptions={fontStyleOptions}
                        subtitleFontStyleOptions={subtitleFontStyleOptions}
                        onFontStyleChange={handleSelectFontStyle}
                        fontScale={normalizedFontScale}
                        fontScaleOptions={FONT_SCALE_OPTIONS}
                        onFontScaleChange={handleFontScaleDraft}
                        subtitleFontScale={normalizedSubtitleFontScale}
                        onSubtitleFontScaleChange={handleSubtitleFontScaleDraft}
                        fontWeight={draftFontWeight}
                        fontWeightOptions={fontWeightOptions}
                        onFontWeightChange={handleFontWeightDraft}
                        onFontWeightFollowChange={handleFontWeightFollowChange}
                        onResetCommonSettings={handleResetCommonSettings}
                        classicTuning={appearance.effectiveBase('classic',draftClassicTuning)}
                        onClassicTuningChange={handleClassicTuningDraft}
                        partitaTuning={resolvedPartitaTuning}
                        onPartitaTuningChange={handlePartitaTuningDraft}
                        fumeTuning={appearance.effectiveBase('fume',resolvedFumeTuning)}
                        onFumeTuningChange={handleFumeTuningChange}
                        claddaghTuning={appearance.effectiveBase('claddagh',draftCladdaghTuning)}
                        onCladdaghTuningChange={handleCladdaghTuningChange}
                        cappellaTuning={cappellaTuning}
                        cappellaCustomEmojiImages={cappellaCustomEmojiImages}
                        onCappellaTuningChange={onCappellaTuningChange}
                        isLoadingCappellaCustomEmojiPack={isLoadingCappellaCustomEmojiPack}
                        onImportCappellaCustomEmojiPack={onImportCappellaCustomEmojiPack}
                        onClearCappellaCustomEmojiPack={onClearCappellaCustomEmojiPack}
                        cappellaCustomAvatarImages={cappellaCustomAvatarImages}
                        onImportCappellaCustomAvatar={onImportCappellaCustomAvatar}
                        onClearCappellaCustomAvatar={onClearCappellaCustomAvatar}
                        isLoadingCappellaCustomAvatarPack={isLoadingCappellaCustomAvatarPack}
                        tiltTuning={draftTiltTuning}
                        onTiltTuningChange={handleTiltTuningDraft}
                        dioramaTuning={appearance.effectiveBase('diorama',draftDioramaTuning)}
                        onDioramaTuningChange={handleDioramaTuningDraft}
                        monetTuning={draftMonetTuning}
                        onMonetTuningChange={handleMonetTuningDraft}
                        pendoloTuning={appearance.effectiveBase('pendolo',draftPendoloTuning)}
                        onPendoloTuningChange={handlePendoloTuningDraft}
                        sonnetTuning={draftSonnetTuning}
                        onSonnetTuningChange={handleSonnetTuningDraft}
                        temperaTuning={appearance.effectiveBase('tempera',draftTemperaTuning)}
                        onTemperaTuningChange={handleTemperaTuningDraft}
                        nebbiaTuning={appearance.effectiveBase('nebbia',draftNebbiaTuning)}
                        machiTuning={appearance.effectiveBase('machi',draftMachiTuning)}
                        metaphorTuning={appearance.effectiveBase('metaphor',draftMetaphorTuning)}
                        tuneTuning={draftTuneTuning}
                        miroTuning={draftMiroTuning}
                        onNebbiaTuningChange={handleNebbiaTuningDraft}
                        onMachiTuningChange={handleMachiTuningDraft}
                        onMetaphorTuningChange={handleMetaphorTuningDraft}
                        onTuneTuningChange={handleTuneTuningDraft}
                        onMiroTuningChange={handleMiroTuningDraft}
                        hanabiTuning={appearance.effectiveBase('hanabi',draftHanabiTuning)}
                        onHanabiTuningChange={handleHanabiTuningDraft}
                        lumiereTuning={appearance.effectiveBase('lumiere',draftLumiereTuning)}
                        onLumiereTuningChange={handleLumiereTuningDraft}
                        onResetMonetTuning={onResetMonetTuning}
                        monetPortraitImage={monetPortraitImage}
                        onUploadMonetPortraitImage={onUploadMonetPortraitImage}
                        onClearMonetPortraitImage={onClearMonetPortraitImage}
                        isLoadingMonetPortraitImage={isLoadingMonetPortraitImage}
                        hideTranslationSubtitle={hideTranslationSubtitle}
                        onToggleHideTranslationSubtitle={onToggleHideTranslationSubtitle}
                        onToggleShowSubtitleTranslation={onToggleShowSubtitleTranslation}
                        subtitleContentMode={resolvedSubtitleContentMode}
                        onSubtitleContentModeChange={onSubtitleContentModeChange}
                        subtitleOverlayLayout={subtitleOverlayLayout}
                        onSubtitleOverlayLayoutChange={onSubtitleOverlayLayoutChange}
                        subtitleOverlayOpacity={draftSubtitleOverlayOpacity}
                        onSubtitleOverlayOpacityChange={handleSubtitleOverlayOpacityDraft}
                        subtitleOverlayBackground={subtitleOverlayBackground}
                        onToggleSubtitleOverlayBackground={onToggleSubtitleOverlayBackground}
                        subtitleUpcomingLyricsBlur={subtitleUpcomingLyricsBlur}
                        onToggleSubtitleUpcomingLyricsBlur={onToggleSubtitleUpcomingLyricsBlur}
                        showHarmonySubtitle={showHarmonySubtitle}
                        onToggleShowHarmonySubtitle={onToggleShowHarmonySubtitle}
                        harmonySubtitleBackground={harmonySubtitleBackground}
                        onToggleHarmonySubtitleBackground={onToggleHarmonySubtitleBackground}
                        subtitleFontInheritsLyrics={subtitleFontInheritsLyrics}
                        onSubtitleFontInheritsLyricsChange={onSubtitleFontInheritsLyricsChange}
                        subtitleFontStyle={subtitleFontStyle}
                        subtitleFontWeight={draftSubtitleFontWeight}
                        onSubtitleFontWeightChange={handleSubtitleFontWeightDraft}
                        onSubtitleFontWeightFollowChange={handleSubtitleFontWeightFollowChange}
                        onSubtitleFontStyleChange={onSubtitleFontStyleChange}
                        subtitleFontFamily={subtitleFontFamily}
                        onSubtitleFontFamilyChange={onSubtitleFontFamilyChange}
                        subtitleFontFallbackFamilies={subtitleFontFallbackFamilies}
                        onSubtitleFontFallbackFamiliesChange={onSubtitleFontFallbackFamiliesChange}
                        onOpenSubtitleFontPicker={() => loadSystemFonts('subtitle')}
                        onResetSubtitleSettings={handleResetSubtitleSettings}
                        onSliderPointerDown={handleSliderPointerDown}
                        onSliderCommit={handleSliderCommit}
                    />
                </div>

                {isFontPickerOpen && (
                    <div className="absolute inset-0 z-30 bg-black/45 backdrop-blur-md p-4 sm:p-6" data-settings-style='{"fill":true,"padding":[16,16,16,16]}' data-settings-layout="column">
                        <div className={`mx-auto flex h-full max-w-2xl flex-col overflow-hidden rounded-[28px] border ${borderColor} ${glassBg} shadow-[0_24px_80px_rgba(0,0,0,0.32)]`} data-settings-style='{"radius":28,"border":true}' data-settings-layout="card">
                            <div className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-4" data-settings-style='{"align":"between","gap":16,"divider":true,"padding":[20,16,20,16]}' data-settings-layout="row">
                                <div className="min-w-0" data-settings-style='{"grow":true}' data-settings-layout="column">
                                    <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }} data-settings-style='{"font":14,"weight":500,"tone":"text"}' data-settings-layout="column">
                                        {shouldShowUploadedFontFallback
                                            ? t('options.uploadCustomFont')
                                            : t('options.chooseSystemFont')}
                                    </div>
                                    <div className="text-xs opacity-50 mt-1" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"font":12,"tone":"muted","margin":[0,4,0,0]}' data-settings-layout="column">
                                        {shouldShowUploadedFontFallback
                                            ? (t('options.uploadCustomFontDesc'))
                                            : (t('options.chooseSystemFontDesc'))}
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setIsFontPickerOpen(false)}
                                    className="h-10 w-10 rounded-full border border-white/10 bg-white/5 flex items-center justify-center transition-colors hover:bg-white/10"
                                    style={{ color: 'var(--text-primary)' }}
                                 data-settings-style='{"align":"center","center":true,"height":40,"width":40,"radius":64,"border":true,"fill":true,"tone":"text"}' data-settings-layout="row">
                                    <X size={18} />
                                </button>
                            </div>

                            {!shouldShowUploadedFontFallback && (
                                <div className="border-b border-white/10 px-5 py-4" data-settings-style='{"divider":true,"padding":[20,16,20,16]}' data-settings-layout="column">
                                    <label className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 px-4 py-3" data-settings-style='{"align":"center","gap":12,"radius":16,"border":true,"fill":true,"padding":[16,12,16,12]}' data-settings-layout="row">
                                        <Search size={16} style={{ color: 'var(--text-secondary)' }} />
                                        <input
                                            type="text"
                                            value={fontSearchQuery}
                                            onChange={(event) => setFontSearchQuery(event.target.value)}
                                            placeholder={t('options.searchSystemFont')}
                                            className="w-full bg-transparent text-sm outline-none placeholder:opacity-40"
                                            style={{ color: 'var(--text-primary)' }}
                                         data-settings-style='{"font":14,"tone":"text"}' data-settings-layout="column"/>
                                    </label>
                                </div>
                            )}

                            <div ref={fontListRef} className="min-h-0 flex-1 overflow-hidden p-5" data-settings-style='{"grow":true,"minHeight":0,"padding":[20,20,20,20]}' data-settings-layout="column">
                                {shouldShowUploadedFontFallback ? (
                                    <div className="space-y-4" data-settings-style='{"gap":16}' data-settings-layout="column">
                                        <input
                                            ref={fontUploadInputRef}
                                            type="file"
                                            accept=".woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf,application/font-woff,application/font-woff2,application/x-font-ttf,application/x-font-otf,application/vnd.ms-opentype"
                                            className="hidden"
                                            onChange={handleUploadFontFile}
                                         data-settings-layout="column"/>
                                        <div className="rounded-2xl border border-white/10 bg-white/5 p-4" data-settings-style='{"radius":16,"border":true,"fill":true,"padding":[16,16,16,16]}' data-settings-layout="card">
                                            <div className="text-xs opacity-50" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"font":12,"tone":"muted"}' data-settings-layout="column">
                                                {t('options.currentFont')}
                                            </div>
                                            <div className="mt-1 text-base font-medium" style={{ color: 'var(--text-primary)' }} data-settings-style='{"font":16,"weight":500,"margin":[0,4,0,0],"tone":"text"}' data-settings-layout="column">
                                                {fontPickerTarget === 'subtitle'
                                                    ? (subtitleFontFamily || t('options.systemFontInactive'))
                                                    : (customFontFamily
                                                        ? currentFontLabel
                                                        : t('options.systemFontInactive'))}
                                            </div>
                                            <div className="mt-1 text-xs opacity-50" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"font":12,"tone":"muted","margin":[0,4,0,0]}' data-settings-layout="column">
                                                {fontPickerTarget === 'subtitle'
                                                    ? (subtitleFontFallbackFamilies.length > 0 ? subtitleFontFallbackFamilies.join(', ') : t('options.fontFallbackEmpty'))
                                                    : (fontFallbackFamilies.length > 0 ? fontFallbackFamilies.join(', ') : t('options.fontFallbackEmpty'))}
                                            </div>
                                        </div>
                                        <FontFallbackStackControl
                                            label={t('options.fontFallbackFamilies')}
                                            value={fontPickerTarget === 'subtitle' ? subtitleFontFallbackFamilies : fontFallbackFamilies}
                                            onChange={fontPickerTarget === 'subtitle' ? onSubtitleFontFallbackFamiliesChange : onFontFallbackFamiliesChange}
                                            theme={activePickerTheme}
                                            placeholder={t('options.fontFallbackFamiliesPlaceholder') || 'Songti SC, SimSun, serif'}
                                        />
                                        {fontPickerError && (
                                            <div className="rounded-2xl border border-red-500/20 bg-red-500/10 p-4 text-sm leading-6 text-red-200" data-settings-style='{"radius":16,"border":true,"font":14,"tone":"danger","padding":[16,16,16,16]}' data-settings-layout="card">
                                                {fontPickerError}
                                            </div>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => fontUploadInputRef.current?.click()}
                                            disabled={isUploadingCustomFont}
                                            className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-white px-4 text-sm font-semibold text-zinc-950 transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-45"
                                         data-settings-style='{"align":"center","center":true,"height":48,"gap":8,"radius":16,"font":14,"weight":600,"padding":[16,0,16,0]}' data-settings-layout="row">
                                            {isUploadingCustomFont ? (
                                                <Loader2 size={17} className="animate-spin" />
                                            ) : (
                                                <Upload size={17} />
                                            )}
                                            {isUploadingCustomFont
                                                ? (t('options.uploadingCustomFont'))
                                                : t('options.uploadCustomFont')}
                                        </button>
                                        {activePickerFontFamily && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    if (fontPickerTarget === 'subtitle') {
                                                        onSubtitleFontFamilyChange?.(null);
                                                    } else {
                                                        onCustomFontChange(null);
                                                    }
                                                    setFontPickerTarget('none');
                                                }}
                                                className="flex h-11 w-full items-center justify-center rounded-2xl border border-white/10 bg-white/5 px-4 text-sm font-medium transition hover:bg-white/10"
                                                style={{ color: 'var(--text-primary)' }}
                                             data-settings-style='{"align":"center","center":true,"height":44,"radius":16,"border":true,"fill":true,"font":14,"weight":500,"padding":[16,0,16,0],"tone":"text"}' data-settings-layout="row">
                                                {t('options.clearSystemFont')}
                                            </button>
                                        )}
                                    </div>
                                ) : isLoadingSystemFonts ? (
                                    <div className="h-full flex items-center justify-center text-sm gap-3" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"align":"center","center":true,"font":14,"gap":12,"tone":"muted"}' data-settings-layout="row">
                                        <Loader2 size={18} className="animate-spin" />
                                        <span data-settings-layout="wrap">{t('options.loadingSystemFonts')}</span>
                                    </div>
                                ) : fontPickerError ? (
                                    <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-sm leading-6" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"radius":16,"border":true,"fill":true,"font":14,"padding":[16,16,16,16],"tone":"muted"}' data-settings-layout="card">
                                        {fontPickerError}
                                    </div>
                                ) : filteredSystemFonts.length === 0 ? (
                                    <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-sm leading-6" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"radius":16,"border":true,"fill":true,"font":14,"padding":[16,16,16,16],"tone":"muted"}' data-settings-layout="card">
                                        {t('options.systemFontNoResults')}
                                    </div>
                                ) : (
                                    <div className="flex h-full min-h-0 flex-col gap-4" data-settings-style='{"minHeight":0,"gap":16}' data-settings-layout="column">
                                        <div className="rounded-2xl border border-white/10 bg-white/5 p-4" data-settings-style='{"radius":16,"border":true,"fill":true,"padding":[16,16,16,16]}' data-settings-layout="card">
                                            <div className="text-xs opacity-50" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"font":12,"tone":"muted"}' data-settings-layout="column">
                                                {t('options.currentFont')}
                                            </div>
                                            <div className="mt-1 text-base font-medium" style={{ color: 'var(--text-primary)' }} data-settings-style='{"font":16,"weight":500,"margin":[0,4,0,0],"tone":"text"}' data-settings-layout="column">
                                                {fontPickerTarget === 'subtitle'
                                                    ? (subtitleFontFamily || t('options.systemFontInactive'))
                                                    : (customFontFamily
                                                        ? currentFontLabel
                                                        : t('options.systemFontInactive'))}
                                            </div>
                                            <div className="mt-1 text-xs opacity-50" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"font":12,"tone":"muted","margin":[0,4,0,0]}' data-settings-layout="column">
                                                {fontPickerTarget === 'subtitle'
                                                    ? (subtitleFontFallbackFamilies.length > 0 ? subtitleFontFallbackFamilies.join(', ') : t('options.fontFallbackEmpty'))
                                                    : (fontFallbackFamilies.length > 0 ? fontFallbackFamilies.join(', ') : t('options.fontFallbackEmpty'))}
                                            </div>
                                        </div>
                                        <FontFallbackStackControl
                                            label={t('options.fontFallbackFamilies')}
                                            value={fontPickerTarget === 'subtitle' ? subtitleFontFallbackFamilies : fontFallbackFamilies}
                                            onChange={fontPickerTarget === 'subtitle' ? onSubtitleFontFallbackFamiliesChange : onFontFallbackFamiliesChange}
                                            theme={activePickerTheme}
                                            placeholder={t('options.fontFallbackFamiliesPlaceholder') || 'Songti SC, SimSun, serif'}
                                        />
                                        <div className="min-h-0 flex-1" data-settings-style='{"grow":true,"minHeight":0}' data-settings-layout="column">
                                            <List
                                                listRef={fontVirtualListRef}
                                                rowCount={filteredSystemFonts.length}
                                                rowHeight={FONT_ROW_HEIGHT}
                                                rowComponent={FontRow}
                                                rowProps={{}}
                                                overscanCount={6}
                                                className="custom-scrollbar"
                                                style={{ height: Math.max(160, fontListHeight - 168), width: '100%' }}
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                )}
            </motion.div>
        </motion.div>
    );
};

export default VisPlayground;
