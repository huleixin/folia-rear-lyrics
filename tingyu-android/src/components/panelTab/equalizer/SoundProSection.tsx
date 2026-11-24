import React from 'react';
import {
    Activity,
    BookmarkPlus,
    Check,
    Disc3,
    Mic,
    Orbit,
    SlidersHorizontal,
    Sparkles,
    Trash2,
} from 'lucide-react';
import { colorWithAlpha } from '../../visualizer/colorMix';
import {
    OFFICIAL_PRO_SOUNDSCAPES,
    OFFICIAL_SOUNDSCAPE_METAS,
    isOfficialSoundscapeId,
    type OfficialSoundscapeId,
    type SoundscapeStyleMode,
} from '../../../audio/officialSoundscapes';
import type { SoundRecipe } from '../../../audio/soundRecipe';
import type { EqualizerStyles } from './equalizerStyles';

// src/components/panelTab/equalizer/SoundProSection.tsx
// 听屿音效 Pro 界面区块：官方 Pro 声境卡片、声境强度与另存为个人配方、我的配方及预留 AI 调音师入口。

type SoundProSectionProps = {
    styles: EqualizerStyles;
    activeRecipeId: string;
    activeIntensity: number;
    styleMode: SoundscapeStyleMode;
    vintageVinylNoise: boolean;
    headroomDb: number;
    soundBypass: boolean;
    equalizerEnabled: boolean;
    userRecipes: SoundRecipe[];
    showProControls: boolean;
    onSelectOfficial: (id: OfficialSoundscapeId) => void;
    onChangeIntensity: (intensity: number) => void;
    onChangeStyleMode: (mode: SoundscapeStyleMode) => void;
    onToggleVintageNoise: () => void;
    onSaveAsCustom: () => void;
    onSelectUserRecipe: (recipe: SoundRecipe) => void;
    onDeleteUserRecipe: (id: string) => void;
    onToggleProControls: () => void;
    onClickAiPreview: () => void;
};

const ICON_BY_ID: Record<OfficialSoundscapeId, React.ReactNode> = {
    'official-galaxy': <Orbit size={16} />,
    'official-pulse': <Activity size={16} />,
    'official-whisper': <Mic size={16} />,
    'official-vintage': <Disc3 size={16} />,
};

export const SoundProSection: React.FC<SoundProSectionProps> = ({
    styles,
    activeRecipeId,
    activeIntensity,
    styleMode,
    vintageVinylNoise,
    headroomDb,
    soundBypass,
    equalizerEnabled,
    userRecipes,
    showProControls,
    onSelectOfficial,
    onChangeIntensity,
    onChangeStyleMode,
    onToggleVintageNoise,
    onSaveAsCustom,
    onSelectUserRecipe,
    onDeleteUserRecipe,
    onToggleProControls,
    onClickAiPreview,
}) => {
    const activeOfficial = isOfficialSoundscapeId(activeRecipeId)
        ? OFFICIAL_PRO_SOUNDSCAPES.find(r => r.id === activeRecipeId)
        : null;
    const activeOfficialMeta = isOfficialSoundscapeId(activeRecipeId)
        ? OFFICIAL_SOUNDSCAPE_METAS.find(m => m.id === activeRecipeId)
        : null;

    return (
        <div className="mb-4 space-y-4">
            {/* 官方 Pro 声境 */}
            <div>
                <div className="mb-2 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <span className={`text-xs font-semibold tracking-wide ${styles.valueTextClass}`}>
                            官方 Pro 声境
                        </span>
                        <span
                            className="rounded-full px-1.5 py-0.5 text-[10px] font-bold tracking-wider"
                            style={{
                                color: styles.selectedAccentColor,
                                backgroundColor: colorWithAlpha(styles.selectedAccentColor, 0.14),
                            }}
                        >
                            PRO · 限时全免试听
                        </span>
                    </div>
                    <div className="flex items-center gap-2">
                        <div className={`inline-flex rounded-full border p-0.5 ${styles.surfaceClass}`}>
                            {(['natural', 'vivid'] as const).map((modeKey) => {
                                const selectedMode = styleMode === modeKey;
                                return (
                                    <button
                                        key={modeKey}
                                        type="button"
                                        onClick={() => onChangeStyleMode(modeKey)}
                                        aria-pressed={selectedMode}
                                        className="rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors"
                                        style={selectedMode ? {
                                            color: styles.selectedAccentColor,
                                            backgroundColor: colorWithAlpha(styles.selectedAccentColor, 0.16),
                                        } : undefined}
                                    >
                                        {modeKey === 'natural' ? '自然' : '鲜明'}
                                    </button>
                                );
                            })}
                        </div>
                        <button
                            type="button"
                            onClick={onToggleProControls}
                            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${styles.buttonClass}`}
                            style={showProControls ? {
                                color: styles.selectedAccentColor,
                                borderColor: colorWithAlpha(styles.selectedAccentColor, 0.45),
                                backgroundColor: colorWithAlpha(styles.selectedAccentColor, 0.1),
                            } : undefined}
                        >
                            <SlidersHorizontal size={12} />
                            {showProControls ? '收起专业调音' : '专业调音'}
                        </button>
                    </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {OFFICIAL_SOUNDSCAPE_METAS.map((meta) => {
                        const selected = equalizerEnabled && activeRecipeId === meta.id;
                        return (
                            <button
                                key={meta.id}
                                type="button"
                                onClick={() => onSelectOfficial(meta.id)}
                                aria-pressed={selected}
                                className={`group flex flex-col justify-between rounded-2xl border p-3 text-left transition-all ${styles.surfaceClass}`}
                                style={selected ? {
                                    borderColor: colorWithAlpha(styles.selectedAccentColor, 0.65),
                                    backgroundColor: colorWithAlpha(styles.selectedAccentColor, styles.isDaylight ? 0.12 : 0.14),
                                } : undefined}
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <span
                                            className="flex h-7 w-7 items-center justify-center rounded-xl"
                                            style={{
                                                color: selected ? styles.selectedAccentColor : undefined,
                                                backgroundColor: colorWithAlpha(styles.selectedAccentColor, selected ? 0.18 : 0.08),
                                            }}
                                        >
                                            {ICON_BY_ID[meta.id]}
                                        </span>
                                        <div>
                                            <div className="flex items-center gap-1.5">
                                                <span className={`text-xs font-semibold ${styles.valueTextClass}`}>
                                                    {meta.name}
                                                </span>
                                                <span className={`text-[10px] ${styles.inactiveText}`}>
                                                    {meta.englishName}
                                                </span>
                                            </div>
                                            <div className={`text-[10px] ${styles.inactiveText}`}>
                                                {meta.accentHint}
                                            </div>
                                        </div>
                                    </div>
                                    <span
                                        className="flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold"
                                        style={selected ? {
                                            color: '#ffffff',
                                            backgroundColor: styles.selectedAccentColor,
                                        } : undefined}
                                    >
                                        {selected ? <Check size={11} /> : null}
                                    </span>
                                </div>
                                <p className={`mt-2 line-clamp-2 text-[11px] leading-relaxed ${styles.inactiveText}`}>
                                    {meta.tagline}
                                </p>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* 当前官方声境详情：强度调节 + 另存为个人配方 */}
            {activeOfficial && activeOfficialMeta && equalizerEnabled ? (
                <div
                    className={`rounded-2xl border p-3 transition-all ${styles.surfaceClass}`}
                    style={{
                        borderColor: colorWithAlpha(styles.selectedAccentColor, 0.32),
                    }}
                >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <div className={`text-xs font-semibold ${styles.valueTextClass}`}>
                                {activeOfficialMeta.name} {activeOfficialMeta.englishName}
                                {soundBypass ? '（原声对比旁路中）' : ''}
                            </div>
                            <div className={`mt-0.5 text-[11px] ${styles.inactiveText}`}>
                                {styleMode === 'vivid' ? activeOfficialMeta.vividHint : activeOfficialMeta.naturalHint}
                            </div>
                            {headroomDb < 0 ? (
                                <div className={`mt-0.5 text-[10px] ${styles.inactiveText}`}>
                                    已保留 {headroomDb.toFixed(1)} dB 防削波余量（原声 A/B 为真实 0 dB 直通）
                                </div>
                            ) : null}
                        </div>
                        <button
                            type="button"
                            onClick={onSaveAsCustom}
                            className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors ${styles.buttonClass}`}
                        >
                            <BookmarkPlus size={13} />
                            另存为个人配方
                        </button>
                    </div>

                    <div className="mt-3 flex items-center gap-3">
                        <span className={`w-16 shrink-0 text-[11px] font-medium ${styles.inactiveText}`}>
                            声境强度
                        </span>
                        <input
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            value={Math.round(activeIntensity * 100)}
                            onChange={e => onChangeIntensity(Number(e.target.value) / 100)}
                            aria-label="声境强度"
                            className="h-1.5 flex-1 cursor-pointer accent-current"
                            style={{ color: styles.selectedAccentColor }}
                        />
                        <span className={`w-11 text-right font-mono text-[11px] font-semibold ${styles.valueTextClass}`}>
                            {Math.round(activeIntensity * 100)}%
                        </span>
                    </div>

                    {activeOfficial.id === 'official-vintage' ? (
                        <button
                            type="button"
                            onClick={onToggleVintageNoise}
                            aria-pressed={vintageVinylNoise}
                            className={`mt-2.5 flex w-full items-center justify-between rounded-xl border px-3 py-1.5 text-[11px] transition-colors ${styles.buttonClass}`}
                            style={vintageVinylNoise ? {
                                color: styles.selectedAccentColor,
                                borderColor: colorWithAlpha(styles.selectedAccentColor, 0.45),
                                backgroundColor: colorWithAlpha(styles.selectedAccentColor, 0.1),
                            } : undefined}
                        >
                            <span>黑胶轻氛围底噪（默认关闭）</span>
                            <span className="font-semibold">{vintageVinylNoise ? '已开启' : '已关闭'}</span>
                        </button>
                    ) : null}
                </div>
            ) : null}

            {/* 我的个人另存配方 */}
            {userRecipes.length > 0 ? (
                <div>
                    <div className={`mb-1.5 text-[11px] font-semibold ${styles.inactiveText}`}>
                        我的音效配方
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                        {userRecipes.map((recipe) => {
                            const selected = equalizerEnabled && activeRecipeId === recipe.id;
                            return (
                                <div
                                    key={recipe.id}
                                    className={`inline-flex items-center gap-1 rounded-full border pl-3 pr-1.5 py-1 text-[11px] font-medium transition-colors ${styles.buttonClass}`}
                                    style={selected ? {
                                        color: styles.selectedAccentColor,
                                        borderColor: colorWithAlpha(styles.selectedAccentColor, 0.55),
                                        backgroundColor: colorWithAlpha(styles.selectedAccentColor, 0.12),
                                    } : undefined}
                                >
                                    <button
                                        type="button"
                                        onClick={() => onSelectUserRecipe(recipe)}
                                        className="truncate max-w-[140px]"
                                    >
                                        {recipe.name}
                                    </button>
                                    {!recipe.id.startsWith('migrated-') ? (
                                        <button
                                            type="button"
                                            onClick={() => onDeleteUserRecipe(recipe.id)}
                                            aria-label={`删除 ${recipe.name}`}
                                            className="rounded-full p-0.5 opacity-60 hover:opacity-100"
                                        >
                                            <Trash2 size={11} />
                                        </button>
                                    ) : null}
                                </div>
                            );
                        })}
                    </div>
                </div>
            ) : null}

            {/* 预留第三阶段：AI 调音师入口 */}
            <button
                type="button"
                onClick={onClickAiPreview}
                className={`flex w-full items-center justify-between gap-3 rounded-2xl border border-dashed px-3.5 py-2.5 text-left transition-colors ${styles.surfaceClass}`}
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
                            <span className={`text-xs font-semibold ${styles.valueTextClass}`}>
                                AI 调音师
                            </span>
                            <span
                                className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                                style={{
                                    color: styles.selectedAccentColor,
                                    backgroundColor: colorWithAlpha(styles.selectedAccentColor, 0.12),
                                }}
                            >
                                即将上线
                            </span>
                        </div>
                        <p className={`text-[11px] ${styles.inactiveText}`}>
                            即将支持按自然语言描述自动生成安全调音配方，敬请期待
                        </p>
                    </div>
                </div>
            </button>
        </div>
    );
};
