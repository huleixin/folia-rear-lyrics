import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeftRight, Power, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Theme } from '../../types';
import { colorWithAlpha } from '../visualizer/colorMix';
import {
    AUDIO_EQUALIZER_CUSTOM_SLOT_IDS,
    getAudioEqualizerCustomSlotIndex,
    isAudioEqualizerCustomSlotId,
    type AudioEqualizerCustomSlotId,
    type AudioEqualizerModeId,
    type AudioEqualizerSettings,
} from '../../utils/audioEqualizer';
import { AUDIO_SOUND_PRESETS, AUDIO_SOUND_PRESET_IDS } from '../../utils/audioPresets';
import { createNeutralAudioEffects, type AudioEffectId, type AudioEffectSettings } from '../../utils/audioEffects';
import { calculateSuggestedHeadroomDb, type SoundRecipe } from '../../audio/soundRecipe';
import { isOfficialSoundscapeId, type OfficialSoundscapeId } from '../../audio/officialSoundscapes';
import ThemedDialog from '../shared/ThemedDialog';
import AudioEffectGrid from './equalizer/AudioEffectGrid';
import EqualizerBandGrid from './equalizer/EqualizerBandGrid';
import { SoundProSection } from './equalizer/SoundProSection';
import { buildEqualizerStyles } from './equalizer/equalizerStyles';
import { useAudioSettingsStore } from '../../stores/useAudioSettingsStore';
import { usePlaybackStore } from '../../stores/usePlaybackStore';
import { setStatusMessage } from '../../stores/useStatusMessageStore';

// src/components/panelTab/AudioEqualizerDialog.tsx
// Provides the compact audio processing editor (ten EQ bands plus the effect chain) opened from the controls tab.

type AudioEqualizerDialogProps = {
    isDaylight: boolean;
    theme: Theme;
};

const PRESET_IDS: AudioEqualizerModeId[] = [...AUDIO_SOUND_PRESET_IDS, ...AUDIO_EQUALIZER_CUSTOM_SLOT_IDS];

const AudioEqualizerDialog: React.FC<AudioEqualizerDialogProps> = ({ isDaylight, theme }) => {
    const { t } = useTranslation();
    const settings = useAudioSettingsStore(state => state.audioEqualizerSettings);
    const isExternalRoute = usePlaybackStore(state => state.playbackRoute === 'external');
    const soundRecipeCollection = useAudioSettingsStore(state => state.soundRecipeCollection);
    const soundBypass = useAudioSettingsStore(state => state.soundBypass);
    const isOpen = useAudioSettingsStore(state => state.isAudioEqualizerOpen);
    const close = useAudioSettingsStore(state => state.closeAudioEqualizer);
    const commitSettings = useAudioSettingsStore(state => state.handleSetAudioEqualizerSettings);
    const applyPresetAction = useAudioSettingsStore(state => state.handleApplyAudioSoundPreset);
    const setSoundBypass = useAudioSettingsStore(state => state.handleSetSoundBypass);
    const applySoundRecipe = useAudioSettingsStore(state => state.handleApplySoundRecipe);
    const setRecipeIntensity = useAudioSettingsStore(state => state.handleSetSoundRecipeIntensity);
    const setStyleMode = useAudioSettingsStore(state => state.handleSetSoundscapeStyleMode);
    const toggleVintageNoise = useAudioSettingsStore(state => state.handleToggleVintageVinylNoise);
    const saveActiveAsCustom = useAudioSettingsStore(state => state.handleSaveActiveAsCustomRecipe);
    const deleteUserRecipe = useAudioSettingsStore(state => state.handleDeleteSoundRecipe);
    const restoreDefaultRecipe = useAudioSettingsStore(state => state.handleRestoreDefaultSoundRecipe);
    const [draft, setDraft] = useState<AudioEqualizerSettings>(settings);
    const [showProControls, setShowProControls] = useState(false);
    const draftRef = useRef(draft);

    const updateDraft = (next: AudioEqualizerSettings) => {
        draftRef.current = next;
        setDraft(next);
        useAudioSettingsStore.setState({ audioEqualizerSettings: next });
    };

    useEffect(() => {
        if (isOpen) {
            updateDraft({
                enabled: settings.enabled,
                gains: [...settings.gains],
                preset: settings.preset,
                effects: { ...settings.effects },
                customSlots: settings.customSlots.map(slot => ({ gains: [...slot.gains], effects: { ...slot.effects } })),
                headroomDb: settings.headroomDb,
                bypass: settings.bypass,
            });
            setShowProControls(isAudioEqualizerCustomSlotId(settings.preset) && !isOfficialSoundscapeId(soundRecipeCollection.activeRecipeId));
        }
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen) return;

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            close();
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => { commitSettings(draftRef.current); window.removeEventListener('keydown', handleKeyDown); };
    }, [close, isOpen]);

    // Edits are always written into a custom slot: the active one, or the first while a built-in plays.
    const writeCustomDraft = (gains: number[], effects: AudioEffectSettings) => {
        const slotId: AudioEqualizerCustomSlotId = isAudioEqualizerCustomSlotId(draftRef.current.preset)
            ? draftRef.current.preset
            : AUDIO_EQUALIZER_CUSTOM_SLOT_IDS[0];
        const slotIndex = getAudioEqualizerCustomSlotIndex(slotId);
        updateDraft({
            ...draftRef.current,
            enabled: true,
            gains,
            effects,
            headroomDb: calculateSuggestedHeadroomDb(gains, effects),
            bypass: false,
            preset: slotId,
            customSlots: draftRef.current.customSlots.map((slot, index) => (
                index === slotIndex ? { gains: [...gains], effects: { ...effects } } : slot
            )),
        });
    };

    const updateBandDraft = (index: number, value: number) => {
        const gains = [...draftRef.current.gains];
        gains[index] = value;
        writeCustomDraft(gains, { ...draftRef.current.effects });
    };

    const updateEffectDraft = (id: AudioEffectId, value: number) => {
        writeCustomDraft([...draftRef.current.gains], { ...draftRef.current.effects, [id]: value });
    };

    const applyPreset = (presetId: AudioEqualizerModeId) => {
        if (isAudioEqualizerCustomSlotId(presetId)) {
            const source = draftRef.current.customSlots[getAudioEqualizerCustomSlotIndex(presetId)];
            const next: AudioEqualizerSettings = {
                ...draftRef.current,
                enabled: true,
                preset: presetId,
                gains: [...source.gains],
                effects: { ...source.effects },
                headroomDb: calculateSuggestedHeadroomDb(source.gains, source.effects),
                bypass: false,
            };
            updateDraft(next);
            commitSettings(next);
            setShowProControls(true);
            return;
        }
        applyPresetAction(presetId);
        const synced = useAudioSettingsStore.getState().audioEqualizerSettings;
        draftRef.current = synced;
        setDraft(synced);
    };

    const syncDraftFromStore = () => {
        const synced = useAudioSettingsStore.getState().audioEqualizerSettings;
        draftRef.current = synced;
        setDraft(synced);
    };

    const handleSelectOfficial = (id: OfficialSoundscapeId) => {
        applySoundRecipe(id, { intensity: 1 });
        syncDraftFromStore();
    };

    const handleChangeIntensity = (intensity: number) => {
        setRecipeIntensity(intensity);
        syncDraftFromStore();
    };

    const handleSaveAsCustom = () => {
        const res = saveActiveAsCustom();
        if (res.ok && res.recipe) {
            syncDraftFromStore();
            setShowProControls(true);
            setStatusMessage({ type: 'info', text: `已保存个人配方「${res.recipe.name}」` });
        }
    };

    const handleSelectUserRecipe = (recipe: SoundRecipe) => {
        applySoundRecipe(recipe, { intensity: 1 });
        syncDraftFromStore();
        setShowProControls(true);
    };

    // Reset only ever clears a custom slot; the built-in presets are not editable, so nothing to undo.
    const resetActiveCustomSlot = () => {
        const slotId = isAudioEqualizerCustomSlotId(draftRef.current.preset) ? draftRef.current.preset : null;
        if (!slotId) return;

        const slotIndex = getAudioEqualizerCustomSlotIndex(slotId);
        const gains = [...AUDIO_SOUND_PRESETS.flat.gains];
        const effects = createNeutralAudioEffects();
        const next: AudioEqualizerSettings = {
            ...draftRef.current,
            gains,
            effects,
            customSlots: draftRef.current.customSlots.map((slot, index) => (
                index === slotIndex ? { gains: [...gains], effects: { ...effects } } : slot
            )),
        };
        updateDraft(next);
        commitSettings(next);
    };

    const styles = buildEqualizerStyles(isDaylight, theme);
    const commitDraft = () => commitSettings(draftRef.current);
    const canResetCustomSlot = isAudioEqualizerCustomSlotId(draft.preset);
    const userSavedRecipes = soundRecipeCollection.recipes.filter(r => r.source === 'user' || r.source === 'ai' || r.source === 'imported');
    const isOfficialActive = isOfficialSoundscapeId(soundRecipeCollection.activeRecipeId);

    if (typeof document === 'undefined') {
        return null;
    }

    return createPortal((
        <ThemedDialog
            isOpen={isOpen}
            onClose={close}
            isDaylight={isDaylight}
            title={t('ui.equalizerTitle')}
            description={t('ui.equalizerDescription')}
            maxWidthClass="max-w-2xl"
            panelKind="equalizer"
        >
            {/* display:contents，布局一如从前；在的意义只是让这扇对话框自己也能被思索命中。 */}
            <div data-ponder="audio-equalizer" className="contents">
            {isExternalRoute && (
                <div className="mb-4 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-left">
                    <p className="text-xs font-semibold text-amber-300">{t('status.externalBypassTitle')}</p>
                    <p className="mt-1 text-[11px] leading-relaxed opacity-80">{t('status.externalBypassBody')}</p>
                </div>
            )}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            const next = { ...draftRef.current, enabled: !draftRef.current.enabled, bypass: false };
                            updateDraft(next);
                            commitSettings(next);
                        }}
                        aria-pressed={draft.enabled && !soundBypass}
                        className={`flex items-center gap-2 rounded-full border px-3 py-2 text-xs font-semibold transition-colors ${styles.buttonClass}`}
                        style={draft.enabled && !soundBypass ? {
                            color: styles.selectedAccentColor,
                            borderColor: colorWithAlpha(styles.selectedAccentColor, 0.5),
                            backgroundColor: colorWithAlpha(styles.selectedAccentColor, 0.1),
                        } : undefined}
                    >
                        <Power size={14} />
                        {t(draft.enabled ? 'ui.equalizerEnabled' : 'ui.equalizerDisabled')}
                    </button>

                    <button
                        type="button"
                        onClick={() => {
                            setSoundBypass(!soundBypass);
                            syncDraftFromStore();
                        }}
                        aria-pressed={soundBypass}
                        className={`flex items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-semibold transition-colors ${styles.buttonClass}`}
                        style={soundBypass ? {
                            color: styles.selectedAccentColor,
                            borderColor: colorWithAlpha(styles.selectedAccentColor, 0.55),
                            backgroundColor: colorWithAlpha(styles.selectedAccentColor, 0.14),
                        } : undefined}
                    >
                        <ArrowLeftRight size={13} />
                        {soundBypass ? '原声 A/B：原声直通' : '原声 A/B 对比'}
                    </button>
                </div>

                <button
                    type="button"
                    onClick={() => {
                        if (canResetCustomSlot) {
                            resetActiveCustomSlot();
                        } else {
                            restoreDefaultRecipe();
                            syncDraftFromStore();
                        }
                    }}
                    title="一键恢复原声"
                    aria-label={t('ui.equalizerReset')}
                    className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors ${styles.buttonClass}`}
                >
                    <RotateCcw size={13} />
                    一键恢复
                </button>
            </div>

            <SoundProSection
                styles={styles}
                activeRecipeId={soundRecipeCollection.activeRecipeId}
                activeIntensity={soundRecipeCollection.activeIntensity}
                styleMode={soundRecipeCollection.activeStyleMode}
                vintageVinylNoise={soundRecipeCollection.vintageVinylNoise}
                headroomDb={draft.headroomDb ?? 0}
                soundBypass={soundBypass}
                equalizerEnabled={draft.enabled}
                userRecipes={userSavedRecipes}
                showProControls={showProControls}
                onSelectOfficial={handleSelectOfficial}
                onChangeIntensity={handleChangeIntensity}
                onChangeStyleMode={(mode) => {
                    setStyleMode(mode);
                    syncDraftFromStore();
                }}
                onToggleVintageNoise={() => {
                    toggleVintageNoise(!soundRecipeCollection.vintageVinylNoise);
                    syncDraftFromStore();
                }}
                onSaveAsCustom={handleSaveAsCustom}
                onSelectUserRecipe={handleSelectUserRecipe}
                onDeleteUserRecipe={(id) => {
                    deleteUserRecipe(id);
                    syncDraftFromStore();
                }}
                onToggleProControls={() => setShowProControls(prev => !prev)}
                onClickAiPreview={() => {
                    setStatusMessage({ type: 'info', text: 'AI 调音师将在后续版本接入云端安全配方服务，敬请期待' });
                }}
            />

            {showProControls ? (
                <>
                    {/* 免费音效与我的自定义槽位 */}
                    <div className="mb-4 space-y-2">
                        <div className={`text-[11px] font-semibold ${styles.inactiveText}`}>
                            免费音效与自定义槽位
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                            {PRESET_IDS.map((presetId) => {
                                const selected = draft.enabled && !isOfficialActive && draft.preset === presetId;
                                return (
                                    <button
                                        key={presetId}
                                        type="button"
                                        onClick={() => applyPreset(presetId)}
                                        aria-pressed={selected}
                                        className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors ${styles.buttonClass}`}
                                        style={selected ? {
                                            color: styles.selectedAccentColor,
                                            borderColor: colorWithAlpha(styles.selectedAccentColor, 0.55),
                                            backgroundColor: colorWithAlpha(styles.selectedAccentColor, 0.12),
                                        } : undefined}
                                    >
                                        {t(`ui.equalizerPreset.${presetId}`)}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <EqualizerBandGrid
                        gains={draft.gains}
                        styles={styles}
                        onBandChange={updateBandDraft}
                        onCommit={commitDraft}
                    />
                    <AudioEffectGrid
                        effects={draft.effects}
                        styles={styles}
                        onEffectChange={updateEffectDraft}
                        onCommit={commitDraft}
                    />
                </>
            ) : null}
            </div>
        </ThemedDialog>
    ), document.body);
};

export default AudioEqualizerDialog;
