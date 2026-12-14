import type { Theme } from '../../../../types';
import { resolveNebbiaPalette } from '../../../visualizer/nebbia/nebbiaPalette';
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

// Scene palette endpoints, not a sample of the animated WebGL canvas. Match
// the renderer's night sky and the common background's radial edge shading.
export function resolveStageEdgeColors(theme: Theme | undefined, base: string, scene: string,
    nightSky: boolean, windowScene: string, vignette: boolean) {
    if (scene === 'nebbia' && theme && windowScene !== 'backdrop') {
        const { sky0, sky1 } = resolveNebbiaPalette(theme);
        const hex = (rgb: number[]) => '#' + rgb.map(n => Math.round(n * 255).toString(16).padStart(2, '0')).join('');
        return { stageTop: hex(windowScene === 'aquarium' ? sky1 : sky0), stageBottom: hex(sky0) };
    }
    if (scene === 'hanabi' && nightSky) return { stageTop: '#0b0d24', stageBottom: '#0b0d24' };
    const shade = (amount: number) => base.replace(/[a-f0-9]{2}/ig, pair =>
        Math.round(parseInt(pair, 16) * (1 - amount)).toString(16).padStart(2, '0'));
    return { stageTop: vignette ? shade(.43) : base, stageBottom: vignette ? shade(.38) : base };
}
