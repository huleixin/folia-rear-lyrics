import { islandStyles } from '../../../services/interfaceAppearance';
import { useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import { useNativeSettingsDocument } from '../../../hooks/useNativeSettingsDocument';
import { chromeNative } from '../../../services/nativeChrome';
import { useSettingsModalStore } from '../../../stores/useSettingsModalStore';
import { useThemeSettingsStore } from '../../../stores/useThemeSettingsStore';
import { useMotionSettingsStore } from '../../../stores/useMotionSettingsStore';
import { useAndroidLayoutSettingsStore } from '../../../stores/useAndroidLayoutSettingsStore';
import { usePlaybackEntryViewStore } from '../../../stores/usePlaybackEntryViewStore';
import { setStatusMessage } from '../../../stores/useStatusMessageStore';
import { interfaceThemes } from '../../../theme/interfaceThemes.generated';
import { resolveSettingsOverlayBacking } from '../../../utils/nativeShellState';
import { handleSettingsPaneBack } from './settingsSplitNavigation';
import { createFlowBuilder, hintOf, toFlow } from './flow/flowBuilder';
import type { NativeSettingsFlowNode } from '../../../types/nativeSettingsDocument';

const supported = new Set(['interfaceAppearance', 'dockStyle', 'playbackEntryView', 'graphicsMotion',
    'languageSettings', 'androidPhoneFit', 'mobilePlaybackHelp']);
export const supportsDirectSettings = (scopes: readonly string[]) =>
    scopes.length > 0 && scopes.every(scope => supported.has(scope));

// Bind only the preferences shown in these catalog sections. No SettingsModal, preview renderer,
// portal or semantic form is mounted. The existing flow protocol also handles search deep links.
export function DirectSettings({ scopes, onClose }: { scopes: readonly string[]; onClose: () => void }) {
    const { t, i18n } = useTranslation();
    const route = useSettingsModalStore(s => s.settingsModalState);
    const lang = useSettingsModalStore(s => s.appLanguagePreference);
    const [theme, mode, dock, floating, custom] = useThemeSettingsStore(useShallow(s =>
        [s.interfaceTheme, s.interfaceAppearance, s.dockStyle, s.islandStyle, s.customInterfaceTheme] as const));
    const entry = usePlaybackEntryViewStore(s => s.playbackEntryView);
    const [follow, reduced, surfaces] = useMotionSettingsStore(useShallow(s =>
        [s.followSystemReducedMotion, s.systemPrefersReducedMotion, s.reducedMotionSurfaces] as const));
    const [fit, orientation] = useAndroidLayoutSettingsStore(useShallow(s =>
        [s.phoneFitEnabled, s.phoneFitOrientation] as const));
    const key = resolveSettingsOverlayBacking(route).pageTarget.slice('settings:document:'.length);
    const title = route.catalogTitle || t('ui.options');
    const language = i18n.resolvedLanguage;
    const { flow, handlers } = useMemo(() => {
        const b = createFlowBuilder('preferences', title);
        const themes = useThemeSettingsStore.getState();
        const layout = useAndroidLayoutSettingsStore.getState();
        const motion = useMotionSettingsStore.getState();
        function cards<T extends string>(id: string, value: T, options: { value: T; label: string; subtitle?: string }[],
            change: (value: T) => void, detail?: string) {
            b.nodes.push({ id, value, options, detail, kind: 'select', title: '', inputType: 'illustrated' });
            b.handlers[id] = event => {
                const choice = options.find(o => o.value === event?.text);
                if (choice && choice.value !== value) change(choice.value);
            };
        }
        const labels: Record<string, string> = {};
        for (const scope of scopes) {
            const start = b.nodes.length;
            switch (scope) {
                case 'interfaceAppearance': {
                    b.group(t('options.interfaceThemeTitle'), t('options.interfaceThemeDescription'));
                    const palettes = Object.values(interfaceThemes).map(style => ({
                        value: style.id, label: t('options.' + style.labelKey, { defaultValue: style.label }),
                        subtitle: [style.light.native, style.dark.native].flatMap(p => [p.launch.hex, p.ink.hex, p.accent.hex]).join(','),
                    }));
                    cards('theme', theme, [...palettes, { value: 'custom', label: t('options.interfaceThemeCustom'),
                        subtitle: [custom?.seed.primary || '#9575BC', custom?.seed.secondary || custom?.light.surface || '#EDE6F4',
                            custom?.seed.accent || custom?.dark.accent || '#BEA6D8'].join(',') }], themes.setInterfaceTheme);
                    if (theme === 'custom') b.action('editTheme', t('options.interfaceThemeEditCustom'), () => {
                        void chromeNative.openCustomThemeEditor().then(({ opened }) => {
                            if (!opened) throw Error('unavailable');
                        }).catch(() => setStatusMessage({type:'error',text:t('options.interfaceThemeEditorUnavailable')}));
                    });
                    b.group(t('options.interfaceAppearanceTitle'), t('options.interfaceAppearanceDescription'));
                    cards('appearance', mode, (['system', 'light', 'dark'] as const).map((value, i) => ({
                        value, label: t('options.interfaceAppearance' + ['System','Light','Dark'][i]),
                    })), themes.setInterfaceAppearance);
                    break;
                }
                case 'dockStyle':
                    b.group(t('options.dockStyleTitle'), t(dock === 'guiyu' ? 'options.dockStageHint' : 'options.dockIslandHint'));
                    cards('dock', dock, (['island', 'guiyu'] as const).map((value, i) => {
                        const base = 'options.dockStyle' + (i ? 'Guiyu' : 'Island');
                        return { value, label: t(base), subtitle: t(base + 'Description') };
                    }), themes.setDockStyle);
                    b.nodes.push({id: 'islandStyle', kind: 'select', inputType: 'cards',
                        title: t('options.floatingControls'), value: floating,
                        options: islandStyles.map(value => ({value, label: t('options.' + value)}))});
                    b.handlers.islandStyle = event => {
                        const style = islandStyles.find(value => value === event?.text);
                        if (style) themes.setIslandStyle(style);
                    };
                    break;
                case 'playbackEntryView':
                    b.group(t('mobileSettings.playbackDestination'), t('mobileSettings.playbackDestinationDescription'));
                    cards('destination', entry, (['player','stay'] as const).map((value, i) => {
                        const base = 'mobileSettings.' + (i ? 'stayOnCurrentPage' : 'enterLyricsStage');
                        return { value, label: t(base), subtitle: t(base + 'Description') };
                    }), usePlaybackEntryViewStore.getState().setPlaybackEntryView);
                    break;
                case 'graphicsMotion': {
                    b.group(t('options.reduceMotionSection'), t('options.reduceMotionSectionDesc'));
                    b.toggle('follow', t('options.reduceMotionFollowSystem'), follow, motion.handleToggleFollowSystemReducedMotion,
                        {hint:t('options.reduceMotionFollowSystemDesc')});
                    const forced = follow && reduced;
                    for (const surface of ['monetBackground', 'uiMicroMotion'] as const) {
                        const background = surface === 'monetBackground';
                        b.toggle(surface, t(background ? 'options.reduceMotionMonetBackground' : 'options.reduceMotionUiMicroMotion'),
                            forced || surfaces[surface], value => {
                                if (!forced) motion.handleToggleReducedMotionSurface(surface, value);
                            }, {disabled:forced, hint:hintOf(t(background ? 'options.reduceMotionMonetBackgroundDesc' :
                                'mobileSettings.microMotionDescription'), forced && t('options.reduceMotionForcedBySystem'))});
                    }
                    break;
                }
                case 'languageSettings': {
                    b.group(t('options.languageSettings'));
                    const options = (['system','zh-CN','en','in'] as const).map((value,i) => ({
                        value, label:t('options.appLanguage' + ['System','ZhCN','EnUS','InID'][i]),
                    }));
                    const resolved = options[language?.startsWith('zh') ? 1 : /^(in|id)/.test(language ?? '') ? 3 : 2].label;
                    b.select('language', t('options.appLanguage'), lang, options, next => {
                        const option = options.find(o => o.value === next);
                        if (option) void useSettingsModalStore.getState().handleSetAppLanguagePreference(option.value);
                    }, {hint:hintOf(t('options.appLanguageDesc'), lang === 'system' &&
                        t('options.appLanguageSystemHint', {language:resolved}))});
                    break;
                }
                case 'androidPhoneFit':
                    b.group(t('options.phoneFit'));
                    b.toggle('fit', t('options.phoneFit'), fit, layout.setPhoneFitEnabled, {hint:t('mobileSettings.phoneFitDescription')});
                    if (fit) b.toggle('orientation', t('options.orientationFit'), orientation === 'landscape',
                        value => layout.setPhoneFitOrientation(value ? 'landscape' : 'portrait'),
                        {hint:hintOf(t('options.orientationFitDesc'), t(orientation === 'landscape' ?
                            'options.orientationLandscape' : 'options.orientationPortrait'))});
                    break;
                case 'mobilePlaybackHelp':
                    b.group(t('mobileSettings.touchHelpTitle'));
                    for (const item of ['touchStage','touchTransport','touchQueue']) {
                        b.note(t('mobileSettings.' + item + 'Title') + '\n' + t('mobileSettings.' + item + 'Description'));
                    }
            }
            const heading: NativeSettingsFlowNode | undefined = b.nodes[start];
            if (heading) {
                heading.id = 'anchor:' + scope;
                labels[scope] = heading.title;
            }
        }
        const focus = route.catalogFocusScope ?? route.initialAnchor?.id;
        const flow = toFlow(key, route.catalogTitle || (focus && labels[focus]) || title, '', b);
        if (focus && labels[focus]) flow.subtitle = 'anchor:' + focus;
        return { flow, handlers:b.handlers };
    }, [scopes, key, route, title, t, language, theme, mode, dock, floating, custom, entry, follow, reduced, surfaces, fit, orientation, lang]);
    const root = useRef<HTMLElement>(null);
    useNativeSettingsDocument(root, true, key, title, flow, (id,event) => handlers[id]?.(event),
        () => handleSettingsPaneBack(route.returnToIndex, onClose));
    return null;
}
