import { resourceCollectionOrigin } from '../services/playlistResourceSnapshot';
import { useEffect } from 'react';
import type { RefObject } from 'react';
import { usePlaybackStore } from '../stores/usePlaybackStore';
import { useAudioSettingsStore } from '../stores/useAudioSettingsStore';
import { currentTime } from '../stores/motionSignals';
import { shufflePlayback } from '../services/shufflePlayback';
import { checkpointRecovery, createQueueSnapshot, recoveryOrigin, recoveryReady, saveRecoverySnapshot } from '../services/playbackRecoverySnapshot';
import { discardRecoveryPosition } from '../services/androidSessionRecovery';
import { getPlaybackSongKey, isStagePlaybackSong } from '../utils/appPlaybackGuards';
import { isCapacitorAndroid } from '../platform/runtime';

// src/hooks/usePlaybackSessionPersistence.ts
export function usePlaybackSessionPersistence(audio:RefObject<HTMLAudioElement|null>){
    useEffect(()=>{
        if(!isCapacitorAndroid())return;
        let priorQueue:unknown,priorSong='',priorMode='',priorOrder='',dirty=true;
        const mode=()=>{const s=useAudioSettingsStore.getState();return s.shuffleEnabled?'shuffle' as const:s.loopMode;};
        const save=()=>{
            const s=usePlaybackStore.getState();if(!recoveryReady()||s.activePlaybackContext!=='main'||isStagePlaybackSong(s.currentSong))return;
            const key=s.currentSong?getPlaybackSongKey(s.currentSong):'';
            // Default empty boot state is not an explicit user Clear. Preserve unsupported/corrupt snapshots.
            if(!key&&!s.playQueue.length&&!priorSong)return;
            discardRecoveryPosition(key);
            const modeIdentity=mode()+'|'+useAudioSettingsStore.getState().loopMode;
            const cursorChanged=priorSong!==key;
            const queueChanged=dirty||priorQueue!==s.playQueue||priorMode!==modeIdentity;
            // A natural advance within the same logical queue only changes the
            // small cursor. Rewrite the large queue only when its content, mode,
            // origin or actual shuffle schedule changes.
            const shuffled=useAudioSettingsStore.getState().shuffleEnabled;
            const order=queueChanged||cursorChanged&&shuffled
                ?(shuffled?shufflePlayback.recoveryOrder():s.playQueue.map(getPlaybackSongKey)):null;
            const orderIdentity=order?JSON.stringify(order):priorOrder;
            if(queueChanged||orderIdentity!==priorOrder||cursorChanged&&!s.playQueue.some(item=>getPlaybackSongKey(item)===key)){
                priorQueue=s.playQueue;priorSong=key;priorMode=modeIdentity;priorOrder=orderIdentity;dirty=false;
                void saveRecoverySnapshot(createQueueSnapshot(s.currentSong,s.playQueue,mode(),order??s.playQueue.map(getPlaybackSongKey),currentTime.get()*1000,resourceCollectionOrigin(key)??recoveryOrigin(key)??{context:s.activePlaybackContext},useAudioSettingsStore.getState().loopMode))
                    .catch(()=>{dirty=true;});
            }else if(cursorChanged){
                priorSong=key;
                if(key)void checkpointRecovery(key,currentTime.get()*1000,mode()).catch(()=>{});
            }
        };
        const checkpoint=()=>{
            save();const s=usePlaybackStore.getState();
            if(!recoveryReady()||s.activePlaybackContext!=='main'||!s.currentSong)return;
            void checkpointRecovery(getPlaybackSongKey(s.currentSong),currentTime.get()*1000,mode()).catch(()=>{});
        };
        const a=usePlaybackStore.subscribe(save),b=useAudioSettingsStore.subscribe(save);
        // 4 秒节流：进程被系统直接终止时，最多只丢最后几秒。全量队列快照按内容去重，
        // 心跳实际只写很小的 cursor，不会每 4 秒重写整份队列。
        const timer=setInterval(checkpoint,4000);
        const background=()=>{if(document.visibilityState!=='visible')checkpoint();};
        const leaving=()=>{checkpoint();};
        document.addEventListener('visibilitychange',background);
        // 不能只靠 onDestroy / visibilitychange：Activity 被回收或进程被杀时，
        // pagehide / beforeunload 是最后两次有机会把当前位置落盘的事件。
        window.addEventListener('pagehide',leaving);
        window.addEventListener('beforeunload',leaving);
        window.addEventListener('tingyu-playback-recovery-ready',save);
        const originChanged=()=>{dirty=true;save();};window.addEventListener('tingyu-playback-origin',originChanged);
        const mediaEvent=(event:Event)=>{if(event.target===audio.current)checkpoint();};
        // Capture also follows the active deck after refs change; media events do not bubble.
        document.addEventListener('pause',mediaEvent,true);document.addEventListener('seeked',mediaEvent,true);
        return()=>{a();b();clearInterval(timer);document.removeEventListener('visibilitychange',background);window.removeEventListener('pagehide',leaving);window.removeEventListener('beforeunload',leaving);window.removeEventListener('tingyu-playback-recovery-ready',save);window.removeEventListener('tingyu-playback-origin',originChanged);document.removeEventListener('pause',mediaEvent,true);document.removeEventListener('seeked',mediaEvent,true);};
    },[audio]);
}
