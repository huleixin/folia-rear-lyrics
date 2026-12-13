// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { awaitPlayerScene, cancelPlayerSceneWait, playerSceneCommitted } from '@/utils/nativeStageCommit';

it('releases only the current player visit once and fails closed when no renderer draws', () => {
    vi.useFakeTimers();
    try {
        const old = {}, current = {};
        const ready = vi.fn();
        awaitPlayerScene(old, ready);
        awaitPlayerScene(current, ready);
        playerSceneCommitted(old, true);
        playerSceneCommitted({}, true);
        expect(ready).not.toHaveBeenCalled();
        playerSceneCommitted(current, true);
        playerSceneCommitted(current, true);
        expect(ready.mock.calls).toEqual([[true]]);
        awaitPlayerScene({}, ready);
        vi.runAllTimers();
        expect(ready.mock.calls).toEqual([[true], [false]]);
        awaitPlayerScene({}, ready);
        cancelPlayerSceneWait();
        vi.runAllTimers();
        expect(ready).toHaveBeenCalledTimes(2);
    } finally { vi.useRealTimers(); }
});
