// Separate front-screen opt-in; never write extension IDs to builtin/rear storage.
export const WORKSHOP_FRONT_RANDOM_POOL_KEY='workshop_front_random_pool_v1';
export const isWorkshopStageId=(value:unknown):value is string=>typeof value==='string'&&value.length<=96&&/^ext:[a-z0-9]+(?:[._-][a-z0-9]+)+$/.test(value);
interface PoolStorage {getItem(key:string):string|null;setItem(key:string,value:string):void}
const fingerprint=(modes:readonly string[])=>JSON.stringify([...new Set(modes)].sort());
const normalize=(ids:unknown):string[]=>Array.isArray(ids)?[...new Set(ids.filter(isWorkshopStageId))].slice(0,64):[];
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
export function eligibleFrontWorkshopIds(entries:readonly EligibleEntry[],limit=64):string[]{
    return normalize(entries.filter(e=>canUseWorkshopTarget(e,'front')).map(e=>e.manifest.id)).slice(0,Math.max(0,limit));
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
export function splitFrontWorkshopPool(value:unknown,builtinAllowed:readonly string[],extensionAllowed:readonly string[]):{builtins:string[];extensions:string[]}|null{
    if(!Array.isArray(value)||value.length<1||value.length>64||new Set(value).size!==value.length||
        value.some(id=>typeof id!=='string'||(!builtinAllowed.includes(id)&&!extensionAllowed.includes(id))))return null;
    const builtins=value.filter(id=>builtinAllowed.includes(id));
    // Keep at least one real builtin for compatibility/renderer fallback if extensions become unavailable.
    return builtins.length?{builtins,extensions:value.filter(id=>extensionAllowed.includes(id))}:null;
}
