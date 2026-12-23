import { Component, cloneElement, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, lazy, Suspense, type ComponentProps, type ReactElement,type ReactNode } from 'react';
import type { useLyricStageStartup } from '../../hooks/useLyricStageStartup';
import VisualizerRenderer from './VisualizerRenderer';
import { MachiInteractionContext } from './machi/interactionContext';
import { useVisualizerRendererModel } from './useVisualizerRendererModel';
import { reportFrontSceneAction } from '../../services/stageProRuntimeBridge';
import { StageInitialHandoff } from './StageSceneHandoff';
import { diagnosticEvent } from '../../services/diagnostics/diagnosticLog';
import type { VisualizerMode } from '../../types';
import { useWorkshopActive,useWorkshopSnapshot,clearFailedWorkshopStage,retryFrontWorkshopStage } from '../../services/stageWorkshopBridge';
import {sameSongIdentity,projectWorkshopActive} from './workshop/stageContext';
import { usePlaybackStore,selectDisplayDuration } from '../../stores/usePlaybackStore';
import {useStageProRuntimeDocument,getMatchingWorkshopStageOutput} from '../../services/stageProRuntimeBridge';
import {useVisualizerSettingsStore} from '../../stores/useVisualizerSettingsStore';
import {canUseWorkshopTarget} from '../../utils/workshopRandomPool';
import {afterStageDomCommit} from '../../utils/stageSurfaceFrame';
import {isAndroidNativeRuntime} from '../../utils/platform';
const WorkshopStageRenderer=lazy(()=>import('./workshop/WorkshopStageRenderer'));
// A bounded route/state receipt distinguishes a real player frame from editor preview.
// It intentionally omits playback identity, artwork, lyrics and all arbitrary DOM values.
const sceneShiftId='ext:cloudy.huanjing';
function sceneShiftHostFields(covered:boolean,hostEnabled:boolean,scope:'manual'|'song'){
    const raw=document.documentElement.dataset.nativeRoute;
    const nativeRoute=raw==='player'||raw==='stage'||raw==='settings'?raw:'unknown';
    const canvas=document.querySelector<HTMLCanvasElement>('canvas[data-workshop-stage="ext:cloudy.huanjing"]');
    const bounds=canvas?.getBoundingClientRect();
    const style=canvas?getComputedStyle(canvas):null;
    return {id:sceneShiftId,host:'player',preview:false,scope,covered,hostEnabled,documentVisible:!document.hidden,nativeRoute,
        cssVisible:!covered&&!document.hidden&&Boolean(bounds&&bounds.width>0&&bounds.height>0&&style?.visibility==='visible'&&style.display!=='none')};
}
class WorkshopFrontErrorBoundary extends Component<{fallback:ReactNode;onFailure:()=>void;children:ReactNode},{failed:boolean}>{
    state={failed:false};
    static getDerivedStateFromError(){return{failed:true};}
    componentDidCatch(){this.props.onFailure();}
    render(){return this.state.failed?this.props.fallback:this.props.children;}
}

// The main app no longer subscribes to every scene asset, lyric line and tuning just to
// render a library, preferences or minimal player. The existing handoff bounds our lifetime.
export function PlayerScene({inputs, startup, covered}: {
    inputs: Parameters<typeof useVisualizerRendererModel>[0];
    startup: ReturnType<typeof useLyricStageStartup>;
    covered: boolean;
}) {
    const { frontShow, stageHandoffEnabled, waitingForDecision, baseMode, baseTunings, ...model } = useVisualizerRendererModel(inputs);
    // Only this main-player host consumes a native authorized active extension. OBS/TV/theme
    // and the rear snapshot stay on a valid builtin until each host earns capability support.
    const automatic=useStageProRuntimeDocument(({document})=>{const screen=document?.screens?.front;return document?.entitled===true&&document.installed&&screen?.configured===true&&(screen.mode==='smart'||screen.mode==='random');});
    const legacyRandom=useVisualizerSettingsStore(s=>s.randomVisualizerModePerSong);
    const playbackIdentity=inputs.frontStageIdentity;
    const workshopEnabled=!inputs.isObsBrowserSourceRendering&&!inputs.disableFrontStagePro;
    const snapshot=useWorkshopSnapshot(workshopEnabled);
    const override=sameSongIdentity(snapshot.manualOverrides.front,playbackIdentity);
    const director=useStageProRuntimeDocument(({document})=>workshopEnabled&&automatic&&!override?getMatchingWorkshopStageOutput(document,playbackIdentity):null);
    const candidate=useWorkshopActive(workshopEnabled,override?'manual':(automatic||legacyRandom)?'song':'manual',playbackIdentity);
    const expected=director?.workshopStageId;
    // Same native decision receipt contains the already-verified data-only descriptor; no
    // second full catalogue event + activeStage round trip competes with the initial deadline.
    const paired=useMemo(()=>projectWorkshopActive(director?.workshopDescriptor,'front'),[director?.workshopDescriptor]);
    const verifiedPair=workshopEnabled&&automatic&&!override&&paired&&paired.id===expected&&paired.scope==='song'&&sameSongIdentity(paired.songIdentity,playbackIdentity)?paired:null;
    // If the registry has advanced to a known conflicting selection/revocation, refuse any
    // older receipt immediately. A matching independent candidate may carry newer parameters.
    const pairStillAuthorized=verifiedPair&&(!(snapshot.generation>verifiedPair.generation)||
        snapshot.supportedTargets.includes('front')&&snapshot.songSelections.front?.id===verifiedPair.id&&
        sameSongIdentity(snapshot.songSelections.front,playbackIdentity)&&snapshot.installed.some(item=>item.manifest.id===verifiedPair.id&&canUseWorkshopTarget(item,'front')));
    const extension=automatic&&!override?(verifiedPair&&pairStillAuthorized?(candidate&&candidate.id===expected&&candidate.generation>=verifiedPair.generation?candidate:verifiedPair):null):candidate;
    const requestedScope=override?'manual':(automatic||legacyRandom)?'song':'manual';
    const selectedSceneShift=workshopEnabled&&requestedScope==='manual'&&
        (extension?.id===sceneShiftId||(snapshot.frontRequested??snapshot.selections.front)===sceneShiftId);
    const [failedExtension,setFailedExtension]=useState('');
    const [failedDirector,setFailedDirector]=useState('');
    const [manualAttempt,retryManual]=useState(0);
    const [startupFailure,setStartupFailure]=useState('');
    const extIdentity=extension?extension.id+':'+extension.versionCode+':'+extension.generation:'';
    const directorKey=expected?JSON.stringify([director?.trackId,director?.epoch,director?.outputSessionId,director?.sceneId,expected]):'';
    const extTrackIdentity=playbackIdentity?[playbackIdentity.sessionId,playbackIdentity.songKey,playbackIdentity.epoch].join(':'):String(model.seed??'');
    const paintKey=JSON.stringify([extension?.id,extension?.versionCode,extension?.scope,directorKey,extTrackIdentity,manualAttempt]);
    const attemptKey=JSON.stringify([manualAttempt,extTrackIdentity,startup.surfaceRequest]);
    // A failure is scoped to the selected track and explicit native visit, not all future visits.
    const extensionFailureKey=JSON.stringify([extIdentity,attemptKey]);
    const [paintedExtension,setPaintedExtension]=useState<{paintKey:string}|null>(null);
    const failedManual=selectedSceneShift&&(startupFailure===attemptKey||!!extension&&failedExtension===extensionFailureKey);
    const checkingSelection=workshopEnabled&&isAndroidNativeRuntime()&&!snapshot.initialized&&startupFailure!==attemptKey;
    const showExtension=!!extension&&!failedManual&&extensionFailureKey!==failedExtension&&(!directorKey||failedDirector!==directorKey);
    // A descriptor may disappear during a registry/entitlement refresh. The same song and
    // renderer IDs do not prove that the newly mounted Canvas contains the former pixels.
    // Also fence a native revisit or changed clock, without restarting the renderer itself.
    const paintFence=useMemo(()=>showExtension?{paintKey}:null,
        [showExtension,paintKey,extIdentity,covered,startup.surfaceRequest,model.currentTime]);
    const liveExtension=useRef({paintFence,covered});liveExtension.current={paintFence,covered};
    const extensionVisible=showExtension&&paintFence!==null&&
        (paintedExtension===paintFence||covered&&paintedExtension?.paintKey===paintKey);
    const directorPending=stageHandoffEnabled&&!covered&&!!directorKey&&!extension&&failedDirector!==directorKey&&!override;
    const extDuration=usePlaybackStore(extension?selectDisplayDuration:()=>0);
    const sceneShiftRequested=selectedSceneShift||extension?.id===sceneShiftId||expected===sceneShiftId||
        (requestedScope==='manual'?snapshot.selections.front===sceneShiftId:snapshot.songSelections.front?.id===sceneShiftId);
    const sceneShiftVersion=extension?.id===sceneShiftId?extension.versionCode:undefined;
    const sceneShiftFailed=!!extension&&extension.id===sceneShiftId&&(extensionFailureKey===failedExtension||!!directorKey&&failedDirector===directorKey);
    const sceneShiftStatus=sceneShiftRequested?(!workshopEnabled?'disabled':covered?'covered':failedManual?'first-frame-failed':sceneShiftFailed?'fallback':sceneShiftVersion?'mounted':'descriptor-unavailable'):'disabled';
    const lastSceneShiftReceipt=useRef(false);
    useEffect(()=>{
        if(!sceneShiftRequested&&!lastSceneShiftReceipt.current)return;
        lastSceneShiftReceipt.current=sceneShiftRequested;
        diagnosticEvent('ui','info','workshop-front-host',{...sceneShiftHostFields(covered,workshopEnabled,requestedScope),version:sceneShiftVersion,status:sceneShiftStatus});
    },[sceneShiftRequested,sceneShiftStatus,sceneShiftVersion,covered,workshopEnabled,requestedScope]);
    const startedDirector=useRef({key:'',at:0,presented:false});
    if(startedDirector.current.key!==directorKey)startedDirector.current={key:directorKey,at:performance.now(),presented:false};
    const extensionFailure=useCallback(()=>{
        if(!extension||!paintFence||liveExtension.current.paintFence!==paintFence)return;
        diagnosticEvent('ui','warn','workshop-front-render-failed',{id:extension.id,version:extension.versionCode,scope:extension.scope,sceneId:director?.sceneId??null});
        setFailedExtension(extensionFailureKey);
        if(director?.workshopStageId&&director.sceneId&&directorKey&&!override){
            setFailedDirector(directorKey);
            reportFrontSceneAction('show-render-failed',director,{id:director.sceneId,style:director.workshopStageId,positionMs:0},'workshop-render-error',undefined,director.stage);
        }else if(!selectedSceneShift)void clearFailedWorkshopStage(extension);
    },[extension,extensionFailureKey,director,directorKey,override,paintFence,selectedSceneShift]);
    useEffect(()=>{
        if(covered||extensionVisible||failedManual||(!selectedSceneShift&&!checkingSelection))return;
        // End a failed attempt before the native stage entry watchdog. Keep the
        // selected stage so the user can retry without changing their settings.
        const timer=window.setTimeout(()=>{
            diagnosticEvent('ui','warn','workshop-front-start-timeout',{id:sceneShiftId,reason:extension?'first-frame':'selection'});
            setStartupFailure(attemptKey);
        },4500);
        return()=>window.clearTimeout(timer);
    },[covered,extensionVisible,failedManual,selectedSceneShift,checkingSelection,attemptKey,extension?.id]);
    useLayoutEffect(()=>{
        if(failedManual&&!covered)startup.onSurfaceError?.();
    },[failedManual,covered,startup.onSurfaceError]);
    useEffect(()=>{
        if(!directorPending||!director?.sceneId||!expected)return;
        const timer=window.setTimeout(()=>{
            setFailedDirector(directorKey);
            reportFrontSceneAction('show-render-failed',director,{id:director.sceneId!,style:expected,positionMs:0},'decision_delivery_timeout',undefined,director.stage);
        },400);
        return()=>window.clearTimeout(timer);
    },[directorPending,directorKey,expected,director?.sceneId]);
    const extensionReady=useCallback(()=>{
        if(paintFence&&liveExtension.current.paintFence===paintFence&&!liveExtension.current.covered)setPaintedExtension(paintFence);
    },[paintFence]);
    useLayoutEffect(()=>{
        if(!extension||!extensionVisible||covered)return;
        return afterStageDomCommit(()=>{
            if(liveExtension.current.paintFence!==paintFence||liveExtension.current.covered)return;
            if(extension.id===sceneShiftId)diagnosticEvent('ui','info','workshop-front-host',{
                ...sceneShiftHostFields(false,workshopEnabled,extension.scope),version:extension.versionCode,status:'ready'});
            startup.onSurfaceReady?.();
            if(!director?.sceneId||!expected||override||startedDirector.current.key!==directorKey||startedDirector.current.presented)return;
            startedDirector.current.presented=true;
            reportFrontSceneAction('show-render-presented',director,{id:director.sceneId,style:expected,positionMs:0},undefined,Math.round(performance.now()-startedDirector.current.at));
        });
    },[extension,extensionVisible,covered,paintFence,workshopEnabled,startup.onSurfaceReady,director,expected,directorKey,override]);
    const committed = useRef<ReactElement<ComponentProps<typeof StageInitialHandoff>> | null>(null);
    const liveShow = useRef(frontShow);
    useLayoutEffect(() => { liveShow.current = frontShow; }, [frontShow]);
    const onPresented = useCallback((style: VisualizerMode, id: number, elapsedMs: number) => {
        const show = liveShow.current;
        if (!show || show.workshopStageId || show.sceneId !== id || show.stage !== style) return;
        reportFrontSceneAction('show-render-presented', show, { id, style, positionMs: 0 }, undefined, elapsedMs);
        diagnosticEvent('ui', 'info', 'stage-initial-presented', { sceneId: id, style, elapsedMs });
    }, []);
    const onFailure = useCallback((style: VisualizerMode, id: number, reason: string, retainedStyle?: VisualizerMode) => {
        const show = liveShow.current;
        if (!show || show.workshopStageId || show.sceneId !== id || show.stage !== style) return;
        reportFrontSceneAction('show-render-failed', show, { id, style, positionMs: 0 }, reason, undefined, retainedStyle);
        diagnosticEvent('ui', 'warn', 'stage-initial-failed', { sceneId: id, style, reason });
    }, []);
    const scene = <StageInitialHandoff mode={model.mode} baseMode={baseMode} sceneId={frontShow?.workshopStageId?undefined:frontShow?.sceneId}
        active={stageHandoffEnabled && !covered} waitingForDecision={waitingForDecision||directorPending}
        identity={[frontShow?.trackId, frontShow?.epoch, frontShow?.outputSessionId, frontShow?.generation].join(':')}
        onPresented={onPresented} onFailure={onFailure}>
        {(style, preparing) => <VisualizerRenderer {...model} {...(!preparing ? startup : {})}
            mode={style} sceneOwner="player" machiInteractive={model.machiInteractive && !preparing && !covered}
            visualizerTunings={style === model.mode ? model.visualizerTunings : baseTunings}
            stageProModulation={style === model.mode ? model.stageProModulation : undefined}
            stageMusicBinding={!preparing && style === model.mode ? model.stageMusicBinding : undefined}
            onLyricLineSeek={preparing ? undefined : model.onLyricLineSeek}
            onBack={preparing ? undefined : model.onBack}
            onPlayerPanelGuideHotspotChange={preparing ? undefined : model.onPlayerPanelGuideHotspotChange} />}
    </StageInitialHandoff>;
    useLayoutEffect(() => {
        if (!covered) committed.current = scene;
    }, [covered, scene]);
    // Keep the exact frame tree (and its original callback) until the native handoff or expiry.
    const retained = covered && committed.current
        ? cloneElement(committed.current, { active: false })
        : scene;
    const showStatus=!extensionVisible&&(selectedSceneShift||checkingSelection);
    return <MachiInteractionContext.Provider value={!covered&&!extensionVisible&&model.machiInteractive}>
        {!extensionVisible&&!showStatus&&retained}
        {showStatus&&<div role="status" className="absolute inset-0 grid place-content-center gap-3 text-center"
            style={{color:model.theme?.primaryColor}} onClick={event=>event.stopPropagation()}>
            <span>{failedManual?'换景舞台暂未就绪':selectedSceneShift?'正在准备换景舞台…':'正在读取舞台设置…'}</span>
            {failedManual&&<button type="button" className="mx-auto rounded-full border border-current px-4 py-2"
                onClick={()=>{setFailedExtension('');retryManual(attempt=>attempt+1);void retryFrontWorkshopStage();}}>重新加载</button>}
        </div>}
        {showExtension&&extension&&<div className="absolute inset-0" style={{visibility:extensionVisible?'visible':'hidden'}}>
            <WorkshopFrontErrorBoundary key={extension.id+':'+extension.versionCode+':'+extension.scope+':'+manualAttempt} fallback={null} onFailure={extensionFailure}>
                <Suspense fallback={null}>
                    <WorkshopStageRenderer {...model} descriptor={extension} trackInstance={extTrackIdentity}
                        duration={extDuration} enabled={!covered} surfaceRequest={startup.surfaceRequest}
                        onSurfaceReady={extensionReady} onSurfaceError={extensionFailure}/>
                </Suspense>
            </WorkshopFrontErrorBoundary>
        </div>}
    </MachiInteractionContext.Provider>;
}
