import { afterEach, describe, expect, it, vi } from 'vitest';
import { SECOND_BATCH_SCHEMAS, SECOND_BATCH_FIDELITY_SCHEMAS } from '../../../shared/workshopSecondBatch.mjs';
import { isSecondBatchDescriptor, projectWorkshopActive, projectWorkshopPreview } from '@/components/visualizer/workshop/stageContext';
import {
    FIXED_REAR_MODES, bindFixedRearReceipt, fixedRearReceipt, isFixedRearMode, isFixedRearReceipt,
    projectFixedRearReceipt, revokeFixedRearReceipt, safeBuiltinMode,
} from '@/services/rearFixedStageProjection';
import { projectRearWorkshopDescriptor } from '@/services/rearWorkshopProjection';
import { canUseWorkshopTarget, eligibleFrontWorkshopIds, readFrontWorkshopPool, writeFrontWorkshopPool } from '@/utils/workshopRandomPool';
import type { ObsBrowserSourceConfig } from '@/types/obsBrowserSource';

// Theme build aliases @tingyu to the same application source. Vitest's main
// config exposes @ instead; redirect the module without replacing its behavior.
vi.mock('@tingyu/components/visualizer/workshop/stageContext',()=>import('@/components/visualizer/workshop/stageContext'));
import { projectThemeWorkshop, THEME_WORKSHOP_IDS } from '../../../theme-stage/workshopDescriptor';

const ids = ['ext:tingyu.hz52','ext:tingyu.iron-time','ext:tingyu.word-tide','ext:tingyu.vinyl'] as const;
const fixedModes = ['workshop-hz52-fixed','workshop-iron-time-fixed','workshop-word-tide-fixed','workshop-vinyl-fixed'] as const;
const identity={songKey:'synthetic-test',sessionId:'test-session',epoch:'test-epoch'};
const owner={engine:'media3',songKey:identity.songKey,epoch:identity.epoch,outputSessionId:identity.sessionId, sessionId:'card-session'};

function active(id:typeof ids[number],target:'front'|'rear'='front'){
    const schema=SECOND_BATCH_SCHEMAS[id];
    return {
        manifest:{id,schemaVersion:2,hostApi:2,entryType:'declarative-v2',entryPath:'stage.json',versionCode:1,targets:[target],backends:['web'],license:schema.license},
        stage:{renderer:schema.renderer},
        parameters:Object.fromEntries(schema.settings.map(s=>[s.id,s.default])),
        generation:12,scope:'manual',songIdentity:null,
    };
}
function preview(id:typeof ids[number],target:'front'|'rear'='front'){
    const a=active(id,target);
    return {id,versionCode:1,generation:12,target,scope:'manual',songIdentity:null,stage:a.stage,settings:a.parameters};
}
const scene={
    id:'ext:cloudy.huanjing', versionCode:3, generation:9,target:'front',
    stage:{renderer:'scene-shift-v1'},settings:{
        transparentBackground:false,sceneSet:'auto',transitions:'auto',intensity:'normal',scrollSpeed:100,
        countdown:true,lyricScale:100,showImpression:true,showMarks:true,showFolio:true,showDecor:true,showGrain:true,showLight:true,accentColor:'#c7362f',
    },
};
const sweet={
    id:'ext:wjk.sweet-lyrics',versionCode:2,generation:9,target:'rear',stage:{renderer:'sweet-lyrics-v1',font:'font.woff2'},
    settings:{heartCount:8,density:1.2,stageLight:'on',textScale:1,bounce:.75,decor:'on',nextLine:'on'},
    fontAsset:{sha256:'325bce3f530ffcccdfe672b5a9aede2cd9554b67a0867b93d5bf99278f96f3b4',size:1119336},
};
function themeSnapshot(workshopRearStage:object){
    const binding={session:'theme-lease',generation:22,transactionId:'theme-tx',songId:identity.songKey,leaseMs:30000};
    return {workshopThemeAbi:1,enabled:true,...binding,themeBinding:binding,workshopRearStage};
}
afterEach(()=>vi.unstubAllGlobals());

describe('second batch finite descriptor contracts',()=>{
    it.each(ids)('%s accepts only its compiled active and preview shape on authorized target',id=>{
        const a=active(id);
        const projected=projectWorkshopActive(a,'front');
        expect(projected).not.toBeNull();
        expect(isSecondBatchDescriptor(projected!)).toBe(true);
        expect(projected?.settings).toEqual(a.parameters);
        expect(Object.isFrozen(projected?.settings)).toBe(true);
        expect(Object.isFrozen(projected?.stage)).toBe(true);
        expect(projectWorkshopActive(a,'rear')).toBeNull();
        expect(projectWorkshopPreview(preview(id),'front')).toEqual(projected);
        expect(projectWorkshopPreview(preview(id),'rear')).toBeNull();
        const rear=active(id,'rear');
        expect(projectRearWorkshopDescriptor(rear,owner,true)?.target).toBe('rear');
        expect(projectRearWorkshopDescriptor(rear,owner,false)).toBeNull();
    });
    it.each(ids)('%s fails closed for wrong renderer, setting shape or ABI/license',id=>{
        const a=active(id),p=preview(id);
        for(const invalid of [
            {...a,stage:{renderer:'downloaded-js'}},
            {...a,stage:{...a.stage,script:'ignored but forbidden'}},
            {...a,parameters:{...a.parameters,extra:1}},
            {...a,parameters:{...a.parameters,lyricScale:73}},
            {...a,parameters:{...a.parameters,accentColor:'url(https://secret.invalid)'}},
            {...a,manifest:{...a.manifest,license:'MIT'}},
            {...a,manifest:{...a.manifest,backends:['rust']}},
            {...a,manifest:{...a.manifest,entryPath:'runtime.js'}},
            {...a,manifest:{...a.manifest,id:'ext:tingyu.unknown'}},
            {...a,manifest:{...a.manifest,hostApi:3}},
        ])expect(projectWorkshopActive(invalid,'front')).toBeNull();
        const geom={renderer:'lyrics-geometry-v1',color:'#ffffff',accentColor:'#dddddd',backgroundColor:'#222222',shape:'circle'};
        expect(projectWorkshopActive({...a,stage:geom,manifest:{...a.manifest,schemaVersion:1,hostApi:1,entryType:'declarative-v1'}},'front')).toBeNull();
        expect(projectWorkshopPreview({...p,stage:geom},'front')).toBeNull();
        expect(projectWorkshopPreview({...p,settings:{...p.settings,lyricScale:999}},'front')).toBeNull();
    });
    it.each(ids)('%s binds song identity and refuses stale app-owned rear snapshots',id=>{
        const rear={...active(id,'rear'),scope:'song',songIdentity:identity};
        expect(projectRearWorkshopDescriptor(rear,owner,true)?.songIdentity).toEqual(identity);
        expect(projectRearWorkshopDescriptor({...rear,songIdentity:null},owner,true)).toBeNull();
        expect(projectRearWorkshopDescriptor(rear,{...owner,epoch:'changed'},true)).toBeNull();
        expect(projectRearWorkshopDescriptor(rear,{...owner,outputSessionId:'new'},true)).toBeNull();
        expect(projectRearWorkshopDescriptor(rear,{...owner,engine:'other'},true)).toBeNull();
    });
    it('old Scene Shift and Sweet definitions retain existing exact runtime settings',()=>{
        expect(projectWorkshopPreview(scene,'front')?.settings).toEqual(scene.settings);
        expect(projectWorkshopPreview(sweet,'rear')?.settings).toEqual(sweet.settings);
        expect(projectWorkshopPreview({...scene,settings:{...scene.settings,lyricScale:72}},'front')).toBeNull();
        expect(projectWorkshopPreview({...sweet,fontAsset:{...sweet.fontAsset,sha256:'0'.repeat(64)}},'rear')).toBeNull();
    });
});

describe('theme native descriptor compatibility',()=>{
    it.each(ids)('%s requires same generation/session/song lease, finite schema and no arbitrary assets',id=>{
        const raw=preview(id,'rear');
        const snapshot=themeSnapshot(raw);
        const d=projectThemeWorkshop(snapshot,300);
        expect(d?.descriptor).toEqual(projectWorkshopPreview(raw,'rear'));
        expect(d?.expiresAt).toBe(30300);
        expect(d?.binding.session).toBe('theme-lease');
        expect(projectThemeWorkshop({...snapshot,enabled:false},300)).toBeNull();
        expect(projectThemeWorkshop({...snapshot,pending:true},300)).toBeNull();
        expect(projectThemeWorkshop({...snapshot,themeBinding:{...snapshot.themeBinding,leaseMs:90000}},300)).toBeNull();
        expect(projectThemeWorkshop({...snapshot,themeBinding:{...snapshot.themeBinding,generation:21}},300)).toBeNull();
        expect(projectThemeWorkshop({...snapshot,workshopRearStage:{...raw,unknown:true}},300)).toBeNull();
        expect(projectThemeWorkshop({...snapshot,workshopRearStage:{...raw,fontAsset:sweet.fontAsset}},300)).toBeNull();
        expect(projectThemeWorkshop({...snapshot,workshopRearStage:{...raw,settings:{...raw.settings,lyricScale:91}}},300)).toBeNull();
        const song={...raw,scope:'song',songIdentity:identity};
        expect(projectThemeWorkshop({...snapshot,workshopRearStage:song},300)?.descriptor.songIdentity).toEqual(identity);
        expect(projectThemeWorkshop({...snapshot,workshopRearStage:{...song,songIdentity:{...identity,songKey:'other'}}},300)).toBeNull();
    });
    it('retains four old theme IDs and old Scene Shift/Sweet behavior',()=>{
        expect(THEME_WORKSHOP_IDS.filter(id=>!['ext:tingyu.cinerama','ext:tingyu.huayu','ext:tingyu.wave-light','ext:tingyu.visualizer-jump','ext:tingyu.zhaixing','ext:tingyu.cocteau-dreams'].includes(id))).toEqual(['ext:cloudy.huanjing','ext:zilux.pixel-journey','ext:folium.moonfall','ext:wjk.sweet-lyrics',...ids]);
        expect(projectThemeWorkshop(themeSnapshot({...scene,target:'rear',scope:'manual',songIdentity:null}),0)?.descriptor.id).toBe(scene.id);
        expect(projectThemeWorkshop(themeSnapshot({...sweet,scope:'manual',songIdentity:null}),0)?.descriptor.id).toBe(sweet.id);
    });
});

describe('native-card-only fixed rear receipt',()=>{
    it.each(fixedModes)('%s is accepted only in authenticated native card matching current music',mode=>{
        vi.stubGlobal('window',{location:{origin:'https://rear.folia.local',search:'?nativeCard=1'}});
        // Local fixture simulates an already accepted native transport packet,
        // not entitlement verification (which remains native-owned).
        const config={visualizerMode:mode,hasTrack:true,activePlaybackContext:'main',playbackSongKey:identity.songKey,
            playbackEpoch:identity.epoch,playbackSessionId:identity.sessionId} as unknown as ObsBrowserSourceConfig;
        const snap={revision:3,owner,config};
        expect(isFixedRearMode(mode)).toBe(true);
        expect(safeBuiltinMode(mode)).toBe('classic');
        expect(projectFixedRearReceipt(snap,owner,true,null)).toBeNull();
        expect(projectFixedRearReceipt({...snap,owner:{...owner,outputSessionId:'other'}},owner,false,null)).toBeNull();
        const receipt=projectFixedRearReceipt(snap,owner,false,null);
        expect(receipt?.mode).toBe(mode);
        expect(isFixedRearReceipt(receipt)).toBe(true);
        expect(isFixedRearReceipt({...receipt!})).toBe(false);
        expect(projectFixedRearReceipt(snap,owner,false,receipt)).toBe(receipt);
        expect(fixedRearReceipt(bindFixedRearReceipt(config,receipt))).toBe(receipt);
        expect(fixedRearReceipt({...config})).toBeNull();
        expect(projectFixedRearReceipt({revision:4,owner},owner,false,receipt)).toBeNull();
        vi.stubGlobal('window',{location:{origin:'https://example.invalid',search:'?nativeCard=1'}});
        expect(projectFixedRearReceipt(snap,owner,false,receipt)).toBeNull();
        expect(fixedRearReceipt(config)).toBeNull();
        vi.stubGlobal('window',{location:{origin:'https://rear.folia.local',search:'?nativeCard=1'}});
        revokeFixedRearReceipt(receipt);
        expect(fixedRearReceipt(config)).toBeNull();
    });
    it('retains the four original fixed native-card modes and rejects unknown ones',()=>{
        expect(FIXED_REAR_MODES.slice(0,12)).toEqual(['workshop-scene-shift-fixed','workshop-pixel-journey-fixed','workshop-moonfall-fixed','workshop-sweet-lyrics-fixed',...fixedModes,...fixedModes.map(mode=>mode.replace('-fixed','-v2-fixed'))]);
        expect(isFixedRearMode('workshop-unknown-fixed')).toBe(false);
    });
});

describe('random-pool front and rear availability boundary',()=>{
    it('includes new authorized style IDs only, preserves explicit saved preferences, never inherits rear-only rights',()=>{
        const entries=ids.map((id,i)=>({available:true,manifest:{id,targets:['front','rear']},
            availability:{front:{canUse:i!==1},rear:{canUse:i!==3}}}));
        expect(eligibleFrontWorkshopIds(entries)).toEqual(ids.filter((_,i)=>i!==1));
        expect(entries.filter(e=>canUseWorkshopTarget(e,'rear')).map(e=>e.manifest.id)).toEqual(ids.filter((_,i)=>i!==3));
        const data=new Map<string,string>();
        const storage={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v)}};
        const eligible=eligibleFrontWorkshopIds(entries);
        expect(readFrontWorkshopPool(storage,'builtin',['classic'],eligible)).toEqual(eligible);
        data.set('builtin','configured');
        writeFrontWorkshopPool(storage,['classic'],[ids[1],ids[2]]);
        expect(readFrontWorkshopPool(storage,'builtin',['classic'],eligible)).toEqual([ids[2]]);
    });
});

describe('versioned fidelity descriptor',()=>{
    it.each(ids)('%s uses only exact v2 settings while preserving v1',id=>{
        const schema=SECOND_BATCH_FIDELITY_SCHEMAS[id];
        const a=active(id);
        const v2={...a,manifest:{...a.manifest,versionCode:2},parameters:Object.fromEntries(schema.settings.map(s=>[s.id,s.default]))};
        expect(projectWorkshopActive(a,'front')).not.toBeNull();
        const result=projectWorkshopActive(v2,'front');
        expect(result?.versionCode).toBe(2);
        expect(projectWorkshopActive({...v2,parameters:a.parameters},'front')).toBeNull();
        expect(projectWorkshopActive({...v2,manifest:{...v2.manifest,versionCode:3}},'front')).toBeNull();
    });
});