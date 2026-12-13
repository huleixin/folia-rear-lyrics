import { describe, expect, it, vi } from 'vitest';
import {
    clearStatusMessage,
    setStatusMessage,
    useStatusMessageStore,
} from '../../../src/stores/useStatusMessageStore';

describe('useStatusMessageStore sticky skip prompt guard', () => {
    it('keeps a sticky prompt intact when non-sticky clears or chatter arrive until force-cleared', () => {
        clearStatusMessage(true);
        const stickyPrompt = {
            type: 'error' as const,
            text: 'Unavailable, skipping in 5s',
            persistent: true,
            sticky: true,
        };
        setStatusMessage(stickyPrompt);
        expect(useStatusMessageStore.getState().message).toBe(stickyPrompt);

        // Unforced null or non-sticky update must not wipe the countdown prompt.
        setStatusMessage(null);
        expect(useStatusMessageStore.getState().message).toBe(stickyPrompt);
        setStatusMessage({ type: 'info', text: 'Loading lyrics...' });
        expect(useStatusMessageStore.getState().message).toBe(stickyPrompt);
        clearStatusMessage(false);
        expect(useStatusMessageStore.getState().message).toBe(stickyPrompt);

        // Forced clear removes it cleanly.
        clearStatusMessage(true);
        expect(useStatusMessageStore.getState().message).toBeNull();
    });
});
