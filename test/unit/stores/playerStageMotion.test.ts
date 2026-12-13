// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePlayerViewModeStore, NATIVE_STAGE_TRANSITION_TIMEOUT_MS, STAGE_PREPARATION_TIMEOUT_MS } from '../../../src/stores/usePlayerViewModeStore';

// test/unit/stores/playerStageMotion.test.ts
// The real renderer must not disappear while a delayed native transition still owns it.
describe('native stage completion ownership',()=>{
    const store=usePlayerViewModeStore;
    const openReady=()=>{store.getState().openStage();store.getState().stageSurfaceReady(store.getState().stageTransitionId)};
    beforeEach(()=>{
        vi.useFakeTimers();store.getState().endStageTransition();
        store.setState({mode:'minimal',page:'lyrics',detour:false,preparingStage:false,stageReady:false,stageTransition:'idle',stageTransitionId:0});
        document.documentElement.dataset.nativePlayerMotion='true';
    });
    afterEach(()=>{store.getState().endStageTransition();delete document.documentElement.dataset.nativePlayerMotion;vi.useRealTimers()});
    it('keeps the outgoing stage beyond the old 400ms until native acknowledges its return',()=>{
        openReady();store.getState().acknowledgeStageTransition(true,store.getState().stageTransitionId);
        store.getState().closeStage();vi.advanceTimersByTime(700);
        expect(store.getState().stageTransition).toBe('to-minimal');
        store.getState().acknowledgeStageTransition(false,store.getState().stageTransitionId);
        expect(store.getState().stageTransition).toBe('idle');
    });
    it('does not let an old entrance acknowledgment terminate a new return',()=>{
        openReady();store.getState().closeStage();
        store.getState().acknowledgeStageTransition(true,store.getState().stageTransitionId);
        expect(store.getState().stageTransition).toBe('to-minimal');
        store.getState().acknowledgeStageTransition(false,store.getState().stageTransitionId);
        expect(store.getState().stageTransition).toBe('idle');
    });
    it('ignores an old return acknowledgment when the user immediately reopens the stage',()=>{
        openReady();store.getState().closeStage();openReady();
        store.getState().acknowledgeStageTransition(false,store.getState().stageTransitionId);
        expect(store.getState().stageTransition).toBe('to-stage');
        store.getState().acknowledgeStageTransition(true,store.getState().stageTransitionId);
        expect(store.getState().stageTransition).toBe('idle');
    });
    it('ignores a stale acknowledgment even after a complete open-close-open-close cycle',()=>{
        openReady();store.getState().closeStage();
        const oldToken=store.getState().stageTransitionId;
        openReady();store.getState().closeStage();
        store.getState().acknowledgeStageTransition(false,oldToken);
        expect(store.getState().stageTransition).toBe('to-minimal');
        store.getState().acknowledgeStageTransition(false,store.getState().stageTransitionId);
        expect(store.getState().stageTransition).toBe('idle');
    });
    it('cannot remain stuck if the native bridge disappears',()=>{
        openReady();vi.advanceTimersByTime(STAGE_PREPARATION_TIMEOUT_MS+1);
        expect(store.getState().detour).toBe(false);
        vi.advanceTimersByTime(NATIVE_STAGE_TRANSITION_TIMEOUT_MS+1);
        expect(store.getState().stageTransition).toBe('idle');
    });
    it('preserves the existing browser fallback duration',()=>{
        delete document.documentElement.dataset.nativePlayerMotion;
        openReady();vi.advanceTimersByTime(401);
        expect(store.getState().stageTransition).toBe('idle');
    });
    it('waits for the real frame and rolls back an initialization that never completes',()=>{
        store.getState().openStage();
        const request=store.getState().stageTransitionId;
        vi.advanceTimersByTime(2000);
        expect(store.getState().preparingStage).toBe(true);
        expect(store.getState().stageReady).toBe(false);
        store.getState().acknowledgeStageTransition(true,request);
        expect(store.getState().preparingStage).toBe(true);
        vi.advanceTimersByTime(STAGE_PREPARATION_TIMEOUT_MS);
        expect(store.getState()).toMatchObject({detour:false,preparingStage:false,stageReady:false,stageTransition:'idle',page:'lyrics'});
        store.getState().stageSurfaceReady(request);
        expect(store.getState().detour).toBe(false);
    });
    it('deduplicates taps and ignores a first-frame reply after Back or a newer request',()=>{
        store.getState().openStage();const old=store.getState().stageTransitionId;
        store.getState().openStage();expect(store.getState().stageTransitionId).toBe(old);
        store.getState().closeStage();store.getState().openStage();
        store.getState().stageSurfaceReady(old);
        expect(store.getState().preparingStage).toBe(true);
        store.getState().stageSurfaceReady(store.getState().stageTransitionId);
        expect(store.getState()).toMatchObject({preparingStage:false,stageReady:true,detour:true});
    });
    it('restores the existing player after a renderer failure without changing its saved page',()=>{
        store.getState().openStage();store.getState().failStageEntry(store.getState().stageTransitionId,'renderer-initialization-error');
        expect(store.getState()).toMatchObject({mode:'minimal',page:'lyrics',detour:false,preparingStage:false,stageReady:false,stageTransition:'idle'});
        openReady();store.getState().acknowledgeStageTransition(true,store.getState().stageTransitionId);
        expect(store.getState()).toMatchObject({stageReady:true,detour:true,stageTransition:'idle'});
    });
    it('settings cannot restore a detour whose startup failed while they were open',()=>{
        store.getState().openStage();
        const snapshot=store.getState();
        store.getState().failStageEntry(snapshot.stageTransitionId,'navigation-interrupted');
        store.getState().restoreSettingsPresentation(snapshot);
        expect(store.getState()).toMatchObject({detour:false,stageReady:false,preparingStage:false,page:'lyrics'});
    });
    it('accepts a delayed real native completion without waiting for the failure deadline',()=>{
        openReady();const request=store.getState().stageTransitionId;
        vi.advanceTimersByTime(2500);
        expect(store.getState()).toMatchObject({detour:true,stageTransition:'to-stage'});
        store.getState().acknowledgeStageTransition(true,request);
        expect(store.getState().stageTransition).toBe('idle');
        vi.advanceTimersByTime(NATIVE_STAGE_TRANSITION_TIMEOUT_MS);
        expect(store.getState().detour).toBe(true);
    });
    it('starts the animation deadline only after native accepts the matching presentation',()=>{
        openReady();const request=store.getState().stageTransitionId;
        vi.advanceTimersByTime(3500);
        store.getState().stageTransitionPublished(request);
        vi.advanceTimersByTime(3000);
        expect(store.getState()).toMatchObject({detour:true,stageTransition:'to-stage'});
        store.getState().acknowledgeStageTransition(true,request);
        expect(store.getState().stageTransition).toBe('idle');
    });
    it('does not let periodic or stale publishes keep a lost completion alive',()=>{
        openReady();const request=store.getState().stageTransitionId;
        store.getState().stageTransitionPublished(request-1);
        store.getState().stageTransitionPublished(request);
        vi.advanceTimersByTime(3000);
        store.getState().stageTransitionPublished(request);
        vi.advanceTimersByTime(NATIVE_STAGE_TRANSITION_TIMEOUT_MS-2999);
        expect(store.getState().detour).toBe(false);
        store.getState().stageTransitionPublished(request);
        expect(store.getState().detour).toBe(false);
    });
    it('preserves browser reversal completion without a native bridge acknowledgement',()=>{
        delete document.documentElement.dataset.nativePlayerMotion;
        openReady();vi.advanceTimersByTime(401);
        store.getState().closeStage();store.getState().openStage();
        vi.advanceTimersByTime(401);
        expect(store.getState()).toMatchObject({detour:true,stageReady:true,stageTransition:'idle'});
    });
});
