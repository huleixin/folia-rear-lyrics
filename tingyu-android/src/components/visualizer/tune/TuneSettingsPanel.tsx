import React, { useLayoutEffect, useRef } from 'react';
import { useVisualizerSettingsStore } from '../../../stores/useVisualizerSettingsStore';
import type { VisualizerSettingsPanelProps } from '../definition';
import { Group, Row, Segmented, ToggleRow, type SettingsGroupDef } from '../StagePanelControls';
import { paintActor } from './actor';
import { REST } from './mood';
import { getShownScene } from './shownScene';
import {
    characters,
    DEFAULT_TUNE_TUNING,
    nextScene,
    sceneChoices,
    type Character,
    type SceneChoice,
    type TuneTuning,
} from './types';

// Each tile shows the resting pose cut from the 48 × 48 actor sheet, without a Pixi instance per tile. The crops
// share the tile's 16 : 10 shape: one for the small original, one fitting every persona with its ears and halo.
const CROPS = { original: [12, 24, 24, 15], persona: [4, 14, 40, 25] } as const;
const FONT_URL = 'https://github.com/TakWolf/fusion-pixel-font';
const SCENE_GROUP: SettingsGroupDef = { id: 'vis-tune-scene', titleKey: 'options.tuneScene' };
const CHARACTER_GROUP: SettingsGroupDef = { id: 'vis-tune-character', titleKey: 'options.tuneCharacter' };

function Portrait({ character }: { character: Character }) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const [x, y, w, h] = CROPS[character === 'original' ? 'original' : 'persona'];
    useLayoutEffect(() => {
        const ctx = canvas.current?.getContext('2d');
        if (!ctx) return;
        const sheet = document.createElement('canvas');
        sheet.width = 48;
        sheet.height = 48;
        const art = sheet.getContext('2d');
        if (!art) return;
        paintActor(
            art,
            { act: 'look', t: 1, time: 0, dir: 0, gait: 0, scene: 1, world: 0, x: 0, y: 0, cam: 0, left: 0, spot: 0, pose: REST, trick: null },
            0.5,
            character,
        );
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
        ctx.drawImage(sheet, x, y, w, h, 0, 0, ctx.canvas.width, ctx.canvas.height);
    }, [character, x, y, w, h]);
    return (
        <canvas
            ref={canvas}
            width={160}
            height={100}
            aria-hidden="true"
            data-native-decoration="true"
            className="block w-full aspect-[16/10] [image-rendering:pixelated]"
        />
    );
}

const TuneSettingsPanel: React.FC<VisualizerSettingsPanelProps & {
    tuning: TuneTuning;
    onTuningChange: (patch: Partial<TuneTuning>) => void;
}> = ({
    t,
    isDaylight,
    theme,
    tuning,
    onTuningChange,
}) => {
    const resolved = tuning ?? DEFAULT_TUNE_TUNING;
    const accent = theme.accentColor || '#22c55e';
    const nextChoice = nextScene(resolved.scene, getShownScene());

    return (
        <>
            <Group def={SCENE_GROUP}>
                <Row label={t('options.tuneScene')} note={t('options.tuneSceneHint')}>
                    <Segmented<SceneChoice>
                        value={resolved.scene}
                        options={sceneChoices.map(value => ({ value, label: t(`options.tuneScene_${value}`) }))}
                        onChange={scene => onTuningChange({ scene })}
                    />
                </Row>
                <div
                    className="flex items-center justify-between gap-3 pt-1"
                    data-settings-row=""
                    data-settings-style='{"align":"between","gap":12,"padding":[4,0,4,0]}'
                    data-settings-layout="row"
                >
                    <span
                        className="text-sm font-medium"
                        style={{ color: theme.primaryColor }}
                        data-settings-title=""
                        data-settings-style='{"font":14,"weight":500,"tone":"text"}'
                        data-settings-layout="column"
                    >
                        {t('options.tuneSceneNext')}
                    </span>
                    <button
                        type="button"
                        onClick={() => onTuningChange({ scene: nextChoice })}
                        className="rounded-lg border px-3 py-1.5 text-xs font-medium transition-opacity hover:opacity-85"
                        style={{
                            color: theme.primaryColor,
                            borderColor: isDaylight ? 'rgba(24,24,27,0.16)' : 'rgba(255,255,255,0.16)',
                            backgroundColor: isDaylight ? 'rgba(24,24,27,0.05)' : 'rgba(255,255,255,0.06)',
                        }}
                        data-settings-style='{"radius":8,"border":true,"font":12,"weight":500,"padding":[12,6,12,6]}'
                        data-settings-layout="row"
                    >
                        {t(`options.tuneScene_${nextChoice}`)}
                    </button>
                </div>
                <ToggleRow
                    label={t('options.tuneKeywordColors')}
                    note={t('options.tuneKeywordColorsHint')}
                    checked={resolved.keywordColors}
                    onChange={keywordColors => onTuningChange({ keywordColors })}
                />
            </Group>

            <Group def={CHARACTER_GROUP}>
                <div
                    className="grid grid-cols-4 gap-2"
                    role="radiogroup"
                    aria-label={t('options.tuneCharacter')}
                    data-settings-layout="grid"
                    data-settings-style='{"tone":"choice","columns":4,"gap":8}'
                >
                    {characters.map(character => {
                        const selected = resolved.character === character;
                        return (
                            <button
                                key={character}
                                type="button"
                                role="radio"
                                aria-checked={selected}
                                aria-pressed={selected}
                                onClick={() => onTuningChange({ character })}
                                className="group flex flex-col items-center overflow-hidden rounded-xl border p-1.5 text-center transition-all"
                                style={{
                                    color: theme.primaryColor,
                                    borderColor: selected ? accent : (isDaylight ? 'rgba(24,24,27,0.12)' : 'rgba(255,255,255,0.12)'),
                                    boxShadow: selected ? `inset 0 0 0 1px ${accent}` : undefined,
                                    backgroundColor: selected
                                        ? (isDaylight ? `${accent}14` : `${accent}20`)
                                        : (isDaylight ? 'rgba(24,24,27,0.03)' : 'rgba(255,255,255,0.04)'),
                                }}
                                data-settings-style='{"radius":12,"border":true,"tone":"choice","font":11,"weight":500,"padding":[6,8,6,8],"gap":4}'
                                data-settings-layout="column"
                            >
                                <Portrait character={character} />
                                <span className="mt-1 block w-full truncate text-[11px] font-medium leading-tight">
                                    {t(`options.tuneName_${character}`)}
                                </span>
                            </button>
                        );
                    })}
                </div>
                <p
                    className="pt-2 text-xs leading-relaxed opacity-75"
                    style={{ color: theme.secondaryColor }}
                    data-settings-style='{"font":12,"tone":"muted","padding":[6,0,2,0]}'
                    data-settings-layout="wrap"
                >
                    {t('options.tuneFontCredit')}{' '}
                    <a
                        href={FONT_URL}
                        target="_blank"
                        rel="noreferrer"
                        className="underline underline-offset-2 hover:opacity-80"
                        style={{ color: theme.primaryColor }}
                    >
                        {t('options.tuneFontCreditLink')}
                    </a>
                </p>
            </Group>
        </>
    );
};

export default function TuneSettingsPanelBridge(props: VisualizerSettingsPanelProps) {
    const saved = useVisualizerSettingsStore(state => state.tuneTuning);
    return (
        <TuneSettingsPanel
            {...props}
            tuning={props.tuneTuning ?? saved}
            onTuningChange={props.onTuneTuningChange ?? (patch => useVisualizerSettingsStore.getState().handleSetTuneTuning(patch))}
        />
    );
}
