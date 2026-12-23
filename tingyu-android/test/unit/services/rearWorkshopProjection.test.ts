import {describe,expect,it} from 'vitest';
import {projectRearWorkshopDescriptor} from '../../../src/services/rearWorkshopProjection';
import {isGeometryDescriptor} from '../../../src/components/visualizer/workshop/stageContext';
const stage={renderer:'lyrics-geometry-v1',color:'#EEF2FF',accentColor:'#6E74C9',backgroundColor:'#101631',shape:'circle'};
const manifest={schemaVersion:1,id:'ext:qa.geometry',versionCode:1,hostApi:1,entryType:'declarative-v1',entryPath:'stage.json',targets:['front','rear'],backends:['web'],visual:{audioReactive:true}};
const owner={engine:'media3',songKey:'song-a',epoch:'epoch-a',outputSessionId:'output-a'};
const raw={manifest,stage,parameters:{scale:1.5,audioReactive:true},generation:7,scope:'manual'};
describe('app-owned rear Workshop projection',()=>{
 it('projects only the verified native field in app-owned origin, no unsupported backends',()=>{
    expect(projectRearWorkshopDescriptor(raw,owner,true)?.target).toBe('rear');
    const projected=projectRearWorkshopDescriptor(raw,owner,true);
    expect(projected&&isGeometryDescriptor(projected)?projected.settings.scale:null).toBe(1.5);
    expect(projectRearWorkshopDescriptor(raw,owner,false)).toBeNull();
    expect(projectRearWorkshopDescriptor({...raw,manifest:{...manifest,targets:['front']}},owner,true)).toBeNull();
    expect(projectRearWorkshopDescriptor({...raw,manifest:{...manifest,backends:['rust']}},owner,true)).toBeNull();
    expect(projectRearWorkshopDescriptor({...raw,stage:{...stage,renderer:'external-js'}},owner,true)).toBeNull();
 });
 it('fails closed on revoke or a mismatched song/output identity',()=>{
    expect(projectRearWorkshopDescriptor(undefined,owner,true)).toBeNull();
    expect(projectRearWorkshopDescriptor(null,owner,true)).toBeNull();
    const song={...raw,scope:'song',songIdentity:{songKey:owner.songKey,epoch:owner.epoch,sessionId:owner.outputSessionId}};
    expect(projectRearWorkshopDescriptor(song,owner,true)?.scope).toBe('song');
    expect(projectRearWorkshopDescriptor(song,{...owner,epoch:'other'},true)).toBeNull();
    expect(projectRearWorkshopDescriptor(song,{...owner,outputSessionId:'new-output'},true)).toBeNull();
    expect(projectRearWorkshopDescriptor(song,{...owner,engine:'compatible'},true)).toBeNull();
 });
});
