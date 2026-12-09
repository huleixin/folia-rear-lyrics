// src/types/settingsLayout.ts
// Explicit page structure. Dimensions are design tokens, never measured browser rectangles.
export type SettingsLayoutStyle = {
    gap?: number; padding?: number[]; margin?: number[]; radius?: number;
    columns?: number; wideColumns?: number; breakpoint?: number;
    width?: number; height?: number; minHeight?: number; aspect?: number; grow?: boolean;
    align?: 'start'|'center'|'end'|'between'; font?: number; weight?: number;
    tone?: 'text'|'muted'|'accent'|'danger'|'primary'|'choice'|'warning'; border?: boolean; fill?: boolean;
    center?: boolean; divider?: boolean; preview?: 'stage'|'rear-stage'|'theme'|'offset';
    overlay?: string; progress?: number; stackBelow?: number; maxHeight?: number; scroll?: boolean; reverse?: boolean;
};
export type SettingsLayoutNode = {
    id: string; kind: 'column'|'row'|'wrap'|'grid'|'card'|'segment'|'text'|'icon'|'control'|'spacer'|'break'|'vector';
    style?: SettingsLayoutStyle; ref?: string; text?: string; icon?: string; svg?: string;
    children?: SettingsLayoutNode[];
};

export const scopedSettingsPageStyle: SettingsLayoutStyle = { gap: 14, padding: [14, 0, 18, 0] };
export const settingsRowStyle: SettingsLayoutStyle = { gap: 10, padding: [14, 12, 14, 12] };
export const settingsRowContentStyle: SettingsLayoutStyle = { align: 'between', gap: 16 };
export const settingsRowCopyStyle: SettingsLayoutStyle = { gap: 4, grow: true };
export const settingsSectionHeadingStyle: SettingsLayoutStyle = {
    align: 'center', font: 13, weight: 700, tone: 'muted', gap: 7, margin: [0, 0, 0, 8],
};
