import { parseColorChannels } from '../../../visualizer/colorMix';
import type { AppOverlaysModel } from '../buildAppOverlaysModel';

const toStageHex = (value: string, fallback: string): string => {
    const parsed = parseColorChannels(value);
    if (!parsed) return fallback;
    const hex = (channel: number) => Math.max(0, Math.min(255, Math.round(channel))).toString(16).padStart(2, '0');
    return `#${hex(parsed.r)}${hex(parsed.g)}${hex(parsed.b)}`;
};

export function resolveMobileStagePalette(controls: AppOverlaysModel['floatingControls'] | undefined) {
    const bg = controls?.theme?.backgroundColor || (controls?.isDaylight ? '#f1f3ef' : '#071312');
    const ink = '#fffdf6';
    const rawAccent = controls?.theme?.accentColor || '#f3d17e';
    const accent = toStageHex(rawAccent, '#f3d17e');
    const channels = parseColorChannels(bg);
    const lightBackground = channels
        ? channels.r * 0.2126 + channels.g * 0.7152 + channels.b * 0.0722 > 170
        : Boolean(controls?.isDaylight);
    const backdropColor = toStageHex(bg, lightBackground ? '#f1f3ef' : '#071312');
    return { bg, ink, rawAccent, accent, lightBackground, backdropColor };
}
