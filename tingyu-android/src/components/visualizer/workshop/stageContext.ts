import {parseDeclarativeScene,type DeclarativeScene} from '../../../../shared/workshopDeclarativeScene.mjs';
import {SECOND_BATCH_SCHEMAS,secondBatchSchema} from '../../../../shared/workshopSecondBatch.mjs';
import {THIRD_BATCH_SCHEMAS,thirdBatchSchema,thirdBatchMinHost} from '../../../../shared/workshopThirdBatch.mjs';
import type {ThirdBatchId} from './thirdBatch/loaders';
// Host-owned finite compatibility ABI. No downloaded executable callback or external URI.
// Source data is projected field-by-field and never exposes playback/native/DOM globals.
export type WorkshopTarget = 'front' | 'rear';
export type Shape = 'circle' | 'square' | 'diamond';
export type Scalar = boolean | number | string;
export type StageData = DeclarativeScene | Readonly<{renderer:'lyrics-geometry-v1'; color:string; accentColor:string; backgroundColor:string; shape:Shape}>;
export type SongIdentity=Readonly<{sessionId:string;songKey:string;epoch:string}>;
export function projectSongIdentity(v:unknown):SongIdentity|null {
    if(!dict(v)||typeof v.sessionId!=='string'||typeof v.songKey!=='string'||typeof v.epoch!=='string'||
        !v.sessionId||!v.songKey||!v.epoch||v.sessionId.length>256||v.songKey.length>512||v.epoch.length>128)return null;
    return Object.freeze({sessionId:v.sessionId,songKey:v.songKey,epoch:v.epoch});
}
export const sameSongIdentity=(a:SongIdentity|null|undefined,b:SongIdentity|null|undefined)=>!!a&&!!b&&a.sessionId===b.sessionId&&a.songKey===b.songKey&&a.epoch===b.epoch;
type DescriptorBase = Readonly<{id:string;versionCode:number;generation:number;target:WorkshopTarget;
    scope:'manual'|'song';songIdentity:SongIdentity|null}>;
export type GeometryRuntimeDescriptor = DescriptorBase & Readonly<{stage:StageData;
    settings:Readonly<{audioReactive:boolean;scale:number;showLyrics:boolean;shape:Shape}>}>;
export type SweetStageData = Readonly<{renderer:'sweet-lyrics-v1';font:'font.woff2'}>;
export type SweetSettings = Readonly<{heartCount:number;density:number;stageLight:'on'|'off';textScale:number;bounce:number;decor:'on'|'off';nextLine:'on'|'off'}>;
export type SweetRuntimeDescriptor = DescriptorBase & Readonly<{stage:SweetStageData;settings:SweetSettings;
    fontAsset:Readonly<{sha256:string;size:number}>}>;
export type SceneShiftSettings=Readonly<{
    transparentBackground:boolean;
    sceneSet:"auto"|"note"|"strands"|"clip"|"cycle";
    transitions:"auto"|"wipe"|"pull"|"blinds"|"glitch"|"off";
    intensity:"calm"|"normal"|"chaotic";
    scrollSpeed:number;
    countdown:boolean;
    lyricScale:number;
    showImpression:boolean;
    showMarks:boolean;
    showFolio:boolean;
    showDecor:boolean;
    showGrain:boolean;
    showLight:boolean;
    accentColor:string;
}>;
export type SceneShiftRuntimeDescriptor=DescriptorBase & Readonly<{stage:Readonly<{renderer:"scene-shift-v1"}>;settings:SceneShiftSettings}>;
const isSceneShiftDescriptor=(d:RuntimeDescriptor):d is SceneShiftRuntimeDescriptor=>d.id==="ext:cloudy.huanjing"&&d.stage.renderer==="scene-shift-v1";
export type PixelSettings=Readonly<{
    transparentBackground:boolean;
    scenes:number;
    acts:number;
    speed:number;
    motion:number;
    fox:number;
    size:number;
    translation:number;
    sparks:number;
    scan:number;
    contrast:number;
    interval:number;
    magic:number;
    detail:number;
    camera:number;
    depth:number;
}>;
export type PixelRuntimeDescriptor=DescriptorBase & Readonly<{stage:Readonly<{renderer:"pixel-journey-v1"}>;settings:PixelSettings}>;
const isPixelDescriptor=(d:RuntimeDescriptor):d is PixelRuntimeDescriptor=>d.id==="ext:zilux.pixel-journey"&&d.stage.renderer==="pixel-journey-v1";
export type MoonfallSettings=Readonly<{
    transparentBackground:boolean;
    quality:"0"|"1"|"2";
    camera:"0"|"1"|"2";
    travelDirection:"0"|"1";
    zoom:number;
    tilt:number;
    descent:number;
    roll:number;
    intro:"0"|"1";
    eccentricity:number;
    sweep:number;
    sway:number;
    bank:number;
    breath:number;
    showLyrics:"0"|"1";
    arcSide:"0"|"1"|"2";
    font:"0"|"1"|"2";
    lyricColor:"0"|"1"|"2"|"3";
    fontSize:number;
    letterGap:number;
    inset:number;
    arc:number;
    slide:number;
    entrance:number;
    exit:number;
    lyricWave:"0"|"1";
    highlight:number;
    contrast:number;
    spin:number;
    rise:number;
    width:number;
    base:number;
    waveDirection:"0"|"1";
    strength:number;
    speed:number;
    breadth:number;
    spacing:number;
    rail:"0"|"1";
    line:number;
    threads:number;
    runners:number;
    runnerSpeed:number;
    mainMoon:"0"|"1";
    satellites:"0"|"1";
    moonSize:number;
    moonPhase:number;
    lunarSpeed:number;
    orbitRadius:number;
    moonOrbit:number;
    moonHalo:number;
    smallMoons:"0"|"1";
    smallSize:number;
    smallSpeed:number;
    followCover:"0"|"1";
    palette:"0"|"1"|"2"|"3";
    decor:"0"|"1";
    constellation:"0"|"1";
    stars:number;
    dust:number;
    bloom:number;
    sky:number;
    ocean:"0"|"1";
    showEcho:"0"|"1";
    showAstrolabe:"0"|"1";
    echo:number;
    astrolabe:number;
    aurora:number;
    sparks:number;
    bass:number;
}>;
export type MoonfallRuntimeDescriptor=DescriptorBase & Readonly<{stage:Readonly<{renderer:"moonfall-canvas-v1"}>;settings:MoonfallSettings}>;
const isMoonfallDescriptor=(d:RuntimeDescriptor):d is MoonfallRuntimeDescriptor=>d.id==="ext:folium.moonfall"&&d.stage.renderer==="moonfall-canvas-v1";
export {isSceneShiftDescriptor,isPixelDescriptor,isMoonfallDescriptor};
export type SecondBatchId='ext:tingyu.hz52'|'ext:tingyu.iron-time'|'ext:tingyu.word-tide'|'ext:tingyu.vinyl';
export type SecondBatchRenderer='hz52-canvas-v1'|'iron-time-canvas-v1'|'word-tide-canvas-v1'|'vinyl-canvas-v1';
export type SecondBatchRuntimeDescriptor=DescriptorBase & Readonly<{id:SecondBatchId;stage:Readonly<{renderer:SecondBatchRenderer}>;settings:Readonly<Record<string,Scalar>>}>;
export const isSecondBatchDescriptor=(d:RuntimeDescriptor):d is SecondBatchRuntimeDescriptor=>Object.prototype.hasOwnProperty.call(SECOND_BATCH_SCHEMAS,d.id)&&d.stage.renderer===SECOND_BATCH_SCHEMAS[d.id].renderer;
export type ThirdBatchRuntimeDescriptor=DescriptorBase & Readonly<{id:ThirdBatchId;stage:Readonly<{renderer:string}>;settings:Readonly<Record<string,Scalar>>}>;
export const isThirdBatchDescriptor=(d:RuntimeDescriptor):d is ThirdBatchRuntimeDescriptor=>Object.prototype.hasOwnProperty.call(THIRD_BATCH_SCHEMAS,d.id)&&d.stage.renderer===THIRD_BATCH_SCHEMAS[d.id].renderer;
export type RuntimeDescriptor=GeometryRuntimeDescriptor|SweetRuntimeDescriptor|SceneShiftRuntimeDescriptor|PixelRuntimeDescriptor|MoonfallRuntimeDescriptor|SecondBatchRuntimeDescriptor|ThirdBatchRuntimeDescriptor;
export const isSweetDescriptor=(d:RuntimeDescriptor):d is SweetRuntimeDescriptor=>d.stage.renderer==='sweet-lyrics-v1';
export const isGeometryDescriptor=(d:RuntimeDescriptor):d is GeometryRuntimeDescriptor=>d.stage.renderer==='lyrics-geometry-v1'||d.stage.renderer==='lyrics-scene-v1';
export type WorkshopFontLoader=(d:SweetRuntimeDescriptor)=>Promise<ArrayBuffer|null>;
const dict=(v:unknown):v is Record<string,unknown>=>!!v && typeof v==='object' && !Array.isArray(v);
const safeText=(v:unknown,max=512)=>typeof v==='string'?v.slice(0,max):'';
const num=(v:unknown,fallback=0,min=0,max=86400)=>typeof v==='number'&&Number.isFinite(v)?Math.max(min,Math.min(max,v)):fallback;
const isHex=(v:unknown):v is string=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
const isShape=(v:unknown):v is Shape=>v==='circle'||v==='square'||v==='diamond';
export const parseStageData=(v:unknown):StageData|null=>{
    if(dict(v)&&v.renderer==='lyrics-scene-v1')return parseDeclarativeScene(v);
    if(!dict(v)||Object.keys(v).length!==5||v.renderer!=='lyrics-geometry-v1'||!isHex(v.color)||!isHex(v.accentColor)||!isHex(v.backgroundColor)||!isShape(v.shape))return null;
    return Object.freeze({renderer:'lyrics-geometry-v1', color:v.color,accentColor:v.accentColor,backgroundColor:v.backgroundColor,shape:v.shape});
};
const SWEET_ID='ext:wjk.sweet-lyrics';
const SWEET_FONT_SHA='325bce3f530ffcccdfe672b5a9aede2cd9554b67a0867b93d5bf99278f96f3b4';
const SWEET_FONT_SIZE=1119336;
const validDescriptorBase=(id:unknown,versionCode:unknown,generation:unknown)=>typeof id==='string'&&/^ext:[a-z][a-z0-9]*(?:[.][a-z][a-z0-9-]*){1,5}$/.test(id)&&id.length<=96&&
    typeof versionCode==='number'&&Number.isSafeInteger(versionCode)&&versionCode>0&&typeof generation==='number'&&Number.isSafeInteger(generation)&&generation>=0;
const onOff=(v:unknown):'on'|'off'=>v==='off'?'off':'on';
const sweetSettings=(p:Record<string,unknown>):SweetSettings=>Object.freeze({
    heartCount:Math.round(num(p.heartCount,8,6,12)),density:num(p.density,1.2,.3,2.5),
    stageLight:onOff(p.stageLight),textScale:num(p.textScale,1,.7,1.6),bounce:num(p.bounce,.75,0,1),decor:onOff(p.decor),nextLine:onOff(p.nextLine)
});
const sweetStage=(v:unknown):SweetStageData|null=>dict(v)&&Object.keys(v).length===2&&v.renderer==='sweet-lyrics-v1'&&v.font==='font.woff2'
    ?Object.freeze({renderer:'sweet-lyrics-v1',font:'font.woff2'}):null;
const sweetFont=(v:unknown)=>dict(v)&&v.sha256===SWEET_FONT_SHA&&v.size===SWEET_FONT_SIZE?
    Object.freeze({sha256:SWEET_FONT_SHA,size:SWEET_FONT_SIZE}):null;
type FixedSetting = {id:string;type:'bool'|'number'|'enum'|'color';default:Scalar;min?:number;max?:number;step?:number;values?:readonly Scalar[]};
type FixedSchema={renderer:string;license:string;settings:readonly FixedSetting[]};
const fixedCompiledSchemas:Readonly<Record<string,FixedSchema>>={"ext:cloudy.huanjing":{"renderer":"scene-shift-v1","license":"AGPL-3.0","settings":[{"id":"transparentBackground","type":"bool","default":false},{"id":"sceneSet","type":"enum","values":["auto","note","strands","clip","cycle"],"default":"auto"},{"id":"transitions","type":"enum","values":["auto","wipe","pull","blinds","glitch","off"],"default":"auto"},{"id":"intensity","type":"enum","values":["calm","normal","chaotic"],"default":"normal"},{"id":"scrollSpeed","type":"number","min":0,"max":200,"step":5,"default":100},{"id":"countdown","type":"bool","default":true},{"id":"lyricScale","type":"number","min":75,"max":130,"step":5,"default":100},{"id":"showImpression","type":"bool","default":true},{"id":"showMarks","type":"bool","default":true},{"id":"showFolio","type":"bool","default":true},{"id":"showDecor","type":"bool","default":true},{"id":"showGrain","type":"bool","default":true},{"id":"showLight","type":"bool","default":true},{"id":"accentColor","type":"color","default":"#c7362f"}]},"ext:zilux.pixel-journey":{"renderer":"pixel-journey-v1","license":"AGPL-3.0","settings":[{"id":"transparentBackground","type":"bool","default":false},{"id":"scenes","type":"number","min":0,"max":63,"step":1,"default":0},{"id":"acts","type":"number","min":0,"max":7,"step":1,"default":0},{"id":"speed","type":"number","min":0,"max":200,"step":5,"default":100},{"id":"motion","type":"number","min":0,"max":150,"step":5,"default":100},{"id":"fox","type":"number","min":0,"max":1,"step":1,"default":1},{"id":"size","type":"number","min":65,"max":140,"step":5,"default":100},{"id":"translation","type":"number","min":0,"max":1,"step":1,"default":1},{"id":"sparks","type":"number","min":0,"max":180,"step":5,"default":100},{"id":"scan","type":"number","min":0,"max":60,"step":5,"default":0},{"id":"contrast","type":"number","min":0,"max":75,"step":5,"default":15},{"id":"interval","type":"number","min":10,"max":60,"step":1,"default":24},{"id":"magic","type":"number","min":0,"max":1,"step":1,"default":1},{"id":"detail","type":"number","min":0,"max":2,"step":1,"default":1},{"id":"camera","type":"number","min":0,"max":3,"step":1,"default":0},{"id":"depth","type":"number","min":0,"max":150,"step":5,"default":100}]},"ext:folium.moonfall":{"renderer":"moonfall-canvas-v1","license":"AGPL-3.0-only","settings":[{"id":"transparentBackground","type":"bool","default":false},{"id":"quality","type":"enum","values":["0","1","2"],"default":"1"},{"id":"camera","type":"enum","values":["0","1","2"],"default":"0"},{"id":"travelDirection","type":"enum","values":["0","1"],"default":"0"},{"id":"zoom","type":"number","min":72,"max":140,"step":2,"default":100},{"id":"tilt","type":"number","min":-14,"max":14,"step":1,"default":0},{"id":"descent","type":"number","min":0,"max":140,"step":5,"default":60},{"id":"roll","type":"number","min":-8,"max":8,"step":0.5,"default":0},{"id":"intro","type":"enum","values":["0","1"],"default":"0"},{"id":"eccentricity","type":"number","min":0,"max":100,"step":5,"default":0},{"id":"sweep","type":"number","min":0,"max":150,"step":5,"default":45},{"id":"sway","type":"number","min":0,"max":100,"step":5,"default":0},{"id":"bank","type":"number","min":0,"max":100,"step":5,"default":0},{"id":"breath","type":"number","min":0,"max":100,"step":5,"default":0},{"id":"showLyrics","type":"enum","values":["0","1"],"default":"1"},{"id":"arcSide","type":"enum","values":["0","1","2"],"default":"0"},{"id":"font","type":"enum","values":["0","1","2"],"default":"1"},{"id":"lyricColor","type":"enum","values":["0","1","2","3"],"default":"0"},{"id":"fontSize","type":"number","min":65,"max":135,"step":5,"default":100},{"id":"letterGap","type":"number","min":0,"max":200,"step":5,"default":100},{"id":"inset","type":"number","min":30,"max":170,"step":5,"default":100},{"id":"arc","type":"number","min":65,"max":125,"step":5,"default":100},{"id":"slide","type":"number","min":0,"max":150,"step":5,"default":100},{"id":"entrance","type":"number","min":100,"max":1500,"step":20,"default":780},{"id":"exit","type":"number","min":100,"max":1500,"step":20,"default":840},{"id":"lyricWave","type":"enum","values":["0","1"],"default":"1"},{"id":"highlight","type":"number","min":0,"max":150,"step":5,"default":80},{"id":"contrast","type":"number","min":0,"max":100,"step":5,"default":90},{"id":"spin","type":"number","min":-10,"max":10,"step":0.5,"default":4},{"id":"rise","type":"number","min":0,"max":100,"step":5,"default":65},{"id":"width","type":"number","min":65,"max":140,"step":5,"default":100},{"id":"base","type":"number","min":10,"max":100,"step":2,"default":52},{"id":"waveDirection","type":"enum","values":["0","1"],"default":"0"},{"id":"strength","type":"number","min":0,"max":160,"step":5,"default":95},{"id":"speed","type":"number","min":0,"max":200,"step":5,"default":100},{"id":"breadth","type":"number","min":25,"max":180,"step":5,"default":95},{"id":"spacing","type":"number","min":55,"max":180,"step":5,"default":105},{"id":"rail","type":"enum","values":["0","1"],"default":"1"},{"id":"line","type":"number","min":40,"max":160,"step":5,"default":90},{"id":"threads","type":"number","min":0,"max":130,"step":5,"default":70},{"id":"runners","type":"number","min":0,"max":100,"step":5,"default":75},{"id":"runnerSpeed","type":"number","min":0,"max":180,"step":5,"default":85},{"id":"mainMoon","type":"enum","values":["0","1"],"default":"1"},{"id":"satellites","type":"enum","values":["0","1"],"default":"1"},{"id":"moonSize","type":"number","min":35,"max":150,"step":5,"default":75},{"id":"moonPhase","type":"number","min":0,"max":360,"step":5,"default":125},{"id":"lunarSpeed","type":"number","min":0,"max":200,"step":5,"default":80},{"id":"orbitRadius","type":"number","min":0,"max":140,"step":5,"default":100},{"id":"moonOrbit","type":"number","min":0,"max":170,"step":5,"default":45},{"id":"moonHalo","type":"number","min":0,"max":150,"step":5,"default":75},{"id":"smallMoons","type":"enum","values":["0","1"],"default":"1"},{"id":"smallSize","type":"number","min":45,"max":160,"step":5,"default":100},{"id":"smallSpeed","type":"number","min":0,"max":180,"step":5,"default":90},{"id":"followCover","type":"enum","values":["0","1"],"default":"1"},{"id":"palette","type":"enum","values":["0","1","2","3"],"default":"0"},{"id":"decor","type":"enum","values":["0","1"],"default":"1"},{"id":"constellation","type":"enum","values":["0","1"],"default":"1"},{"id":"stars","type":"number","min":0,"max":100,"step":5,"default":75},{"id":"dust","type":"number","min":0,"max":100,"step":5,"default":55},{"id":"bloom","type":"number","min":0,"max":150,"step":5,"default":80},{"id":"sky","type":"number","min":10,"max":150,"step":5,"default":100},{"id":"ocean","type":"enum","values":["0","1"],"default":"1"},{"id":"showEcho","type":"enum","values":["0","1"],"default":"1"},{"id":"showAstrolabe","type":"enum","values":["0","1"],"default":"1"},{"id":"echo","type":"number","min":0,"max":150,"step":5,"default":80},{"id":"astrolabe","type":"number","min":0,"max":150,"step":5,"default":75},{"id":"aurora","type":"number","min":0,"max":150,"step":5,"default":65},{"id":"sparks","type":"number","min":0,"max":150,"step":5,"default":75},{"id":"bass","type":"number","min":0,"max":150,"step":5,"default":65}]}};
const parseFixedCompiled=(base:DescriptorBase,stage:unknown,settings:Record<string,unknown>,license?:unknown):RuntimeDescriptor|null=>{
    const schema=Object.prototype.hasOwnProperty.call(THIRD_BATCH_SCHEMAS,base.id)?thirdBatchSchema(base.id,base.versionCode):Object.prototype.hasOwnProperty.call(SECOND_BATCH_SCHEMAS,base.id)?secondBatchSchema(base.id,base.versionCode):fixedCompiledSchemas[base.id];
    if(!schema||(license!==undefined&&license!==schema.license)||!dict(stage)||Object.keys(stage).length!==1||stage.renderer!==schema.renderer||Object.keys(settings).length!==schema.settings.length)return null;
    const result:Record<string,Scalar>={};
    for(const d of schema.settings){
        const value=settings[d.id];
        const valid=d.type==='bool'?typeof value==='boolean':d.type==='enum'?d.values?.includes(value as Scalar)===true:d.type==='color'?isHex(value):typeof value==='number'&&Number.isFinite(value)&&value>=d.min!&&value<=d.max!&&Math.abs((value-d.min!)/d.step!-Math.round((value-d.min!)/d.step!))<1e-6;
        if(!valid)return null;
        result[d.id]=value as Scalar;
    }
    const verified=Object.freeze({...base,stage:Object.freeze({renderer:schema.renderer}),settings:Object.freeze(result)});
    // Every ID maps to one exact renderer and validated fixed schema above.
    return verified as RuntimeDescriptor;
};

/** Native verification is mandatory before projection; this is defense in depth, not trust creation. */
export function projectWorkshopActive(v:unknown,target:WorkshopTarget):RuntimeDescriptor|null {
    if(!dict(v)||!dict(v.manifest)||!dict(v.parameters))return null;
    const m=v.manifest,p=v.parameters;
    if(!validDescriptorBase(m.id,m.versionCode,v.generation)||m.entryPath!=='stage.json'||
        !Array.isArray(m.targets)||!m.targets.includes(target)||!Array.isArray(m.backends)||!m.backends.includes('web'))return null;
    const scope=v.scope==='song'?'song':'manual',songIdentity=scope==='song'?projectSongIdentity(v.songIdentity):null;
    if(scope==='song'&&!songIdentity)return null;
    const base={id:m.id as string,versionCode:m.versionCode as number,generation:v.generation as number,target,scope,songIdentity} as DescriptorBase;
    if(m.schemaVersion===1&&m.hostApi===1&&m.entryType==='declarative-v1'){
        if(Object.prototype.hasOwnProperty.call(SECOND_BATCH_SCHEMAS,base.id)||Object.prototype.hasOwnProperty.call(THIRD_BATCH_SCHEMAS,base.id))return null;
        const data=parseStageData(v.stage);if(!data)return null;
        if(data.renderer==='lyrics-scene-v1'&&(m.access!=='pro'||typeof m.minAppVersionCode!=='number'||!Number.isInteger(m.minAppVersionCode)||m.minAppVersionCode<608||m.targets.length!==2||!m.targets.includes('front')||!m.targets.includes('rear')||[SWEET_ID,'ext:cloudy.huanjing','ext:zilux.pixel-journey','ext:folium.moonfall'].includes(base.id)))return null;
        const visual=dict(m.visual)?m.visual:null;
        return Object.freeze({...base,stage:data,settings:Object.freeze({audioReactive:visual?.audioReactive===true&&p.audioReactive!==false,
            scale:num(p.scale,1,.5,2),showLyrics:p.showLyrics!==false,shape:isShape(p.shape)?p.shape:data.shape})});
    }
    if(m.schemaVersion===2&&m.hostApi===2&&m.entryType==='declarative-v2'&&m.id===SWEET_ID&&m.license==='MIT'){
        const data=sweetStage(v.stage),fontAsset=sweetFont(v.fontAsset);if(!data||!fontAsset)return null;
        return Object.freeze({...base,stage:data,fontAsset,settings:sweetSettings(p)});
    }
    if(m.schemaVersion===2&&m.hostApi===2&&m.entryType==='declarative-v2'&&typeof m.license==='string'){
        if(Object.hasOwn(THIRD_BATCH_SCHEMAS,base.id)&&(m.access!=='pro'||typeof m.minAppVersionCode!=='number'||m.minAppVersionCode<thirdBatchMinHost(base.id)||m.targets.length!==2||!m.targets.includes('front')||!m.targets.includes('rear')))return null;
        return parseFixedCompiled(base,v.stage,p,m.license);
    }
    return null;
}
export interface ProjectedWord {text:string;startTime:number;endTime:number}
export interface ProjectedLine {text:string;startTime:number;endTime:number;words:readonly ProjectedWord[];translation:string;romanization:string}
export type AudioFrame=Readonly<{available:boolean;power:number|null;bands:Readonly<Record<'bass'|'lowMid'|'mid'|'vocal'|'treble',number>>|null}>;
export const NO_AUDIO:AudioFrame=Object.freeze({available:false,power:null,bands:null});
export interface StageContext {
    readonly abi:1; readonly target:WorkshopTarget;
    readonly track:Readonly<{instance:string;title:string;artist:string;duration:number|null;cover:'unavailable'}>;
    readonly lyrics:readonly ProjectedLine[];
    readonly appearance:Readonly<{fontFamily:string;fontWeight:number;lyricsScale:number;subtitleScale:number;transparent:boolean;showText:boolean;showTranslation:boolean;subtitleContentMode:'translation'|'romanization'|'both'|'none';staticMode:boolean;quality:'low'|'normal';theme:Readonly<{primary:string;accent:string;background:string}>}>;
}
export interface StageFrame {
    readonly lyricTime:number; readonly paused:boolean; readonly discontinuity:boolean;
    readonly lineIndex:number; readonly wordIndex:number; readonly wordProgress:number;
    readonly audio:AudioFrame;
}
export function projectLyrics(input:readonly unknown[]):readonly ProjectedLine[] {
    const result:ProjectedLine[]=[];
    for(const raw of input.slice(0,4096)){
        if(!dict(raw))continue;
        const startTime=num(raw.startTime),endTime=num(raw.endTime,startTime,startTime,86400);
        const text=safeText(raw.fullText);
        if(!text.trim()&&!Array.isArray(raw.words))continue;
        const words:ProjectedWord[]=[];
        if(Array.isArray(raw.words))for(const value of raw.words.slice(0,96)){
            if(!dict(value))continue;
            const text=safeText(value.text,160), begin=num(value.startTime,startTime,startTime,endTime), end=num(value.endTime,begin,begin,endTime);
            if(text)words.push({text,startTime:begin,endTime:end});
        }
        result.push({text:text||words.map(w=>w.text).join('').slice(0,512),startTime,endTime,words:Object.freeze(words.sort((a,b)=>a.startTime-b.startTime).map(w=>Object.freeze(w))),translation:safeText(raw.translation),romanization:safeText(raw.romanization)});
    }
    return Object.freeze(result.sort((a,b)=>a.startTime-b.startTime).map(line=>Object.freeze(line)));
}
export function makeStageContext(input:{
    target:WorkshopTarget;instance:unknown;title?:unknown;artist?:unknown;duration?:unknown;lyrics:readonly ProjectedLine[];
    fontFamily:string;fontWeight?:unknown;lyricsScale?:unknown;subtitleScale?:unknown;transparent:boolean;showText:boolean;showTranslation:boolean;subtitleContentMode?:'translation'|'romanization'|'both'|'none';staticMode:boolean;quality:'low'|'normal';
    theme:Readonly<{primary?:unknown;accent?:unknown;background?:unknown}>;
}):StageContext {
    const t=input.theme;
    return Object.freeze({abi:1,target:input.target,
        track:Object.freeze({instance:safeText(input.instance,128),title:safeText(input.title,160),artist:safeText(input.artist,160),duration:typeof input.duration==='number'&&Number.isFinite(input.duration)&&input.duration>=0?num(input.duration):null,cover:'unavailable'}),
        lyrics:input.lyrics,
        appearance:Object.freeze({fontFamily:input.fontFamily.slice(0,1024),fontWeight:num(input.fontWeight,600,100,900),lyricsScale:num(input.lyricsScale,1,.5,3),subtitleScale:num(input.subtitleScale,1,.5,3),transparent:input.transparent,showText:input.showText,showTranslation:input.showTranslation,subtitleContentMode:input.subtitleContentMode??'translation',staticMode:input.staticMode,quality:input.quality,
            theme:Object.freeze({primary:isHex(t.primary)?t.primary:'#ffffff',accent:isHex(t.accent)?t.accent:'#ffffff',background:isHex(t.background)?t.background:'#101018'})})});
}
export function projectAudio(available:boolean,power:unknown,bands:Partial<Record<'bass'|'lowMid'|'mid'|'vocal'|'treble',unknown>>):AudioFrame {
    if(!available)return NO_AUDIO;
    return Object.freeze({available:true,power:num(power,0,0,1),bands:Object.freeze({bass:num(bands.bass,0,0,1),lowMid:num(bands.lowMid,0,0,1),mid:num(bands.mid,0,0,1),vocal:num(bands.vocal,0,0,1),treble:num(bands.treble,0,0,1)})});
}
const latestIndex=<T extends {startTime:number}>(values:readonly T[],time:number):number=>{
    let lo=0,hi=values.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(values[mid].startTime<=time)lo=mid+1;else hi=mid;}
    return lo-1;
};
export function sampleStageFrame(context:StageContext,time:unknown,paused:boolean,audio:AudioFrame,previous?:StageFrame):StageFrame {
    // lyricCurrentTime already includes signed per-song offset; do not add it again.
    const lyricTime=num(time,0,0,86400);
    let lineIndex=latestIndex(context.lyrics,lyricTime);
    if(lineIndex>=0 && context.lyrics[lineIndex].endTime<lyricTime)lineIndex=-1;
    const line=context.lyrics[lineIndex];
    const wordIndex=line?latestIndex(line.words,lyricTime):-1,word=line?.words[wordIndex];
    const wordProgress=word?(word.endTime<=word.startTime?1:num((lyricTime-word.startTime)/(word.endTime-word.startTime),0,0,1)):0;
    return Object.freeze({lyricTime,paused,discontinuity:!previous||lyricTime<previous.lyricTime-.02||Math.abs(lyricTime-previous.lyricTime)>1.25,lineIndex,wordIndex,wordProgress,audio});
}
// Internal editor receives only the projected verified descriptor. A preview never grants installation or selection.
export function projectWorkshopPreview(v:unknown,target:WorkshopTarget='front'):RuntimeDescriptor|null {
    if(!dict(v)||!dict(v.settings)||v.target!==target||!validDescriptorBase(v.id,v.versionCode,v.generation))return null;
    const base={id:v.id as string,versionCode:v.versionCode as number,generation:v.generation as number,target,scope:'manual',songIdentity:null} as const;
    const p=v.settings,stage=parseStageData(v.stage);
    if(stage&&!Object.prototype.hasOwnProperty.call(THIRD_BATCH_SCHEMAS,base.id)&&!Object.prototype.hasOwnProperty.call(SECOND_BATCH_SCHEMAS,base.id)&&!(stage.renderer==='lyrics-scene-v1'&&[SWEET_ID,'ext:cloudy.huanjing','ext:zilux.pixel-journey','ext:folium.moonfall'].includes(base.id)))return Object.freeze({...base,stage,settings:Object.freeze({audioReactive:p.audioReactive===true,scale:num(p.scale,1,.5,2),showLyrics:p.showLyrics===true,shape:isShape(p.shape)?p.shape:stage.shape})});
    const sweet=v.id===SWEET_ID?sweetStage(v.stage):null,fontAsset=sweetFont(v.fontAsset);
    return sweet&&fontAsset?Object.freeze({...base,stage:sweet,fontAsset,settings:sweetSettings(p)}):parseFixedCompiled(base,v.stage,p);
}
export async function verifySweetFontBytes(bytes:ArrayBuffer,d:SweetRuntimeDescriptor):Promise<ArrayBuffer|null>{
    if(bytes.byteLength!==d.fontAsset.size||bytes.byteLength!==SWEET_FONT_SIZE)return null;
    const header=new Uint8Array(bytes,0,4);
    if(header[0]!==0x77||header[1]!==0x4F||header[2]!==0x46||header[3]!==0x32||!crypto.subtle)return null;
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
    return digest===SWEET_FONT_SHA&&digest===d.fontAsset.sha256?bytes:null;
}
