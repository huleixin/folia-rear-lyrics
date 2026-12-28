import React from 'react';
import { Group, ToggleRow, SliderRow, percent } from '../StagePanelControls';
import type { VisualizerSettingsPanelProps } from '../definition';
import { DEFAULT_MIRO_TUNING } from './types';
const MiroSettingsPanel = ({t,miroTuning=DEFAULT_MIRO_TUNING,onMiroTuningChange,onSliderPointerDown,onSliderCommit}:VisualizerSettingsPanelProps) => {
    return <Group def={{id:'vis-miro-paper',titleKey:'ui.visualizerMiro'}} foot={t('options.miroInkHint')}>
        <ToggleRow label={t('options.miroSnowNight')} checked={miroTuning.snowNight} onChange={snowNight=>onMiroTuningChange?.({snowNight})}/>
        <ToggleRow label={t('options.miroSwapTranslation')} checked={miroTuning.swapTranslation} onChange={swapTranslation=>onMiroTuningChange?.({swapTranslation})}/>
        <ToggleRow label={t('options.miroTransparent')} checked={miroTuning.transparent} onChange={transparent=>onMiroTuningChange?.({transparent})}/>
        <ToggleRow label={t('options.miroKeywordColors')} checked={miroTuning.keywordColors} onChange={keywordColors=>onMiroTuningChange?.({keywordColors})}/>
        <SliderRow disabled={miroTuning.snowNight} label={t('options.miroThemeColorMix')} value={miroTuning.themeColorMix} min={0} max={1} step={.01} format={percent}
            onChange={themeColorMix=>onMiroTuningChange?.({themeColorMix})} onDragStart={onSliderPointerDown} onDragEnd={onSliderCommit}/>
    </Group>;
};
export default MiroSettingsPanel;
