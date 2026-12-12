import type { SettingsModalState } from '../stores/useSettingsModalStore';
import { resolveSettingsOverlayBacking } from '../utils/nativeShellState';

// Send identities from the business history. Editor flags appended by the renderer
// may change without pushing a new entry. A Web overlay retains its backing route.
export function settingsRouteStack(settings: SettingsModalState, target: string): string[] {
    const history = settings.subviewBackStack ?? [];
    const path: string[] = [];
    for (const entry of history) {
        const parent = resolveSettingsOverlayBacking({ ...entry, isOpen: true });
        if (parent.settingsOwnsRoute && path.at(-1) !== parent.pageTarget) path.push(parent.pageTarget);
    }
    if (!path.length && settings.returnToIndex && target !== 'settings:index') path.push('settings:index');
    if (path.at(-1) !== target) path.push(target);
    return path;
}
