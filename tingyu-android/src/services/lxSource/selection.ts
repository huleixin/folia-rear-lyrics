import { useLxSourceStore } from '../../stores/useLxSourceStore';
import { useSourceRelaySettings } from '../../stores/useSourceRelaySettings';
import type { SongResult } from '../../types';
import { getPlaybackSourceRef } from '../../utils/appPlaybackGuards';

// src/services/lxSource/selection.ts
export const selectedLxScript = () => {
    const state=useLxSourceStore.getState();return state.extensionEnabled?state.scripts.find(script=>script.id===state.activeId&&!script.disabled)??null:null;
};
export const lxPlatformFor = (provider:string) => provider.startsWith('lx-')?provider.slice(3)
    :({netease:'wy',qq:'tx',kugou:'kg',kuwo:'kw',migu:'mg',bodian:'kw'} as Record<string,string>)[provider];

/** Resolve active LX script capability context for UI quality selectors cleanly without waiting on post-play confirmation. */
export function resolveActiveLxQualityContext(song: SongResult | null | undefined, confirmedScriptId?: string) {
    const state = useLxSourceStore.getState();
    if (!state.extensionEnabled) return {};
    if (confirmedScriptId) {
        const script = state.scripts.find(item => item.id === confirmedScriptId && !item.disabled);
        if (!script) return {};
        return {
            lxCapabilities: script.capabilities,
            lxPreferredSource: state.policy.preferredSource,
            lxAutoSwitch: state.policy.autoSwitch,
        };
    }
    const ref = song ? getPlaybackSourceRef(song) : null;
    if (ref?.kind !== 'online') return {};
    const appliesBeforeConfirmation = ref.providerId.startsWith('lx-')
        || state.policy.routing === 'lx-first';
    if (!appliesBeforeConfirmation) return {};
    const script = state.scripts.find(item => item.id === state.activeId && !item.disabled);
    if (!script) return {};
    return {
        lxCapabilities: script.capabilities,
        lxPreferredSource: state.policy.preferredSource,
        lxAutoSwitch: state.policy.autoSwitch,
    };
}

/** Only explicitly enabled backup scripts participate; the selected script stays first. */
export function enabledLxScripts(state = useLxSourceStore.getState()) {
    if (!state.extensionEnabled) return [];
    const active = state.scripts.find(script => script.id === state.activeId && !script.disabled);
    const ids = state.policy.scriptFallback && useSourceRelaySettings.getState().enabled ? state.policy.scriptOrder : [];
    return [...(active ? [active] : []), ...ids.filter(id => id !== active?.id).flatMap(id => state.scripts.find(s => s.id === id && !s.disabled) ?? [])];
}
