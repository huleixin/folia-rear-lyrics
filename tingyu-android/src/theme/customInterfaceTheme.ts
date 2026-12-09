import { interfaceThemeRoles } from './interfaceThemes.generated';

// src/theme/customInterfaceTheme.ts — validated projection of the native theme engine's output.
export type CustomThemeSeed = { primary: string; secondary?: string; accent?: string };
type Roles = Record<typeof interfaceThemeRoles[number], string>;
export type CustomThemeSnapshot = { seed: CustomThemeSeed; light: Roles; dark: Roles };
const hex = /^#[0-9a-f]{6}$/i;

export function readCustomThemeSeed(value: unknown): CustomThemeSeed | undefined {
    if (!value || typeof value !== 'object') return;
    const { primary, secondary, accent } = value as Record<string, unknown>;
    if (typeof primary !== 'string' || !hex.test(primary)) return;
    if ([secondary, accent].some(color => color !== undefined && color !== '' && (typeof color !== 'string' || !hex.test(color)))) return;
    return { primary, secondary: secondary as string | undefined, accent: accent as string | undefined };
}

export function readCustomTheme(value: unknown): CustomThemeSnapshot | null {
    if (!value || typeof value !== 'object') return null;
    const candidate = value as Partial<CustomThemeSnapshot>;
    const seed = readCustomThemeSeed(candidate.seed);
    const { light, dark } = candidate;
    if (!seed || !light || !dark || ![light, dark].every(roles =>
        interfaceThemeRoles.every(role => typeof roles[role] === 'string' && hex.test(roles[role])))) return null;
    return { seed, light, dark };
}

export function startupCustomTheme(): CustomThemeSnapshot | null {
    if (typeof window === 'undefined') return null;
    return readCustomTheme((window as Window & { __tingyuLaunch?: { customTheme?: unknown } }).__tingyuLaunch?.customTheme);
}
