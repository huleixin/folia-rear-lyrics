// Front keeps its existing separate storage; rear carries its independent extension intent in the rear profile.
export const WORKSHOP_FRONT_RANDOM_POOL_KEY='workshop_front_random_pool_v1';
export const isWorkshopStageId=(value:unknown):value is string=>typeof value==='string'&&value.length<=96&&/^ext:[a-z][a-z0-9]*(?:\.[a-z][a-z0-9-]*){1,5}$/.test(value);
interface PoolStorage {getItem(key:string):string|null;setItem(key:string,value:string):void}
const fingerprint=(modes:readonly string[])=>JSON.stringify([...new Set(modes)].sort());
export const normalizeWorkshopPoolIds=(ids:unknown):string[]=>Array.isArray(ids)?[...new Set(ids.filter(isWorkshopStageId))].slice(0,64):[];
const normalize=normalizeWorkshopPoolIds;
export type WorkshopTargetAvailability=Readonly<Partial<Record<'front'|'rear',Readonly<{canUse:boolean}>>>>;
interface EligibleEntry {available:boolean;manifest:{id:string;targets:readonly string[]};availability?:WorkshopTargetAvailability}
const objectValue=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
/** The current native matrix is authoritative; only old fixtures lacking it entirely may rely on global availability. */
export function projectWorkshopTargetAvailability(value:unknown):WorkshopTargetAvailability{
    const result:Partial<Record<'front'|'rear',Readonly<{canUse:boolean}>>>={};
    if(objectValue(value))for(const target of ['front','rear'] as const){const row=value[target];if(objectValue(row))result[target]=Object.freeze({canUse:row.canUse===true});}
    return Object.freeze(result);
}
export function canUseWorkshopTarget(entry:EligibleEntry,target:'front'|'rear'):boolean{
    return entry.manifest.targets.includes(target)&&(entry.availability===undefined?entry.available===true:entry.availability[target]?.canUse===true);
}
export function eligibleWorkshopIds(entries:readonly EligibleEntry[],target:'front'|'rear',limit=64):string[]{
    return normalize(entries.filter(e=>canUseWorkshopTarget(e,target)).map(e=>e.manifest.id)).slice(0,Math.max(0,limit));
}
export function eligibleFrontWorkshopIds(entries:readonly EligibleEntry[],limit=64):string[]{
    return eligibleWorkshopIds(entries,'front',limit);
}
export interface RearWorkshopPoolIntent {workshopDefaultAll?:boolean;workshopExtensionIds?:string[];workshopOnly?:boolean}
export function readRearWorkshopPool(policy:RearWorkshopPoolIntent|undefined,eligible:readonly string[]):string[]{
    // Old custom pools never silently expand. New/default-all pools follow the install catalogue.
    if(!policy||policy.workshopDefaultAll===true)return [...eligible];
    return normalize(policy.workshopExtensionIds).filter(id=>eligible.includes(id));
}
export function mergeRearWorkshopPool(previous:RearWorkshopPoolIntent|undefined,selected:readonly string[],eligible:readonly string[],allBuiltins:boolean,workshopOnly=false):RearWorkshopPoolIntent{
    // Temporarily unavailable/uninstalled items keep their saved opt-in; only visible candidates can be edited.
    const hidden=normalize(previous?.workshopExtensionIds).filter(id=>!eligible.includes(id));
    const all=!workshopOnly&&allBuiltins&&eligible.every(id=>selected.includes(id))&&
        (previous?.workshopDefaultAll===true||eligible.length>0&&hidden.length===0);
    return all?{workshopDefaultAll:true,workshopExtensionIds:[],workshopOnly:false}:{workshopDefaultAll:false,workshopExtensionIds:normalize([...selected,...hidden]),workshopOnly};
}
export function readFrontWorkshopPool(storage:PoolStorage,builtinKey:string,builtins:readonly string[],eligible:readonly string[]):string[]{
    try {
        // Before a custom pool has ever been explicitly saved, all eligible styles participate.
        if(storage.getItem(builtinKey)===null)return [...eligible];
        const raw:unknown=JSON.parse(storage.getItem(WORKSHOP_FRONT_RANDOM_POOL_KEY)??'null');
        if(!raw||typeof raw!=='object'||Array.isArray(raw))return [];
        const record=raw as Record<string,unknown>;
        if(record.builtinFingerprint!==fingerprint(builtins))return [];
        return normalize(record.extensionIds).filter(id=>eligible.includes(id));
    } catch { return []; }
}
export function writeFrontWorkshopPool(storage:PoolStorage,builtins:readonly string[],extensions:readonly string[]):void{
    storage.setItem(WORKSHOP_FRONT_RANDOM_POOL_KEY,JSON.stringify({builtinFingerprint:fingerprint(builtins),extensionIds:normalize(extensions)}));
}
function splitWorkshopPool(value:unknown,builtinAllowed:readonly string[],extensionAllowed:readonly string[]):{builtins:string[];extensions:string[]}|null{
    if(!Array.isArray(value)||value.length<1||value.length>64||new Set(value).size!==value.length||
        value.some(id=>typeof id!=='string'||(!builtinAllowed.includes(id)&&!extensionAllowed.includes(id))))return null;
    const builtins=value.filter(id=>builtinAllowed.includes(id));
    return {builtins,extensions:value.filter(id=>extensionAllowed.includes(id))};
}
export function splitFrontWorkshopPool(value:unknown,builtinAllowed:readonly string[],extensionAllowed:readonly string[]){
    const split=splitWorkshopPool(value,builtinAllowed,extensionAllowed);
    // Existing front preference always retains an explicitly selected builtin.
    return split?.builtins.length?split:null;
}
export const splitRearWorkshopPool=splitWorkshopPool;
