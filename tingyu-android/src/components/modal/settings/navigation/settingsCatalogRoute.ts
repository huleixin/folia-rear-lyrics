import type { SettingsModalState } from '../../../../stores/useSettingsModalStore';
import { isSettingsAnchorAvailable } from './settingsAnchorModel';

// src/components/modal/settings/navigation/settingsCatalogRoute.ts
export const settingsCatalogKey = (page?: string) => page ? `settings:catalog:${page}` : 'settings:index';

export const settingsAccountsParent = (settings: SettingsModalState) =>
    settings.initialSubview === 'accounts' ? settings.subviewBackStack?.at(-1) : undefined;

// The account overlay has no native catalog of its own. Keep publishing the mounted parent.
export function settingsLandingDestination(settings: SettingsModalState) {
    const parent = settingsAccountsParent(settings);
    return parent?.initialTab === 'options' && !parent.initialSubview ? parent : settings;
}

export const settingsDocumentScopes = (
    catalogScopes: SettingsModalState['catalogScopes'],
    initialAnchor: SettingsModalState['initialAnchor'],
    nativeFirst: boolean,
): readonly string[] | undefined => catalogScopes ??
    (nativeFirst && initialAnchor && isSettingsAnchorAvailable(initialAnchor.id) ? [initialAnchor.id] : undefined);

// Keep the destination exact and delimiter-safe before appending mutable editor flags.
export const settingsDocumentDestinationKey = (
    tab: SettingsModalState['initialTab'],
    section: string,
    scopes?: readonly string[],
    focusScope?: string,
): string => `${tab}:${section}:destination:${encodeURIComponent(JSON.stringify([scopes ?? [], focusScope ?? '']))}:`;
