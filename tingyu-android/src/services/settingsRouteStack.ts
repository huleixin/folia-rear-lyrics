import type { SettingsModalState } from '../stores/useSettingsModalStore';
import { rearPageBack, rearPageKey, type RearSettingsPage } from '../components/modal/settings/rearControlModel';
import { resolveSettingsOverlayBacking } from '../utils/nativeShellState';

// Send identities from the business history. Editor flags appended by the renderer
// may change without pushing a new entry. A Web overlay retains its backing route.
export function settingsRouteStack(settings: SettingsModalState, target: string): string[] {
    const history = settings.subviewBackStack ?? [];
    const path: string[] = [];
    // Rear navigation updates the current store entry in place. Mirror the
    // Back action, including scoped search results which bypass the hub.
    const append = (key: string, page?: RearSettingsPage | null, scoped = false) => {
        if (page && !scoped && rearPageKey(page) === key) {
            const parent = rearPageBack(page);
            if (parent !== 'index') append(rearPageKey(parent), parent);
        }
        if (path.at(-1) !== key) path.push(key);
    };
    for (const entry of history) {
        const parent = resolveSettingsOverlayBacking({ ...entry, isOpen: true });
        if (parent.settingsOwnsRoute) append(parent.pageTarget, entry.rearPage, !!entry.catalogScopes?.length);
    }
    if (!path.length && settings.returnToIndex && target !== 'settings:index') path.push('settings:index');
    append(target, settings.rearPage, !!settings.catalogScopes?.length);
    return path;
}
