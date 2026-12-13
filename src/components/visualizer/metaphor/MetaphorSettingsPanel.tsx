import React, { useEffect, useRef, useState } from 'react';
import { useVisualizerSettingsStore } from '../../../stores/useVisualizerSettingsStore';
import { Group, SliderRow, times, ToggleRow, type SettingsGroupDef } from '../StagePanelControls';
import { StageModeQualityRow } from '../StageModeQualityRow';
import type { VisualizerSettingsPanelProps } from '../definition';
import { DEFAULT_METAPHOR_TUNING, METAPHOR_LIMITS, type MetaphorBooleanKey, type MetaphorNumberKey, type MetaphorTuning } from './types';

// src/components/visualizer/metaphor/MetaphorSettingsPanel.tsx
// 隐喻的参数面板：镜头、墨、渲染三组，接入听屿共用设置控件与全局/单舞台画质系统。

const CAMERA_GROUP: SettingsGroupDef = { id: 'vis-metaphor-camera', titleKey: 'options.metaphorCameraSection' };
const INK_GROUP: SettingsGroupDef = { id: 'vis-metaphor-ink', titleKey: 'options.metaphorInkSection' };
const RENDER_GROUP: SettingsGroupDef = { id: 'vis-metaphor-render', titleKey: 'stageQuality.preset' };

type SliderSpec = [key: MetaphorNumberKey, labelKey: string, noteKey?: string];
type ToggleSpec = [key: MetaphorBooleanKey, labelKey: string, noteKey?: string];

const CAMERA_SLIDERS: SliderSpec[] = [
    ['cutPace', 'options.metaphorCutPace', 'options.metaphorCutPaceHint'],
    ['cameraMotion', 'options.metaphorCameraMotion'],
];
const CAMERA_TOGGLES: ToggleSpec[] = [
    ['negative', 'options.metaphorNegative', 'options.metaphorNegativeHint'],
    ['transitions', 'options.metaphorTransitions', 'options.metaphorTransitionsHint'],
];
const INK_TOGGLES: ToggleSpec[] = [
    ['flip', 'options.metaphorFlip', 'options.metaphorFlipHint'],
    ['keywordColors', 'options.metaphorKeywordColors', 'options.metaphorKeywordColorsHint'],
];
const INK_SLIDERS: SliderSpec[] = [
    ['flow', 'options.metaphorFlow'],
    ['blobs', 'options.metaphorBlobs'],
    ['halftone', 'options.metaphorHalftone'],
    ['grain', 'options.metaphorGrain'],
];

const MetaphorSettingsPanel: React.FC<VisualizerSettingsPanelProps & {
    tuning: MetaphorTuning;
    onTuningChange: (patch: Partial<MetaphorTuning>) => void;
}> = ({
    t,
    readOnlyExternalTunings,
    tuning,
    onTuningChange,
    onSliderPointerDown,
    onSliderCommit,
}) => {
    const resolved = tuning ?? DEFAULT_METAPHOR_TUNING;
    const drag = { onDragStart: onSliderPointerDown, onDragEnd: onSliderCommit };
    const renderSlider = ([key, labelKey, noteKey]: SliderSpec) => (
        <SliderRow
            {...drag}
            key={key}
            label={t(labelKey)}
            note={noteKey ? t(noteKey) : undefined}
            value={resolved[key]}
            min={METAPHOR_LIMITS[key].min}
            max={METAPHOR_LIMITS[key].max}
            step={0.05}
            format={times}
            onChange={value => onTuningChange({ [key]: value })}
        />
    );
    const renderToggle = ([key, labelKey, noteKey]: ToggleSpec) => (
        <ToggleRow
            key={key}
            label={t(labelKey)}
            note={noteKey ? t(noteKey) : undefined}
            checked={resolved[key]}
            onChange={value => onTuningChange({ [key]: value })}
        />
    );

    return (
        <>
            <Group def={CAMERA_GROUP}>
                {CAMERA_SLIDERS.map(renderSlider)}
                {CAMERA_TOGGLES.map(renderToggle)}
            </Group>

            <Group def={INK_GROUP}>
                {INK_TOGGLES.map(renderToggle)}
                {INK_SLIDERS.map(renderSlider)}
            </Group>

            {!readOnlyExternalTunings && (
                <Group def={RENDER_GROUP}>
                    <StageModeQualityRow mode="metaphor" antialias={false} />
                </Group>
            )}
        </>
    );
};

export default function MetaphorSettingsPanelBridge(props: VisualizerSettingsPanelProps) {
    const saved = useVisualizerSettingsStore(state => state.metaphorTuning);
    const [draft, setDraft] = useState(saved);
    const dragging = useRef(false);
    const latest = useRef(draft);
    useEffect(() => {
        if (!dragging.current) {
            setDraft(saved);
            latest.current = saved;
        }
    }, [saved]);
    const commit = () => {
        dragging.current = false;
        if (!props.onMetaphorTuningChange) useVisualizerSettingsStore.getState().handleSetMetaphorTuning(latest.current);
        props.onSliderCommit?.();
    };
    return (
        <MetaphorSettingsPanel
            {...props}
            tuning={props.metaphorTuning ?? draft}
            onTuningChange={props.onMetaphorTuningChange ?? (patch => {
                latest.current = { ...latest.current, ...patch };
                setDraft(latest.current);
                if (!dragging.current) useVisualizerSettingsStore.getState().handleSetMetaphorTuning(latest.current);
            })}
            onSliderPointerDown={() => {
                dragging.current = true;
                props.onSliderPointerDown?.();
            }}
            onSliderCommit={commit}
        />
    );
}
