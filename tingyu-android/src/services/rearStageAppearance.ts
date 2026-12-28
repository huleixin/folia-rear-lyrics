import type {DualTheme} from '../types';
import type {ObsBrowserSourceConfig} from '../types/obsBrowserSource';
import type {RearUploadedFont} from './rearLyricsFont';
import { normalizeRearRandomPolicy } from './rearRandomVisualizer';
import { normalizeMiroTuning } from '../components/visualizer/miro/types';
import { normalizeTuneTuning } from '../components/visualizer/tune/types';
import { normalizeMachiTuning,resolveMachiSceneId } from '../components/visualizer/machi/machiTuning';
import { MACHI_SCENE_IDS,MACHI_VIEW_LIMITS,type MachiTuning,type MachiCameraView,type MachiQuality } from '../components/visualizer/machi/types';

// src/services/rearStageAppearance.ts
// Only visual fields may cross scopes. Song, clock, seed and rear geometry stay live.
export const rearVisualKeys=['theme','subtitleTheme','isDaylight','visualizerMode','randomVisualizer','visualizerFrameRate','visualizerTunings','background','lyricsFontScale','subtitleFontScale','visualizerOpacity','subtitleOverlayOpacity','subtitleOverlayBackground','subtitleUpcomingLyricsBlur','showHarmonySubtitle','harmonySubtitleBackground','staticMode','hideTranslationSubtitle','showSubtitleTranslation','subtitleContentMode','subtitleOverlayLayout','cappellaCustomEmojiImages','cappellaCustomAvatarImages','monetPortraitImage','temperaLayerImageAssets'] as const;
export type RearVisualConfig=Pick<ObsBrowserSourceConfig,typeof rearVisualKeys[number]>;
export type RearAppearanceData={version:1;mode:'follow'|'independent';profile:{visual:RearVisualConfig;font:RearUploadedFont|null;themes?:DualTheme}|null};
export function captureRearVisual(config:ObsBrowserSourceConfig):RearVisualConfig{
    const visual = Object.fromEntries(rearVisualKeys.filter(key=>config[key]!==undefined).map(key=>[key,config[key]])) as RearVisualConfig;
    if (visual.randomVisualizer) visual.randomVisualizer = normalizeRearRandomPolicy(visual.randomVisualizer);
    if (visual.visualizerTunings?.miro) visual.visualizerTunings={...visual.visualizerTunings,miro:normalizeMiroTuning(visual.visualizerTunings.miro)};
    if (visual.visualizerTunings?.tune) visual.visualizerTunings = {...visual.visualizerTunings,tune:normalizeTuneTuning(visual.visualizerTunings.tune)};
    if (visual.visualizerTunings?.machi) visual.visualizerTunings = {...visual.visualizerTunings,machi:normalizeMachiTuning(visual.visualizerTunings.machi)};
    return visual;
}
export function resolveRearStageConfig(front:ObsBrowserSourceConfig,data:RearAppearanceData):ObsBrowserSourceConfig{
    if(data.mode!=='independent'||!data.profile)return front;
    const visual=captureRearVisual(data.profile.visual as ObsBrowserSourceConfig);
    const policy=visual.randomVisualizer;
    return {...front,...visual,
        visualizerTunings:{...(visual.visualizerTunings??front.visualizerTunings),tune:normalizeTuneTuning(visual.visualizerTunings?.tune),machi:normalizeMachiTuning(visual.visualizerTunings?.machi),miro:normalizeMiroTuning(visual.visualizerTunings?.miro)},
        randomVisualizer:policy?{...policy,seed:policy.seed+':rear'}:undefined,
        randomVisualizerSongKey:undefined,randomVisualizerSelectedMode:undefined};
}
/** Preview and calibration only ride the existing phone-to-rear snapshot, never the profile/backup. */
export function applyRearMachiLiveConfig(config:ObsBrowserSourceConfig,mode:RearAppearanceData['mode'],preview?:MachiTuning,calibration?:number):ObsBrowserSourceConfig{
    if(mode!=='independent'||(!preview&&calibration===undefined))return config;
    return {...config,...(preview?{visualizerTunings:{...config.visualizerTunings,machi:preview}}:{}),
        ...(typeof calibration==='number'&&Number.isSafeInteger(calibration)&&calibration>0?{rearMachiCalibrationRequest:calibration}:{})};
}

/** A phone editor can suggest which configured scene follows the published song seed.
 * This is not a physical rear presentation receipt; the explicit scene picker remains authoritative. */
export function configuredRearMachiScene(tuning:unknown, seed:string|number|null) {
    const value=normalizeMachiTuning(tuning);
    return value.scene!=='auto' ? value.scene : seed===null ? null : resolveMachiSceneId(value,seed);
}

/** Merge only changed fields from this editor snapshot into the newest durable profile.
 * Full view maps emitted by older sliders must never clobber another scene's newer values. */
export function mergeRearMachiEditorPatch(baseline:unknown,latest:unknown,patch:Partial<MachiTuning>):MachiTuning{
    const before=normalizeMachiTuning(baseline),current=normalizeMachiTuning(latest);
    const next={...current,views:{...current.views},quality:{...current.quality}};
    for(const key of Object.keys(before) as (keyof MachiTuning)[]){
        if(key==='views'||key==='quality')continue;
        const value=patch[key];
        if(value!==undefined) Object.assign(next,{[key]:value});
    }
    if(patch.views && typeof patch.views==='object'){
        for(const scene of MACHI_SCENE_IDS){
            const changed=patch.views[scene];
            if(!changed||typeof changed!=='object')continue;
            const view={...current.views[scene]};
            for(const key of Object.keys(MACHI_VIEW_LIMITS) as (keyof MachiCameraView)[]){
                const value=changed[key];
                if(value!==undefined&&value!==before.views[scene][key])view[key]=value;
            }
            next.views[scene]=view;
        }
    }
    if(patch.quality&&typeof patch.quality==='object'){
        for(const key of Object.keys(before.quality) as (keyof MachiQuality)[]){
            const value=patch.quality[key];
            if(value!==undefined&&value!==before.quality[key])Object.assign(next.quality,{[key]:value});
        }
    }
    return normalizeMachiTuning(next);
}

export function validateRearAppearance(value:unknown):RearAppearanceData{
    const v=value as RearAppearanceData;
    if(!v||v.version!==1||!['follow','independent'].includes(v.mode)||v.mode==='independent'&&!v.profile)throw new Error('Invalid rear appearance');
    if(v.profile&&(!v.profile.visual?.theme||typeof v.profile.visual.visualizerMode!=='string'))throw new Error('Invalid rear stage visual');
    return {version:1,mode:v.mode,profile:v.profile?{visual:captureRearVisual(v.profile.visual as ObsBrowserSourceConfig),font:v.profile.font??null,...(v.profile.themes?{themes:v.profile.themes}:{})}:null};
}
