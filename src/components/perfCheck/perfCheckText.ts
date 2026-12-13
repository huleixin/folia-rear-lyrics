import type { TFunction } from 'i18next';
import type { PerfCheckSettings } from './perfCheckTypes';

// src/components/perfCheck/perfCheckText.ts
// Formats PerfCheckSettings labels consistently between progress and results.

export const settingLabels = (t: TFunction, settings: PerfCheckSettings): string[] => [
    settings.frameRate === 'off' ? t('perfCheck.frameRateOff') : t('perfCheck.frameRateCap', { fps: settings.frameRate }),
    t('perfCheck.scale', { percent: Math.round(settings.scale * 100) }),
    t(`perfCheck.antialias_${settings.antialias}`),
];

export const settingsLine = (t: TFunction, settings: PerfCheckSettings): string => (
    settingLabels(t, settings).join(t('perfCheck.listSeparator'))
);
