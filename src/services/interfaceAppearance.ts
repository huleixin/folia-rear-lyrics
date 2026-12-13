import {interfaceThemes,resolveInterfaceTheme,type InterfaceThemeId} from '../theme/interfaceThemes.generated';
// Ordinary Android chrome has its own preference. Folia's isDaylight remains a stage setting.
export type InterfaceAppearance = 'system' | 'light' | 'dark';
export type DockStyle = 'liquid_glass' | 'hyper_os' | 'harmony_os';
export const INTERFACE_THEME_KEY = 'tingyu_interface_theme_v1';
export const INTERFACE_APPEARANCE_KEY = 'tingyu_interface_appearance_v1';
export const INTERFACE_DOCK_KEY = 'tingyu_interface_dock_v1';
export const INTERFACE_APPEARANCE_EVENT = 'tingyu-interface-appearance';
export function validDockStyle(value: unknown): value is DockStyle {
    return value === 'liquid_glass' || value === 'hyper_os' || value === 'harmony_os';
}
// 旧值 island（浮岛）/ guiyu（归屿）统一迁移到液态玻璃；归屿已从设置中移除。
export function migrateDockStyle(stored: unknown): DockStyle { return validDockStyle(stored) ? stored : 'liquid_glass'; }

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
