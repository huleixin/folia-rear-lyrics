import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { registerModalBack } from '../../../services/modalBackStack';
import { percent, Segmented, times } from '../StagePanelControls';
import {
    apertureReadout, machiApertureFromTrack, machiApertureToTrack,
    MACHI_APERTURE_TRACK_MAX, MACHI_FOCUS_LABEL_KEYS, MACHI_VIEW_SLIDERS, signedReadout,
} from './cameraControls';
import {
    DEFAULT_MACHI_VIEW, MACHI_DOF_LIMITS, MACHI_FOCUS_MODES, MACHI_MOTION_SPEED_LIMITS,
    MACHI_VIEW_LIMITS, type MachiCameraView, type MachiSceneId, type MachiTuning,
} from './types';
import type { RearRect } from '../../../utils/rearCameraSafeArea';
import './machiFraming.css';

export const MACHI_FRAMING_OPEN_EVENT = 'tingyu-machi-framing-open';

interface FramingProps {
    tuning: MachiTuning;
    scene: MachiSceneId;
    view: MachiCameraView;
    rear?: boolean;
    rearSafeArea?: RearRect;
    onViewChange: (view: MachiCameraView, commit: boolean) => void;
    onTuningChange: (patch: Partial<MachiTuning>, commit: boolean) => void;
    onFix: () => void;
    onReset: () => void;
    locked: boolean;
    onLockedChange: (locked: boolean) => void;
    onClose: () => void;
    onCalibrate?: () => void;
    gravityAvailable?: boolean;
    canPersist?: boolean;
    /** A rear view without a trusted write path may be fixed for this session only. */
    temporaryFixed?: boolean;
    /** Leave the actual player controls and system gesture area outside the sheet. */
    frontBottomInset?: number;
}

/** Pointer drags preview only; keyboard or release commits the shown value.
 * Cancel/lost capture commit the visible endpoint like the shared settings sliders. */
function FramingSlider({ label, value, min, max, step, format, onChange, disabled }: {
    label: string; value: number; min: number; max: number; step: number;
    format: (value: number) => string; onChange: (value: number, commit: boolean) => void;
    disabled?: boolean;
}) {
    const drag = useRef<number | null>(null);
    const latest = useRef(value);
    if (drag.current === null) latest.current = value;
    const finish = (event: React.PointerEvent<HTMLInputElement>) => {
        if (drag.current !== event.pointerId) return;
        drag.current = null;
        onChange(latest.current, true);
    };
    return <label className="machi-framing-range">
        <span className="machi-framing-range-label"><span>{label}</span><span className="font-mono opacity-70">{format(value)}</span></span>
        <input type="range" aria-label={label} min={min} max={max} step={step} value={value} disabled={disabled}
            onPointerDown={event => {
                if (drag.current !== null) return;
                latest.current = value;
                drag.current = event.pointerId;
                try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* host may cancel this sequence */ }
            }}
            onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}
            onChange={event=>{const next=Number(event.target.value); latest.current=next; onChange(next,drag.current === null);}}/>
    </label>;
}

type SheetLevel = 'collapsed' | 'default' | 'expanded';
const nextLevel = (level: SheetLevel, expand: boolean): SheetLevel => {
    const levels: SheetLevel[] = ['collapsed', 'default', 'expanded'];
    return levels[Math.max(0, Math.min(2, levels.indexOf(level) + (expand ? 1 : -1)))]!;
};

export default function MachiFramingPanel({
    tuning, scene, view, rear = false, rearSafeArea, onViewChange, onTuningChange,
    onFix, onReset, locked, onLockedChange, onClose, onCalibrate, gravityAvailable, canPersist = true,
    temporaryFixed = false, frontBottomInset = 104,
}: FramingProps) {
    const { t } = useTranslation();
    const [tab, setTab] = useState<'view' | 'lens' | 'motion'>('view');
    const [level, setLevel] = useState<SheetLevel>('default');
    const [dragHeight, setDragHeight] = useState<number | null>(null);
    const handleDrag = useRef<{ pointer: number; y: number; height: number; max: number } | null>(null);
    const closeRef = useRef(onClose);
    closeRef.current = onClose;
    const panelRef = useRef<HTMLElement>(null);
    useEffect(() => {
        const release = registerModalBack(() => closeRef.current());
        const escape = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.defaultPrevented) return;
            event.preventDefault(); event.stopPropagation(); closeRef.current();
        };
        document.addEventListener('keydown', escape);
        return () => { release(); document.removeEventListener('keydown', escape); };
    }, []);
    const sceneName = t(scene === 'konbini' ? 'options.machiSceneKonbini' :
        scene === 'station' ? 'options.machiSceneStation' : 'options.machiSceneKowloon');
    const sliderProps = (key: 'dof' | 'dofRange' | 'focusOffset' | 'tiltShift', format: (n:number)=>string, step = .05) => ({
        value: tuning[key], ...MACHI_DOF_LIMITS[key], format, step,
        onChange: (value:number, commit:boolean) => onTuningChange({ [key]:value }, commit),
    });
    const finishHandle = (event:React.PointerEvent<HTMLButtonElement>, cancelled = false) => {
        const drag=handleDrag.current;
        if (!drag || drag.pointer !== event.pointerId) return;
        handleDrag.current=null;
        setDragHeight(null);
        if (cancelled) return;
        const delta=event.clientY-drag.y;
        if (Math.abs(delta)>18) setLevel(old=>nextLevel(old,delta < 0));
        else setLevel(old=>old === 'expanded' ? 'default' : nextLevel(old,true));
        event.preventDefault();
    };
    const collapsed = !rear && level === 'collapsed' && dragHeight === null;
    const buttonClass = 'machi-framing-button';
    const modeLabel = temporaryFixed ? t('options.machiFramingFixedSession') : t(tuning.camera === 'custom' ? 'options.machiCameraCustom' : 'options.machiCameraDefault');
    const fixedLabel = t(canPersist ? 'options.machiFramingFix' : 'options.machiFramingFixSession');
    const lockLabel = t(locked ? 'options.machiFramingUnlock' : 'options.machiFramingLock');
    const lockButton = <button type="button" className={buttonClass} aria-pressed={locked} onClick={()=>onLockedChange(!locked)}>{lockLabel}</button>;
    const fixButton = <button type="button" className={buttonClass} aria-pressed={!canPersist ? temporaryFixed : undefined} onClick={onFix}>{fixedLabel}</button>;
    const recenterButton = <button type="button" className={buttonClass} onClick={onReset}>{t(rear?'options.machiFramingRestore':'options.machiFramingRecenter')}</button>;
    const motionButton = <button className={buttonClass} aria-pressed={tuning.motion} type="button"
        onClick={()=>onTuningChange({motion:!tuning.motion},true)}>{t('options.machiCameraMotion')} · {t(tuning.motion?'options.machiFramingOn':'options.machiFramingOff')}</button>;
    const gravityButton = <button className={buttonClass} aria-pressed={tuning.parallaxEnabled} type="button"
        onClick={()=>onTuningChange({parallaxEnabled:!tuning.parallaxEnabled},true)}>
        {t('options.machiParallax')} · {t(tuning.parallaxEnabled?'options.machiFramingOn':'options.machiFramingOff')}
    </button>;
    const rearWidth = rearSafeArea ? Math.max(1, Math.min(236, rearSafeArea.width-12)) : 220;
    const rearHeight = rearSafeArea ? Math.max(1, Math.min(224, rearSafeArea.height*.8, rearSafeArea.height-12)) : undefined;
    const bounds: React.CSSProperties = rear
        ? rearSafeArea ? {
            left: rearSafeArea.left+rearSafeArea.width-rearWidth-6,
            top: rearSafeArea.top+rearSafeArea.height-(rearHeight ?? 0)-6,
            width: rearWidth, height:rearHeight, maxHeight:rearHeight
        } : { bottom:8,right:8,width:'min(236px, calc(100% - 16px))',maxHeight:'80%' }
        : { '--machi-framing-bottom':frontBottomInset+'px', ...(dragHeight === null ? {} : {height:dragHeight}) } as React.CSSProperties;
    return (
        <section ref={panelRef} role="dialog" aria-modal="false" aria-label={t('options.machiFraming')}
            data-machi-framing-panel="true" data-machi-framing-surface={rear?'rear':'front'}
            data-machi-framing-level={rear?undefined:level} data-machi-framing-resizing={dragHeight !== null?'true':undefined}
            data-folia-keyboard-window="true" data-native-chrome-overlay="nonblocking"
            className="machi-framing-panel" style={bounds}
            onPointerDown={event=>event.stopPropagation()} onPointerMove={event=>event.stopPropagation()}
            onPointerUp={event=>event.stopPropagation()} onPointerCancel={event=>event.stopPropagation()}
            onClick={event=>event.stopPropagation()} onDoubleClick={event=>event.stopPropagation()} onWheel={event=>event.stopPropagation()}>
            <header className="machi-framing-header">
                <div className="machi-framing-heading"><h2>{t('options.machiFraming')}</h2>
                    {!collapsed && <div className="machi-framing-subtitle">{sceneName} · {modeLabel}{locked?' · '+t('options.machiFramingLocked'):''}</div>}
                </div>
                {!rear && <button type="button" className="machi-framing-handle" data-machi-framing-handle="true"
                    aria-label={t('options.machiFramingResize')} aria-expanded={!collapsed}
                    onPointerDown={event=>{
                        if (handleDrag.current) return;
                        const panel=panelRef.current;
                        if (!panel) return;
                        const height=panel.getBoundingClientRect().height;
                        const available=Math.max(height,(panel.parentElement?.clientHeight ?? window.innerHeight)-frontBottomInset-12);
                        handleDrag.current={pointer:event.pointerId,y:event.clientY,height,max:available};
                        try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* canceled by host */ }
                    }}
                    onPointerMove={event=>{
                        const drag=handleDrag.current;
                        if (!drag || drag.pointer !== event.pointerId) return;
                        const delta=drag.y-event.clientY;
                        if (Math.abs(delta)>4) setDragHeight(Math.max(44,Math.min(drag.max,drag.height+delta)));
                    }}
                    onPointerUp={event=>finishHandle(event)} onPointerCancel={event=>finishHandle(event,true)}
                    onLostPointerCapture={event=>finishHandle(event,true)}
                    onClick={event=>{if(event.detail===0)setLevel(old=>old==='expanded'?'default':nextLevel(old,true));}}
                    onKeyDown={event=>{
                        if(event.key==='ArrowUp'||event.key==='ArrowDown'){event.preventDefault();setLevel(old=>nextLevel(old,event.key==='ArrowUp'));}
                    }}><span aria-hidden="true"/></button>}
                <button className="machi-framing-close" type="button" aria-label={t('options.machiFramingClose')} onClick={onClose}><X size={rear?16:19}/></button>
            </header>
            {rear ? <div className="machi-framing-content machi-framing-rear-content">
                <div className={'machi-framing-actions'+(rearWidth<200?' machi-framing-actions-narrow':'')}>
                    {gravityButton}{motionButton}{lockButton}{fixButton}{recenterButton}
                </div>
                {!canPersist && <p className="machi-framing-note">{t('options.machiFramingTemporary')}</p>}
                {gravityAvailable === false && tuning.parallaxEnabled && <p className="machi-framing-note">{t('options.machiParallaxUnavailable')}</p>}
                <FramingSlider label={t('options.machiViewZoom')} value={view.zoom} {...MACHI_VIEW_LIMITS.zoom}
                    step={.05} format={times} onChange={(zoom,commit)=>onViewChange({...view,zoom},commit)}/>
            </div> : !collapsed && <>
                <div className="machi-framing-tabs">
                    <Segmented value={tab} onChange={setTab} options={[
                        {value:'view',label:t('options.machiCameraSection')}, {value:'lens',label:t('options.machiDofSection')},
                        {value:'motion',label:t('options.machiFramingMotion')},
                    ]}/>
                </div>
                <div className="machi-framing-content">
                    {tab === 'view' && <>
                        <div className="machi-framing-actions">
                            {fixButton}{recenterButton}
                            <button type="button" className={buttonClass} disabled={!canPersist || tuning.camera === 'default'}
                                onClick={()=>onTuningChange({camera:'default'}, true)}>{t('options.machiCameraDefault')}</button>
                            {lockButton}
                        </div>
                        {!canPersist && <p className="machi-framing-note">{t('options.machiFramingTemporary')}</p>}
                        {MACHI_VIEW_SLIDERS.map(item => <FramingSlider key={scene+item.key} label={t(item.labelKey)} value={view[item.key]}
                            {...MACHI_VIEW_LIMITS[item.key]} step={item.step} format={item.format}
                            onChange={(v, commit)=>onViewChange({...view,[item.key]:v},commit)}/>)}
                        {canPersist && tuning.camera === 'custom' && <button type="button" className={buttonClass+' w-full'} onClick={()=>onTuningChange({
                            views:{...tuning.views,[scene]:DEFAULT_MACHI_VIEW},
                        },true)}>{t('options.machiViewReset')}</button>}
                    </>}
                    {tab === 'lens' && <>
                        <FramingSlider label={t('options.machiDof')} {...sliderProps('dof',percent)}/>
                        <FramingSlider label={t('options.machiAperture')} value={machiApertureToTrack(tuning.aperture)}
                            min={0} max={MACHI_APERTURE_TRACK_MAX} step={1} disabled={tuning.dof === 0}
                            format={index=>apertureReadout(machiApertureFromTrack(index))}
                            onChange={(index,commit)=>onTuningChange({aperture:machiApertureFromTrack(index)},commit)}/>
                        <FramingSlider label={t('options.machiDofRange')} {...sliderProps('dofRange',times)} disabled={tuning.dof === 0}/>
                        <FramingSlider label={t('options.machiTiltShift')} {...sliderProps('tiltShift',percent)}/>
                        <div className="machi-framing-note">{t('options.machiFocus')}</div>
                        <Segmented value={tuning.focus} options={MACHI_FOCUS_MODES.map(value=>({value,label:t(MACHI_FOCUS_LABEL_KEYS[value])}))}
                            onChange={focus=>onTuningChange({focus},true)}/>
                        {tuning.focus === 'manual' && <FramingSlider label={t('options.machiFocusOffset')} {...sliderProps('focusOffset',signedReadout(' m',1),.1)}/>}
                    </>}
                    {tab === 'motion' && <>
                        {motionButton}
                        <FramingSlider label={t('options.machiCameraMotionSpeed')} value={tuning.motionSpeed} {...MACHI_MOTION_SPEED_LIMITS}
                            step={.05} format={times} disabled={!tuning.motion}
                            onChange={(motionSpeed,commit)=>onTuningChange({motionSpeed},commit)}/>
                        {gravityButton}
                        {gravityAvailable === false && <p className="machi-framing-note">{t('options.machiParallaxUnavailable')}</p>}
                        <FramingSlider label={t('options.machiParallaxStrength')} value={tuning.parallaxStrength} min={0} max={1} step={.05}
                            format={percent} disabled={!tuning.parallaxEnabled || gravityAvailable === false}
                            onChange={(parallaxStrength,commit)=>onTuningChange({parallaxStrength},commit)}/>
                        {onCalibrate && <button className={buttonClass} type="button" disabled={!tuning.parallaxEnabled || gravityAvailable === false}
                            onClick={onCalibrate}>{t('options.machiParallaxCalibrate')}</button>}
                    </>}
                </div>
            </>}
        </section>
    );
}
