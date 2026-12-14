import { afterEach, expect, it, vi } from 'vitest';
import { clearStatusMessage, setStatusMessage, useStatusMessageStore } from '@/stores/useStatusMessageStore';

const send = vi.hoisted(() => vi.fn(async (_payload: unknown) => {}));
vi.mock('@/services/nativeChrome', () => ({ PREHIDE_COMPOSE_CHROME: true, chromeNative: { statusMessage: send } }));
afterEach(() => { clearStatusMessage(true); send.mockClear(); });
const state = useStatusMessageStore.getState;
const message = { type: 'success', text: 'event', feedback: 'favorite' } as const;

it('assigns an event once before rendering and ignores identity updates', () => {
    setStatusMessage(message);
    setStatusMessage(prev => prev);
    expect(state().owner).toBe('native');
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ favorite: true, visible: true }));
});
it('keeps interactive messages and sticky countdowns on the web surface', () => {
    setStatusMessage({ ...message, onAction: vi.fn() });
    setStatusMessage({ ...message, sticky: true });
    setStatusMessage(message);
    expect(state().owner).toBe('web');
    expect(state().message?.sticky).toBe(true);
    expect(send).not.toHaveBeenCalled();
});
it('falls back only for the current event', async () => {
    send.mockRejectedValueOnce(Error());
    setStatusMessage(message);
    setStatusMessage({ ...message });
    await Promise.resolve();
    expect(state().owner).toBe('native');
    send.mockRejectedValueOnce(Error());
    setStatusMessage(message);
    await Promise.resolve();
    expect(state().owner).toBe('web');
    expect(state().message).toBe(message);
});
