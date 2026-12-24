import {isRearAod} from './rearAodRuntime';
import { resolveRearRandomVisualizer } from './rearRandomVisualizer';
import {rearPlaybackAuthority} from './rearPlaybackAuthority';
import type { LyricsSurfaceTransport } from '../types/lyricsSurfaceTransport';
import { PlayerState, type LyricData } from '../types';
import type { ObsBrowserSourceClock, ObsBrowserSourceConfig } from '../types/obsBrowserSource';
import { createRearClockSynchronizer } from '../utils/rearLyricsClock';
import type { RearSnapshotReceiver, RearStateSnapshot } from './rearStateRelay';
import {isRearPreparing} from './rearPreparation';
import { publishStageMusic, type StageMusicProof } from '../components/visualizer/stageMusicSignal';
import { bindRearStagePro, isCurrentRearStageDecision } from './rearStageProSelection';
import { createRearSpectrumReceiver, rearSpectrumPollDelay } from './rearSpectrumTransport';
import type { VisualizerMode } from '../types';
import type { RearStageProSelection, RearStageInitialReceipt } from '../types/rearStagePro';
import { projectRearWorkshopDescriptor } from './rearWorkshopProjection';
import type { RuntimeDescriptor } from '../components/visualizer/workshop/stageContext';
import {projectFixedRearReceipt,bindFixedRearReceipt,revokeFixedRearReceipt,safeBuiltinMode,isFixedRearMode,type FixedRearReceipt} from './rearFixedStageProjection';

// Intercepted inside the rear WebView, not a network server or an external app.
export const REAR_STATE_PATH = '/__folia_rear/state';
export const REAR_LYRICS_PATH = '/__folia_rear/lyrics';
export const REAR_TRACE_PATH = '/__folia_rear/trace';
export function reportRearStageMusic(proof: StageMusicProof) {
    const query = new URLSearchParams({
        event: 'stage-music-applied', song: proof.trackId, epoch: proof.epoch,
        outputSessionId: proof.outputSessionId, generation: String(proof.generation),
        detail: JSON.stringify({ style: proof.style, channels: proof.channels }),
    });
    new Image().src = REAR_TRACE_PATH + '?' + query.toString();
}
/** One initial renderer failure for the current media receipt; only native can accept a fallback. */
export function reportRearSceneOutcome(receipt: RearStageProSelection, initial: RearStageInitialReceipt, reason: string, retainedStyle?: VisualizerMode) {
    if (!Number.isSafeInteger(receipt.generation) || !Number.isSafeInteger(initial.id)) return;
    const query = new URLSearchParams({ event: 'stage-scene-outcome', song: receipt.trackId,
        epoch: receipt.epoch, outputSessionId: receipt.outputSessionId, generation: String(receipt.generation),
        detail: JSON.stringify({ style: initial.style, id: initial.id, ready: false, reason, retainedStyle }),
    });
    new Image().src = REAR_TRACE_PATH + '?' + query.toString();
}
export function reportRearScenePresented(receipt: RearStageProSelection, initial: RearStageInitialReceipt, elapsedMs: number) {
    if (!Number.isFinite(elapsedMs) || !Number.isSafeInteger(receipt.generation) || !Number.isSafeInteger(initial.id)) return;
    const query = new URLSearchParams({ song: receipt.trackId, epoch: receipt.epoch,
        outputSessionId: receipt.outputSessionId, generation: String(receipt.generation), event: 'stage-scene-presented',
        detail: JSON.stringify({ style: initial.style, id: initial.id, ms: Math.round(elapsedMs) }),
    });
    new Image().src = REAR_TRACE_PATH + '?' + query.toString();
}
/**
 * A clock older than this is not "paused", it is "nobody is publishing any more": the foreground
 * WebView that owns the media clock is frozen (main screen locked / app in the background). Past
 * this point the native track snapshot owns the timeline instead of extrapolating the old one.
 */
export const NATIVE_STALE_MS = 2500;
const REAR_STATE_REQUEST_TIMEOUT_MS = 3000;
const INITIAL_STAGE_DECISION_WAIT_MS = 950;
const NATIVE_LYRIC_RETRIES = 8;
const NATIVE_LYRIC_RETRY_MS = 1500;
// 快重试耗尽后的慢速恢复：真机 2026-10-31 里歌词在切歌 12 秒后才补到背屏（锁屏链路慢），
// 旧实现 8 次×1.5s 用完就永远停在 loading。慢速档有界（4 次×5s），不做高频轮询，
// 到顶就接受现实（留白），绝不无限等。
const NATIVE_LYRIC_SLOW_RETRIES = 4;
const NATIVE_LYRIC_SLOW_RETRY_MS = 5000;
const NATIVE_LYRIC_MAX_ATTEMPTS = NATIVE_LYRIC_RETRIES + NATIVE_LYRIC_SLOW_RETRIES;

export type RearNativeTrack = {
    requestId?:string;
    engine?: string;
    outputSessionId?: string;
    songKey?: string;
    epoch?: string;
    title?: string;
    artist?: string;
    durationMs?: number;
    positionMs?: number;
    playing?: boolean;
    buffering?: boolean;
    playbackRate?: number;
    generation?: number;
    eventRevision?: number;
    sessionId?: string;
    sentAtMs?: number;
    /**
     * 当前曲的歌词状态指纹 `state@revision`（原生侧 ColorOsLyricBridge.fingerprint）。
     *
     * 有了它，「歌词准备好了」就不再依赖重试预算：指纹一变就重读一次。
     * 旧实现只有固定次数的定时重试，取词比预算慢（四条网络链串行、慢网络下很常见）
     * 就永久停在 loading —— 这就是「播到某首之后背屏再也没歌词」的交付端成因。
     */
    lyric?: string;
};

type NativeLyricResult = { state?: string; lines?: LyricData['lines']; isWordByWord?:boolean };

export function createRearLyricsTransport(onClock: (clock: ObsBrowserSourceClock) => void, onConfig: (config: ObsBrowserSourceConfig) => void, loadFont = true,
    options: { onSnapshot?: (snapshot: RearStateSnapshot) => void; receiveSnapshots?: RearSnapshotReceiver } = {}): LyricsSurfaceTransport {
    return { subscribe(events) {
        let closed = false, sleeping = false, timer = 0, revision = -1, fontId = '', connected = false;
        let ownedFont: FontFace | null = null;
        let lastClock: ObsBrowserSourceClock | null = null, lastAudioAt: number | undefined;
        let lastSnapshotKey = '',pollGeneration=0;
        let recovering=false,lyricLoading=false;
        // The last configuration this document rendered. A track change patches this object
        // instead of waiting for a new one, so the visual settings never flicker or reset.
        let lastConfig: ObsBrowserSourceConfig | null = null,lastPublishedConfig:ObsBrowserSourceConfig|null=null;
        let appliedEpoch = '', nativeAppliedEpoch = '';
        let ownerRevision=-1,ownerProcess='';const retiredOwners:string[]=[];
        let lyricAbort:AbortController|null=null;
        let lyricRequest = 0;
        let lyricRetry = 0;
        // 当前生效的原生轨与歌词链路状态：断连/恢复（refresh）时用于判断要不要续上
        // 还没拿到的歌词 —— 只续有界的剩余次数，不重置计数、不轮询。
        let activeTrack: RearNativeTrack | null = null,renderedOwner:RearNativeTrack|null=null;
        let stageProSelection: RearStageProSelection | null = null;
        let stageProTrack: RearNativeTrack | null = null;
        let rearWorkshopStage:RuntimeDescriptor|null=null, workshopRearPending=false;
        let fixedRear:FixedRearReceipt|null=null,lastBuiltin:VisualizerMode='classic',fixedRevisionFloor=-1,fixedRevisionSession='';
        let appliedStageReceipt = "";
        let boundaryTimer = 0, boundaryKey = '', boundaryPending = false;
        let lastAutomatic: { song?: string; epoch?: string; output?: string; base?: VisualizerMode } | undefined;
        const endStageBoundary = () => { clearTimeout(boundaryTimer); boundaryTimer = 0; boundaryPending = false; };
        const receiver = createRearSpectrumReceiver(receipt => publishStageMusic('rear', receipt));
        const publishRearMusicFor = (selection: RearStageProSelection | null | undefined, config: ObsBrowserSourceConfig | null) => {
            // The outer document owns wallpaper and relay only; its nested lyric renderer owns PCM.
            if (options.onSnapshot) return;
            receiver.update({ track: stageProTrack, selection,
                visible: !closed && !sleeping && (typeof document === 'undefined' || !document.hidden),
                lowPower: isRearAod() || config?.rearQuality === 'eco',
                staticMode: config?.staticMode, externalPlayback: config?.activePlaybackContext === 'stage' });
        };
        let lyricAttempt = 0;
        let lyricLines = 0;
        /**
         * 低频「渲染仍在推进」心跳的上次发送时刻。
         *
         * lyric-applied 过去只在歌词版本加载完成时发一次 —— 播放中行一直在变，
         * 却再没有第二条 applied，原生侧 15 秒后就断定「背屏渲染停了」。
         * 这是系统性误报：一整首歌都在正常滚动也会被标记。
         * 现在每 10 秒补一条带位置的心跳（detail 带 pos，天然通过去重窗口；
         * 暂停时 pos 不变被去重拦截，此时原生侧也不判 stalled）。
         */
        let lastAppliedBeatAt = 0;
        /** 已经处理过的歌词指纹；变化即「这首歌的歌词内容变了」，必须重读一次。 */
        let lyricFingerprint = '';
        const inactive = () => sleeping || (typeof document !== 'undefined' && document.hidden && !isRearPreparing());
        let stateRequest: { controller: AbortController; deadline: number } | null = null;
        const cancelStateRequest = () => {
            if (!stateRequest) return;
            const request = stateRequest;
            stateRequest = null;
            clearTimeout(request.deadline);
            request.controller.abort();
        };
        const synchronizer = createRearClockSynchronizer();
        let receiveCleanup: (() => void) | undefined, pending: RearStateSnapshot | null = null, consuming = false;
        // One file on the native side holds Media3's current song, the native lyric result and
        // what this renderer actually drew. Repeats are dropped so a frozen rear WebView cannot
        // fill the trace with the same line a hundred times a second.
        let traced: string[] = [];
        const trace = (event: string, detail: string, song?: string, epoch?: string) => {
            if(event==='lyric-applied'&&options.onSnapshot)event='transport-content';
            const id = `${event}|${detail}`;
            if (traced.includes(id)) return;
            traced.push(id);
            if (traced.length > 24) traced = traced.slice(-24);
            // An image beacon, not fetch: diagnostics must never be counted as a state request,
            // nor compete with the poll that decides whether the rear surface has live data.
            try {
                const beacon = new Image();
                // song/epoch 一并带过去：原生侧的端到端同步账本要用它判断
                // 「背屏到底把哪一版画出来了」—— 没有这两个参数就只能知道「背屏活着」。
                beacon.src = `${REAR_TRACE_PATH}?event=${encodeURIComponent(event)}`
                    + `&detail=${encodeURIComponent(detail.slice(0, 180))}`
                    + (song ? `&song=${encodeURIComponent(song)}` : '')
                    + (epoch ? `&epoch=${encodeURIComponent(epoch)}` : '');
            } catch { /* A renderer that cannot report still has to render. */ }
        };
        const setConnected = (value: boolean) => {
            if (!value) { if(fixedRear)revision=-1;revokeFixedRearReceipt(fixedRear);fixedRear=null; receiver.clear(); endStageBoundary(); }
            if (!closed && connected !== value) { connected = value; events.connected(value); }
        };
        const emitConfig = (config: ObsBrowserSourceConfig) => {
            if (closed || inactive()) return;
            // Keep the free base separately; revoking Stage Pro or seeing an older receipt must not
            // re-install the previous song's paid override.
            if(safeBuiltinMode(config.visualizerMode)===config.visualizerMode)lastBuiltin=config.visualizerMode;
            const base=isFixedRearMode(config.visualizerMode)?{...config,visualizerMode:lastBuiltin}:config;
            lastConfig = fixedRear?base:resolveRearRandomVisualizer(base);
            lyricLines = lastConfig.lyrics?.lines.length ?? 0;
            const display = fixedRear?lastConfig:bindRearStagePro(lastConfig, stageProTrack, stageProSelection);
            // Never inherit a descriptor from the front/OBS config. Only the scoped native packet can supply one.
            const projected = { ...display, rearWorkshopStage, workshopRearPending,
                ...(boundaryPending && !options.onSnapshot ? {rearWaitingForStageDecision: true} : {}) };
            const local=bindFixedRearReceipt(projected,fixedRear);events.config(local); onConfig(local);
        };
        const updateStageBoundary = (config: ObsBrowserSourceConfig | null) => {
            const track = stageProTrack;
            const eligible = !!config && !config.staticMode && config.activePlaybackContext !== 'stage'
                && track?.engine === 'media3' && track.songKey && track.epoch && track.outputSessionId;
            if (!eligible) {
                lastAutomatic = undefined;
                endStageBoundary();
                return;
            }
            if (isCurrentRearStageDecision(config, track, stageProSelection)) {
                lastAutomatic = stageProSelection.mode === 'smart' || stageProSelection.mode === 'random'
                    ? { song: track.songKey, epoch: track.epoch, output: track.outputSessionId, base: config.visualizerMode }
                    : undefined;
                endStageBoundary();
                return;
            }
            // The same local APK may briefly have a new trusted Media3 owner before Stage Pro's
            // async projection. Only hold a proven automatic session across a real boundary.
            const crossedBoundary = lastAutomatic && lastAutomatic.base === config.visualizerMode
                && (lastAutomatic.song !== track.songKey || lastAutomatic.epoch !== track.epoch
                    || lastAutomatic.output !== track.outputSessionId);
            if (!crossedBoundary) {
                endStageBoundary();
                return;
            }
            const key = JSON.stringify([track.songKey, track.epoch, track.outputSessionId]);
            if (key === boundaryKey) return;
            boundaryKey = key;
            endStageBoundary();
            boundaryPending = true;
            // Stop the temporary faster polling at the deadline. The helper keeps the
            // visible stage as the song's backup, not a second default that could flash.
            boundaryTimer = window.setTimeout(() => { boundaryTimer = 0; }, INITIAL_STAGE_DECISION_WAIT_MS);
        };
        /**
         * Swap the lyric timeline to the native one for this exact epoch. The first patch carries
         * an EMPTY line list on purpose: showing the previous song's last line while a new track
         * starts is the bug this removes, so "loading" must look like nothing, never like old lyrics.
         */
        const applyNativeTrack = (track: RearNativeTrack) => {
            const base = lastConfig;
            if (!base) return;
            activeTrack = track;
            lyricLines = 0;
            nativeAppliedEpoch = track.epoch ?? '';
            lyricFingerprint = track.lyric ?? '';
            emitConfig({
                ...base,
                playbackSongKey:track.songKey,playbackSessionId:track.outputSessionId,playbackEpoch:track.epoch,
                song: { id: track.songKey ?? '', name: track.title ?? '' },
                songArtist: track.artist ?? null,
                coverUrl:base.playbackSongKey===track.songKey?base.coverUrl:null,songAlbum:base.playbackSongKey===track.songKey?base.songAlbum:null,
                hasTrack: true,
                lyrics: { lines: [], title: track.title, artist: track.artist },
                updatedAt: Date.now(),
            });
            void loadNativeLyrics(track, 0);
        };
        const loadNativeLyrics = async (track: RearNativeTrack, attempt: number) => {
            if (closed || inactive() || appliedEpoch !== track.epoch) return;
            lyricLoading=true;
            lyricAbort?.abort();lyricAbort=new AbortController();
            const request = ++lyricRequest;
            lyricAttempt = attempt;
            const positionMs = Math.round(track.positionMs ?? 0);
            trace('lyric-request', `song=${track.songKey ?? ''} epoch=${track.epoch ?? ''}`
                + ` attempt=${attempt} pos=${positionMs}`);
            let result: NativeLyricResult | null = null;
            try {
                const response = await fetch(`${REAR_LYRICS_PATH}?key=${encodeURIComponent(track.songKey ?? '')}`
                    + `&epoch=${encodeURIComponent(track.epoch ?? '')}`, { cache: 'no-store', signal: lyricAbort.signal });
                if (response.ok) result = await response.json();
            } catch { result = null; }
            if (closed || appliedEpoch !== track.epoch || request !== lyricRequest) {
                trace('lyric-discard', 'stale-request-or-epoch'); return;
            }
            lyricLoading=false;
            const state = result?.state ?? 'loading';
            const lineCount = state === 'ready' && Array.isArray(result?.lines) ? result!.lines!.length : 0;
            trace('lyric-delivered', `song=${track.songKey ?? ''} epoch=${track.epoch ?? ''}`
                + ` attempt=${attempt} state=${state} lines=${lineCount}`);
            if (state === 'stale') return;
            if (state === 'loading' && attempt < NATIVE_LYRIC_MAX_ATTEMPTS) {
                // The native fetcher may still be downloading this track: poll a bounded number
                // of times (fast first, then a slow recovery tier) instead of holding a line from
                // the previous song on screen — and never forever.
                if (!lyricRetry) lyricRetry = window.setTimeout(() => {
                    lyricRetry = 0; if(request===lyricRequest)void loadNativeLyrics(track, attempt + 1);
                }, attempt < NATIVE_LYRIC_RETRIES ? NATIVE_LYRIC_RETRY_MS : NATIVE_LYRIC_SLOW_RETRY_MS);
                return;
            }
            if (state === 'loading') {
                trace('lyric-timeout', `song=${track.songKey ?? ''} epoch=${track.epoch ?? ''}`
                    + ` attempts=${NATIVE_LYRIC_MAX_ATTEMPTS} pos=${positionMs}`);
            }
            const base = lastConfig;
            if (!base) return;
            emitConfig({
                ...base,
                lyrics: {
                    lines: lineCount > 0 ? result!.lines! : [],
                    isWordByWord:result?.isWordByWord===true,
                    title: track.title, artist: track.artist,
                },
                updatedAt: Date.now(),
            });
            lyricLines = lineCount;
            trace('render', `song=${track.songKey ?? ''} epoch=${track.epoch ?? ''} state=${state}`
                + ` lines=${lineCount}`, track.songKey, track.epoch);
            // 「背屏真的把这一版画出来了」的唯一证据。有了它，端到端诊断才能把
            // 「背屏渲染停了」和「歌词没取到 / 没发布 / 系统未消费」分开。
            trace('lyric-applied', `song=${track.songKey ?? ''} epoch=${track.epoch ?? ''}`
                + ` lines=${lineCount} state=${state}`, track.songKey, track.epoch);
        };
        const accept = async (snapshot: RearStateSnapshot) => {
                const acceptedGeneration=pollGeneration;
                if (closed || inactive() || acceptedGeneration!==pollGeneration) return;
                if(snapshot.owner?.sessionId){
                    const o=snapshot.owner;
                    if(retiredOwners.includes(o.sessionId!))return;
                    if(ownerProcess===o.sessionId&&(o.eventRevision??0)<ownerRevision)return;
                    if(ownerProcess!==o.sessionId){if(ownerProcess)retiredOwners.push(ownerProcess);if(retiredOwners.length>4)retiredOwners.shift();ownerProcess=o.sessionId!;ownerRevision=-1;}
                    ownerRevision=o.eventRevision??0;
                }
                const candidate=snapshot.config??lastPublishedConfig??lastConfig;
                const authority=rearPlaybackAuthority(snapshot,candidate);
                stageProSelection = snapshot.stageProSelection ?? null;
                stageProTrack = authority.blocked ? null : authority.track ?? null;
                const fixedSession=snapshot.owner?.sessionId??'';if(fixedSession!==fixedRevisionSession){fixedRevisionSession=fixedSession;fixedRevisionFloor=-1;}
                const staleFixedRevision=Number.isSafeInteger(snapshot.revision)&&snapshot.revision<fixedRevisionFloor;
                if(Number.isSafeInteger(snapshot.revision))fixedRevisionFloor=Math.max(fixedRevisionFloor,snapshot.revision);
                const oldFixed=fixedRear;fixedRear=staleFixedRevision?null:projectFixedRearReceipt(snapshot,stageProTrack,authority.blocked,oldFixed);
                const fixedChanged=oldFixed?.key!==fixedRear?.key;if(oldFixed!==fixedRear)revokeFixedRearReceipt(oldFixed);
                // An absent or null native field is authoritative revocation/unsupported transport.
                const previousWorkshop=JSON.stringify([rearWorkshopStage,workshopRearPending]);
                const workshopOrigin=typeof window!=='undefined' && window.location?.origin==='https://rear.folia.local' && !authority.blocked;
                workshopRearPending=workshopOrigin && snapshot.workshopRearPending===true;
                rearWorkshopStage=projectRearWorkshopDescriptor(workshopRearPending?null:snapshot.workshopRearStage,stageProTrack,
                    workshopOrigin);
                const workshopChanged=JSON.stringify([rearWorkshopStage,workshopRearPending])!==previousWorkshop;
                updateStageBoundary(candidate);
                publishRearMusicFor(stageProSelection, candidate);
                const stageReceipt = JSON.stringify([boundaryPending, stageProTrack?.epoch, stageProTrack?.outputSessionId,
                    stageProSelection?.trackId, stageProSelection?.epoch, stageProSelection?.outputSessionId,
                    stageProSelection?.stage, stageProSelection?.params, stageProSelection?.rhythm, stageProSelection?.generation,
                    stageProSelection?.spectrumStrength, stageProSelection?.musicSupported, stageProSelection?.sceneId]);
                const stageChanged = stageReceipt !== appliedStageReceipt;
                appliedStageReceipt = stageReceipt;
                // A retired output can still have a pending lyric response or a cached native item.
                if(snapshot.owner&&(!authority.track||activeTrack?.outputSessionId!==authority.track.outputSessionId)){
                    lyricAbort?.abort();lyricRequest++;clearTimeout(lyricRetry);lyricRetry=0;activeTrack=null;appliedEpoch='';nativeAppliedEpoch='';lyricFingerprint='';
                }
                renderedOwner=authority.blocked?null:snapshot.owner??null;
                const configChanged = Boolean(snapshot.config && snapshot.revision !== revision);
                if (configChanged && snapshot.config) {
                    const font = snapshot.uploadedFont;
                    if (loadFont && font?.id && font.id !== fontId) {
                        try {
                            const next = await new FontFace(font.family, `url("${font.url}")`).load();
                            if (closed || inactive() || acceptedGeneration!==pollGeneration) return;
                            if (ownedFont) document.fonts.delete(ownedFont);
                            document.fonts.add(next); ownedFont = next; fontId = font.id;
                        } catch { /* Keep the configured fallback font if a font file cannot be loaded. */ }
                    } else if (!font && ownedFont) {
                        document.fonts.delete(ownedFont); ownedFont = null; fontId = '';
                    }
                    if (closed || inactive() || acceptedGeneration!==pollGeneration) return;
                    let safe=snapshot.owner&&(authority.blocked||authority.track&&!authority.webAllowed)?{...snapshot.config,hasTrack:false,song:null,lyrics:{lines:[]}}:snapshot.config;
                    // A delayed web settings revision must not erase lyrics already loaded for this native epoch.
                    if(authority.track&&nativeAppliedEpoch===authority.track.epoch&&lastConfig&&(
                        !authority.webAllowed || !snapshot.config.lyrics?.lines.length ||
                        !snapshot.clock?.sentAtMs || Date.now()-snapshot.clock.sentAtMs>NATIVE_STALE_MS
                    )){
                        safe={...snapshot.config,playbackSongKey:lastConfig.playbackSongKey,playbackSessionId:lastConfig.playbackSessionId,playbackEpoch:lastConfig.playbackEpoch,song:lastConfig.song,songArtist:lastConfig.songArtist,hasTrack:lastConfig.hasTrack,lyrics:lastConfig.lyrics};
                    }
                    // A newer owner received while waiting on a font makes this config stale.
                    const pendingOwner = pending?.owner;
                    if (pendingOwner && snapshot.owner && (pendingOwner.songKey !== snapshot.owner.songKey
                        || pendingOwner.epoch !== snapshot.owner.epoch
                        || pendingOwner.outputSessionId !== snapshot.owner.outputSessionId)) return;
                    emitConfig(safe);
                    lastPublishedConfig=snapshot.config;revision = snapshot.revision;
                    if(snapshot.owner?.engine==='compatible'&&authority.webAllowed){lyricLines=safe.lyrics?.lines.length??0;trace('lyric-applied',`source=compatible lines=${lyricLines}`,snapshot.owner.songKey,snapshot.owner.epoch);}
                }
                // The native side is the identity authority: Media3's current MediaItem id and a
                // per-track epoch. A different epoch means the song really changed, whatever the
                // (possibly frozen) foreground WebView last said.
                const config = snapshot.config ?? lastConfig;
                // External/stage sources retain their own clock; a retained Media3 item cannot own them.
                const externalStage = config?.activePlaybackContext === 'stage';
                const track = authority.track;
                if (externalStage && (activeTrack || appliedEpoch)) {
                    activeTrack = null; appliedEpoch = ''; nativeAppliedEpoch = ''; lyricFingerprint = '';
                    lyricAbort?.abort();lyricRequest++; clearTimeout(lyricRetry); lyricRetry = 0;
                }
                const sentAt = snapshot.clock?.sentAtMs ?? 0;
                const matchingSong = !track?.epoch || (config?.playbackSongKey ?? String(config?.song?.id ?? '')) === track.songKey;
                const jsFresh = authority.webAllowed && matchingSong && sentAt > 0 && Date.now() - sentAt >= 0 && Date.now() - sentAt <= NATIVE_STALE_MS;
                if (track?.epoch) {
                    activeTrack = track;
                    const changed = track.epoch !== appliedEpoch;
                    const lyricChanged = (track.lyric ?? '') !== lyricFingerprint;
                    if (changed) {
                        const previous = appliedEpoch; appliedEpoch = track.epoch;
                        nativeAppliedEpoch = ''; lyricAbort?.abort();lyricRequest++;
                        clearTimeout(lyricRetry); lyricRetry = 0;
                        trace('switch', `${previous || '(none)'} -> ${track.epoch} source=${jsFresh?'webview':'native'}`);
                    }
                    if (!jsFresh && (changed || nativeAppliedEpoch !== track.epoch)) applyNativeTrack(track);
                    else if (!jsFresh && lyricChanged) {
                        lyricFingerprint = track.lyric ?? '';
                        clearTimeout(lyricRetry); lyricRetry = 0;
                        trace('lyric-revision', `epoch=${track.epoch} lyric=${lyricFingerprint}`);
                        void loadNativeLyrics(track, 0);
                    }
                }
                if ((fixedChanged || workshopChanged || stageChanged && (!track?.epoch || nativeAppliedEpoch === track.epoch || jsFresh)) && !configChanged && lastConfig) {
                    emitConfig(lastConfig);
                }
                if(snapshot.owner&&authority.webAllowed&&candidate?.hasTrack===true&&lastConfig?.hasTrack===false){
                    emitConfig(candidate);trace('resync','reason=output-lease-rebound',snapshot.owner?.songKey,snapshot.owner?.epoch);
                }
                if(authority.blocked){
                    if(lastConfig?.hasTrack||lastConfig?.lyrics?.lines?.length)emitConfig({...lastConfig,hasTrack:false,song:null,lyrics:{lines:[]}});
                    const paused={currentTime:0,duration:0,playerState:PlayerState.PAUSED,sentAtMs:Date.now(),playbackRate:1};
                    lastClock=paused;events.clock(paused);onClock(paused);trace('ownership-wait','retired-or-missing-session');return;
                }
                if (snapshot.clock && (jsFresh || !track?.epoch)) {
                    // Without a native track there is nothing better than the published clock, so
                    // an old snapshot keeps its previous meaning. With one, only a fresh clock
                    // (the foreground WebView is alive) is trusted.
                    trace('clock', 'source=webview');
                    const clock = synchronizer.accept(snapshot.clock);
                    if (clock !== lastClock) { lastClock = clock; events.clock(clock); onClock(clock); }
                } else if (track?.epoch) {
                    // Native clock: extrapolated natively from the real Media3 position, so the
                    // playhead keeps running while the foreground WebView is frozen and restarts
                    // at zero for the new song instead of continuing past the previous one's end.
                    const nativeClock = synchronizer.accept({
                        currentTime: (track.positionMs ?? 0) / 1000,
                        duration: (track.durationMs ?? 0) / 1000,
                        playerState: track.playing ? PlayerState.PLAYING : PlayerState.PAUSED,
                        sentAtMs: Date.now(),
                        playbackRate: track.playbackRate ?? 1,
                        lyricOffsetMs: lastClock?.lyricOffsetMs ?? 0,
                        timelineId: `native:${track.songKey ?? ''}`,
                        discontinuity: `native:${track.epoch}`,
                    });
                    if (nativeClock !== lastClock) { lastClock = nativeClock; events.clock(nativeClock); onClock(nativeClock); }
                    trace('clock', `source=native epoch=${track.epoch}`);
                }
                if(recovering){
                    recovering=false;
                    if(track && lyricLines===0 && !lyricLoading && !lyricRetry && lyricAttempt<NATIVE_LYRIC_MAX_ATTEMPTS)void loadNativeLyrics(track,lyricAttempt);
                }
                if (!isRearAod() && snapshot.audio && (snapshot.audio.sentAtMs === undefined || snapshot.audio.sentAtMs !== lastAudioAt)) {
                    lastAudioAt = snapshot.audio.sentAtMs; events.audio(snapshot.audio);
                }
        };
        const receive = async (snapshot: RearStateSnapshot) => {
            if (closed || inactive()) return;
            // Coalesce clocks while a font loads, retaining any new configuration in that batch.
            pending = { ...pending, ...snapshot, workshopRearStage:snapshot.workshopRearStage??null, workshopRearPending:snapshot.workshopRearPending===true };
            if (consuming) return;
            consuming = true;
            try { while (pending && !closed && !inactive()) { const next = pending; pending = null; await accept(next); } }
            catch { setConnected(false); }
            finally { consuming = false; sendAppliedBeat(); }
        };
        /**
         * 低频「渲染仍在推进」心跳。挂在 state 轮询循环上：这个循环只在
         * 文档可见且事件循环活着时运行，所以它同时是「渲染端没被冻结」的证据。
         * detail 携带位置 —— 播放中每次都不同（穿过去重窗口），暂停时 pos 不变
         * 会被去重拦截（此时原生侧也不会判渲染停滞，两边的判定都带 playing）。
         */
        const sendAppliedBeat = () => {
            const rendered=activeTrack??renderedOwner;
            if (closed || inactive() || !rendered) return;
            const now = Date.now();
            if (now - lastAppliedBeatAt < 10_000) return;
            lastAppliedBeatAt = now;
            trace('lyric-applied',
                `beat pos=${Math.round(rendered.engine==='compatible'&&lastClock?(lastClock.currentTime+(lastClock.playerState===PlayerState.PLAYING?Math.max(0,Date.now()-lastClock.sentAtMs)/1000*lastClock.playbackRate:0))*1000:rendered.positionMs??0)} lines=${lyricLines}`
                + ` epoch=${rendered.epoch ?? ''}`,
                rendered.songKey, rendered.epoch);
        };
        const poll = async () => {
            if (closed || inactive() || stateRequest) return;
            const controller = new AbortController();
            const request = { controller, deadline: window.setTimeout(() => controller.abort(), REAR_STATE_REQUEST_TIMEOUT_MS) };
            stateRequest = request;
            const turn = pollGeneration;
            try {
                const response = await fetch(`${REAR_STATE_PATH}?revision=${revision}${isRearAod() ? '&aod=1' : ''}`, { cache: 'no-store', signal: controller.signal });
                if (!response.ok) throw new Error(`Rear state ${response.status}`);
                const snapshot: RearStateSnapshot = await response.json();
                if (closed || inactive() || turn !== pollGeneration || controller.signal.aborted) return;
                // The native endpoint can return the same packet many times while paused. Do not
                // copy it into the iframe, allocate spectra or notify React again without a change.
                // The native track is part of the key: it is the one field that still moves while
                // the foreground WebView is frozen, and skipping it would keep the old lyrics.
                const key = JSON.stringify([snapshot.revision, snapshot.clock, snapshot.audio?.sentAtMs,
                    snapshot.workshopRearStage, snapshot.workshopRearPending===true,
                    snapshot.stageProSelection?.trackId, snapshot.stageProSelection?.epoch,
                    snapshot.stageProSelection?.outputSessionId, snapshot.stageProSelection?.stage,
                    snapshot.stageProSelection?.rhythm, snapshot.stageProSelection?.params, snapshot.stageProSelection?.generation,
                    snapshot.stageProSelection?.spectrumStrength, snapshot.stageProSelection?.musicSupported, snapshot.stageProSelection?.sceneId,
                    snapshot.track?.playing ? snapshot.stageProSelection?.music?.sequence : undefined,
                    snapshot.track?.epoch, snapshot.track?.positionMs, snapshot.track?.playing, snapshot.track?.buffering,
                    // 歌词指纹是「有词了」的唯一事件源：不进比较键就收不到重同步。
                    snapshot.track?.lyric,snapshot.owner?.engine,snapshot.owner?.outputSessionId,snapshot.owner?.epoch,snapshot.owner?.eventRevision]);
                const clockExpired = Boolean(snapshot.track?.epoch && snapshot.clock && Date.now() - snapshot.clock.sentAtMs > NATIVE_STALE_MS && nativeAppliedEpoch !== snapshot.track.epoch);
                if (key !== lastSnapshotKey || clockExpired) {
                    options.onSnapshot?.(snapshot);
                    await accept(snapshot);
                    if (stateRequest !== request || controller.signal.aborted) return;
                    lastSnapshotKey = key;
                } else publishRearMusicFor(snapshot.stageProSelection, lastConfig);
                sendAppliedBeat();
                if (!inactive()) setConnected(true);
            } catch {
                if (stateRequest === request) setConnected(false);
            } finally {
                clearTimeout(request.deadline);
                if (stateRequest === request) {
                    stateRequest = null;
                    if (!closed && !inactive()) {
                        const liveSpectrum = stageProTrack?.playing && !stageProTrack.buffering && !!stageProSelection?.rhythm && stageProSelection?.musicSupported !== false
                            && stageProSelection?.stage !== 'still' && !lastConfig?.staticMode && lastConfig?.activePlaybackContext !== 'stage';
                        // For this bounded initial decision only, don't let the usual AOD
                        // one-second refresh push a ready native receipt past the hold deadline.
                        const delay = boundaryTimer ? (isRearAod() ? 250 : 100) : rearSpectrumPollDelay(
                            isRearAod(), lastClock?.playerState === PlayerState.PLAYING, !!liveSpectrum);
                        timer = window.setTimeout(() => void poll(), delay);
                    }
                }
            }
        };
        const start = () => {
            if (closed || inactive()) return;
            if (options.receiveSnapshots) receiveCleanup = options.receiveSnapshots(value => void receive(value), setConnected);
            else void poll();
        };
        const refresh = () => {
            setConnected(false);
            receiver.clear();
            pollGeneration++;recovering=true;rearWorkshopStage=null;
            clearTimeout(timer); cancelStateRequest(); lastSnapshotKey='';
            // Validate a fresh owner before restarting any interrupted lyric read.
            lyricAbort?.abort();lyricRequest++;lyricLoading=false;clearTimeout(lyricRetry);lyricRetry=0;
            receiveCleanup?.();receiveCleanup=undefined;pending=null;
            if(!inactive())start();
        };
        const resync=()=>{revision=-1;refresh();};
        window.addEventListener('folia-rear-resync',resync);
        const semanticRefresh=()=>{clearTimeout(timer);if(!options.receiveSnapshots&&!stateRequest&&!inactive())void poll();};
        window.addEventListener('folia-rear-refresh',semanticRefresh);
        const power = (event: Event) => {
            sleeping = (event as CustomEvent<{ sleeping: boolean }>).detail?.sleeping === true;
            // 原生归因要用：轮询消失时区分「自己休眠了（正常）」与「突然失联」。
            trace('surface-power', `sleeping=${sleeping}`);
            refresh();
        };
        window.addEventListener('folia-rear-power', power);
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', refresh);
        start();
        return () => { closed = true; revokeFixedRearReceipt(fixedRear);fixedRear=null; receiver.clear(); endStageBoundary(); lyricAbort?.abort();lyricRequest++; receiveCleanup?.(); cancelStateRequest(); clearTimeout(timer); clearTimeout(lyricRetry); window.removeEventListener('folia-rear-refresh',semanticRefresh);window.removeEventListener('folia-rear-power', power); window.removeEventListener('folia-rear-resync',resync); if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', refresh); if (ownedFont) document.fonts.delete(ownedFont); };
    } };
}
