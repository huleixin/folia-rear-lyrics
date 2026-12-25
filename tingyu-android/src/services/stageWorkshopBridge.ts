import {Capacitor,registerPlugin,type PluginListenerHandle} from '@capacitor/core';
import {useSyncExternalStore} from 'react';
import {canUseWorkshopTarget,projectWorkshopTargetAvailability,type WorkshopTargetAvailability} from '../utils/workshopRandomPool';
import {projectWorkshopActive,projectSongIdentity,sameSongIdentity,verifySweetFontBytes,type SweetRuntimeDescriptor,type SongIdentity,type RuntimeDescriptor,type WorkshopTarget} from '../components/visualizer/workshop/stageContext';
interface CatalogManifest {id:string;name:string;description:string;versionCode:number;versionName:string;targets:readonly WorkshopTarget[];access:'free'|'pro'}
export interface WorkshopEntry {manifest:CatalogManifest;size:number;available:boolean;blockedReason?:string;updateAvailable?:boolean;availability?:WorkshopTargetAvailability}
export interface WorkshopSnapshot {
    initialized?:boolean;frontRequested?:string|null;frontActive?:RuntimeDescriptor|null;
    configured:boolean;catalogFresh:boolean;catalogExpiresAt:number;supportedTargets:readonly WorkshopTarget[];installed:readonly WorkshopEntry[];catalogEntries:readonly WorkshopEntry[];rearFixedDefaultOnly?:boolean;
    selections:Readonly<Record<WorkshopTarget,string|null>>;songSelections:Readonly<Partial<Record<WorkshopTarget,SongIdentity&{id:string|null}>>>;manualOverrides:Readonly<Partial<Record<WorkshopTarget,SongIdentity>>>;generation:number;
}
interface WorkshopApi {
    snapshot():Promise<unknown>;
    activeStage(input:{target:WorkshopTarget}):Promise<unknown>;
    activeFont(input:{target:WorkshopTarget;id:string;versionCode:number;sha256:string}):Promise<unknown>;
    select(input:{target:WorkshopTarget;id:string}):Promise<unknown>;
    selectForSong(input:{target:WorkshopTarget;id:string|null;identity:SongIdentity;expectedGeneration:number}):Promise<unknown>;
    clear(input:{target:WorkshopTarget}):Promise<unknown>;
    clearFailedStage(input:{target:WorkshopTarget;id:string;versionCode:number;expectedGeneration:number;scope:'manual'|'song';identity?:SongIdentity}):Promise<unknown>;
    addListener(event:'changed',listener:(event:unknown)=>void):Promise<PluginListenerHandle>;
}
const bridge=registerPlugin<WorkshopApi>('TingyuStageWorkshop');
const native=()=>Capacitor.getPlatform()==='android';
const empty:WorkshopSnapshot=Object.freeze({configured:false,catalogFresh:false,catalogExpiresAt:0,supportedTargets:['front'] as const,installed:[],catalogEntries:[],selections:{front:null,rear:null},songSelections:{},manualOverrides:{},generation:0});
const dict=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const validId=(v:unknown):v is string=>typeof v==='string'&&v.length<=96&&/^ext:[a-z][a-z0-9]*(?:[.][a-z][a-z0-9-]*){1,5}$/.test(v);
function projectEntry(v:unknown):WorkshopEntry|null {
    if(!dict(v)||!dict(v.manifest))return null;
    const m=v.manifest;
    if(!validId(m.id)||typeof m.name!=='string'||typeof m.versionCode!=='number'||!Number.isSafeInteger(m.versionCode)||m.versionCode<1||!Array.isArray(m.targets)||!m.targets.every(x=>x==='front'||x==='rear')||(m.access!=='free'&&m.access!=='pro'))return null;
    return Object.freeze({manifest:Object.freeze({id:m.id,name:m.name.slice(0,80),description:typeof m.description==='string'?m.description.slice(0,400):'',versionCode:m.versionCode,versionName:typeof m.versionName==='string'?m.versionName.slice(0,40):'',targets:Object.freeze([...m.targets]) as readonly WorkshopTarget[],access:m.access}),size:typeof v.size==='number'&&Number.isSafeInteger(v.size)&&v.size>=0?v.size:0,available:v.available===true,availability:Object.prototype.hasOwnProperty.call(v,'availability')?projectWorkshopTargetAvailability(v.availability):undefined,blockedReason:typeof v.blockedReason==='string'?v.blockedReason.slice(0,120):undefined,updateAvailable:v.updateAvailable===true});
}
const projections=(v:unknown)=>Object.freeze(Array.isArray(v)?v.slice(0,512).map(projectEntry).filter((x):x is WorkshopEntry=>x!==null):[]);
function projectSnapshot(input:unknown):WorkshopSnapshot|null{
    const v=dict(input)&&dict(input.snapshot)?input.snapshot:input;
    if(!dict(v)||typeof v.generation!=='number'||!Number.isSafeInteger(v.generation)||v.generation<0)return null;
    const selections=dict(v.selections)?v.selections:dict(v.selection)?v.selection:null;if(!selections)return null;
    const songs:Partial<Record<WorkshopTarget,SongIdentity&{id:string|null}>>={};
    const overrides:Partial<Record<WorkshopTarget,SongIdentity>>={};
    for(const target of ['front','rear'] as const){
        const raw=dict(v.songSelections)?v.songSelections[target]:null,identity=projectSongIdentity(raw);
        if(identity&&dict(raw)&&(raw.id===null||validId(raw.id)))songs[target]=Object.freeze({...identity,id:raw.id as string|null});
        const manual=projectSongIdentity(dict(v.manualOverrides)?v.manualOverrides[target]:null);if(manual)overrides[target]=manual;
    }
    const supportedTargets=Object.freeze(Array.isArray(v.supportedTargets)?([...new Set(v.supportedTargets.filter(x=>x==='front'||x==='rear'))] as WorkshopTarget[]):['front'] as WorkshopTarget[]);
    const rearFixedDefaultOnly=dict(v.rearCapability)&&v.rearCapability.mode==='lsp'&&v.rearCapability.fixedDefaultOnly===true;
    const initialized=Object.hasOwn(v,'frontActive')||v.generation>0;
    return Object.freeze({initialized,frontRequested:validId(v.frontRequested)?v.frontRequested:null,
        frontActive:Object.hasOwn(v,'frontActive')?projectWorkshopActive(v.frontActive,'front'):undefined,
        songSelections:Object.freeze(songs),manualOverrides:Object.freeze(overrides),configured:v.configured===true,catalogFresh:v.catalogFresh===true,rearFixedDefaultOnly,
        catalogExpiresAt:typeof v.catalogExpiresAt==='number'&&Number.isFinite(v.catalogExpiresAt)?v.catalogExpiresAt:0,supportedTargets,installed:projections(v.installed),catalogEntries:projections(v.catalogEntries),
        selections:Object.freeze({front:validId(selections.front)?selections.front:null,rear:validId(selections.rear)?selections.rear:null}),generation:v.generation});
}

// One observable native store, independent per-target active descriptor request/epoch.
let current=empty,listenerEpoch=0,listener:PluginListenerHandle|null=null;
type TargetSlot={active:RuntimeDescriptor|null;epoch:number;resolvedGeneration:number;resolvedId:string|null;blocked:string|null;clearing:number};
const slot=():TargetSlot=>({active:null,epoch:0,resolvedGeneration:-1,resolvedId:null,blocked:null,clearing:0});
const slots:Record<WorkshopTarget,TargetSlot>={front:slot(),rear:slot()};
const callbacks=new Set<()=>void>();
const tell=()=>{for(const cb of callbacks)cb();};
function identityFor(s:WorkshopSnapshot,target:WorkshopTarget){
    const song=s.songSelections[target];
    // Native selections is the effective id; a matching per-song record owns the scope.
    const manual=s.selections[target],scope=song?'song':'manual';
    return {id:song?song.id:manual,scope,song};
}
function applyTarget(next:WorkshopSnapshot,target:WorkshopTarget){
    const state=slots[target],{id,scope,song}=identityFor(next,target);
    if(id!==state.blocked)state.blocked=null;
    const eligible=!!id&&next.supportedTargets.includes(target)&&next.installed.some(item=>item.manifest.id===id&&canUseWorkshopTarget(item,target));
    if(!eligible||state.clearing||state.blocked===id){
        state.epoch++;state.active=null;state.resolvedGeneration=next.generation;state.resolvedId=null;tell();return;
    }
    if(state.active?.id!==id||state.active.scope!==scope||(scope==='song'&&!sameSongIdentity(state.active.songIdentity,song)))state.active=null;
    const paired=target==='front'?next.frontActive:undefined;
    if(paired&&paired.id===id&&paired.scope===scope&&paired.generation===next.generation&&(scope==='manual'||sameSongIdentity(paired.songIdentity,song))){
        state.epoch++;
        state.resolvedGeneration=next.generation;
        state.resolvedId=id;
        // Preserve referential identity across progress-only snapshots of the same descriptor.
        if(state.active?.generation!==paired.generation)state.active=paired;
        tell();
        return;
    }
    tell();
    if(state.resolvedGeneration===next.generation&&state.resolvedId===id)return;
    const request=++state.epoch;
    state.resolvedGeneration=next.generation;
    state.resolvedId=id;
    const stillSelected=()=>{
        if(request!==state.epoch||state.clearing||current.generation!==next.generation)return false;
        const selection=identityFor(current,target);
        return selection.id===id&&selection.scope===scope&&(scope==='manual'||sameSongIdentity(selection.song,song));
    };
    const load=async(attempt:number)=>{
        const value=await bridge.activeStage({target}).catch(()=>null);
        if(!stillSelected())return;
        const candidate=projectWorkshopActive(dict(value)?value.active:null,target);
        if(candidate?.id===id&&candidate.generation===next.generation&&candidate.scope===scope&&(scope==='manual'||sameSongIdentity(candidate.songIdentity,song))){
            state.active=candidate;
            tell();
            return;
        }
        // The native selection event can precede its active-stage reply. Coalesce
        // snapshots while retrying, and let a later refresh retry an exhausted lookup.
        if(attempt<2){
            setTimeout(()=>{if(stillSelected())void load(attempt+1);},attempt===0?80:160);
            return;
        }
        state.active=null;
        state.resolvedGeneration=-1;
        state.resolvedId=null;
        tell();
    };
    void load(0);
}
function applySnapshot(value:unknown){
    const next=projectSnapshot(value);if(!next||next.generation<current.generation||current.initialized&&!next.initialized)return;current=next;
    applyTarget(next,'front');applyTarget(next,'rear');
}
const refresh=()=>{const epoch=listenerEpoch;return bridge.snapshot().then(value=>{if(callbacks.size&&epoch===listenerEpoch)applySnapshot(value);},()=>undefined);};
function attach(){
    if(!native())return;const epoch=++listenerEpoch;
    void bridge.addListener('changed',data=>{if(epoch===listenerEpoch)applySnapshot(data);}).then(handle=>{
        if(epoch!==listenerEpoch){void handle.remove();return;}listener=handle;void refresh();
    },()=>{if(epoch===listenerEpoch)void refresh();});
}
const subscribe=(cb:()=>void)=>{
    callbacks.add(cb);if(callbacks.size===1)attach();
    return()=>{callbacks.delete(cb);if(!callbacks.size){listenerEpoch++;const old=listener;listener=null;void old?.remove();
        for(const target of ['front','rear'] as const){const s=slots[target];s.epoch++;s.resolvedGeneration=-1;s.resolvedId=null;s.active=null;}
        current=empty;}};
};
const idleSubscribe=()=>()=>undefined,emptySnapshot=()=>empty,emptyActive=()=>null;
export const getWorkshopSnapshot=()=>current;
export function retryFrontWorkshopStage(){
    resetTarget('front');
    return refresh();
}
export function useWorkshopSnapshot(enabled=true):WorkshopSnapshot {
    return useSyncExternalStore(enabled&&native()?subscribe:idleSubscribe,enabled&&native()?()=>current:emptySnapshot,emptySnapshot);
}
export function useWorkshopActive(enabled=true,mode:'manual'|'song'='manual',identity?:SongIdentity,target:WorkshopTarget='front'):RuntimeDescriptor|null {
    const candidate=useSyncExternalStore(enabled&&native()?subscribe:idleSubscribe,enabled&&native()?()=>slots[target].active:emptyActive,emptyActive);
    return candidate?.scope===mode&&(mode==='manual'||sameSongIdentity(candidate.songIdentity,identity))?candidate:null;
}
const resetTarget=(target:WorkshopTarget)=>{const s=slots[target];s.epoch++;s.resolvedGeneration=-1;s.resolvedId=null;};
export async function selectWorkshopStageForSong(id:string|null,identity:SongIdentity,generation:number,target:WorkshopTarget='front'){
    if(!native()||(id!==null&&!validId(id))||!projectSongIdentity(identity)||!Number.isSafeInteger(generation)||generation<0)return false;
    try{
        const result=await bridge.selectForSong({target,id,identity,expectedGeneration:generation});
        if(!dict(result)||result.ok!==true)return false;resetTarget(target);await refresh();return true;
    }catch{return false;}
}
export async function selectWorkshopStage(id:string,target:WorkshopTarget='front'){
    if(!native()||!validId(id))return false;
    try{const result=await bridge.select({target,id});if(!dict(result)||result.ok!==true)return false;slots[target].blocked=null;resetTarget(target);await refresh();return true;}catch{return false;}
}
export async function clearWorkshopStage(target:WorkshopTarget='front'){
    if(!native())return;const state=slots[target];
    state.clearing++;state.epoch++;state.blocked=identityFor(current,target).id;state.active=null;resetTarget(target);tell();
    try{await bridge.clear({target});}catch{/* remain in original fallback and require explicit retry */}finally{state.clearing--;resetTarget(target);await refresh();}
}
/** Renderer failure must never clear a replacement selected while the old renderer was loading. */
export async function clearFailedWorkshopStage(descriptor:RuntimeDescriptor):Promise<boolean>{
    if(!native()||!validId(descriptor.id)||!Number.isSafeInteger(descriptor.generation)||descriptor.generation<0)return false;
    const identity=descriptor.scope==='song'?projectSongIdentity(descriptor.songIdentity):null;
    if(descriptor.scope==='song'&&!identity)return false;
    try{
        const result=await bridge.clearFailedStage({target:descriptor.target,id:descriptor.id,versionCode:descriptor.versionCode,expectedGeneration:descriptor.generation,scope:descriptor.scope,identity:identity??undefined});
        if(!dict(result)||result.ok!==true)return false;
        resetTarget(descriptor.target);await refresh();return true;
    }catch{return false;}
}
/** Only exact currently selected, native-validated font bytes can reach the compiled Sweet renderer. */
export async function loadWorkshopFont(d:SweetRuntimeDescriptor):Promise<ArrayBuffer|null>{
    if(!native()||d.stage.renderer!=='sweet-lyrics-v1')return null;
    try{
        const reply=await bridge.activeFont({target:d.target,id:d.id,versionCode:d.versionCode,sha256:d.fontAsset.sha256});
        if(!dict(reply)||reply.ok!==true||reply.mime!=='font/woff2'||reply.size!==d.fontAsset.size||reply.sha256!==d.fontAsset.sha256||
            typeof reply.base64!=='string'||reply.base64.length!==Math.ceil(d.fontAsset.size/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(reply.base64))return null;
        const raw=atob(reply.base64),bytes=new Uint8Array(raw.length);
        for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
        return await verifySweetFontBytes(bytes.buffer,d);
    }catch{return null;}
}
/** Android WebView can combine the explicit and synthesized Content-Length headers.
 * Accept only identical canonical decimal values matching the signed asset size. */
export function matchesWorkshopFontContentLength(header:string|null,expected:number):boolean {
    if(!header||header.length>96||!Number.isSafeInteger(expected)||expected<=0)return false;
    const values=header.split(',');
    return values.length<=4&&values.every(value=>value.trim()===String(expected));
}
export async function loadEditorWorkshopFont(d:SweetRuntimeDescriptor):Promise<ArrayBuffer|null>{
    if(d.stage.renderer!=='sweet-lyrics-v1')return null;
    try{
        const query=new URLSearchParams({target:d.target,id:d.id,versionCode:String(d.versionCode),sha256:d.fontAsset.sha256});
        const response=await fetch('/workshop/active-font.woff2?'+query,{cache:'no-store',credentials:'omit'});
        if(!response.ok||response.headers.get('content-type')?.split(';')[0]!=='font/woff2')return null;
        if(!matchesWorkshopFontContentLength(response.headers.get('content-length'),d.fontAsset.size))return null;
        return await verifySweetFontBytes(await response.arrayBuffer(),d);
    }catch{return null;}
}

export async function loadRearWorkshopFont(d:SweetRuntimeDescriptor):Promise<ArrayBuffer|null> {
 if(d.target!=='rear'||d.stage.renderer!=='sweet-lyrics-v1'||location.origin!=='https://rear.folia.local')return null;
 try{const query=new URLSearchParams({id:d.id,version:String(d.versionCode),sha256:d.fontAsset.sha256});
 const response=await fetch('/__folia_rear/workshop-font?'+query,{cache:'no-store',credentials:'omit'});
 if(!response.ok||response.headers.get('content-type')?.split(';')[0]!=='font/woff2'||!matchesWorkshopFontContentLength(response.headers.get('content-length'),d.fontAsset.size))return null;
 return await verifySweetFontBytes(await response.arrayBuffer(),d);}catch{return null}
}
