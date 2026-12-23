// Narrow ownership gate for the app-owned rear iframe, never for external/preview OBS.
export interface RearMachiInteractionState {
    rearTransport: boolean;
    connected: boolean;
    stageActive: boolean;
    preparing: boolean;
    aod: boolean;
    mode: string;
    displayMode: string;
}
export function rearMachiInteractionAllowed(state: RearMachiInteractionState) {
    return state.rearTransport && state.connected && state.stageActive && !state.preparing && !state.aod
        && state.mode === 'machi' && state.mode === state.displayMode;
}

function targetUnder(target: EventTarget | null, selector: string): boolean {
    return target instanceof Element && !!target.closest(selector);
}
export const isRearMachiGestureTarget = (target: EventTarget | null) => targetUnder(target, '[data-machi-gesture]');
export const isRearMachiPanelTarget = (target: EventTarget | null) => targetUnder(target, '[data-machi-framing-panel], [data-machi-gear], [data-machi-framing-dismiss]');
