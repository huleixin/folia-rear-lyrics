import React, { useMemo } from 'react';
import { DEFAULT_PENDOLO_TUNING, type PendoloTuning } from '../../../types';
import { type VisualizerSettingsPanelProps } from '../definition';
import VisualizerPresetGroup, { type VisualizerPresetOption } from '../VisualizerPresetGroup';
import {
    PENDOLO_HUB_VIEW_BACK_MAX,
    PENDOLO_HUB_VIEW_BACK_MIN,
    PENDOLO_HUB_VIEW_HEIGHT_MAX,
    PENDOLO_HUB_VIEW_HEIGHT_MIN,
    PENDOLO_TILT_LIMIT_DEG,
} from './pendoloDialProjection';

type PendoloPresetId = 'default' | 'preset1' | 'preset2' | 'preset3' | 'custom';

const PENDOLO_PRESET_TILT_FORWARD: Partial<PendoloTuning> = {
    arcRadius: 0.5,
    wheelCenterX: 0.3,
    tickSnappiness: 1.8,
    tiltDeg: 40,
    tiltAxisDeg: -10,
    parallaxDepth: 2,
};

const PENDOLO_PRESET_TILT: Partial<PendoloTuning> = {
    arcRadius: 0.5,
    wheelCenterX: 0.3,
    tiltDeg: -53,
    tiltAxisDeg: 66,
    parallaxDepth: 1.65,
};

const PENDOLO_PRESET_HUB_VIEW: Partial<PendoloTuning> = {
    hubView: true,
    hubViewHeight: 1.4,
    hubViewBack: 1.2,
    parallaxDepth: 1,
};

// src/components/visualizer/pendolo/PendoloSettingsPanel.tsx
// Owns Pendolo-specific tuning controls while reusing the shared themed preset group.
const PendoloSettingsPanel: React.FC<VisualizerSettingsPanelProps> = ({
    t,
    isDaylight,
    theme,
    rangeInputClass,
    pendoloTuning,
    onPendoloTuningChange,
    onSliderPointerDown,
    onSliderCommit,
}) => {
    const resolvedTuning = pendoloTuning ?? DEFAULT_PENDOLO_TUNING;
    const mirrored = resolvedTuning.mirrorLayout === true;
    const hubView = resolvedTuning.hubView === true;
    const groupKeys = Object.keys(DEFAULT_PENDOLO_TUNING) as (keyof PendoloTuning)[];
    const groupDefaults = useMemo(() => ({ ...DEFAULT_PENDOLO_TUNING }), []);
    const presetBase = useMemo(() => ({ ...groupDefaults, mirrorLayout: mirrored }), [groupDefaults, mirrored]);
    const presetTiltForward = useMemo(() => ({ ...presetBase, ...PENDOLO_PRESET_TILT_FORWARD }), [presetBase]);
    const presetTilt = useMemo(() => ({ ...presetBase, ...PENDOLO_PRESET_TILT }), [presetBase]);
    const presetHubView = useMemo(() => ({ ...presetBase, ...PENDOLO_PRESET_HUB_VIEW }), [presetBase]);

    const matchesGroup = (target: Partial<PendoloTuning>) => groupKeys.every((key) => {
        const value = resolvedTuning[key] ?? DEFAULT_PENDOLO_TUNING[key];
        const expected = target[key];
        return typeof value === 'number' && typeof expected === 'number'
            ? Math.abs(value - expected) < 1e-6
            : value === expected;
    });

    const activePreset: PendoloPresetId = matchesGroup(groupDefaults)
        ? 'default'
        : matchesGroup(presetTiltForward)
            ? 'preset1'
            : matchesGroup(presetTilt)
                ? 'preset2'
                : matchesGroup(presetHubView)
                    ? 'preset3'
                    : 'custom';

    const presetOptions: VisualizerPresetOption<PendoloPresetId>[] = useMemo(() => ([
        { value: 'default', label: t('options.pendoloPresetDefault') },
        { value: 'preset1', label: t('options.pendoloPreset1') },
        { value: 'preset2', label: t('options.pendoloPreset2') },
        { value: 'preset3', label: t('options.pendoloPreset3') },
    ]), [t]);

    const booleanToggleOptions: VisualizerPresetOption<boolean>[] = useMemo(() => ([
        { value: true, label: t('options.pendoloCenterGradientOn') },
        { value: false, label: t('options.pendoloCenterGradientOff') },
    ]), [t]);
    const centerGradientOptions = booleanToggleOptions;
    const coverOnWatchFaceOptions: VisualizerPresetOption<boolean>[] = useMemo(() => ([
        { value: true, label: t('options.pendoloCoverOnWatchFaceOn') },
        { value: false, label: t('options.pendoloCoverOnWatchFaceOff') },
    ]), [t]);
    const lineGlowOptions: VisualizerPresetOption<boolean>[] = useMemo(() => ([
        { value: true, label: t('options.pendoloLineGlowOn') },
        { value: false, label: t('options.pendoloLineGlowOff') },
    ]), [t]);
    const gearDecorOptions: VisualizerPresetOption<PendoloTuning['showGearDecor']>[] = useMemo(() => ([
        { value: 'none', label: t('options.decorNone') },
        { value: 'subtle', label: t('options.decorSubtle') },
        { value: 'full', label: t('options.decorFull') },
    ]), [t]);

    const handlePresetSelect = (presetId: PendoloPresetId) => {
        if (presetId === 'default') onPendoloTuningChange?.(groupDefaults);
        else if (presetId === 'preset1') onPendoloTuningChange?.(presetTiltForward);
        else if (presetId === 'preset2') onPendoloTuningChange?.(presetTilt);
        else if (presetId === 'preset3') onPendoloTuningChange?.(presetHubView);
    };

    return (
        <div className="space-y-4" data-settings-style='{"gap":16}' data-settings-layout="column">
            <VisualizerPresetGroup
                label={t('options.pendoloSettings')}
                value={activePreset}
                options={presetOptions}
                onChange={handlePresetSelect}
                isDaylight={isDaylight}
                theme={theme}
            />

            <VisualizerPresetGroup
                label={t('options.pendoloMirrorLayout')}
                value={mirrored}
                options={booleanToggleOptions}
                onChange={(next) => onPendoloTuningChange?.({ mirrorLayout: next })}
                isDaylight={isDaylight}
                theme={theme}
            />

            <div className="space-y-2" data-settings-style='{"gap":8}' data-settings-layout="column">
                <div className="flex items-center justify-between text-sm" style={{ color: 'var(--text-primary)' }} data-settings-style='{"align":"between","font":14,"tone":"text"}' data-settings-layout="row">
                    <span data-settings-style='{"grow":true}' data-settings-layout="wrap">{t(mirrored ? 'options.pendoloWheelCenterXMirrored' : 'options.pendoloWheelCenterX')}</span>
                    <span className="font-mono opacity-70" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"tone":"muted"}' data-settings-layout="wrap">
                        {resolvedTuning.wheelCenterX > 0 ? '+' : ''}{Math.round(resolvedTuning.wheelCenterX * 100)}%
                    </span>
                </div>
                <input
                    type="range"
                    min="-0.20"
                    max="0.40"
                    step="0.01"
                    value={resolvedTuning.wheelCenterX}
                    onChange={(event) => onPendoloTuningChange?.({ wheelCenterX: parseFloat(event.target.value) })}
                    onPointerDown={onSliderPointerDown}
                    onPointerUp={onSliderCommit}
                    className={rangeInputClass}
                 data-settings-layout="column"/>
            </div>

            <div className="space-y-2" data-settings-style='{"gap":8}' data-settings-layout="column">
                <div className="flex items-center justify-between text-sm" style={{ color: 'var(--text-primary)' }} data-settings-style='{"align":"between","font":14,"tone":"text"}' data-settings-layout="row">
                    <span data-settings-style='{"grow":true}' data-settings-layout="wrap">{t('options.pendoloArcRadius')}</span>
                    <span className="font-mono opacity-70" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"tone":"muted"}' data-settings-layout="wrap">
                        {Math.round(resolvedTuning.arcRadius * 100)}%
                    </span>
                </div>
                <input
                    type="range"
                    min="0.25"
                    max="0.80"
                    step="0.01"
                    value={resolvedTuning.arcRadius}
                    onChange={(event) => onPendoloTuningChange?.({ arcRadius: parseFloat(event.target.value) })}
                    onPointerDown={onSliderPointerDown}
                    onPointerUp={onSliderCommit}
                    className={rangeInputClass}
                 data-settings-layout="column"/>
            </div>

            <div className="space-y-2" data-settings-style='{"gap":8}' data-settings-layout="column">
                <div className="flex items-center justify-between text-sm" style={{ color: 'var(--text-primary)' }} data-settings-style='{"align":"between","font":14,"tone":"text"}' data-settings-layout="row">
                    <span data-settings-style='{"grow":true}' data-settings-layout="wrap">{t('options.pendoloArcAngleDeg')}</span>
                    <span className="font-mono opacity-70" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"tone":"muted"}' data-settings-layout="wrap">
                        {Math.round(resolvedTuning.arcAngleDeg)}°
                    </span>
                </div>
                <input
                    type="range"
                    min="40"
                    max="160"
                    step="5"
                    value={resolvedTuning.arcAngleDeg}
                    onChange={(event) => onPendoloTuningChange?.({ arcAngleDeg: parseFloat(event.target.value) })}
                    onPointerDown={onSliderPointerDown}
                    onPointerUp={onSliderCommit}
                    className={rangeInputClass}
                 data-settings-layout="column"/>
            </div>

            <VisualizerPresetGroup
                label={t('options.pendoloHubView')}
                value={hubView}
                options={booleanToggleOptions}
                onChange={(next) => onPendoloTuningChange?.({ hubView: next })}
                isDaylight={isDaylight}
                theme={theme}
            />

            {hubView ? (
                <>
                    <div className="space-y-2" data-settings-style='{"gap":8}' data-settings-layout="column">
                        <div className="flex items-center justify-between text-sm" style={{ color: 'var(--text-primary)' }} data-settings-style='{"align":"between","font":14,"tone":"text"}' data-settings-layout="row">
                            <span data-settings-style='{"grow":true}' data-settings-layout="wrap">{t('options.pendoloHubViewHeight')}</span>
                            <span className="font-mono opacity-70" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"tone":"muted"}' data-settings-layout="wrap">
                                {(resolvedTuning.hubViewHeight ?? 1.4).toFixed(2)}x
                            </span>
                        </div>
                        <input
                            type="range"
                            min={PENDOLO_HUB_VIEW_HEIGHT_MIN}
                            max={PENDOLO_HUB_VIEW_HEIGHT_MAX}
                            step="0.05"
                            value={resolvedTuning.hubViewHeight ?? 1.4}
                            onChange={(event) => onPendoloTuningChange?.({ hubViewHeight: parseFloat(event.target.value) })}
                            onPointerDown={onSliderPointerDown}
                            onPointerUp={onSliderCommit}
                            className={rangeInputClass}
                         data-settings-layout="column"/>
                    </div>

                    <div className="space-y-2" data-settings-style='{"gap":8}' data-settings-layout="column">
                        <div className="flex items-center justify-between text-sm" style={{ color: 'var(--text-primary)' }} data-settings-style='{"align":"between","font":14,"tone":"text"}' data-settings-layout="row">
                            <span data-settings-style='{"grow":true}' data-settings-layout="wrap">{t('options.pendoloHubViewBack')}</span>
                            <span className="font-mono opacity-70" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"tone":"muted"}' data-settings-layout="wrap">
                                {(resolvedTuning.hubViewBack ?? 1.2).toFixed(2)}x
                            </span>
                        </div>
                        <input
                            type="range"
                            min={PENDOLO_HUB_VIEW_BACK_MIN}
                            max={PENDOLO_HUB_VIEW_BACK_MAX}
                            step="0.05"
                            value={resolvedTuning.hubViewBack ?? 1.2}
                            onChange={(event) => onPendoloTuningChange?.({ hubViewBack: parseFloat(event.target.value) })}
                            onPointerDown={onSliderPointerDown}
                            onPointerUp={onSliderCommit}
                            className={rangeInputClass}
                         data-settings-layout="column"/>
                    </div>
                </>
            ) : (
                <>
                    <div className="space-y-2" data-settings-style='{"gap":8}' data-settings-layout="column">
                        <div className="flex items-center justify-between text-sm" style={{ color: 'var(--text-primary)' }} data-settings-style='{"align":"between","font":14,"tone":"text"}' data-settings-layout="row">
                            <span data-settings-style='{"grow":true}' data-settings-layout="wrap">{t('options.pendoloTiltDeg')}</span>
                            <span className="font-mono opacity-70" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"tone":"muted"}' data-settings-layout="wrap">
                                {Math.round(resolvedTuning.tiltDeg ?? 0)}°
                            </span>
                        </div>
                        <input
                            type="range"
                            min={-PENDOLO_TILT_LIMIT_DEG}
                            max={PENDOLO_TILT_LIMIT_DEG}
                            step="1"
                            value={resolvedTuning.tiltDeg ?? 0}
                            onChange={(event) => onPendoloTuningChange?.({ tiltDeg: parseFloat(event.target.value) })}
                            onPointerDown={onSliderPointerDown}
                            onPointerUp={onSliderCommit}
                            className={rangeInputClass}
                         data-settings-layout="column"/>
                    </div>

                    <div className="space-y-2" data-settings-style='{"gap":8}' data-settings-layout="column">
                        <div className="flex items-center justify-between text-sm" style={{ color: 'var(--text-primary)' }} data-settings-style='{"align":"between","font":14,"tone":"text"}' data-settings-layout="row">
                            <span data-settings-style='{"grow":true}' data-settings-layout="wrap">{t('options.pendoloTiltAxisDeg')}</span>
                            <span className="font-mono opacity-70" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"tone":"muted"}' data-settings-layout="wrap">
                                {Math.round(resolvedTuning.tiltAxisDeg ?? 0)}°
                            </span>
                        </div>
                        <input
                            type="range"
                            min="-90"
                            max="90"
                            step="1"
                            value={resolvedTuning.tiltAxisDeg ?? 0}
                            onChange={(event) => onPendoloTuningChange?.({ tiltAxisDeg: parseFloat(event.target.value) })}
                            onPointerDown={onSliderPointerDown}
                            onPointerUp={onSliderCommit}
                            className={rangeInputClass}
                         data-settings-layout="column"/>
                    </div>
                </>
            )}

            <div className="space-y-2" data-settings-style='{"gap":8}' data-settings-layout="column">
                <div className="flex items-center justify-between text-sm" style={{ color: 'var(--text-primary)' }} data-settings-style='{"align":"between","font":14,"tone":"text"}' data-settings-layout="row">
                    <span data-settings-style='{"grow":true}' data-settings-layout="wrap">{t('options.pendoloParallaxDepth')}</span>
                    <span className="font-mono opacity-70" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"tone":"muted"}' data-settings-layout="wrap">
                        {(resolvedTuning.parallaxDepth ?? 1).toFixed(2)}x
                    </span>
                </div>
                <input
                    type="range"
                    min="0"
                    max="2"
                    step="0.05"
                    value={resolvedTuning.parallaxDepth ?? 1}
                    onChange={(event) => onPendoloTuningChange?.({ parallaxDepth: parseFloat(event.target.value) })}
                    onPointerDown={onSliderPointerDown}
                    onPointerUp={onSliderCommit}
                    className={rangeInputClass}
                 data-settings-layout="column"/>
            </div>

            <div className="space-y-2" data-settings-style='{"gap":8}' data-settings-layout="column">
                <div className="flex items-center justify-between text-sm" style={{ color: 'var(--text-primary)' }} data-settings-style='{"align":"between","font":14,"tone":"text"}' data-settings-layout="row">
                    <span data-settings-style='{"grow":true}' data-settings-layout="wrap">{t('options.pendoloTickSnappiness')}</span>
                    <span className="font-mono opacity-70" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"tone":"muted"}' data-settings-layout="wrap">
                        {resolvedTuning.tickSnappiness.toFixed(1)}x
                    </span>
                </div>
                <input
                    type="range"
                    min="0.5"
                    max="2.0"
                    step="0.1"
                    value={resolvedTuning.tickSnappiness}
                    onChange={(event) => onPendoloTuningChange?.({ tickSnappiness: parseFloat(event.target.value) })}
                    onPointerDown={onSliderPointerDown}
                    onPointerUp={onSliderCommit}
                    className={rangeInputClass}
                 data-settings-layout="column"/>
            </div>

            <div className="space-y-2" data-settings-style='{"gap":8}' data-settings-layout="column">
                <div className="flex items-center justify-between text-sm" style={{ color: 'var(--text-primary)' }} data-settings-style='{"align":"between","font":14,"tone":"text"}' data-settings-layout="row">
                    <span data-settings-style='{"grow":true}' data-settings-layout="wrap">{t('options.pendoloActiveScale')}</span>
                    <span className="font-mono opacity-70" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"tone":"muted"}' data-settings-layout="wrap">
                        {resolvedTuning.activeScale.toFixed(2)}x
                    </span>
                </div>
                <input
                    type="range"
                    min="1.00"
                    max="1.60"
                    step="0.05"
                    value={resolvedTuning.activeScale}
                    onChange={(event) => onPendoloTuningChange?.({ activeScale: parseFloat(event.target.value) })}
                    onPointerDown={onSliderPointerDown}
                    onPointerUp={onSliderCommit}
                    className={rangeInputClass}
                 data-settings-layout="column"/>
            </div>

            <VisualizerPresetGroup
                label={t('options.pendoloShowGearDecor')}
                value={resolvedTuning.showGearDecor}
                options={gearDecorOptions}
                onChange={(next) => onPendoloTuningChange?.({ showGearDecor: next })}
                isDaylight={isDaylight}
                theme={theme}
            />
            <VisualizerPresetGroup
                label={t('options.pendoloShowCenterGradient')}
                value={resolvedTuning.showCenterGradient ?? true}
                options={centerGradientOptions}
                onChange={(next) => onPendoloTuningChange?.({ showCenterGradient: next })}
                isDaylight={isDaylight}
                theme={theme}
            />
            <VisualizerPresetGroup
                label={t('options.pendoloShowCoverOnWatchFace')}
                value={resolvedTuning.showCoverOnWatchFace ?? false}
                options={coverOnWatchFaceOptions}
                onChange={(next) => onPendoloTuningChange?.({ showCoverOnWatchFace: next })}
                isDaylight={isDaylight}
                theme={theme}
            />
            <VisualizerPresetGroup
                label={t('options.pendoloEnableLineGlow')}
                value={resolvedTuning.enableLineGlow ?? false}
                options={lineGlowOptions}
                onChange={(next) => onPendoloTuningChange?.({ enableLineGlow: next })}
                isDaylight={isDaylight}
                theme={theme}
            />
        </div>
    );
};

export default PendoloSettingsPanel;
