import { navigationMark, type SceneIdentity } from '../../services/navigationTiming';
import React, { useEffect } from 'react';
import { afterStageDomCommit } from '../../utils/stageSurfaceFrame';
import { useStageSceneReadiness } from './StageSceneHandoff';

// src/components/visualizer/StageRenderLifecycle.tsx
// This sentinel commits inside the lazy scene's Suspense boundary, never in its fallback.
let sequence = 0;
export function StageRenderCommit({ ready, request, domPaint = true, owner = 'player' }: {
    ready?: () => void; request?: number; domPaint?: boolean; owner?: SceneIdentity['owner'];
}) {
    const instance = React.useRef<SceneIdentity | undefined>(undefined);
    useEffect(() => {
        const scene = instance.current = {owner, instance:++sequence};
        navigationMark('stage:scene-mounted', undefined, undefined, undefined, scene);
        return () => navigationMark('stage:scene-retired', undefined, undefined, undefined, scene);
    }, [owner]);
    const readiness = useStageSceneReadiness();
    useEffect(() => {
        if (!readiness || !domPaint) return;
        let next = 0;
        const first = requestAnimationFrame(() => { next = requestAnimationFrame(readiness.painted); });
        return () => { cancelAnimationFrame(first); cancelAnimationFrame(next); };
    }, [readiness, domPaint]);
    useEffect(() => {
        if (!ready) return;
        navigationMark('stage:scene-commit', undefined, undefined, undefined, instance.current);
        return afterStageDomCommit(ready);
    }, [ready, request]);
    return null;
}

export class StageRenderBoundary extends React.Component<{
    children: React.ReactNode; request?: number; resetKey?: string; failed?: () => void;
}, { failed: boolean }> {
    state = { failed: false };
    static getDerivedStateFromError() { return { failed: true }; }
    componentDidCatch(error: Error) {
        if (this.props.failed) this.props.failed();
        else throw error;
    }
    componentDidUpdate(previous: Readonly<typeof this.props>) {
        if ((previous.request !== this.props.request || previous.resetKey !== this.props.resetKey) && this.state.failed) {
            this.setState({ failed: false });
        }
    }
    render() { return this.state.failed ? null : this.props.children; }
}
