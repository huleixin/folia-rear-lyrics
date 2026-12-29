import { beforeEach, expect, it, vi } from 'vitest';
import type { SongResult } from '@/types';
import { getPlaybackSongKey as key } from '@/utils/appPlaybackGuards';
import { createShufflePlayback } from '@/services/shufflePlayback';

// test/unit/services/playbackSessionRecovery.test.ts
const bridge=vi.hoisted(()=>({readPlaybackRecovery:vi.fn(),readPlaybackRecoveryPage:vi.fn(),savePlaybackRecovery:vi.fn(),savePlaybackRecoveryPage:vi.fn(),checkpointPlaybackRecovery:vi.fn()}));
vi.mock('@/platform/runtime',()=>({isCapacitorAndroid:()=>true}));
vi.mock('@/platform/tingyuPlayback',()=>({getTingyuPlayback:()=>bridge}));
const song=(id:number):SongResult=>({id,name:'T'+id,artists:[{id:1,name:'A'}],album:{id:8,name:'Album',coverUrl:'https://cdn.test/8.jpg'},durationMs:300000,
    sourceRef:{kind:'online',providerId:'qq',mediaId:String(id),providerData:{songMid:'mid'+id,mediaMid:'media'+id}}});
let persist:typeof import('@/services/playbackRecoverySnapshot'),recovery:typeof import('@/services/androidSessionRecovery');
beforeEach(async()=>{
    vi.resetModules();vi.clearAllMocks();persist=await import('@/services/playbackRecoverySnapshot');recovery=await import('@/services/androidSessionRecovery');
    bridge.savePlaybackRecovery.mockResolvedValue({revision:2});bridge.readPlaybackRecovery.mockResolvedValue({status:'empty',revision:0});
});
const tracks=Array.from({length:100},(_,i)=>song(i));
it('restores all 100 songs, original order and the 38th cursor, without an audio source',()=>{
    const snapshot=persist.createQueueSnapshot(tracks[37],tracks,'all',tracks.map(key),123456,{playlistId:'list-100'});
    const plan=recovery.chooseRecoveryPlan({status:'restored',revision:1,snapshot})!;
    expect(plan.queue.map(key)).toEqual(tracks.map(key));expect(key(plan.song)).toBe(key(tracks[37]));expect(plan.positionMs).toBe(123456);
    expect(plan.live).toBeUndefined();expect(plan.mode).toBe('all');expect(bridge.savePlaybackRecovery).not.toHaveBeenCalled();
});
it('retains unavailable LX platform identity and resolver metadata instead of dropping its queue',()=>{
    const lx={...tracks[37],sourceRef:{kind:'online',providerId:'lx:tx',mediaId:'mid38',providerData:{songmid:'mid38',strMediaMid:'file38'}}} as SongResult;
    const snapshot=persist.createQueueSnapshot(lx,[lx],'one',[],87000);const plan=recovery.chooseRecoveryPlan({status:'restored',revision:1,snapshot})!;
    expect(plan.song.sourceRef).toEqual(lx.sourceRef);expect(plan.queue).toHaveLength(1);expect(plan.positionMs).toBe(87000);
});
it('Media3 live track, clock and mode win over stale disk state',()=>{
    const snapshot=persist.createQueueSnapshot(tracks[0],tracks,'off',[],1000);
    for(const paused of [false,true]){
        const live={songKey:key(tracks[37]),uri:'https://ephemeral.test/stream',position:88.5,duration:300,paused};
        const plan=recovery.chooseRecoveryPlan({status:'restored',revision:1,snapshot,live,liveMode:'one'})!;
        expect(plan.song).toEqual(tracks[37]);expect(plan.positionMs).toBe(88500);expect(plan.mode).toBe('one');expect(plan.live).toBe(live);
    }
});
it('reuses live state even when disk snapshot is corrupt, without trusting its temporary URL as storage',()=>{
    const live={songKey:'online:qq:38',uri:'https://temporary.test/a',position:42,duration:300,paused:false};
    const plan=recovery.chooseRecoveryPlan({status:'corrupt',revision:0,live,liveTrack:{title:'Current',artist:'A',providerData:{mediaMid:'file38'}}})!;
    expect(key(plan.song)).toBe(live.songKey);expect(plan.song.name).toBe('Current');
    expect(JSON.stringify(persist.createQueueSnapshot(plan.song,plan.queue,'all',[],0))).not.toContain(live.uri);
});
it('recovers local live identity when no disk metadata is available',()=>{
    const plan=recovery.chooseRecoveryPlan({status:'empty',revision:0,live:{songKey:'local:stable-id',uri:'content://file',position:5,duration:20,paused:false}})!;
    expect(key(plan.song)).toBe('local:stable-id');expect((plan.song as unknown as {localRef:unknown}).localRef).toEqual({songId:'stable-id'});
});
it.each(['cleared','stopped','corrupt','unsupported'])('does not resurrect legacy queue when status is %s',status=>{
    expect(recovery.chooseRecoveryPlan({status,revision:1},{song:tracks[37],queue:tracks})).toBeNull();
});
it('migrates a legacy snapshot only when the native store really is empty',()=>{
    const plan=recovery.chooseRecoveryPlan({status:'empty',revision:0},{song:tracks[37],queue:tracks})!;
    expect(plan.queue).toHaveLength(100);expect(plan.positionMs).toBe(0);
});
it('handles missing current song, duplicate keys and bad row identities without a wrong seek',()=>{
    const snapshot=persist.createQueueSnapshot(tracks[37],tracks,'all',[],99999);
    snapshot.queue=snapshot.queue.filter(row=>row.songKey!==key(tracks[37]));snapshot.queue.push(snapshot.queue[0],{songKey:'wrong',song:tracks[1]});
    const plan=recovery.chooseRecoveryPlan({status:'restored',revision:1,snapshot})!;
    expect(key(plan.song)).toBe(key(tracks[0]));expect(plan.positionMs).toBe(0);expect(new Set(plan.queue.map(key)).size).toBe(99);
});
it('sanitizes transport URLs and secrets but keeps provider ids, artwork and local references',()=>{
    const candidate={...tracks[0],audioSrc:'https://secret.test',lyrics:{lines:['large']},sourceRef:{...tracks[0].sourceRef,providerData:{mediaMid:'file',url:'https://expiring.test',cookie:'secret',hash:'abc'}}} as unknown as SongResult;
    const value=persist.sanitizeRecoverySong(candidate);const serialized=JSON.stringify(value);
    expect(serialized).not.toMatch(/secret|expiring|lines/);expect(value.sourceRef?.kind).toBe('online');expect(value.album.coverUrl).toBe('https://cdn.test/8.jpg');
    const local={...tracks[0],sourceRef:{kind:'local',mediaId:'local-38'},isLocal:true,localRef:{songId:'local-38'}} as SongResult;
    expect(persist.sanitizeRecoverySong(local)).toMatchObject({localRef:{songId:'local-38'}});
});
it('restores the shuffle plan but offers Previous only after an actual play',()=>{
    const order=[...tracks].reverse().map(key),random=vi.fn(()=>.2),shuffle=createShufflePlayback(random);shuffle.setEnabled(true);
    shuffle.restorePlan(tracks,tracks[37],order);shuffle.observe(tracks,tracks[37]);
    expect(shuffle.previous(tracks,tracks[37])).toBeNull();
    expect(key(shuffle.next(tracks,tracks[37])!)).toBe(key(tracks[36]));
    shuffle.observe(tracks,tracks[36]);
    expect(key(shuffle.previous(tracks,tracks[36])!)).toBe(key(tracks[37]));
    expect(shuffle.recoveryOrder()).toEqual(order);expect(random).not.toHaveBeenCalled();
});
it('consumes a cold resume position only once and only for the same song',()=>{
    const consumed=vi.fn();recovery.armRecoveryPosition(key(tracks[37]),123456,consumed);
    expect(recovery.consumeRecoveryPosition(key(tracks[0]))).toBeNull();expect(consumed).not.toHaveBeenCalled();
    expect(recovery.consumeRecoveryPosition(key(tracks[37]))).toBe(123456);expect(consumed).toHaveBeenCalledOnce();
    expect(recovery.consumeRecoveryPosition(key(tracks[37]))).toBeNull();
});
it('discarding a cold position on manual skip prevents the next track from receiving it',()=>{
    recovery.armRecoveryPosition(key(tracks[37]),123456,()=>{});recovery.discardRecoveryPosition(key(tracks[0]));expect(recovery.hasPendingColdRecovery()).toBe(false);
});
it('holds the live queue through boot defaults; real user queue or mode changes release that hold',()=>{
    expect(persist.recoveryReady()).toBe(false);persist.finishRecovery({status:'empty',revision:0});
    persist.holdLiveQueue(tracks,key(tracks[37]),'shuffle');expect(persist.keepLiveQueue(tracks,key(tracks[37]),'shuffle')).toBe(true);
    expect(persist.keepLiveQueue(tracks,key(tracks[37]),'one')).toBe(false);
    persist.holdLiveQueue(tracks,key(tracks[37]),'all');expect(persist.keepLiveQueue([...tracks],key(tracks[37]),'all')).toBe(false);
});
it('does not send whole playlists on clock-only updates and saves with the acknowledged revision',async()=>{
    const snapshot=persist.createQueueSnapshot(tracks[37],tracks,'all',[],0);
    await persist.saveRecoverySnapshot(snapshot);expect(bridge.savePlaybackRecovery).not.toHaveBeenCalled();
    persist.finishRecovery({status:'restored',revision:1,snapshot});await persist.saveRecoverySnapshot(snapshot);
    await persist.saveRecoverySnapshot({...snapshot,positionMs:20000});expect(bridge.savePlaybackRecovery).toHaveBeenCalledTimes(1);
    await persist.checkpointRecovery(key(tracks[37]),20000,'all');expect(bridge.checkpointPlaybackRecovery).toHaveBeenCalledWith({songKey:key(tracks[37]),positionMs:20000,mode:'all'});
    await persist.saveRecoverySnapshot({...snapshot,mode:'one'});expect(bridge.savePlaybackRecovery.mock.calls[1][0].revision).toBe(2);
});
it('latest pending save wins, so a delayed old queue cannot undo a clear',async()=>{
    persist.finishRecovery({status:'empty',revision:0});const old=persist.saveRecoverySnapshot(persist.createQueueSnapshot(tracks[0],tracks,'all',[]));
    const clear=persist.saveRecoverySnapshot(persist.createQueueSnapshot(tracks[0],[],'all',[]));await Promise.all([old,clear]);
    expect(bridge.savePlaybackRecovery).toHaveBeenCalledTimes(1);expect(bridge.savePlaybackRecovery.mock.calls[0][0].snapshot.cleared).toBe(true);
});
it('save failures retain a valid native revision and allow a later explicit retry',async()=>{
    persist.finishRecovery({status:'empty',revision:0});bridge.savePlaybackRecovery.mockRejectedValueOnce(Error('stale'));
    bridge.readPlaybackRecovery.mockResolvedValue({status:'restored',revision:5});const snapshot=persist.createQueueSnapshot(tracks[0],tracks,'all',[]);
    await expect(persist.saveRecoverySnapshot(snapshot)).rejects.toThrow();await persist.saveRecoverySnapshot(snapshot);
    expect(bridge.savePlaybackRecovery.mock.calls[1][0].revision).toBe(5);
});

it('retains the whole determined shuffle cycle after more than 256 history entries',()=>{
    const large=Array.from({length:400},(_,i)=>song(i)),shuffle=createShufflePlayback(()=>.2);shuffle.setEnabled(true);
    let current=large[0];shuffle.observe(large,current);const order=shuffle.recoveryOrder();
    for(let i=0;i<300;i++){current=shuffle.next(large,current)!;shuffle.observe(large,current);}
    expect(shuffle.recoveryOrder()).toEqual(order);
    const restored=createShufflePlayback(()=>{throw Error('must not reshuffle');});restored.setEnabled(true);restored.restorePlan(large,current,order);
    expect(key(restored.next(large,current)!)).toBe(key(shuffle.next(large,current)!));
});

it('preserves shuffle loop semantics as well as the determined order',()=>{
    const snapshot=persist.createQueueSnapshot(tracks[37],tracks,'shuffle',[],0,null,'off');
    expect(recovery.chooseRecoveryPlan({status:'restored',revision:1,snapshot})!.loopMode).toBe('off');
    const live={songKey:key(tracks[37]),uri:'https://live.test',position:1,duration:300,paused:false};
    expect(recovery.chooseRecoveryPlan({status:'restored',revision:1,snapshot,live,liveMode:'shuffle',liveLoopAll:true})!.loopMode).toBe('all');
});

const mixedTracks=(count:number)=>Array.from({length:count},(_,i)=>{
    const base=song(i);
    if(i%5===0)return {...base,isLocal:true,localRef:{songId:'local-'+i},sourceRef:{kind:'local',mediaId:'local-'+i}} as SongResult;
    return {...base,sourceRef:{kind:'online',providerId:i%2===0?'netease':'qq',mediaId:String(i),
        providerData:{songMid:'m'+i,mediaMid:'media'+i,url:'https://expired.test/private',token:'secret'}}} as SongResult;
});
it.each([509,1000,5000])('round-trips all %s logical mixed-source songs, shuffle cycle, current key and progress',count=>{
    const list=mixedTracks(count),order=[...list].reverse().map(key),current=list[count-3];
    const snapshot=persist.createQueueSnapshot(current,list,'shuffle',order,98000,{playlistId:'mixed'},'off');
    // The old 400-row window lost valid songs here before any native write.
    expect(snapshot.queue).toHaveLength(count);
    expect(snapshot.order).toEqual(order);
    expect(JSON.stringify(snapshot)).not.toMatch(/expired\.test|secret/);
    const plan=recovery.chooseRecoveryPlan({status:'restored',revision:2,snapshot})!;
    expect(plan.queue.map(key)).toEqual(list.map(key));
    expect(key(plan.song)).toBe(key(current));expect(plan.positionMs).toBe(98000);expect(plan.loopMode).toBe('off');
    const random=vi.fn(()=>.2),shuffle=createShufflePlayback(random);shuffle.setEnabled(true);
    shuffle.restorePlan(plan.queue,plan.song,plan.order);
    expect(key(shuffle.next(plan.queue,plan.song)!)).toBe(key(list[count-4]));
    expect(random).not.toHaveBeenCalled();
});

it('transfers a full 509-song snapshot in bounded pages and restores the latest native cursor without resolving audio',async()=>{
    const list=mixedTracks(509),order=[...list].reverse().map(key),snapshot=persist.createQueueSnapshot(list[210],list,'shuffle',order,7000);
    let saved:typeof snapshot|undefined;
    const assembled:typeof snapshot.queue=[],assembledOrder:string[]=[];
    bridge.savePlaybackRecoveryPage.mockImplementation(async data=>{
        if(data.action==='begin'){expect(data.total).toBe(509);expect(data.header.queue).toBeUndefined();return {token:'write-1',revision:0};}
        if(data.action==='append'){
            expect(data.offset).toBe(assembled.length);expect(data.rows.length).toBeLessThanOrEqual(128);
            expect(new TextEncoder().encode(JSON.stringify(data)).length).toBeLessThan(256*1024);
            assembled.push(...data.rows);assembledOrder.push(...data.order);return{revision:0};
        }
        if(data.action==='commit'){saved={...snapshot,queue:assembled,order:assembledOrder};return {revision:1};}
        return {revision:1};
    });
    persist.finishRecovery({status:'empty',revision:0});
    await persist.saveRecoverySnapshot(snapshot);
    expect(bridge.savePlaybackRecovery).not.toHaveBeenCalled();
    expect(saved?.queue).toEqual(snapshot.queue);expect(saved?.order).toEqual(order);
    bridge.readPlaybackRecovery.mockResolvedValue({status:'restored',revision:1,paged:{total:509,epoch:7},
        snapshot:{...saved,queue:[],order:[]}});
    bridge.readPlaybackRecoveryPage.mockImplementation(async ({epoch,offset})=>{
        expect(epoch).toBe(7);
        return{epoch,total:509,offset,rows:saved!.queue.slice(offset,offset+128),order:saved!.order.slice(offset,offset+128),
            live:{songKey:key(list[505]),uri:'https://live.test/current',position:89.4,duration:300,paused:false},liveMode:'shuffle'};
    });
    const reply=await persist.readPlaybackRecovery(),plan=recovery.chooseRecoveryPlan(reply!)!;
    expect(plan.queue.map(key)).toEqual(list.map(key));
    expect(plan.order).toEqual(order);expect(key(plan.song)).toBe(key(list[505]));expect(plan.positionMs).toBeCloseTo(89400);
    expect(bridge.readPlaybackRecoveryPage).toHaveBeenCalledTimes(4);
});

it('discards a partial read if the queue changed and retries the whole new revision, never merges them',async()=>{
    const first=mixedTracks(509),second=first.filter((_,i)=>i!==200);
    const a=persist.createQueueSnapshot(first[5],first,'all',[]),b=persist.createQueueSnapshot(second[5],second,'all',[]);
    bridge.readPlaybackRecovery.mockResolvedValueOnce({status:'restored',revision:1,paged:{total:509,epoch:1},snapshot:{...a,queue:[],order:[]}})
        .mockResolvedValueOnce({status:'restored',revision:2,paged:{total:508,epoch:2},snapshot:{...b,queue:[],order:[]}});
    bridge.readPlaybackRecoveryPage.mockImplementation(async ({epoch,offset})=>{
        if(epoch===1&&offset>0)throw Error('queue-page-stale');
        const value=epoch===1?a:b;
        return{epoch,total:value.queue.length,offset,rows:value.queue.slice(offset,offset+128),order:value.order.slice(offset,offset+128)};
    });
    const result=await persist.readPlaybackRecovery();
    expect(result!.revision).toBe(2);expect(result!.snapshot!.queue.map(row=>row.songKey)).toEqual(second.map(key));
});

it('new explicit clear aborts an incomplete large save instead of resurrecting its queue',async()=>{
    const list=mixedTracks(509),snapshot=persist.createQueueSnapshot(list[2],list,'all',[]);
    let resume!:()=>void,entered!:()=>void;
    const blocked=new Promise<void>(resolve=>{resume=resolve;}),started=new Promise<void>(resolve=>{entered=resolve;});
    bridge.savePlaybackRecoveryPage.mockImplementation(async data=>{
        if(data.action==='begin')return {token:'pending',revision:0};
        if(data.action==='append'){entered();await blocked;return{revision:0};}
        if(data.action==='commit')throw Error('superseded write must not commit');
        return{revision:0};
    });
    persist.finishRecovery({status:'empty',revision:0});
    const old=persist.saveRecoverySnapshot(snapshot);await started;
    const oldCursor=persist.checkpointRecovery(key(list[2]),9000,'all');
    const clear=persist.saveRecoverySnapshot(persist.createQueueSnapshot(list[2],[],'all',[]));resume();
    await Promise.all([old,oldCursor,clear]);
    expect(bridge.savePlaybackRecoveryPage.mock.calls.map(call=>call[0].action)).toEqual(['begin','append','abort']);
    expect(bridge.checkpointPlaybackRecovery).not.toHaveBeenCalled();
    expect(bridge.savePlaybackRecovery).toHaveBeenCalledOnce();
    expect(bridge.savePlaybackRecovery.mock.calls[0][0].snapshot.cleared).toBe(true);
});
it('a browser cursor arriving during staging is held until the full queue commit',async()=>{
    const list=mixedTracks(509),snapshot=persist.createQueueSnapshot(list[2],list,'all',[]);
    let resume!:()=>void,entered!:()=>void;
    const blocked=new Promise<void>(resolve=>{resume=resolve;}),started=new Promise<void>(resolve=>{entered=resolve;});
    bridge.savePlaybackRecoveryPage.mockImplementation(async data=>{
        if(data.action==='begin')return {token:'pending',revision:0};
        if(data.action==='append'&&data.offset===0){entered();await blocked;}
        return{revision:data.action==='commit'?1:0};
    });
    persist.finishRecovery({status:'empty',revision:0});
    const saved=persist.saveRecoverySnapshot(snapshot);await started;
    const cursor=persist.checkpointRecovery(key(list[3]),50,'all');expect(bridge.checkpointPlaybackRecovery).not.toHaveBeenCalled();
    resume();await Promise.all([saved,cursor]);
    expect(bridge.savePlaybackRecoveryPage.mock.calls.some(call=>call[0].action==='commit')).toBe(true);
    expect(bridge.checkpointPlaybackRecovery).toHaveBeenCalledWith({songKey:key(list[3]),positionMs:50,mode:'all'});
});
