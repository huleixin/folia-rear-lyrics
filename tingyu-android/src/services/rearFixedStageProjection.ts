import type {ObsBrowserSourceConfig} from '../types/obsBrowserSource';
import type {RearStateSnapshot} from './rearStateRelay';
import type {RearNativeTrack} from './rearLyricsTransport';
import {isBuiltinVisualizerMode} from '../types/visualizerModes';
export const FIXED_REAR_MODES=['workshop-scene-shift-fixed','workshop-pixel-journey-fixed','workshop-moonfall-fixed','workshop-sweet-lyrics-fixed','workshop-hz52-fixed','workshop-iron-time-fixed','workshop-word-tide-fixed','workshop-vinyl-fixed','workshop-hz52-v2-fixed','workshop-iron-time-v2-fixed','workshop-word-tide-v2-fixed','workshop-vinyl-v2-fixed','workshop-cinerama-fixed','workshop-huayu-fixed','workshop-wave-light-fixed','workshop-visualizer-jump-fixed','workshop-zhaixing-fixed','workshop-cocteau-dreams-fixed','workshop-letterpress-fixed','workshop-stellar-stub-fixed','workshop-sandglint-fixed','workshop-lizi-665-color-gazette-fixed','workshop-lizi-663-spring-verse-fixed','workshop-lizi-664-deep-specimen-fixed'] as const;
export type FixedRearMode=typeof FIXED_REAR_MODES[number];
export const isFixedRearMode=(value:unknown):value is FixedRearMode=>typeof value==='string'&&(FIXED_REAR_MODES as readonly string[]).includes(value);
export const isNativeRearCard=()=>typeof window!=='undefined'&&window.location.origin==='https://rear.folia.local'&&new URLSearchParams(window.location.search).get('nativeCard')==='1';
export type FixedRearReceipt=Readonly<{mode:FixedRearMode;revision:number;ownerKey:string;key:string}>;
const approvedReceipts=new WeakSet<FixedRearReceipt>(), byConfig=new WeakMap<ObsBrowserSourceConfig,FixedRearReceipt>();
const ownerKey=(t:RearNativeTrack|null|undefined)=>t?.engine==='media3'&&typeof t.songKey==='string'&&t.songKey&&typeof t.epoch==='string'&&t.epoch&&typeof t.outputSessionId==='string'&&t.outputSessionId?JSON.stringify([t.songKey,t.epoch,t.outputSessionId]):'';
const configKey=(c:ObsBrowserSourceConfig)=>c.hasTrack&&c.activePlaybackContext==='main'&&c.playbackSongKey&&c.playbackEpoch&&c.playbackSessionId?JSON.stringify([c.playbackSongKey,c.playbackEpoch,c.playbackSessionId]):'';
/** Only an accepted existing native snapshot may create this local renderer capability. Never serialized. */
export function projectFixedRearReceipt(snapshot:RearStateSnapshot,track:RearNativeTrack|null,blocked:boolean,prior:FixedRearReceipt|null):FixedRearReceipt|null{
 if(blocked||!isNativeRearCard()||!Number.isSafeInteger(snapshot.revision)||snapshot.revision<0)return null;
 const key=ownerKey(track);if(!key||key!==ownerKey(snapshot.owner)||typeof snapshot.owner?.sessionId!=='string'||!snapshot.owner.sessionId)return null;
 if(!snapshot.config)return prior&&approvedReceipts.has(prior)&&prior.revision===snapshot.revision&&prior.ownerKey===key?prior:null;
 const c=snapshot.config;if(!isFixedRearMode(c.visualizerMode)||configKey(c)!==key||c.staticMode||c.activePlaybackContext!=='main')return null;
 const nextKey=JSON.stringify([c.visualizerMode,snapshot.revision,key]);if(prior?.key===nextKey&&approvedReceipts.has(prior))return prior;
 const r=Object.freeze({mode:c.visualizerMode,revision:snapshot.revision,ownerKey:key,key:nextKey});approvedReceipts.add(r);return r;
}
export function revokeFixedRearReceipt(r:FixedRearReceipt|null){if(r)approvedReceipts.delete(r);}
export function bindFixedRearReceipt(c:ObsBrowserSourceConfig,r:FixedRearReceipt|null):ObsBrowserSourceConfig{
 if(r&&approvedReceipts.has(r)&&isNativeRearCard()&&configKey(c)===r.ownerKey){byConfig.set(c,r);return c;}return c;
}
export function copyFixedRearReceipt(source:ObsBrowserSourceConfig,target:ObsBrowserSourceConfig):ObsBrowserSourceConfig{return bindFixedRearReceipt(target,byConfig.get(source)??null);}
export function fixedRearReceipt(c:ObsBrowserSourceConfig|null):FixedRearReceipt|null{const r=c?byConfig.get(c):undefined;return r&&approvedReceipts.has(r)&&isNativeRearCard()&&c&&configKey(c)===r.ownerKey?r:null;}
export function isFixedRearReceipt(r:FixedRearReceipt|undefined|null):r is FixedRearReceipt{return !!r&&approvedReceipts.has(r)&&isNativeRearCard();}
export function safeBuiltinMode(value:unknown){return isBuiltinVisualizerMode(value)?value:'classic';}