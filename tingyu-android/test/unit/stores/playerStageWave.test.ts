// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { usePlayerViewModeStore as view, STAGE_PREPARATION_TIMEOUT_MS } from '../../../src/stores/usePlayerViewModeStore';

beforeEach(() => {
    vi.useFakeTimers();
    view.setState({ mode:'minimal', page:'lyrics', detour:false, stageTransitionId:8, stageTransition:'idle',
        preparingStage:false, stageReady:false });
});
afterEach(() => { view.getState().endStageTransition(); vi.useRealTimers(); });

it('accepts exactly one next button request and rejects late callbacks after back', () => {
    view.getState().openStage(7);
    expect(view.getState().detour).toBe(false);
    view.getState().openStage(9);
    view.getState().openStage(9);
    expect(view.getState().stageTransitionId).toBe(9);
    view.getState().closeStage();
    view.getState().stageSurfaceReady(9);
    view.getState().openStage(9);
    expect(view.getState()).toMatchObject({ detour:false, page:'lyrics', stageReady:false });
});

it('requires another real frame on immediate reentry from the native button', () => {
    view.getState().openStage(9);
    view.getState().stageSurfaceReady(9);
    view.getState().closeStage();
    view.getState().openStage(11);
    view.getState().stageSurfaceReady(9);
    expect(view.getState()).toMatchObject({ stageReady:false, preparingStage:true, stageTransitionId:11 });
    vi.advanceTimersByTime(STAGE_PREPARATION_TIMEOUT_MS + 1);
    expect(view.getState()).toMatchObject({ page:'lyrics', detour:false, stageTransition:'idle' });
});
