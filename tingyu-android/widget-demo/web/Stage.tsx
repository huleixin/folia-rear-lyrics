import React, { useEffect, useRef, useState } from 'react';
import type { VisualizerSharedProps } from '@tingyu/components/visualizer/definition';
import { applyVisualizerTuning } from '@tingyu/components/visualizer/tuningRegistry';
import VisualizerHarmonyOverlay from '@tingyu/components/visualizer/VisualizerHarmonyOverlay';
import { RearStageReadingProvider } from '@tingyu/components/visualizer/RearStageReadingArea';
import { getRearSafeInset } from '@tingyu/utils/visualizerSurface';
import { rearStagePresentation } from '@tingyu/utils/rearStagePresentation';
import { loaders } from '../generated/stage-loaders';

// Mount exactly one original stage. Disposing a selection aborts readiness work and unmounts the stage.
export type DemoStageId = keyof typeof loaders;
const pixiModes = new Set(['hanabi', 'lumiere', 'sonnet', 'tempera']);
const guardedModes = new Set(['nebbia', 'machi', 'metaphor']);
type Report = (status: 'loaded' | 'failed', detail: string) => void;

class Boundary extends React.Component<React.PropsWithChildren<{ failed: (error: Error) => void }>,
    { error: boolean }> {
    state = { error: false };
    static getDerivedStateFromError() { return { error: true }; }
    componentDidCatch(error: Error) { this.props.failed(error); }
    render() { return this.state.error ? null : this.props.children; }
}

export default function Stage({ mode, onReport, ...props }: VisualizerSharedProps & { mode: DemoStageId; onReport: Report }) {
    const [render, setRender] = useState<React.ComponentType<VisualizerSharedProps> | null>(null);
    const slot = useRef<HTMLDivElement>(null);
    const notify = useRef(onReport);
    notify.current = onReport;
    const [result, setResult] = useState<'loading' | 'loaded' | 'failed'>('loading');
    const [message, setMessage] = useState('');
    const fail = (detail: unknown) => {
        const text = String(detail);
        setMessage(text);
        setResult('failed');
        notify.current('failed', text);
    };

    useEffect(() => {
        let mounted = true;
        const timeout = window.setTimeout(() => {
            if (mounted) fail('舞台模块加载超时');
        }, 12000);
        void loaders[mode]().then(module => {
            clearTimeout(timeout);
            if (mounted) setRender(() => module.default);
        }, error => {
            clearTimeout(timeout);
            if (mounted) fail(error);
        });
        return () => { mounted = false; clearTimeout(timeout); };
    }, [mode]);

    useEffect(() => {
        const element = slot.current;
        if (!render || !element || result === 'failed') return;
        let frame = 0;
        let visibleFrames = 0;
        let ready = result === 'loaded';
        const started = performance.now();
        const lost = () => fail('WebGL 图形上下文丢失');
        element.addEventListener('webglcontextlost', lost, true);
        const check = () => {
            const box = element.getBoundingClientRect();
            const gpu = element.querySelector<HTMLElement>('[data-theme-runtime]');
            if (gpu?.dataset.themeRuntime === 'failed') {
                fail('舞台图形运行时初始化失败');
                return;
            }
            const hasPaint = element.childElementCount > 0 && box.width > 0 && box.height > 0
                && (!pixiModes.has(mode) || gpu?.dataset.themeRuntime === 'ready');
            visibleFrames = hasPaint ? visibleFrames + 1 : 0;
            if (visibleFrames >= 3 && document.fonts.status === 'loaded') {
                ready = true;
                setResult('loaded');
                notify.current('loaded', `Web ${Math.round(box.width)}×${Math.round(box.height)}`);
            } else if (performance.now() - started > 12000) {
                fail('舞台首帧超时');
                return;
            }
            if (!ready) frame = requestAnimationFrame(check);
        };
        if (!ready) frame = requestAnimationFrame(check);
        return () => {
            cancelAnimationFrame(frame);
            element.removeEventListener('webglcontextlost', lost, true);
        };
    }, [mode, render, result]);

    const safeArea = getRearSafeInset();
    const resolved = rearStagePresentation(mode, applyVisualizerTuning(mode, props, props.visualizerTunings), 'max');
    const Component = render;
    const content = Component && result !== 'failed' ? <>
        <Component {...resolved} />
        <VisualizerHarmonyOverlay {...resolved} showText={resolved.showText ?? true} />
    </> : null;
    return <div className="widget-stage" data-stage={mode} data-result={result}>
        <div ref={slot} className="widget-stage">
            <Boundary failed={fail}>
                {safeArea && guardedModes.has(mode) ? <RearStageReadingProvider area={safeArea}>{content}</RearStageReadingProvider> : content}
            </Boundary>
        </div>
        {result !== 'loaded' && <div className="widget-status" role="status">
            {result === 'failed' ? `加载异常 · ${message}` : '正在加载舞台'}
        </div>}
    </div>;
}
