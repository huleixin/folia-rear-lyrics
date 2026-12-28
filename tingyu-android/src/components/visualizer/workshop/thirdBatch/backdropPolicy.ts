import type { VisualizerBackgroundConfig } from '../../backgrounds/definition';
import { isBuiltinVisualizerBackgroundMode } from '../../../../types/visualizerModes';

// These three original lyric foregrounds follow the independently configured
// built-in backdrop. Other fixed painters retain their existing artwork contract.
const foregroundIds = new Set([
    'ext:tingyu.lizi-665-color-gazette',
    'ext:tingyu.lizi-663-spring-verse',
    'ext:tingyu.lizi-664-deep-specimen',
]);

export function thirdBatchBackdrop(id:string,target:'front'|'rear',transparentSetting:boolean,background?:VisualizerBackgroundConfig) {
    const independent=foregroundIds.has(id);
    const inherited=background?.transparent===true && (independent||target==='front');
    const render=independent&&!inherited&&isBuiltinVisualizerBackgroundMode(background?.mode);
    return {
        render,
        transparent:inherited||transparentSetting||render,
        // A locally painted backdrop has a real theme underneath its first frame.
        // An inherited backdrop must leave the whole foreground document transparent.
        transparentRoot:inherited||(!render&&transparentSetting),
    };
}
