import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { colorWithAlpha } from '../../visualizer/colorMix';
import {
    AI_TUNER_SIMPLE_PRESETS,
    getDynamicFeedbackOptions,
} from '../../../audio/aiTunerEngine';
import { getCurrentAiHistoryEntry } from '../../../audio/aiTunerStore';
import { useAudioSettingsStore } from '../../../stores/useAudioSettingsStore';
import type { EqualizerStyles } from './equalizerStyles';

// src/components/panelTab/equalizer/AiTunerSection.tsx
// Web / 桌面端 AI 调音师交互面板（与 Android Compose MinimalEffectsSheet 保持同源业务逻辑）。

export const AiTunerSection: React.FC<{ styles: EqualizerStyles; onSynced?: () => void }> = ({
    styles,
    onSynced,
}) => {
    const aiSession = useAudioSettingsStore(s => s.aiTunerSession);
    const busy = useAudioSettingsStore(s => s.aiTunerBusy);
    const error = useAudioSettingsStore(s => s.aiTunerError);
    const notice = useAudioSettingsStore(s => s.aiTunerNotice);
    const soundBypass = useAudioSettingsStore(s => s.soundBypass);
    const setMode = useAudioSettingsStore(s => s.handleSetAiTunerMode);
    const runSimple = useAudioSettingsStore(s => s.handleRunAiSimplePreset);
    const applyFeedback = useAudioSettingsStore(s => s.handleApplyAiFeedback);
    const submitFree = useAudioSettingsStore(s => s.handleSubmitAiFreePrompt);
    const cancelAi = useAudioSettingsStore(s => s.handleCancelAiGeneration);
    const startAb = useAudioSettingsStore(s => s.handleStartAiAbBlind);
    const switchAb = useAudioSettingsStore(s => s.handleSwitchAiAbSlot);
    const pickAb = useAudioSettingsStore(s => s.handlePickAiAbWinner);
    const undoAi = useAudioSettingsStore(s => s.handleUndoAiTuner);
    const redoAi = useAudioSettingsStore(s => s.handleRedoAiTuner);
    const regenAi = useAudioSettingsStore(s => s.handleRegenerateAiTuner);
    const saveAi = useAudioSettingsStore(s => s.handleSaveAiRecipe);
    const setSoundBypass = useAudioSettingsStore(s => s.handleSetSoundBypass);

    const [expanded, setExpanded] = useState(() => Boolean(aiSession.history.length || aiSession.abSession?.active));
    const [promptInput, setPromptInput] = useState(aiSession.lastPrompt);
    const [saveName, setSaveName] = useState('');

    const currentEntry = getCurrentAiHistoryEntry(aiSession);
    const feedbackOptions = getDynamicFeedbackOptions(aiSession.activeSimplePresetId, currentEntry?.recipe ?? null);
    const ab = aiSession.abSession;

    return (
        <div className={`rounded-2xl border p-3.5 ${styles.surfaceClass}`}>
            <button
                type="button"
                onClick={() => setExpanded(v => !v)}
                className="flex w-full items-center justify-between gap-3 text-left"
            >
                <div className="flex items-center gap-2.5">
                    <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                        style={{
                            color: styles.selectedAccentColor,
                            backgroundColor: colorWithAlpha(styles.selectedAccentColor, 0.12),
                        }}
                    >
                        <Sparkles size={15} />
                    </span>
                    <div>
                        <div className="flex items-center gap-1.5">
                            <span className={`text-xs font-semibold ${styles.valueTextClass}`}>AI 调音师</span>
                            <span
                                className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                                style={{
                                    color: styles.selectedAccentColor,
                                    backgroundColor: colorWithAlpha(styles.selectedAccentColor, 0.12),
                                }}
                            >
                                测试模式 · 本地模拟
                            </span>
                        </div>
                        <p className={`text-[11px] ${styles.inactiveText}`}>
                            不懂音频参数也能调出喜欢的声音，支持小白快选、自然语言与 A/B 盲听
                        </p>
                    </div>
                </div>
                <span className="text-xs font-medium" style={{ color: styles.selectedAccentColor }}>
                    {expanded ? '收起' : '体验'}
                </span>
            </button>

            {expanded ? (
                <div className="mt-3 space-y-3 border-t pt-3" style={{ borderColor: colorWithAlpha(styles.selectedAccentColor, 0.14) }}>
                    <div className="flex gap-1.5">
                        {(['simple', 'free'] as const).map(m => (
                            <button
                                key={m}
                                type="button"
                                onClick={() => setMode(m)}
                                className={`flex-1 rounded-xl border py-1.5 text-xs font-medium ${styles.buttonClass}`}
                                style={aiSession.mode === m ? {
                                    color: styles.selectedAccentColor,
                                    borderColor: colorWithAlpha(styles.selectedAccentColor, 0.5),
                                    backgroundColor: colorWithAlpha(styles.selectedAccentColor, 0.12),
                                } : undefined}
                            >
                                {m === 'simple' ? '小白模式（推荐）' : '自由调音'}
                            </button>
                        ))}
                    </div>

                    {aiSession.mode === 'simple' ? (
                        <div className="space-y-2">
                            <div className={`text-xs font-semibold ${styles.valueTextClass}`}>今天想听到什么感觉？</div>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                {AI_TUNER_SIMPLE_PRESETS.map(item => {
                                    const active = aiSession.activeSimplePresetId === item.id;
                                    return (
                                        <button
                                            key={item.id}
                                            type="button"
                                            onClick={() => { runSimple(item.id); onSynced?.(); }}
                                            className={`rounded-xl border p-2.5 text-left ${styles.buttonClass}`}
                                            style={active ? {
                                                color: styles.selectedAccentColor,
                                                borderColor: colorWithAlpha(styles.selectedAccentColor, 0.55),
                                                backgroundColor: colorWithAlpha(styles.selectedAccentColor, 0.12),
                                            } : undefined}
                                        >
                                            <div className="text-xs font-semibold">{item.title}</div>
                                            <div className={`text-[11px] ${styles.inactiveText}`}>{item.subtitle}</div>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-2">
                            <textarea
                                value={promptInput}
                                onChange={e => setPromptInput(e.target.value.slice(0, 240))}
                                rows={2}
                                placeholder="例如：像在小型 Livehouse 听歌 / 温柔一点，但不要太闷"
                                className={`w-full rounded-xl border p-2.5 text-xs outline-none ${styles.surfaceClass} ${styles.valueTextClass}`}
                            />
                            <div className="flex flex-wrap gap-1.5">
                                {['想要听起来很有氛围感', '像在小型 Livehouse 听歌', '想让声音温柔一点，但不要太闷'].map(example => (
                                    <button
                                        key={example}
                                        type="button"
                                        onClick={() => {
                                            setPromptInput(example);
                                            void submitFree(example).then(() => onSynced?.());
                                        }}
                                        className={`rounded-full border px-2.5 py-1 text-[11px] ${styles.buttonClass}`}
                                    >
                                        {example}
                                    </button>
                                ))}
                            </div>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (busy) cancelAi();
                                        else void submitFree(promptInput).then(() => onSynced?.());
                                    }}
                                    className="flex-1 rounded-xl border py-1.5 text-xs font-semibold"
                                    style={{
                                        color: styles.selectedAccentColor,
                                        borderColor: colorWithAlpha(styles.selectedAccentColor, 0.5),
                                        backgroundColor: colorWithAlpha(styles.selectedAccentColor, 0.14),
                                    }}
                                >
                                    {busy ? '生成中 · 点击取消' : '生成音效'}
                                </button>
                                {currentEntry ? (
                                    <button
                                        type="button"
                                        onClick={() => void regenAi().then(() => onSynced?.())}
                                        className={`rounded-xl border px-3 py-1.5 text-xs ${styles.buttonClass}`}
                                    >
                                        重新生成
                                    </button>
                                ) : null}
                            </div>
                        </div>
                    )}

                    {error ? (
                        <div className="rounded-xl border border-red-400/40 bg-red-500/10 p-2 text-xs text-red-400">{error}</div>
                    ) : (notice || currentEntry?.explanation) ? (
                        <div className={`rounded-xl border p-2.5 text-xs ${styles.surfaceClass} ${styles.valueTextClass}`}>
                            {notice || currentEntry?.explanation}
                        </div>
                    ) : null}

                    {ab?.active ? (
                        <div className="space-y-2 rounded-xl border p-2.5" style={{ borderColor: colorWithAlpha(styles.selectedAccentColor, 0.4) }}>
                            <div className={`text-xs font-semibold ${styles.valueTextClass}`}>A/B 双方案盲听（同首歌无缝切换）</div>
                            <div className="flex gap-2">
                                {(['A', 'B'] as const).map(slot => (
                                    <button
                                        key={slot}
                                        type="button"
                                        onClick={() => { switchAb(slot); onSynced?.(); }}
                                        className={`flex-1 rounded-lg border py-1.5 text-xs font-semibold ${styles.buttonClass}`}
                                        style={!soundBypass && ab.activeSlot === slot ? {
                                            color: styles.selectedAccentColor,
                                            borderColor: styles.selectedAccentColor,
                                            backgroundColor: colorWithAlpha(styles.selectedAccentColor, 0.14),
                                        } : undefined}
                                    >
                                        试听方案 {slot}
                                    </button>
                                ))}
                                <button
                                    type="button"
                                    onClick={() => { setSoundBypass(!soundBypass); onSynced?.(); }}
                                    className={`rounded-lg border px-3 py-1.5 text-xs ${styles.buttonClass}`}
                                >
                                    原声
                                </button>
                            </div>
                            <div className={`text-[11px] ${styles.inactiveText}`}>
                                {ab.activeSlot === 'B' ? ab.summaryB : ab.summaryA}
                            </div>
                            <div className="flex gap-2">
                                {(['A', 'B'] as const).map(slot => (
                                    <button
                                        key={slot}
                                        type="button"
                                        onClick={() => { pickAb(slot); onSynced?.(); }}
                                        className="flex-1 rounded-lg border py-1 text-xs font-medium"
                                        style={{ color: styles.selectedAccentColor, borderColor: colorWithAlpha(styles.selectedAccentColor, 0.45) }}
                                    >
                                        我更喜欢 {slot}
                                    </button>
                                ))}
                            </div>
                        </div>
                    ) : null}

                    {currentEntry ? (
                        <div className="space-y-2">
                            {aiSession.mode === 'simple' && !ab?.active ? (
                                <div className="flex flex-wrap gap-1.5">
                                    {feedbackOptions.map(fb => (
                                        <button
                                            key={fb.id}
                                            type="button"
                                            onClick={() => { applyFeedback(fb.id); onSynced?.(); }}
                                            className={`rounded-full border px-2.5 py-1 text-[11px] ${styles.buttonClass}`}
                                        >
                                            {fb.label}
                                        </button>
                                    ))}
                                </div>
                            ) : null}
                            <div className="flex flex-wrap items-center gap-1.5">
                                {!ab?.active ? (
                                    <button type="button" onClick={() => { startAb(); onSynced?.(); }} className={`rounded-full border px-2.5 py-1 text-[11px] ${styles.buttonClass}`}>
                                        A/B 盲听
                                    </button>
                                ) : null}
                                {aiSession.historyIndex > 0 ? (
                                    <button type="button" onClick={() => { undoAi(); onSynced?.(); }} className={`rounded-full border px-2.5 py-1 text-[11px] ${styles.buttonClass}`}>
                                        撤销
                                    </button>
                                ) : null}
                                {aiSession.historyIndex < aiSession.history.length - 1 ? (
                                    <button type="button" onClick={() => { redoAi(); onSynced?.(); }} className={`rounded-full border px-2.5 py-1 text-[11px] ${styles.buttonClass}`}>
                                        恢复
                                    </button>
                                ) : null}
                                <input
                                    value={saveName}
                                    onChange={e => setSaveName(e.target.value.slice(0, 32))}
                                    placeholder="配方名称（可选）"
                                    className={`ml-auto w-28 rounded-full border px-2.5 py-1 text-[11px] outline-none ${styles.surfaceClass}`}
                                />
                                <button
                                    type="button"
                                    onClick={() => { saveAi(saveName); setSaveName(''); onSynced?.(); }}
                                    className="rounded-full border px-3 py-1 text-[11px] font-semibold"
                                    style={{
                                        color: styles.selectedAccentColor,
                                        borderColor: colorWithAlpha(styles.selectedAccentColor, 0.5),
                                        backgroundColor: colorWithAlpha(styles.selectedAccentColor, 0.12),
                                    }}
                                >
                                    保存配方
                                </button>
                            </div>
                        </div>
                    ) : null}
                </div>
            ) : null}
        </div>
    );
};
