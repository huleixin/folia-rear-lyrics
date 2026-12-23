// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it} from 'vitest';
import {useLxSourceStore,DEFAULT_LX_POLICY} from '@/stores/useLxSourceStore';
import {getSongResourceCacheKey} from '@/services/onlineMusic/resourceKeys';
import type {SongResult} from '@/types';

// test/unit/services/lxSourceStore.test.ts
const previous=useLxSourceStore.getState();
const permit=async()=>{const state=useLxSourceStore.getState(),pending=state.requestImport();state.setConsentChecked(true);state.confirmConsent();return (await pending)!;};
const save=async(value:ReturnType<typeof script>)=>useLxSourceStore.getState().save(value,await permit());
const script=(id:string,code:string)=>({id,code,name:'Fixture',version:code,author:'Tests',description:'',homepage:'',capabilities:{tx:{name:'QQ',qualitys:['128k'] as const as ['128k']}}});
beforeEach(()=>{localStorage.clear();useLxSourceStore.setState({scripts:[],activeId:null,revision:0,policy:DEFAULT_LX_POLICY,extensionEnabled:true,riskAccepted:true,consent:null});});
afterEach(()=>useLxSourceStore.setState(previous));
it('rejects implicit name collisions and replaces only explicit ids with one bounded rollback snapshot',async()=>{
    const state=useLxSourceStore.getState();await save(script('original','v1'));state.activate('original');
    await expect(save(script('incoming','v2'))).rejects.toThrow('同名');
    expect(await save(script('original','v2'))).toBe('original');
    expect(useLxSourceStore.getState().scripts).toHaveLength(1);expect(useLxSourceStore.getState().activeId).toBe('original');
    await save(script('original','v3'));expect(useLxSourceStore.getState().scripts[0].previous).toMatchObject({code:'v2',previous:undefined});
    state.rollback('original');expect(useLxSourceStore.getState().scripts[0].code).toBe('v2');expect(useLxSourceStore.getState().scripts[0].previous).toBeUndefined();
});
it('invalidates audio caches when the same source is updated without affecting local file keys',async()=>{
    const state=useLxSourceStore.getState(),song={id:1,sourceRef:{kind:'online',providerId:'qq',mediaId:'1'}} as SongResult,local={id:1,sourceRef:{kind:'local',mediaId:'1'}} as SongResult;
    await save(script('a','v1'));state.activate('a');const first=getSongResourceCacheKey('audio',song),localKey=getSongResourceCacheKey('audio',local);
    await save(script('a','v2'));expect(getSongResourceCacheKey('audio',song)).not.toBe(first);expect(getSongResourceCacheKey('audio',local)).toBe(localKey);
});
it('does not mutate installed state when storage rejects an update',async()=>{
    const state=useLxSourceStore.getState();await save(script('a','v1'));const grant=await permit(),old=useLxSourceStore.getState();
    const original=Storage.prototype.setItem;Storage.prototype.setItem=()=>{throw Error('quota');};
    try{expect(()=>state.save(script('a','v2'),grant)).toThrow('quota');expect(useLxSourceStore.getState()).toBe(old);}finally{Storage.prototype.setItem=original;}
});
it('bounds retry settings, persists policy and clears the active selection on deletion',async()=>{
    const state=useLxSourceStore.getState();await save(script('a','v1'));state.activate('a');state.setPolicy({retries:100,priority:['kw','kw','bad','tx'],preferredSource:'bad'});
    expect(useLxSourceStore.getState().policy).toMatchObject({retries:1,priority:['kw','tx','wy','kg','mg'],preferredSource:null});state.remove('a');expect(useLxSourceStore.getState().activeId).toBeNull();
    expect(JSON.parse(localStorage.getItem('tingyu_lx_sources_v1')!).scripts).toEqual([]);
});
it('binds and clears a public update URL without changing the installed script',async()=>{
    const state=useLxSourceStore.getState();await save(script('a','v1'));state.setImportUrl('a','https://updates.example/source.js');
    expect(useLxSourceStore.getState().scripts[0]).toMatchObject({code:'v1',importUrl:'https://updates.example/source.js'});
    state.setImportUrl('a','');expect(useLxSourceStore.getState().scripts[0].importUrl).toBeUndefined();
    expect(()=>state.setImportUrl('a','http://127.0.0.1/source.js')).toThrow('公网');
});
it('allows sixteen independent scripts, preserves ordering and keeps disabled scripts disabled',async()=>{
    const state=useLxSourceStore.getState();
    for(let i=0;i<16;i++)await save({...script(String(i),'v1'),name:'Fixture '+i});
    await expect(save({...script('overflow','v1'),name:'Overflow'})).rejects.toThrow('16');
    state.setPolicy({scriptFallback:true,scriptOrder:['0','1','2']});
    state.moveBackup('2','0');
    state.setScriptEnabled('1',false);
    expect(useLxSourceStore.getState().policy.scriptOrder).toEqual(['2','0','1']);
    const disk=JSON.parse(localStorage.getItem('tingyu_lx_sources_v1')!);
    expect(disk.scripts).toHaveLength(16);
    expect(disk.scripts[1]).toMatchObject({id:'1',disabled:true});
});
