import {projectWorkshopActive,sameSongIdentity,type RuntimeDescriptor} from '../components/visualizer/workshop/stageContext';
/** Only the already authenticated app-owned transport packet may enter this projection.
 * This is a defense-in-depth check; the native store owns signature, entitlement and revocation. */
export function projectRearWorkshopDescriptor(raw:unknown,owner:{songKey?:string;epoch?:string;outputSessionId?:string;engine?:string}|null,appOwnedOrigin:boolean):RuntimeDescriptor|null{
    if(!appOwnedOrigin)return null;
    const projected=projectWorkshopActive(raw,'rear');
    if(!projected)return null;
    if(projected.scope==='song'){
        if(owner?.engine!=='media3'||!sameSongIdentity(projected.songIdentity,{songKey:owner.songKey??'',epoch:owner.epoch??'',sessionId:owner.outputSessionId??''}))return null;
    }
    return projected;
}
