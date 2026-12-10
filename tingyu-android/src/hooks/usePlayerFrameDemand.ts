import { useSyncExternalStore } from 'react';
import { composeMinimalOwnsSurface, subscribeComposeMinimalOwnership } from '../services/nativeMinimalPlayer';
import { useAppViewStore } from '../stores/useAppViewStore';
import { usePlayerViewModeStore } from '../stores/usePlayerViewModeStore';
import { useSettingsModalStore } from '../stores/useSettingsModalStore';
import { isAndroidNativeRuntime } from '../utils/platform';

// The Compose player interpolates its own clock. The Web fallback and both sides
// of a stage transition still need the precise JS clock until the handoff settles.
export function playerNeedsFrameClock() {
    if (useAppViewStore.getState().view !== 'player') return false;
    if (!isAndroidNativeRuntime()) return true;
    if (useSettingsModalStore.getState().settingsModalState.isOpen) return false;
    const player = usePlayerViewModeStore.getState();
    return player.mode === 'stage' || player.detour || player.stageTransition !== 'idle' || !composeMinimalOwnsSurface();
}

function subscribe(listener: () => void) {
    const stops = [
        useAppViewStore.subscribe(listener), usePlayerViewModeStore.subscribe(listener),
        useSettingsModalStore.subscribe(listener), subscribeComposeMinimalOwnership(listener),
    ];
    return () => stops.forEach(stop => stop());
}

export const usePlayerFrameDemand = () => useSyncExternalStore(subscribe, playerNeedsFrameClock, () => false);
