import { navigationMark } from '../../services/navigationTiming';
import React, { useEffect } from 'react';
import { afterStageDomCommit } from '../../utils/stageSurfaceFrame';

// src/components/visualizer/StageRenderLifecycle.tsx
// This sentinel commits inside the lazy scene's Suspense boundary, never in its fallback.
export function StageRenderCommit({ ready, request }: { ready?: () => void; request?: number }) {
    useEffect(() => {
        navigationMark('stage:scene-mounted');
        return () => navigationMark('stage:scene-retired');
    }, []);
    useEffect(() => {
        if (!ready) return;
        navigationMark('stage:scene-commit');
        return afterStageDomCommit(ready);
    }, [ready, request]);
    return null;
}

export class StageRenderBoundary extends React.Component<{
    children: React.ReactNode; request?: number; failed?: () => void;
}, { failed: boolean }> {
    state = { failed: false };
    static getDerivedStateFromError() { return { failed: true }; }
    componentDidCatch(error: Error) {
        if (this.props.failed) this.props.failed();
        else throw error;
    }
    componentDidUpdate(previous: Readonly<typeof this.props>) {
        if (previous.request !== this.props.request && this.state.failed) this.setState({ failed: false });
    }
    render() { return this.state.failed ? null : this.props.children; }
}
