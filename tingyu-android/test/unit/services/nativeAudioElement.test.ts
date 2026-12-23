// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { attachNativeAudioElement, isNativeAudioElement, nativeAudioSpectrum, setNativeAudioQueue, markNativeQueueAdoption } from '@/services/nativeAudioElement';
import {subscribeOutputIdentity,getOutputIdentitySnapshot} from '@/services/playbackOutputIdentity';
import type { NativeAudioState } from '@/types/nativeAudio';
import * as cacheSource from '@/services/nativeAudioCache';
import {setNativeAudioCommandsBlocked} from '@/services/nativeAudioElement';
import { usePlayingAudioFormat } from '@/services/playingAudioFormat';
import { usePlaybackStore } from '@/stores/usePlaybackStore';
import type { SongResult } from '@/types';

// test/unit/services/nativeAudioElement.test.ts
afterEach(()=>vi.useRealTimers());
it('does not retain a playback intent when Play has no source',async()=>{
    const f=await fixture();f.adapter.setSource('','');await f.flush();
    await expect(f.element.play()).rejects.toMatchObject({name:'NotSupportedError'});
    expect(f.adapter.snapshot().requestedPlaying).toBe(false);
    await f.adapter.dispose();
});
it('a failed cache prepare retires the last acknowledged native lease rather than an unaccepted new id',async()=>{
    const f=await fixture(),accepted=f.commands.find(c=>c.action==='prepare')!.id;
    const spy=vi.spyOn(cacheSource,'prepareNativeAudioSource').mockRejectedValueOnce(Error('cache unavailable'));
    try{f.adapter.setSource('blob:missing','qq:B',{playbackAttempt:2});await f.flush();await f.adapter.dispose();expect(f.commands.at(-1)).toMatchObject({action:'detach',id:accepted});}finally{spy.mockRestore();}
});
it('a cache source never accepted by native does not invent a failing detach lease',async()=>{
    const f=await fixture();f.adapter.setSource('','');await f.flush();const count=f.commands.length;
    const spy=vi.spyOn(cacheSource,'prepareNativeAudioSource').mockRejectedValueOnce(Error('cache unavailable'));
    try{f.adapter.setSource('blob:missing','qq:B',{playbackAttempt:2});await f.flush();await f.adapter.dispose();expect(f.commands).toHaveLength(count);}finally{spy.mockRestore();}
});
it('blocking new commands never blocks acknowledged retirement of the old output',async()=>{
    const f=await fixture();setNativeAudioCommandsBlocked(true);try{await f.adapter.dispose();expect(f.commands.at(-1)?.action).toBe('detach');}finally{setNativeAudioCommandsBlocked(false);}
});
it('restores selected formats from native snapshots and discards the previous source of the same song', async () => {
    const f = await fixture();
    const songKey = 'original-platform:song-1';
    const first = f.commands.at(-1)!;
    const spec = { sourceId: first.id, songKey, confirmed: true, mime: 'audio/mpeg', bitrate: 320000 };
    const selected = () => usePlayingAudioFormat.getState().native?.source?.format;
    try {
        f.state({ type: 'snapshot', songKey, audioSpec: spec });
        expect(selected()).toMatchObject({ mime: 'audio/mpeg', bitrate: 320000 });
        f.adapter.setSource('https://music.example/fallback', songKey, { playbackAttempt: 2 });
        await f.flush();
        f.state({ type: 'audio-spec', id: first.id, songKey, audioSpec: spec });
        expect(selected()).toBeUndefined();
        const second = f.commands.at(-1)!;
        f.state({ type: 'audio-spec', songKey, audioSpec: { ...spec, sourceId: second.id, mime: 'audio/flac', bitrate: 900000 } });
        expect(selected()).toMatchObject({ mime: 'audio/flac' });
        f.state({ type: 'snapshot', songKey, audioSpec: null });
        expect(selected()).toBeUndefined();
    } finally {
        await f.adapter.dispose();
    }
});
it('lets the native queue finish a drained handoff without starting browser autoplay', async () => {
    const f = await fixture(), ended = vi.fn(), waiting = vi.fn(), pause = vi.fn();
    f.element.addEventListener('ended', ended);
    f.element.addEventListener('waiting', waiting);
    f.element.addEventListener('pause', pause);
    try {
        f.state({ playing: true, paused: false });
        f.state({ status: 4, paused: false, awaitingNext: true });
        expect(waiting).toHaveBeenCalledOnce();
        expect(f.element.ended).toBe(false);
        f.state({ status: 4, paused: false, continuationUnavailable: true });
        expect(ended).not.toHaveBeenCalled();
        expect(pause).toHaveBeenCalledOnce();
        f.state({ status: 4 });
        expect(ended).toHaveBeenCalledOnce();
    } finally { await f.adapter.dispose(); }
});
it('reconciles a native auto-transition once without ending, seeking or restarting the old track',async()=>{
    const f=await fixture(),transition=vi.fn(),ended=vi.fn();
    window.addEventListener('tingyu-native-queue-track',transition);f.element.addEventListener('ended',ended);
    try{
        await setNativeAudioQueue(f.element,[{songKey:'qq:2',uri:'https://music.example/2.mp3',title:'Next',artist:'A',album:'B',coverUrl:'',duration:200000}]);
        const before=f.commands.length;
        f.state({songKey:'qq:2',uri:'https://music.example/2.mp3',type:'queue-transition',position:0,playing:true,paused:false});
        f.state({songKey:'qq:2',uri:'https://music.example/2.mp3',type:'clock',position:1,playing:true,paused:false});
        expect(transition).toHaveBeenCalledOnce();expect(ended).not.toHaveBeenCalled();expect(f.commands).toHaveLength(before);
        markNativeQueueAdoption('qq:2');f.adapter.setSource('https://music.example/2.mp3','qq:2');await f.flush();
        expect(f.commands.at(-1)).toMatchObject({action:'prepare',adopt:true,songKey:'qq:2'});
        expect(f.commands.slice(before).some(c=>['seek','pause','detach'].includes(c.action))).toBe(false);
    }finally{window.removeEventListener('tingyu-native-queue-track',transition);await f.adapter.dispose()}
});
it('delivers every native skip including a quick return to the still-bound element, never a stale packet',async()=>{
    const f=await fixture(),seen:Array<[string,number]>=[];
    const hear=(event:Event)=>{const state=(event as CustomEvent<NativeAudioState>).detail;seen.push([state.songKey!,state.position]);};
    window.addEventListener('tingyu-native-queue-track',hear);
    try{
        const a='original-platform:song-1',b='qq:2',c='qq:3';
        const pulse=(songKey:string,rev:number,position:number)=>f.state({type:'snapshot',songKey,uri:'https://music.example/'+songKey,eventRevision:rev,position,playing:true,paused:false});
        pulse(b,1,0);pulse(a,2,4);pulse(a,3,5);pulse(b,1,1);pulse(c,4,2);pulse(a,5,9);
        expect(seen).toEqual([[b,0],[a,4],[c,2],[a,9]]);
    }finally{window.removeEventListener('tingyu-native-queue-track',hear);await f.adapter.dispose();}
});
async function fixture(rejectDetach=false){
    const element=document.createElement('audio'),remove=vi.fn(async()=>{}),commands:Record<string,any>[]=[];
    let callback!:(state:NativeAudioState)=>void;
    const adapter=attachNativeAudioElement(element,{probe:async()=>({supported:true,engine:'test'}),command:async value=>{commands.push(value);if(rejectDetach&&value.action==='detach')throw Error('detach failed');return{accepted:true}},
        addListener:async(_name,listener)=>{callback=listener;return{remove}}});
    const flush=async()=>{for(let i=0;i<15;i++)await Promise.resolve()};
    const state=(patch:Partial<NativeAudioState>={})=>callback({id:commands.at(-1)!.id,sequence:commands.at(-1)!.sequence,type:'state',
        position:0,duration:200,buffered:20,playing:false,paused:true,status:3,...patch});
    adapter.setSource('https://music.example/a.mp3','original-platform:song-1');await flush();
    return{element,adapter,commands,remove,flush,state};
}
it('restarts a completed source before Play and waits for actual output', async () => {
    const f = await fixture();
    try {
        f.state({status:4,position:200});
        expect(f.element.ended).toBe(true);
        const play = f.element.play();
        await f.flush();
        expect(f.commands.slice(-2)).toMatchObject([{action:'seek',position:0},{action:'play'}]);
        expect(f.element.ended).toBe(false);
        f.state({playing:true,paused:false,position:0.1});
        await play;
        expect(f.element.paused).toBe(false);
    } finally { await f.adapter.dispose(); }
});
it('never rewinds a pending native continuation, explicit seek or ordinary pause', async () => {
    const f = await fixture();
    try {
        for (const event of [{status:4,awaitingNext:true},{status:3,position:20},{status:4,continuationUnavailable:true}]) {
            f.state(event);
            const before = f.commands.length;
            const play = f.element.play();
            await f.flush();
            expect(f.commands.slice(before).map(c => c.action)).toEqual(['play']);
            f.state({playing:true,paused:false,position:20});
            await play;
            f.element.pause();
            await f.flush();
        }
        f.state({status:4,position:200});
        f.element.currentTime = 34;
        const play = f.element.play();
        await f.flush();
        expect(f.commands.slice(-2)).toMatchObject([{action:'seek',position:34000},{action:'play'}]);
        f.state({playing:true,paused:false,position:34});
        await play;
    } finally { await f.adapter.dispose(); }
});
it('keeps browser network/decoder idle while exposing metadata through the existing media contract',async()=>{
    const f=await fixture(),metadata=vi.fn();f.element.addEventListener('loadedmetadata',metadata);
    expect(isNativeAudioElement(f.element)).toBe(true);
    expect(Element.prototype.getAttribute.call(f.element,'src')).toBe(null);
    expect(f.element.getAttribute('src')).toBe('https://music.example/a.mp3');
    f.state();expect(f.element.duration).toBe(200);expect(f.element.readyState).toBe(4);expect(metadata).toHaveBeenCalledOnce();
    await f.adapter.dispose();expect(isNativeAudioElement(f.element)).toBe(false);expect(f.remove).toHaveBeenCalledOnce();
});
it('resolves Play on native output, anchors the clock, and does not replay playing events on heartbeats',async()=>{
    vi.useFakeTimers();const f=await fixture(),started=vi.fn();f.element.addEventListener('playing',started);
    const play=f.element.play();await f.flush();f.state({paused:false,playing:true,position:12});await play;
    expect(f.element.paused).toBe(false);vi.advanceTimersByTime(250);expect(f.element.currentTime).toBeCloseTo(12.25);
    f.state({type:'clock',paused:false,playing:true,position:13});expect(started).toHaveBeenCalledOnce();
    const values=new Array(1024).fill(21);f.state({type:'spectrum',spectrum:values});expect(nativeAudioSpectrum(f.element)![10]).toBe(21);
    await f.adapter.dispose();
});
it('does not replay a lyric boundary when a native clock packet arrives late',async()=>{
    vi.useFakeTimers({now:100000,toFake:['Date','performance','setTimeout','clearTimeout']});
    const f=await fixture(),play=f.element.play();await f.flush();
    f.state({paused:false,playing:true,position:12.9,capturedAtMs:Date.now()});await play;
    vi.advanceTimersByTime(220);const before=f.element.currentTime;
    // Native sampled 70ms before JS could process the packet; that delay is not a seek.
    f.state({type:'clock',paused:false,playing:true,position:13.05,capturedAtMs:Date.now()-70});
    expect(f.element.currentTime).toBeCloseTo(before,5);
    expect(f.element.currentTime).toBeGreaterThan(13.1);
    // Real backward seeks (including short ones) must remain immediate.
    f.element.currentTime=12.98;await f.flush();
    f.state({type:'seeked',paused:false,playing:true,position:12.98,capturedAtMs:Date.now()});
    expect(f.element.currentTime).toBeCloseTo(12.98);await f.adapter.dispose();
});
it('never extrapolates paused packets or implausibly old timestamps',async()=>{
    vi.useFakeTimers({now:100000,toFake:['Date','performance','setTimeout','clearTimeout']});
    const f=await fixture();f.state({position:12,capturedAtMs:Date.now()-400});
    expect(f.element.currentTime).toBe(12);
    const play=f.element.play();await f.flush();
    f.state({playing:true,paused:false,position:15,capturedAtMs:Date.now()-60000});await play;
    expect(f.element.currentTime).toBe(15);await f.adapter.dispose();
});
it('cancels stale Play on Pause, freezes its local clock, and passes seek/volume without UI-frame polling',async()=>{
    const f=await fixture();const promise=f.element.play().catch(reason=>reason.name);await f.flush();f.element.pause();
    expect(await promise).toBe('AbortError');expect(f.element.paused).toBe(true);
    f.element.currentTime=41;f.element.volume=.4;f.element.volume=.4;f.element.muted=false;await f.flush();
    expect(f.commands.slice().reverse().find(value=>value.action==='seek')!.position).toBe(41000);
    expect(f.commands.slice().reverse().find(value=>value.action==='volume')!.volume).toBe(.4);
    expect(f.commands.filter(value=>value.action==='volume')).toHaveLength(1);
    await f.adapter.dispose();
});
it('rejects retired-source errors and stops native output when a source is cleared',async()=>{
    const f=await fixture(),error=vi.fn();const old=f.commands[0];f.element.addEventListener('error',error);
    f.adapter.setSource('https://music.example/b.mp3','song-2');await f.flush();
    f.state({id:old.id,errorCode:2001,message:'old network error'});expect(error).not.toHaveBeenCalled();
    const active=f.commands.at(-1)!.id;f.adapter.setSource('','');await f.flush();
    expect(f.commands.at(-1)).toMatchObject({action:'detach',id:active});await f.adapter.dispose();
});
it('surfaces native decoder failures instead of leaving a pending Play without a message',async()=>{
    const f=await fixture(),errors=vi.fn();f.element.addEventListener('error',errors);
    const play=f.element.play().catch(reason=>reason.message);await f.flush();
    f.state({type:'error',status:1,errorCode:4001,message:'ERROR_CODE_DECODING_FAILED'});
    expect(await play).toContain('ERROR_CODE_DECODING_FAILED');expect(f.element.error?.code).toBe(3);expect(errors).toHaveBeenCalledOnce();
    await f.adapter.dispose();
});
it('a native sleep stop wins over a simultaneous decoder error and clears the autoplay intent',async()=>{
    const f=await fixture(),errors=vi.fn(),pauses=vi.fn();f.element.addEventListener('error',errors);f.element.addEventListener('pause',pauses);
    const play=f.element.play().catch(error=>error.name);await f.flush();
    f.state({type:'error',endedBySleep:true,errorCode:4005,compatibilityClaimed:true,paused:true,playing:false,status:1});
    expect(errors).not.toHaveBeenCalled();expect(pauses).toHaveBeenCalledOnce();expect(f.adapter.snapshot().requestedPlaying).toBe(false);
    expect(await play).toBe('SleepTimerExpiredError');await f.adapter.dispose();
});
it('claims a decoder offer natively before exposing an error, even if Play was already queued',async()=>{
    const f=await fixture(),errors=vi.fn();f.element.addEventListener('error',errors);
    const preparing=f.commands[0],play=f.element.play().catch(()=>{});await f.flush();
    f.state({type:'decoder-offer',sequence:preparing.sequence,decoderOffer:21,errorCode:4005,songKey:'original-platform:song-1'});await f.flush();
    expect(f.commands.at(-1)).toMatchObject({action:'claim-compatibility',offer:21,songKey:'original-platform:song-1'});expect(errors).not.toHaveBeenCalled();
    f.state({type:'error',errorCode:4005,compatibilityClaimed:true});await play;
    expect(errors).toHaveBeenCalledOnce();expect(f.adapter.snapshot().requestedPlaying).toBe(true);
    f.element.pause();expect(f.adapter.snapshot().requestedPlaying).toBe(false);await f.adapter.dispose();
});

it('emits terminal ended/error once, even if native events are coalesced or repeated',async()=>{
    const f=await fixture(),ended=vi.fn(),errors=vi.fn();f.element.addEventListener('ended',ended);f.element.addEventListener('error',errors);
    f.state({status:4});f.state({status:4,type:'clock'});expect(ended).toHaveBeenCalledOnce();
    f.adapter.setSource('https://music.example/next.mp3','next');await f.flush();
    f.state({errorCode:2001});f.state({errorCode:2001,type:'clock'});expect(errors).toHaveBeenCalledOnce();await f.adapter.dispose();
});

it('does not acknowledge engine handoff when native output has not confirmed stopping',async()=>{
    const f=await fixture(true);await expect(f.adapter.dispose()).rejects.toThrow('detach failed');expect(f.remove).toHaveBeenCalledOnce();
});

it('a retry after a prepare error rejects on the new native error instead of remaining falsely unpaused',async()=>{
    const f=await fixture(),errors=vi.fn();f.element.addEventListener('error',errors);
    f.state({type:'error',status:1,errorCode:1004,message:'ERROR_CODE_FAILED_RUNTIME_CHECK'});
    const played=f.element.play().catch(reason=>reason.message);await f.flush();
    f.state({type:'state',status:2,paused:false});
    f.state({type:'error',status:1,paused:false,errorCode:1004,message:'ERROR_CODE_FAILED_RUNTIME_CHECK'});
    expect(await played).toContain('ERROR_CODE_FAILED_RUNTIME_CHECK');
    // Repeated native notifications may carry desiredPaused=false after an error.
    f.state({type:'state',status:1,paused:false,errorCode:1004,message:'ERROR_CODE_FAILED_RUNTIME_CHECK'});
    expect(f.element.paused).toBe(true);expect(f.element.readyState).toBe(0);expect(errors).toHaveBeenCalledTimes(2);
    await f.adapter.dispose();
});
it('a successful retry clears its previous media error',async()=>{
    const f=await fixture();f.state({type:'error',status:1,errorCode:1004,message:'failed'});
    const played=f.element.play();await f.flush();f.state({status:3,playing:true,paused:false});await played;
    expect(f.element.error).toBeNull();expect(f.element.paused).toBe(false);expect(f.element.readyState).toBe(4);
    await f.adapter.dispose();
});
it('a native output timeout pauses the transport and does not leave a playing-looking element',async()=>{
    vi.useFakeTimers();const f=await fixture(),paused=vi.fn();f.element.addEventListener('pause',paused);
    const played=f.element.play().catch(reason=>reason.message);await f.flush();
    await vi.advanceTimersByTimeAsync(15001);expect(await played).toContain('超时');
    expect(f.element.paused).toBe(true);expect(paused).toHaveBeenCalledOnce();expect(f.commands.at(-1)?.action).toBe('pause');
    await f.adapter.dispose();
});

it('ignores late transport events and obsolete queued sources during rapid skips',async()=>{
    const f=await fixture();const played=f.element.play();await f.flush();
    const playCommand=f.commands.at(-1)!;
    f.state({paused:false,playing:true,position:2});await played;
    f.element.pause();await f.flush();
    f.state({sequence:playCommand.sequence,paused:false,playing:true,position:3});
    expect(f.element.paused).toBe(true);
    f.adapter.setSource('https://music.example/b.mp3','b');
    f.adapter.setSource('https://music.example/c.mp3','c');await f.flush();
    expect(f.commands.filter(c=>c.action==='prepare').map(c=>c.uri)).toEqual(['https://music.example/a.mp3','https://music.example/c.mp3']);
    await f.adapter.dispose();
});

it('does not replay word highlights on small packet drift and ignores older samples',async()=>{
 vi.useFakeTimers({now:100000,toFake:['Date','performance','setTimeout','clearTimeout']});
 const f=await fixture(),play=f.element.play();await f.flush();f.state({playing:true,paused:false,position:12.98,capturedAtMs:100000});await play;
 vi.advanceTimersByTime(100);f.state({type:'clock',playing:true,paused:false,position:12.99,capturedAtMs:100100});
 expect(f.element.currentTime).toBeCloseTo(13.08);
 f.state({type:'clock',playing:true,paused:false,position:8,capturedAtMs:99950});expect(f.element.currentTime).toBeCloseTo(13.08);
 f.element.currentTime=12.9;await f.flush();f.state({type:'seeked',playing:true,paused:false,position:12.9,capturedAtMs:100100});
 expect(f.element.currentTime).toBeCloseTo(12.9);await f.adapter.dispose();
});
it('does not let a heartbeat undo an explicit backward seek before its acknowledgement',async()=>{
 const f=await fixture();f.state({position:40});f.element.currentTime=10;await f.flush();
 f.state({type:'clock',position:40.2});expect(f.element.currentTime).toBe(10);
 f.state({type:'seeked',position:10});expect(f.element.currentTime).toBe(10);await f.adapter.dispose();
});
it('compensates packets delayed by a busy UI without latching a changed wall clock',async()=>{
 vi.useFakeTimers({now:100000,toFake:['Date','performance','setTimeout','clearTimeout']});
 const f=await fixture(),play=f.element.play();await f.flush();
 f.state({playing:true,paused:false,position:10,capturedAtMs:100000});await play;
 vi.advanceTimersByTime(2500);f.state({type:'clock',playing:true,paused:false,position:10.5,capturedAtMs:100500});
 expect(f.element.currentTime).toBeCloseTo(12.5);
 // A future timestamp after a system-clock change must not block subsequent valid packets.
 f.state({type:'clock',playing:true,paused:false,position:13,capturedAtMs:200000});
 f.state({type:'clock',playing:true,paused:false,position:14,capturedAtMs:102500});
 expect(f.element.currentTime).toBeCloseTo(14);await f.adapter.dispose();
});

it('sends the three-valued queue verdict instead of a bare boolean',async()=>{
 const f=await fixture();
 await setNativeAudioQueue(f.element,[],{anchor:'original-platform:song-1',continues:true,verdict:'unknown',generation:7});
 await f.flush();
 expect(f.commands.at(-1)).toMatchObject({action:'queue',songKey:'original-platform:song-1',verdict:'unknown',continues:true,generation:7});
 await setNativeAudioQueue(f.element,[],{anchor:'original-platform:song-1',continues:false,verdict:'finished',generation:8});
 await f.flush();
 expect(f.commands.at(-1)).toMatchObject({verdict:'finished',continues:false});
 await f.adapter.dispose();
});

it('re-announces the real native track once the page is visible again',async()=>{
 const f=await fixture(),heard:any[]=[];
 const listener=(event:Event)=>heard.push((event as CustomEvent).detail.songKey);
 window.addEventListener('tingyu-native-queue-track',listener);
 try{
  f.state({songKey:'qq:2',uri:'https://music.example/2.mp3',type:'queue-transition',playing:true,paused:false});
  // The duplicate frames of the same boundary are still suppressed.
  f.state({songKey:'qq:2',uri:'https://music.example/2.mp3',type:'clock',playing:true,paused:false});
  expect(heard).toEqual(['qq:2']);
  // The renderer may not have been running when that announcement was sent. Returning is a new
  // delivery epoch: the snapshot taken now is the only chance to adopt the track that is really
  // playing, and dropping it leaves the UI (and every lyric published from it) on the old song.
  document.dispatchEvent(new Event('visibilitychange'));
  await f.flush();
  f.state({songKey:'qq:2',uri:'https://music.example/2.mp3',type:'state',playing:true,paused:false});
  expect(heard).toEqual(['qq:2','qq:2']);
 }finally{window.removeEventListener('tingyu-native-queue-track',listener);await f.adapter.dispose();}
});

it('recovers the advertised native track on pageshow even when the element key already matches', async () => {
 const f = await fixture(), state = usePlaybackStore.getState(), heard: string[] = [];
 const listener = (event: Event) => heard.push((event as CustomEvent).detail.songKey);
 window.addEventListener('tingyu-native-queue-track', listener);
 try {
   usePlaybackStore.setState({ currentSong: {
     id: 'previous', name: 'Previous', artists: [], album: { id: '', name: '' }, durationMs: 1,
     sourceRef: { kind: 'online', providerId: 'qq', mediaId: 'previous' },
   } as SongResult });
   window.dispatchEvent(new Event('pageshow'));
   await f.flush();
   expect(f.commands.at(-1)?.action).toBe('snapshot');
   f.state({ type: 'snapshot', songKey: 'original-platform:song-1', uri: 'https://music.example/a.mp3', playing: true, paused: false });
   expect(heard).toEqual(['original-platform:song-1']);
 } finally {
   usePlaybackStore.setState({ currentSong: state.currentSong });
   window.removeEventListener('tingyu-native-queue-track', listener);
   await f.adapter.dispose();
 }
});

it('does not emit ended and trigger a JS next-track when a sleep timer pauses at EOF',async()=>{
 const f=await fixture(),ended=vi.fn();f.element.addEventListener('ended',ended);
 f.state({status:4,position:200,endedBySleep:true,paused:true,playing:false});
 expect(ended).not.toHaveBeenCalled();expect(f.element.paused).toBe(true);await f.adapter.dispose();
});

it('drops duplicate and out-of-order native states even when the delayed event is seeked',async()=>{
 const f=await fixture();
 f.state({eventRevision:11,type:'seeked',position:40} as any);
 f.state({eventRevision:10,type:'seeked',position:10} as any);expect(f.element.currentTime).toBe(40);
 f.state({eventRevision:11,type:'state',position:2} as any);expect(f.element.currentTime).toBe(40);
 f.state({eventRevision:12,type:'seeked',position:5} as any);expect(f.element.currentTime).toBe(5);
 await f.adapter.dispose();
});

it('accepts a replacement engine session and rejects packets from its retired session',async()=>{
 const f=await fixture();
 f.state({engineSessionId:'first',eventRevision:100,position:10} as any);
 f.state({engineSessionId:'second',eventRevision:1,position:20} as any);expect(f.element.currentTime).toBe(20);
 f.state({engineSessionId:'first',eventRevision:101,position:5} as any);expect(f.element.currentTime).toBe(20);
 await f.adapter.dispose();
});
it('projects native speed on a monotonic local clock and freezes exactly on pause',async()=>{
 vi.useFakeTimers({now:100000,toFake:['Date','performance','setTimeout','clearTimeout']});const f=await fixture();
 const play=f.element.play();await f.flush();
 f.state({playing:true,paused:false,position:10,playbackRate:2,eventRevision:1} as any);await play;
 vi.advanceTimersByTime(1000);expect(f.element.currentTime).toBeCloseTo(12);
 f.state({playing:false,paused:true,position:12,playbackRate:2,eventRevision:2} as any);
 vi.advanceTimersByTime(1000);expect(f.element.currentTime).toBe(12);await f.adapter.dispose();
});

it('notifies exact native output identity commits, not playback clock ticks',async()=>{
    const f=await fixture(),changed=vi.fn();const stop=subscribeOutputIdentity(f.element,changed);
    try{
        const first=f.commands.at(-1)!.id;
        expect(getOutputIdentitySnapshot(f.element)).toMatchObject({sessionId:first,songKey:'original-platform:song-1',epoch:''});
        f.state({songKey:'original-platform:song-1',trackGeneration:7});
        const accepted=getOutputIdentitySnapshot(f.element);expect(accepted?.epoch).toBe('original-platform:song-1#7');expect(changed).toHaveBeenCalledTimes(1);
        f.state({songKey:'original-platform:song-1',trackGeneration:7,type:'clock',position:100});
        expect(getOutputIdentitySnapshot(f.element)).toBe(accepted);expect(changed).toHaveBeenCalledTimes(1);
        f.adapter.setSource('https://music.example/next.mp3','local:next');await f.flush();
        expect(getOutputIdentitySnapshot(f.element)).toMatchObject({songKey:'local:next',epoch:''});expect(changed).toHaveBeenCalledTimes(2);
        f.state({songKey:'original-platform:song-1',id:first,trackGeneration:99});expect(getOutputIdentitySnapshot(f.element)?.epoch).toBe('');
        f.state({songKey:'local:next',trackGeneration:8});expect(getOutputIdentitySnapshot(f.element)?.epoch).toBe('local:next#8');expect(changed).toHaveBeenCalledTimes(3);
    }finally{stop();await f.adapter.dispose();}
});
