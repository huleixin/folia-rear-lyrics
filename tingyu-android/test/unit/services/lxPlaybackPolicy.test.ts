// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {resolveLxSource} from '@/services/lxSource/playback';
import {useLxSourceStore,DEFAULT_LX_POLICY} from '@/stores/useLxSourceStore';
import type {SongResult} from '@/types';

// test/unit/services/lxPlaybackPolicy.test.ts
const fixture=vi.hoisted(()=>({request:vi.fn(),match:vi.fn(),stop:vi.fn(),ready:vi.fn()}));
vi.mock('@/services/lxSource/client',()=>({createLxPlaybackRuntime:()=>({isClosed:false,ready:fixture.ready(),request:fixture.request,stop:fixture.stop})}));
vi.mock('@/services/lxSource/catalogMatch',()=>({matchLxCatalogSong:fixture.match}));
vi.mock('@/services/lxSource/media',()=>({prepareLxAudio:async(url:string)=>url}));
const old=useLxSourceStore.getState();
const song={id:'qq-original',name:'Fixture',artists:[{id:1,name:'Artist'}],album:{id:1,name:'Album'},durationMs:120000,sourceRef:{kind:'online',providerId:'qq',mediaId:'qq-mid'}} as SongResult;
beforeEach(()=>{vi.useFakeTimers();vi.clearAllMocks();fixture.request.mockReset();fixture.ready.mockReset().mockResolvedValue({tx:{name:'QQ',qualitys:['128k','320k','flac','flac24bit']},kw:{name:'Kuwo',qualitys:['128k']}});useLxSourceStore.setState({extensionEnabled:true,scripts:[{id:'p',name:'p',code:'',version:'1',description:'',author:'',homepage:'',capabilities:{}}],activeId:'p',revision:useLxSourceStore.getState().revision+1,policy:{...DEFAULT_LX_POLICY,autoSwitch:false}});fixture.match.mockResolvedValue(song);});
afterEach(()=>{useLxSourceStore.setState(old);vi.clearAllTimers();vi.useRealTimers();});
it('tries lower declared qualities after FLAC failures and reports negotiated quality as unverified',async()=>{
    fixture.request.mockImplementation(async data=>{if(data.info.type.startsWith('flac'))throw Error('fixture codec failure');return 'https://audio.example/fixture.mp3';});
    const result=await resolveLxSource(song,'hires');expect(fixture.request.mock.calls.map(([d])=>d.info.type)).toEqual(['flac24bit','flac','320k']);
    expect(result).toMatchObject({quality:'high',qualityVerified:false});
});
it('does not downgrade when disabled',async()=>{
    useLxSourceStore.setState({extensionEnabled:true,policy:{...DEFAULT_LX_POLICY,autoSwitch:false,autoDowngrade:false}});fixture.request.mockRejectedValue(Error('fixture flac failure'));
    await expect(resolveLxSource(song,'lossless')).rejects.toThrow('fixture flac failure');expect(fixture.request).toHaveBeenCalledTimes(1);
});
it('bounds same-source retries to the configured count',async()=>{
    useLxSourceStore.setState({extensionEnabled:true,policy:{...DEFAULT_LX_POLICY,autoSwitch:false,retries:1}});fixture.request.mockRejectedValueOnce(Error('temporary')).mockResolvedValueOnce('https://audio.example/fixture.mp3');
    await resolveLxSource(song,'standard');expect(fixture.request).toHaveBeenCalledTimes(2);
});
it('passes the chosen alternative platform to matching and uses its own ID',async()=>{
    const other={...song,sourceRef:{kind:'online',providerId:'lx-kw',mediaId:'kw-own-id'}} as SongResult;
    useLxSourceStore.setState({extensionEnabled:true,policy:{...DEFAULT_LX_POLICY,preferredSource:'kw',autoSwitch:false}});fixture.match.mockResolvedValue(other);fixture.request.mockResolvedValue('https://audio.example/fixture.mp3');
    await resolveLxSource(song,'standard');expect(fixture.request.mock.calls[0][0]).toMatchObject({source:'kw',info:{musicInfo:{songmid:'kw-own-id'}}});
    expect(fixture.match.mock.calls[0][4]).toBe('kw');expect(song.sourceRef?.mediaId).toBe('qq-mid');
});
it('never publishes a result from a replaced script',async()=>{
    fixture.request.mockImplementation(async()=>{useLxSourceStore.setState({extensionEnabled:true,revision:useLxSourceStore.getState().revision+1});return 'https://audio.example/stale.mp3';});
    await expect(resolveLxSource(song,'standard')).rejects.toMatchObject({name:'AbortError'});
});

it('only tries enabled backup scripts and records the script actually used',async()=>{
    const active=useLxSourceStore.getState().scripts[0];
    useLxSourceStore.setState({extensionEnabled:true,scripts:[active,{...active,id:'b',code:'backup'}],policy:{...DEFAULT_LX_POLICY,autoSwitch:false}});
    fixture.request.mockRejectedValue(Error('temporary'));
    await expect(resolveLxSource(song,'standard')).rejects.toThrow('temporary');expect(fixture.request).toHaveBeenCalledTimes(1);
    useLxSourceStore.getState().setPolicy({scriptFallback:true,scriptOrder:['b']});
    fixture.request.mockReset().mockResolvedValueOnce('https://audio.example/backup.mp3');
    expect(await resolveLxSource(song,'standard')).toMatchObject({provenance:{scriptId:'b'}});
    expect(fixture.request).toHaveBeenCalledTimes(1);
    expect(useLxSourceStore.getState().activeId).toBe('b');
});
it('shares the 12 request budget across qualities, retries and multiple scripts',async()=>{
    const active=useLxSourceStore.getState().scripts[0];
    useLxSourceStore.setState({extensionEnabled:true,scripts:[active,...['b','c','d'].map(id=>({...active,id,code:id}))],policy:{...DEFAULT_LX_POLICY,autoSwitch:false,retries:1,scriptFallback:true,scriptOrder:['b','c','d']}});
    fixture.request.mockRejectedValue(Error('temporary'));
    await expect(resolveLxSource(song,'hires')).rejects.toThrow('temporary');
    expect(fixture.request).toHaveBeenCalledTimes(12);
});

it('stops a hung initializer before trying the next enabled script',async()=>{
    const active=useLxSourceStore.getState().scripts[0];
    useLxSourceStore.setState({extensionEnabled:true,scripts:[active,{...active,id:'b',code:'backup'}],policy:{...DEFAULT_LX_POLICY,autoSwitch:false,scriptFallback:true,scriptOrder:['b']}});
    fixture.ready.mockImplementationOnce(()=>new Promise(()=>{}));
    fixture.request.mockResolvedValue('https://audio.example/backup.mp3');
    const pending=resolveLxSource(song,'standard');
    await vi.advanceTimersByTimeAsync(15000);
    expect(await pending).toMatchObject({provenance:{scriptId:'b'}});
    expect(fixture.stop).toHaveBeenCalledWith(expect.objectContaining({message:'音源初始化超时'}));
    expect(fixture.request).toHaveBeenCalledTimes(1);
});
it('shares the overall deadline across hung initializers',async()=>{
    const active=useLxSourceStore.getState().scripts[0],ids=['b','c','d','e','f','g','h'];
    useLxSourceStore.setState({extensionEnabled:true,scripts:[active,...ids.map(id=>({...active,id,code:id}))],policy:{...DEFAULT_LX_POLICY,autoSwitch:false,scriptFallback:true,scriptOrder:ids}});
    fixture.ready.mockImplementation(()=>new Promise(()=>{}));
    const pending=expect(resolveLxSource(song,'standard')).rejects.toThrow('音源初始化超时');
    await vi.advanceTimersByTimeAsync(65000);
    await pending;
    expect(fixture.ready).toHaveBeenCalledTimes(3);
    expect(fixture.request).not.toHaveBeenCalled();
});

it('tries the fifth eligible script after fast technical failures without changing permanent preference',async()=>{
    const active=useLxSourceStore.getState().scripts[0];
    const ids=['p','late-b','late-c','late-d','late-e'];
    useLxSourceStore.setState({scripts:ids.map(id=>({...active,id,code:id})),activeId:'p',policy:{...DEFAULT_LX_POLICY,autoSwitch:false,scriptFallback:true,scriptOrder:ids}});
    fixture.request.mockRejectedValueOnce(Error('egress blocked')).mockRejectedValueOnce(Error('DNS failure'))
        .mockRejectedValueOnce(Error('connection failed')).mockRejectedValueOnce(Error('server failed'))
        .mockResolvedValueOnce('https://audio.example/authorized-fixture.mp3');
    expect(await resolveLxSource(song,'standard')).toMatchObject({provenance:{scriptId:'late-e'}});
    expect(fixture.request).toHaveBeenCalledTimes(5);
    expect(useLxSourceStore.getState().policy.scriptOrder).toEqual(ids);
    expect(useLxSourceStore.getState().activeId).toBe('p');
});
it('requests extended LX wire parameters when declared and refuses silent downgrade on legacy scripts when autoDowngrade is off',async()=>{
    const active=useLxSourceStore.getState().scripts[0];
    useLxSourceStore.setState({
        extensionEnabled:true,
        scripts:[{...active,id:'ext-8',code:'ext-8'}],
        activeId:'ext-8',
        revision:useLxSourceStore.getState().revision+1,
        policy:{...DEFAULT_LX_POLICY,autoSwitch:false},
    });
    fixture.ready.mockResolvedValue({
        tx:{name:'QQ扩展',qualitys:['128k','320k','flac','flac24bit','hires','atmos','atmos_plus','master'],wireQualities:{hires:'hi-res',atmos_plus:'atmos_2'}},
        kw:{name:'Kuwo旧版',qualitys:['128k','320k','flac','flac24bit']},
    });
    fixture.request.mockResolvedValue('https://audio.example/master.flac');
    const masterResult=await resolveLxSource(song,'master');
    expect(fixture.request.mock.calls[0][0]).toMatchObject({source:'tx',info:{type:'master'}});
    expect(masterResult).toMatchObject({quality:'master',reportedQuality:'master',qualityVerified:false});

    fixture.request.mockReset().mockResolvedValue('https://audio.example/atmos2.m4a');
    const atmosPlusResult=await resolveLxSource(song,'atmos_plus');
    expect(fixture.request.mock.calls[0][0]).toMatchObject({source:'tx',info:{type:'atmos_2'}});
    expect(atmosPlusResult).toMatchObject({quality:'atmos_plus',reportedQuality:'atmos_plus',qualityVerified:false});

    fixture.request.mockReset().mockResolvedValue('https://audio.example/hires.flac');
    const hiresResult=await resolveLxSource(song,'hires');
    expect(fixture.request.mock.calls[0][0]).toMatchObject({source:'tx',info:{type:'hi-res'}});
    expect(hiresResult).toMatchObject({quality:'hires',reportedQuality:'hires',qualityVerified:false});

    const kwSong={...song,sourceRef:{kind:'online',providerId:'lx-kw',mediaId:'kw-1'}} as SongResult;
    useLxSourceStore.setState({extensionEnabled:true,policy:{...DEFAULT_LX_POLICY,autoSwitch:false,autoDowngrade:false}});
    fixture.match.mockResolvedValueOnce(kwSong);
    fixture.request.mockReset();
    await expect(resolveLxSource(kwSong,'master')).rejects.toThrow('自动降级');
    expect(fixture.request).not.toHaveBeenCalled();
});
