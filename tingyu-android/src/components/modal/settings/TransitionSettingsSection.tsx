import { isCapacitorAndroid } from '../../../platform/runtime';
import { useAudioCacheStatus } from './useAudioCacheStatus';
import { useSettingsModalStore } from '../../../stores/useSettingsModalStore';
import React from 'react';
import { AlertTriangle, Blend, ChevronDown, Disc3, Orbit, Sparkles, Waves } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import type { Theme } from '../../../types';
import { CROSSFADE_MAX_SEC, CROSSFADE_MIN_SEC } from '../../../services/automix/crossfadePlanner';
import { canAnalyseTracks, type TransitionMode } from '../../../services/automix/transitionStrategy';
import { transitionCapabilities } from '../../../services/automix/stems';
import { modelsPresent, subscribeModelAvailability } from '../../../services/automix/modelAvailability';
import { announceTransition, type TransitionRenderer } from '../../../services/automix/transitionCue';
import AutomixModelsSection from './AutomixModelsSection';
import { SettingsAnchor } from './navigation/SettingsAnchorContext';
import SettingsSectionHeading from './navigation/SettingsSectionHeading';
import { useAutomixSettingsStore } from '../../../stores/useAutomixSettingsStore';
import { useAudioSettingsStore } from '../../../stores/useAudioSettingsStore';
import SafeRangeInput from '../../shared/SafeRangeInput';

// src/components/modal/settings/TransitionSettingsSection.tsx
// The Folia transition block on the playback options page: the master switch, the choice between
// the two strategies, and the one control that belongs to each.
//
// UI only. It reads the store and calls its actions; every question about what a mode DOES is
// answered in services/automix/transitionStrategy.ts. The two things it works out for itself -
// which mode is actually running, and whether this build is the full one - are both asked of the
// services rather than decided here.

/**
 * The pass played when an animation switch goes on: an unremarkable ten-second blend at 120 BPM
 * with the handover slightly past the middle. Long enough to clear the animation's own minimum,
 * and shaped like the blends it will actually be drawing rather than like a demo.
 *
 * Addressed to the switch that asked. One announcement reaches both drawings, so an unaddressed
 * preview made the ring - if it was already on - play again every time the card's switch was
 * touched, and the two switches read as one.
 */
const previewCue = (renderer: TransitionRenderer) => (
    { seconds: 10, crossover: 0.55, periodSec: 0.5, preview: renderer } as const
);

type TransitionSettingsSectionProps = {
    isDaylight: boolean;
    settingsCardClass: string;
    theme?: Theme;
};

const TransitionSettingsSection: React.FC<TransitionSettingsSectionProps> = ({
    isDaylight,
    settingsCardClass,
    theme,
}) => {
    const { t } = useTranslation();
    const offline=useAudioCacheStatus(),android=isCapacitorAndroid();
    const {
        enableMediaCache,
        onToggleMediaCache,
    } = useAudioSettingsStore(useShallow(state => ({
        enableMediaCache: state.enableMediaCache,
        onToggleMediaCache: state.handleToggleMediaCache,
    })));
    const {
        automixEnabled,
        transitionMode,
        crossfadeMaxSec,
        transitionPerformance,
        transitionAnimation,
        transitionAnimationCard,
        onToggleAutomix,
        onSetTransitionMode,
        onSetCrossfadeMaxSec,
        onToggleTransitionPerformance,
        onToggleTransitionAnimation,
        onToggleTransitionAnimationCard,
    } = useAutomixSettingsStore(useShallow(state => ({
        automixEnabled: state.automixEnabled,
        transitionMode: state.transitionMode,
        crossfadeMaxSec: state.crossfadeMaxSec,
        transitionPerformance: state.transitionPerformance,
        transitionAnimation: state.transitionAnimation,
        transitionAnimationCard: state.transitionAnimationCard,
        onToggleAutomix: state.handleToggleAutomix,
        onSetTransitionMode: state.handleSetTransitionMode,
        onSetCrossfadeMaxSec: state.handleSetCrossfadeMaxSec,
        onToggleTransitionPerformance: state.handleToggleTransitionPerformance,
        onToggleTransitionAnimation: state.handleToggleTransitionAnimation,
        onToggleTransitionAnimationCard: state.handleToggleTransitionAnimationCard,
    })));

    const [animationOpen, setAnimationOpen] = React.useState(false);
    // One list rather than two hand-written rows: the two differ only in which switch they hold, and
    // the toggle markup either would have to repeat is the fiddly half.
    const animationSwitches = [
        {
            key: 'ring' as TransitionRenderer,
            label: t('options.transitionAnimationRing'),
            desc: t('options.transitionAnimationRingDesc'),
            on: transitionAnimation,
            onToggle: onToggleTransitionAnimation,
        },
        {
            key: 'card' as TransitionRenderer,
            label: t('options.transitionAnimationCard'),
            desc: t('options.transitionAnimationCardDesc'),
            on: transitionAnimationCard,
            onToggle: onToggleTransitionAnimationCard,
        },
    ];
    const accentOutlineColor = theme?.accentColor || (isDaylight ? '#44403c' : '#f4f4f5');
    const toggleOffBackgroundClass = isDaylight ? 'bg-zinc-300/90' : 'bg-white/10';
    const rangeInputClass = `w-full accent-current ${isDaylight ? 'text-zinc-900' : 'text-white'}`;
    // Asked on every render rather than cached: it is a property lookup, and a cached answer would
    // be a second source of truth for a question whose whole job is to be the current one.
    const analysable = canAnalyseTracks();
    // Subscribed purely to re-render: whether the weights are on disk is answered over IPC and can
    // change while this page is open, and a badge that settled on its first render would go on
    // saying "compatible" after the model it was waiting for arrived.
    React.useSyncExternalStore(subscribeModelAvailability, modelsPresent);
    // Which of the two builds is running. Same reason it is not cached: the answer is the point.
    const capabilities = transitionCapabilities();
    // A desktop build that simply has not downloaded a model yet. Separated from the browser case
    // because one is a limit and the other is an errand.
    const awaitingModels = capabilities.desktop && !capabilities.full;

    const getAccentOptionStyle = (selected: boolean) => (
        selected
            ? {
                borderColor: accentOutlineColor,
                boxShadow: `inset 0 0 0 1px ${accentOutlineColor}`,
                backgroundColor: isDaylight ? `${accentOutlineColor}12` : `${accentOutlineColor}18`,
            }
            : {
                borderColor: isDaylight ? 'rgba(24, 24, 27, 0.12)' : 'rgba(255, 255, 255, 0.1)',
                backgroundColor: isDaylight ? 'rgba(255, 255, 255, 0.72)' : 'rgba(255, 255, 255, 0.05)',
            }
    );

    const modes: Array<{
        value: TransitionMode;
        icon: React.ReactNode;
        label: string;
        desc: string;
        disabled: boolean;
    }> = [
        {
            value: 'crossfade',
            icon: <Waves size={14} />,
            label: t('options.transitionCrossfade'),
            desc: t('options.transitionCrossfadeDesc'),
            disabled: false,
        },
        {
            value: 'automix',
            icon: <Disc3 size={14} />,
            label: t('options.transitionAutomix'),
            desc: t('options.transitionAutomixDesc'),
            disabled: !analysable,
        },
    ];

    // Which mode is actually running, which is not always the one that is selected: automix with no
    // way to measure a track degrades to the stable crossfade, and a setting that goes on claiming
    // otherwise is the failure this line exists to prevent.
    const effectiveMode: TransitionMode = transitionMode === 'automix' && !analysable
        ? 'crossfade'
        : transitionMode;

    // Both of these say the selected mode is not the mode that will run, which is the one thing a
    // settings page must never leave quiet. `fix` is what the reader can do about it from here: the
    // caching one is a switch on another page, and a warning that only names the page is a warning
    // most people close.
    const notice: { text: string; fix: (() => void) | null } | null = !analysable
        ? { text: t('options.transitionAutomixUnavailable'), fix: null }
        : android
            ? offline.status?{text:t(offline.status.cached>0?'audioCache.analysisReady':offline.status.enabled||offline.status.autoPlaylist?'audioCache.analysisWaiting':'audioCache.analysisOff'),fix:()=>useSettingsModalStore.getState().openSettings('options','storage')}:offline.error?{text:t('audioCache.error'),fix:()=>useSettingsModalStore.getState().openSettings('options','storage')}:null
        : !enableMediaCache
            ? { text: t('options.transitionAutomixNeedsCache'), fix: () => onToggleMediaCache(true) }
            : null;

    return (
        <SettingsAnchor anchorId="transitionSettings" label={t('options.transitionSettings')} nativeLayout={{"kind":"column"}}>
            <SettingsSectionHeading icon={Blend} label={t('options.transitionSettings')} />
            <div className={`rounded-xl border overflow-hidden ${settingsCardClass}`} data-settings-style='{"radius":12,"border":true}' data-settings-layout="card">
                <div className="p-4 flex items-start justify-between gap-4" data-settings-style='{"align":"between","gap":16,"padding":[16,16,16,16]}' data-settings-layout="row">
                    <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }} data-settings-style='{"font":14,"weight":500,"tone":"text","grow":true}' data-settings-layout="column">
                        {t('options.transitionEnable')}
                    </div>
                    <button
                        type="button"
                        onClick={() => onToggleAutomix(!automixEnabled)}
                        className={`w-12 h-6 rounded-full p-1 transition-colors shrink-0 ${automixEnabled ? '' : toggleOffBackgroundClass}`}
                        style={{ backgroundColor: automixEnabled ? theme?.secondaryColor || 'rgba(114, 119, 134, 1)' : undefined }}
                        aria-pressed={automixEnabled}
                        aria-label={t('options.transitionEnable')}
                     data-settings-style='{"width":48,"height":24,"radius":64,"padding":[4,4,4,4]}' data-settings-layout="column" data-settings-swatch={automixEnabled ? theme?.secondaryColor || 'rgba(114, 119, 134, 1)' : undefined}>
                        <div className={`w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${automixEnabled ? 'translate-x-6' : 'translate-x-0'}`}  data-settings-style='{"width":16,"height":16,"radius":64}' data-settings-layout="column"/>
                    </button>
                </div>

                <div
                    className={`p-4 space-y-3 border-t transition-opacity ${automixEnabled ? 'opacity-100' : 'opacity-45 pointer-events-none'}`}
                    style={{ borderColor: 'var(--border-primary, rgba(255,255,255,0.06))' }}
                 data-settings-style='{"gap":12,"padding":[16,16,16,16]}' data-settings-layout="column">
                    <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }} data-settings-style='{"font":14,"weight":500,"tone":"text"}' data-settings-layout="column">
                        {t('options.transitionMode')}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" data-settings-style='{"columns":1,"gap":8}' data-settings-layout="grid">
                        {modes.map((mode) => {
                            const selected = transitionMode === mode.value;
                            return (
                                <button
                                    key={mode.value}
                                    type="button"
                                    onClick={() => onSetTransitionMode(mode.value)}
                                    disabled={mode.disabled}
                                    className="rounded-xl border px-3 py-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-45"
                                    style={getAccentOptionStyle(selected)}
                                    aria-pressed={selected}
                                 data-settings-style='{"radius":12,"tone":"choice","padding":[12,9,12,9]}' data-settings-layout="column">
                                    <div className="text-sm font-medium flex items-center gap-2" style={{ color: 'var(--text-primary)' }} data-settings-style={JSON.stringify({ align: 'center', font: 14, weight: selected ? 600 : 500, gap: 8, tone: mode.disabled ? 'muted' : selected ? 'accent' : 'text' })} data-settings-layout="row">
                                        {mode.icon}
                                        {mode.label}
                                        {selected && (
                                            <span
                                                className="ml-auto rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
                                                style={{ backgroundColor: `${accentOutlineColor}24`, color: 'var(--text-primary)' }}
                                             data-settings-style='{"radius":64,"font":10,"weight":600,"padding":[8,2,8,2],"tone":"text"}' data-settings-layout="wrap">
                                                {effectiveMode === mode.value
                                                    ? t('options.transitionActive')
                                                    : t('options.transitionFellBack')}
                                            </span>
                                        )}
                                    </div>
                                    <div className="mt-1 text-[11px] opacity-50" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"font":12,"weight":400,"tone":"muted","margin":[0,4,0,0]}' data-settings-layout="column">
                                        {mode.desc}
                                    </div>
                                </button>
                            );
                        })}
                    </div>

                    {transitionMode === 'crossfade' ? (
                        <div className="space-y-3 pt-1" data-settings-style='{"gap":12,"padding":[0,4,0,0]}' data-settings-layout="column">
                            <div className="flex items-center justify-between text-sm" style={{ color: 'var(--text-primary)' }} data-settings-style='{"align":"between","font":14,"tone":"text"}' data-settings-layout="row">
                                <span data-settings-style='{"grow":true}' data-settings-layout="wrap">{t('options.crossfadeMaxSeconds')}</span>
                                <span className="font-mono opacity-70 tabular-nums" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"tone":"muted"}' data-settings-layout="wrap">
                                    {t('options.crossfadeSecondsValue', { seconds: crossfadeMaxSec })}
                                </span>
                            </div>
                            <SafeRangeInput
                                min={CROSSFADE_MIN_SEC}
                                max={CROSSFADE_MAX_SEC}
                                step={1}
                                value={crossfadeMaxSec}
                                valueText={t('options.crossfadeSecondsValue', { seconds: crossfadeMaxSec })}
                                onValueChange={onSetCrossfadeMaxSec}
                                className={rangeInputClass}
                                aria-label={t('options.crossfadeMaxSeconds')}
                                data-settings-layout="column"
                            />
                            <div className="flex justify-between text-[11px] font-mono opacity-60" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"align":"between","font":11,"tone":"muted"}' data-settings-layout="row">
                                <span data-settings-style='{"grow":true}' data-settings-layout="wrap">{t('options.crossfadeSecondsValue', { seconds: CROSSFADE_MIN_SEC })}</span>
                                <span data-settings-layout="wrap">{t('options.crossfadeSecondsValue', { seconds: CROSSFADE_MAX_SEC })}</span>
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-2 pt-1" data-settings-style='{"gap":8,"padding":[0,4,0,0]}' data-settings-layout="column">
                            {/* First, not last. This is the one line on the page that says the mode
                                below it will not do what it says, and at the bottom of a panel of
                                switches it read as a footnote to them. */}
                            {notice && (
                                <div
                                    className="flex items-start gap-2 rounded-lg border px-3 py-2.5 text-[11px] leading-relaxed"
                                    style={{
                                        borderColor: 'rgba(245, 158, 11, 0.5)',
                                        backgroundColor: isDaylight ? 'rgba(245, 158, 11, 0.1)' : 'rgba(245, 158, 11, 0.14)',
                                        color: isDaylight ? '#92400e' : '#fcd34d',
                                    }}
                                    role="status"
                                 data-settings-style='{"gap":8,"align":"start","radius":10,"font":12,"tone":"warning","padding":[10,8,10,8],"fill":true}' data-settings-layout="row">
                                    <AlertTriangle size={14} className="mt-px shrink-0" />
                                    <div className="min-w-0 font-medium" data-settings-style='{"grow":true}' data-settings-layout="column">
                                        {notice.text}
                                        {notice.fix && (
                                            <button
                                                type="button"
                                                onClick={notice.fix}
                                                className="ml-2 font-semibold underline underline-offset-2"
                                             data-settings-style='{"weight":600,"tone":"accent","padding":[0,4,0,4],"minHeight":36}' data-settings-layout="row">
                                                {t(android?'audioCache.manage':'options.transitionAutomixEnableCache')}
                                            </button>
                                        )}
                                    </div>
                                </div>
                            )}
                            {/* Which build this is. The desktop app separates the two tracks and
                                hands them over stem by stem; the browser cannot run either model
                                and gets the same planner over less evidence. Said out loud because
                                the two sound different and nothing else would explain why. */}
                            <div
                                className="flex items-center gap-2 text-[11px]"
                                style={{ color: 'var(--text-secondary)' }}
                             data-settings-style='{"align":"start","gap":8,"font":12,"tone":"muted","padding":[4,2,4,2]}' data-settings-layout="row">
                                <span
                                    className="rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide shrink-0"
                                    style={{
                                        backgroundColor: capabilities.full
                                            ? `${accentOutlineColor}24`
                                            : isDaylight ? 'rgba(24,24,27,0.08)' : 'rgba(255,255,255,0.08)',
                                        color: 'var(--text-primary)',
                                    }}
                                 data-settings-style='{"font":12,"weight":600,"tone":"muted"}' data-settings-layout="wrap">
                                    {t(capabilities.full ? 'options.transitionEngineFull' : 'options.transitionEngineLite')}
                                </span>
                                <span className="opacity-60" data-settings-style='{"tone":"muted","grow":true}' data-settings-layout="wrap">
                                    {t(capabilities.full
                                        ? 'options.transitionEngineFullDesc'
                                        : awaitingModels
                                            ? 'options.transitionEngineNeedsModels'
                                            : 'options.transitionEngineLiteDesc')}
                                </span>
                            </div>
                            {/* Greyed, not hidden, when the build cannot separate a track: the
                                gesture is built from the outgoing drum stem, so no separation means
                                nothing to build it from, and a switch that silently does nothing is
                                a failure this codebase has paid for before. A master-track version
                                was rejected - `playbackRate` preserves pitch (see tempoBend.ts), so
                                the rise the gesture is for cannot exist there. */}
                            <div
                                className={`flex items-start justify-between gap-4 rounded-lg border px-3 py-3 transition-opacity ${capabilities.stems ? '' : 'opacity-45'}`}
                                style={{
                                    borderColor: isDaylight ? 'rgba(24, 24, 27, 0.12)' : 'rgba(255, 255, 255, 0.1)',
                                }}
                             data-settings-style='{"align":"between","gap":12,"padding":[8,8,8,8],"divider":true}' data-settings-layout="row">
                                <div className="min-w-0" data-settings-layout="column">
                                    <div className="text-sm font-medium flex items-center gap-2" style={{ color: 'var(--text-primary)' }} data-settings-style={JSON.stringify({ align: 'center', font: 14, weight: 500, gap: 8, tone: capabilities.stems ? 'text' : 'muted' })} data-settings-layout="row">
                                        <Sparkles size={14} />
                                        {t('options.transitionPerformance')}
                                    </div>
                                    <div className="mt-1 text-[11px] leading-relaxed opacity-60 max-w-[420px]" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"font":11,"tone":"muted","margin":[0,4,0,0]}' data-settings-layout="column">
                                        {capabilities.stems
                                            ? t('options.transitionPerformanceDesc')
                                            : t(capabilities.desktop
                                                ? 'options.transitionPerformanceNeedsModel'
                                                : 'options.transitionPerformanceNeedsStems')}
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    disabled={!capabilities.stems}
                                    onClick={() => onToggleTransitionPerformance(!transitionPerformance)}
                                    className={`w-12 h-6 rounded-full p-1 transition-colors shrink-0 disabled:cursor-not-allowed ${transitionPerformance && capabilities.stems ? '' : toggleOffBackgroundClass}`}
                                    style={{ backgroundColor: transitionPerformance && capabilities.stems ? theme?.secondaryColor || 'rgba(114, 119, 134, 1)' : undefined }}
                                    aria-pressed={transitionPerformance && capabilities.stems}
                                    aria-label={t('options.transitionPerformance')}
                                 data-settings-style='{"width":48,"height":24,"radius":64,"padding":[4,4,4,4]}' data-settings-layout="column" data-settings-swatch={transitionPerformance && capabilities.stems ? theme?.secondaryColor || 'rgba(114, 119, 134, 1)' : undefined}>
                                    <div className={`w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${transitionPerformance && capabilities.stems ? 'translate-x-6' : 'translate-x-0'}`}  data-settings-style='{"width":16,"height":16,"radius":64}' data-settings-layout="column"/>
                                </button>
                            </div>
                            {/* Two pictures of one blend, each with its own switch: the ring in the
                                middle of the screen, and the same run drawn on the now playing
                                card's border. Folded because they answer one question between them,
                                and a page of switches should ask it once.

                                The only controls here whose effect is not a sound. Switching either
                                on plays a preview pass immediately: the animation it enables
                                otherwise waits for the next long blend, which may be minutes off and
                                may not be long enough, and a switch that looks inert is the same
                                failure as one that is. */}
                            <div
                                className="rounded-lg border"
                                style={{
                                    borderColor: isDaylight ? 'rgba(24, 24, 27, 0.12)' : 'rgba(255, 255, 255, 0.1)',
                                }}
                             data-settings-style='{}' data-settings-layout="column">
                                <button
                                    type="button"
                                    onClick={() => setAnimationOpen(open => !open)}
                                    aria-expanded={animationOpen}
                                    className="flex w-full items-start justify-between gap-4 px-3 py-3 text-left"
                                 data-settings-style='{"align":"between","gap":16,"padding":[12,12,12,12]}' data-settings-layout="row">
                                    <div className="min-w-0" data-settings-style='{"grow":true}' data-settings-layout="column">
                                        <div className="text-sm font-medium flex items-center gap-2" style={{ color: 'var(--text-primary)' }} data-settings-style='{"align":"center","font":14,"weight":500,"gap":8,"tone":"text"}' data-settings-layout="row">
                                            <Orbit size={14} />
                                            {t('options.transitionAnimation')}
                                        </div>
                                        <div className="mt-1 text-[11px] leading-relaxed opacity-60 max-w-[420px]" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"font":11,"tone":"muted","margin":[0,4,0,0]}' data-settings-layout="column">
                                            {t('options.transitionAnimationDesc')}
                                        </div>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-2 pt-0.5" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"align":"center","gap":8,"padding":[0,2,0,0],"tone":"muted"}' data-settings-layout="row">
                                        {/* Which of the two are on, without opening it. Named rather
                                            than counted: "one of two" does not say which. */}
                                        <span className="text-[11px] opacity-70" data-settings-style='{"font":11}' data-settings-layout="wrap">
                                            {[
                                                transitionAnimation ? t('options.transitionAnimationRing') : null,
                                                transitionAnimationCard ? t('options.transitionAnimationCard') : null,
                                            ].filter(Boolean).join(' · ') || t('options.transitionAnimationOff')}
                                        </span>
                                        <ChevronDown
                                            size={14}
                                            className={`transition-transform ${animationOpen ? 'rotate-180' : ''}`}
                                        />
                                    </div>
                                </button>
                                {animationOpen && (
                                    <div
                                        className="space-y-3 border-t px-3 py-3"
                                        style={{ borderColor: isDaylight ? 'rgba(24, 24, 27, 0.12)' : 'rgba(255, 255, 255, 0.1)' }}
                                     data-settings-style='{"gap":12,"padding":[12,12,12,12]}' data-settings-layout="column">
                                        {animationSwitches.map(({ key, label, desc, on, onToggle }) => (
                                            <div key={key} className="flex items-start justify-between gap-4" data-settings-style='{"align":"between","gap":16}' data-settings-layout="row">
                                                <div className="min-w-0" data-settings-style='{"grow":true}' data-settings-layout="column">
                                                    <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }} data-settings-style='{"font":14,"weight":500,"tone":"text"}' data-settings-layout="column">
                                                        {label}
                                                    </div>
                                                    <div className="mt-1 text-[11px] leading-relaxed opacity-60 max-w-[420px]" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"font":11,"tone":"muted","margin":[0,4,0,0]}' data-settings-layout="column">
                                                        {desc}
                                                    </div>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const next = !on;
                                                        onToggle(next);
                                                        if (next) announceTransition(previewCue(key));
                                                    }}
                                                    className={`w-12 h-6 rounded-full p-1 transition-colors shrink-0 ${on ? '' : toggleOffBackgroundClass}`}
                                                    style={{ backgroundColor: on ? theme?.secondaryColor || 'rgba(114, 119, 134, 1)' : undefined }}
                                                    aria-pressed={on}
                                                    aria-label={label}
                                                 data-settings-style='{"width":48,"height":24,"radius":64,"padding":[4,4,4,4]}' data-settings-layout="column" data-settings-swatch={on ? theme?.secondaryColor || 'rgba(114, 119, 134, 1)' : undefined}>
                                                    <div className={`w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${on ? 'translate-x-6' : 'translate-x-0'}`}  data-settings-style='{"width":16,"height":16,"radius":64}' data-settings-layout="column"/>
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Below BOTH modes, not inside the automix branch: the beat grid is not an
                        automix-only feature - crossfade reads the same profile for alignment, so
                        profiling is gated on the feature, not the mode (see prefetchService).
                        Inside one branch, the only way to download the weights vanished for anyone
                        on the other mode. Kept in this section though, not a category of its own,
                        because it belongs to Folia transitions. */}
                    {capabilities.desktop && <AutomixModelsSection isDaylight={isDaylight} />}
                </div>
            </div>
        </SettingsAnchor>
    );
};

export default TransitionSettingsSection;
