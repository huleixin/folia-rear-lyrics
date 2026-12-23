import {interfaceThemes,resolveInterfaceTheme,type InterfaceThemeId} from '../theme/interfaceThemes.generated';
// Ordinary Android chrome has its own preference. Folia's isDaylight remains a stage setting.
export type InterfaceAppearance = 'system' | 'light' | 'dark';
export type DockStyle = 'island' | 'guiyu';
export const INTERFACE_THEME_KEY = 'tingyu_interface_theme_v1';
export const INTERFACE_APPEARANCE_KEY = 'tingyu_interface_appearance_v1';
export const islandStyles = ['liquid_glass', 'hyper_os', 'harmony_os'] as const;
export type IslandStyle = typeof islandStyles[number];
export const ISLAND_STYLE_KEY = 'islandStyle';
export const INTERFACE_DOCK_KEY = 'tingyu_interface_dock_v1';
export const INTERFACE_APPEARANCE_EVENT = 'tingyu-interface-appearance';
export function validDockStyle(value: unknown): value is DockStyle { return value === 'island' || value === 'guiyu'; }
export function migrateDockStyle(stored: unknown): DockStyle { return validDockStyle(stored) ? stored : 'island'; }

export function validIslandStyle(value: unknown): value is IslandStyle {
    return islandStyles.some(style => value === style);
}

// Prefer explicit fields. An older PR stored a material in the layout field.
// In that case the independent native layout still wins over the island fallback.
export function readDockPreferences(storage: Pick<Storage, 'getItem'> | null,
    mirror?: {dock?: DockStyle; islandStyle?: IslandStyle}) {
    const raw = storage?.getItem(INTERFACE_DOCK_KEY);
    const explicit = storage?.getItem(ISLAND_STYLE_KEY);
    const layout = storage?.getItem('dockLayout');
    const dockStyle = validDockStyle(layout) ? layout : validDockStyle(raw) ? raw :
        raw === 'classic' ? 'island' : migrateDockStyle(mirror?.dock);
    const islandStyle = [explicit, raw, mirror?.islandStyle].find(validIslandStyle) ?? 'liquid_glass';
    return {dockStyle, islandStyle} as const;
}

export function validInterfaceAppearance(value: unknown): value is InterfaceAppearance {
    return value === 'system' || value === 'light' || value === 'dark';
}
export function resolveInterfaceLight(mode: InterfaceAppearance, systemLight: boolean): boolean {
    return mode === 'system' ? systemLight : mode === 'light';
}
// Native browsing was always dark, including users whose stage was daylight/AI themed.
export function migrateInterfaceAppearance(stored: unknown, native: boolean, legacyLight: boolean): InterfaceAppearance {
    return validInterfaceAppearance(stored) ? stored : native ? 'dark' : legacyLight ? 'light' : 'dark';
}

// src/services/interfaceAppearance.ts — semantic bridge values, resolved from the shared registry.
export function interfaceUiTokens(style: InterfaceThemeId = 'classic', light = true) {
    const id = resolveInterfaceTheme(style);
    const web = interfaceThemes[id === 'custom' ? 'glacier' : id][light ? 'light' : 'dark'].web;
    return {
        '--ui-bg': web['--it-ui-bg'],
        '--ui-surface': web['--it-ui-surface'],
        '--ui-sheet': web['--it-ui-sheet'],
        '--ui-line': web['--it-ui-line'],
        '--ui-ink': web['--it-ui-ink'],
        '--ui-muted': web['--it-ui-muted'],
        '--ui-accent': web['--it-ui-accent'],
        '--ui-selected': web['--it-ui-selected'],
    };
}
