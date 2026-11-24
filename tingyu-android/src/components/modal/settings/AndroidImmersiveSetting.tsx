import React from 'react';
import { useTranslation } from 'react-i18next';
import { CustomSelect } from '../../shared/CustomSelect';
import { useAndroidLayoutSettingsStore } from '../../../stores/useAndroidLayoutSettingsStore';
import type { Theme } from '../../../types';

/** The existing Android preference describes the stage's two control-bar modes. */
export default function AndroidImmersiveSetting({ isDaylight, theme }: { isDaylight: boolean; theme?: Theme }) {
    const { t } = useTranslation();
    const smart = useAndroidLayoutSettingsStore(s => s.immersiveModeEnabled);
    const setSmart = useAndroidLayoutSettingsStore(s => s.setImmersiveModeEnabled);
    return <div className="w-[176px] max-w-full shrink-0"><CustomSelect nativeSelect value={smart ? 'smart' : 'always'}
        onChange={value => setSmart(value === 'smart')}
        ariaLabel={t('mobileSettings.immersiveTitle')} isDaylight={isDaylight} theme={theme}
        options={[
            { value: 'smart', label: t('mobileSettings.stageControlsSmart') },
            { value: 'always', label: t('mobileSettings.stageControlsAlways') },
        ]} /></div>;
}
