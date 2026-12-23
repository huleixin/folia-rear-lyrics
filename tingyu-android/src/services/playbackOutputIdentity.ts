// src/services/playbackOutputIdentity.ts
// Read-only identities of existing output leases. No player, timer or independent authority.
import {useCallback,useSyncExternalStore} from 'react';
export type OutputIdentity={sessionId:string;songKey:string;epoch:string};
const outputs=new WeakMap<HTMLMediaElement,()=>OutputIdentity>();
let compatibleLease='';let request:(()=>string)|undefined;
// Identity commits are observable without subscribing to clock/position events or allocating
// a new snapshot for the same lease. The existing immediate getter still serves command paths.
const identitySnapshots=new WeakMap<HTMLMediaElement,OutputIdentity>();
const identityListeners=new WeakMap<HTMLMediaElement,Set<()=>void>>();
export function publishOutputIdentity(element:HTMLMediaElement){
    const previous=identitySnapshots.get(element),next=outputs.get(element)?.();
    if(previous===next||previous&&next&&previous.sessionId===next.sessionId&&previous.songKey===next.songKey&&previous.epoch===next.epoch)return;
    if(next)identitySnapshots.set(element,Object.freeze({...next}));else identitySnapshots.delete(element);
    identityListeners.get(element)?.forEach(listener=>listener());
}
export const bindOutputIdentity=(element:HTMLMediaElement,read?:()=>OutputIdentity)=>{
    if(read)outputs.set(element,read);else outputs.delete(element);
    publishOutputIdentity(element);
};
export function subscribeOutputIdentity(element:HTMLMediaElement|null,listener:()=>void){
    if(!element)return()=>{};
    let listeners=identityListeners.get(element);if(!listeners){listeners=new Set();identityListeners.set(element,listeners);}
    listeners.add(listener);return()=>{listeners?.delete(listener);};
}
export const getOutputIdentitySnapshot=(element:HTMLMediaElement|null)=>element?identitySnapshots.get(element):undefined;
export function useNativeAudioIdentity(element:HTMLMediaElement|null){
    const subscribe=useCallback((listener:()=>void)=>subscribeOutputIdentity(element,listener),[element]);
    const snapshot=useCallback(()=>getOutputIdentitySnapshot(element),[element]);
    return useSyncExternalStore(subscribe,snapshot,snapshot);
}
export const nativeAudioIdentity=(element:HTMLMediaElement|null)=>element?outputs.get(element)?.():undefined;
export const compatibleOutputSession=()=>compatibleLease;
export const compatibleOutputRequest=()=>request?.()??'';
export const setCompatibleOutputSession=(lease:string,read?:()=>string)=>{compatibleLease=lease;request=read;};
