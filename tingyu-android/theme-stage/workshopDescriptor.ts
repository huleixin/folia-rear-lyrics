import {isSceneShiftDescriptor,isPixelDescriptor,isMoonfallDescriptor,isSweetDescriptor,isSecondBatchDescriptor,projectWorkshopPreview,projectSongIdentity,sameSongIdentity,type RuntimeDescriptor,type SweetRuntimeDescriptor} from '@tingyu/components/visualizer/workshop/stageContext';
import {isThirdBatchDescriptor} from '@tingyu/components/visualizer/workshop/stageContext';
import {THIRD_BATCH_SCHEMAS} from '../shared/workshopThirdBatch.mjs';

export const WORKSHOP_THEME_ABI=1;
export const THEME_WORKSHOP_IDS=[...Object.keys(THIRD_BATCH_SCHEMAS),'ext:cloudy.huanjing','ext:zilux.pixel-journey','ext:folium.moonfall','ext:wjk.sweet-lyrics','ext:tingyu.hz52','ext:tingyu.iron-time','ext:tingyu.word-tide','ext:tingyu.vinyl'] as const;
export interface ThemeWorkshopSelection {descriptor:RuntimeDescriptor; binding:Readonly<{session:string;generation:number;transactionId:string;songId:string;leaseMs:30000}>; key:string;expiresAt:number;}
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const text=(v:unknown,max:number):v is string=>typeof v==='string'&&v.length>0&&v.length<=max;
// Canonical structural equality is used only after the shared strict scene validator.
// It rejects extra/missing/nonnumeric/incorrectly nested fields instead of projecting them away.
const exactTree=(a:unknown,b:unknown):boolean=>{
    if(Array.isArray(a)||Array.isArray(b))return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>exactTree(x,b[i]));
    if(obj(a)||obj(b))return obj(a)&&obj(b)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(b).every(k=>Object.prototype.hasOwnProperty.call(a,k)&&exactTree(a[k],b[k]));
    return a===b;
};
const exactScalars=(a:unknown,b:unknown)=>obj(a)&&obj(b)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(b).every(k=>a[k]===b[k]);
/** Native supplied verified descriptor only; no mode inference, URLs, renderer names from remote imports or font paths. */
export function projectThemeWorkshop(s:unknown,now=performance.now()):ThemeWorkshopSelection|null {
    if(!obj(s)||s.workshopThemeAbi!==WORKSHOP_THEME_ABI||s.idle===true||s.enabled===false||s.pending===true||!obj(s.workshopRearStage)||!obj(s.themeBinding))return null;
    const raw=s.workshopRearStage,b=s.themeBinding;
    if(!text(s.session,256)||!text(s.songId,512)||!text(s.transactionId,256)||!Number.isSafeInteger(s.generation)||Number(s.generation)<0||
        b.session!==s.session||b.generation!==s.generation||b.transactionId!==s.transactionId||b.songId!==s.songId||b.leaseMs!==30000)return null;
    const common=new Set(['id','versionCode','generation','target','scope','songIdentity','stage','settings','fontAsset']);
    if(Object.keys(raw).some(k=>!common.has(k))||raw.target!=='rear'||(raw.scope!=='song'&&raw.scope!=='manual'))return null;
    const projected=projectWorkshopPreview(raw,'rear');if(!projected)return null;
    const generic=projected.stage.renderer==='lyrics-scene-v1';
    if(!generic&&!isThirdBatchDescriptor(projected)&&!isSceneShiftDescriptor(projected)&&!isPixelDescriptor(projected)&&!isMoonfallDescriptor(projected)&&!isSweetDescriptor(projected)&&!isSecondBatchDescriptor(projected))return null;
    // Generic stage is accepted only after the shared projectWorkshopPreview validator;
    // ordinary legacy geometry is not a theme renderer, and metadata cannot widen it.
    if(!(generic?exactTree(raw.stage,projected.stage):exactScalars(raw.stage,projected.stage))||!exactScalars(raw.settings,projected.settings))return null;
    if(isSweetDescriptor(projected)){if(!exactScalars(raw.fontAsset,projected.fontAsset))return null;}
    else if(Object.prototype.hasOwnProperty.call(raw,'fontAsset'))return null;
    const songIdentity=raw.scope==='song'?projectSongIdentity(raw.songIdentity):null;
    if(raw.scope==='song'&&(!songIdentity||songIdentity.songKey!==s.songId||(b.songIdentity!==undefined&&!sameSongIdentity(songIdentity,projectSongIdentity(b.songIdentity)))))return null;
    if(raw.scope==='manual'&&raw.songIdentity!==null)return null;
    const descriptor=Object.freeze({...projected,scope:raw.scope,songIdentity}) as RuntimeDescriptor;
    const binding=Object.freeze({session:s.session,generation:Number(s.generation),transactionId:s.transactionId,songId:s.songId,leaseMs:30000 as const});
    const key=JSON.stringify([binding.session,binding.generation,binding.transactionId,binding.songId,descriptor.id,descriptor.versionCode,descriptor.generation,descriptor.scope,descriptor.songIdentity]);
    return Object.freeze({descriptor,binding,key,expiresAt:now+binding.leaseMs});
}

/** Used only after the strict native chunk transport. Native and theme each check the exact bytes. */
export async function verifyThemeWorkshopFont(buffer:ArrayBuffer,d:SweetRuntimeDescriptor):Promise<boolean> {
    if(d.target!=='rear'||d.id!=='ext:wjk.sweet-lyrics'||d.stage.renderer!=='sweet-lyrics-v1'||buffer.byteLength!==1119336||d.fontAsset.size!==1119336||d.fontAsset.sha256!=='325bce3f530ffcccdfe672b5a9aede2cd9554b67a0867b93d5bf99278f96f3b4')return false;
    const bytes=new Uint8Array(buffer);if(bytes[0]!==0x77||bytes[1]!==0x4f||bytes[2]!==0x46||bytes[3]!==0x32)return false;
    try{
        if(globalThis.crypto?.subtle){const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',buffer));return [...digest].map(x=>x.toString(16).padStart(2,'0')).join('')===d.fontAsset.sha256;}
        // Legitimate file-backed MAML WebViews may lack SubtleCrypto. Existing audited application
        // SHA-256 dependency verifies bytes locally; no network or executable downloaded.
        const [{default:SHA256},{default:CryptoJS}]=await Promise.all([import('crypto-js/sha256'),import('crypto-js/core')]);
        const words:number[]=[];for(let i=0;i<bytes.length;i++)words[i>>>2]=(words[i>>>2]||0)|(bytes[i]<<(24-(i%4)*8));
        return SHA256(CryptoJS.lib.WordArray.create(words,bytes.length)).toString()===d.fontAsset.sha256;
    }catch{return false;}
}
