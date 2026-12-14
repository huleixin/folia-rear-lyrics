import { useLayoutEffect, useRef, type ReactElement } from 'react';
import type { useLyricStageStartup } from '../../hooks/useLyricStageStartup';
import VisualizerRenderer from './VisualizerRenderer';
import { useVisualizerRendererModel } from './useVisualizerRendererModel';

// The main app no longer subscribes to every scene asset, lyric line and tuning just to
// render a library, preferences or minimal player. The existing handoff bounds our lifetime.
export function PlayerScene({inputs, startup, covered}: {
    inputs: Parameters<typeof useVisualizerRendererModel>[0];
    startup: ReturnType<typeof useLyricStageStartup>;
    covered: boolean;
}) {
    const model = useVisualizerRendererModel(inputs);
    const committed = useRef<ReactElement | null>(null);
    const scene = <VisualizerRenderer {...model} {...startup} sceneOwner="player" />;
    useLayoutEffect(() => {
        if (!covered) committed.current = scene;
    }, [covered, scene]);
    // Keep the exact frame tree (and its original callback) until the native handoff or expiry.
    return covered ? committed.current : scene;
}
