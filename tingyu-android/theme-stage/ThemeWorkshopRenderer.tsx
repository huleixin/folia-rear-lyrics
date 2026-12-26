import React,{useLayoutEffect,useRef,useState,useMemo} from 'react';
import WorkshopStageRenderer from '@tingyu/components/visualizer/workshop/WorkshopStageRenderer';
import type {VisualizerSharedProps} from '@tingyu/components/visualizer/definition';
import {getRearSafeInset} from '@tingyu/utils/visualizerSurface';
import {lowPowerProps,themePower} from './power';
import {themeBridge,loadThemeWorkshopFont,type StageDelivery} from './transport';
import {verifyThemeWorkshopFont,type ThemeWorkshopSelection} from './workshopDescriptor';
import {createThemeWorkshopFrameDriver} from './workshopFrames';

export function actualWorkshopCanvas(root:HTMLElement,selection:ThemeWorkshopSelection,time?:number):HTMLElement|null {
    for(const c of Array.from(root.querySelectorAll<HTMLElement>('[data-workshop-stage][data-workshop-version]'))){
        if(c.dataset.workshopStage!==selection.descriptor.id||c.dataset.workshopVersion!==String(selection.descriptor.versionCode)||c.dataset.workshopLine===undefined||c instanceof HTMLCanvasElement&&(c.width<=0||c.height<=0)||c.clientWidth<=0||c.clientHeight<=0)continue;
        if(time!==undefined&&(!Number.isFinite(Number(c.dataset.workshopLyricTime))||Math.abs(Number(c.dataset.workshopLyricTime)-time)>.01))continue;
        return c;
    }
    return null;
}
class WorkshopBoundary extends React.Component<React.PropsWithChildren<{onFailure:()=>void}>,{failed:boolean}>{
    state={failed:false};static getDerivedStateFromError(){return{failed:true};}
    componentDidCatch(){this.props.onFailure();}render(){return this.state.failed?null:this.props.children;}
}
export default function ThemeWorkshopRenderer({selection,data,onFailure,...props}:VisualizerSharedProps&{selection:ThemeWorkshopSelection;data:StageDelivery;onFailure:()=>void}){
    const root=useRef<HTMLDivElement>(null),latest=useRef({selection,data,onFailure});latest.current={selection,data,onFailure};
    const [readyKey,setReadyKey]=useState('');
    const driver=useMemo(()=>createThemeWorkshopFrameDriver(()=>themeBridge.workshopCurrent(latest.current.selection.key)),[]);
    useLayoutEffect(()=>()=>driver.dispose(),[driver]);
    const valid=()=>themeBridge.workshopCurrent(selection.key)&&latest.current.selection.key===selection.key;
    const ready=readyKey===selection.key;
    const failed=React.useCallback(()=>{if(themeBridge.workshopCurrent(selection.key)){themeBridge.record('workshop-render-failed',{stageId:selection.descriptor.id,version:selection.descriptor.versionCode});latest.current.onFailure();}},[selection.key]);
    const committed=React.useCallback(()=>{const el=root.current;
        if(!el||!themeBridge.workshopCurrent(selection.key)||latest.current.selection.key!==selection.key||!actualWorkshopCanvas(el,selection))return;
        setReadyKey(selection.key);
    },[selection.key]);
    useLayoutEffect(()=>{
        themeBridge.rendererState({stageMounted:false,layoutStable:false,firstFrame:'waiting',preparingStage:selection.descriptor.id});
        themeBridge.record('workshop-module-request',{stageId:selection.descriptor.id,version:selection.descriptor.versionCode});
        // Native has its own bounded fallback; this ordinary active-browser timeout never schedules frames or display wakes.
        let timer:ReturnType<typeof setTimeout>|undefined;
        const check=()=>{if(timer!==undefined)clearTimeout(timer);timer=undefined;if(!themePower().aod&&!themePower().asleep)timer=setTimeout(()=>{const el=root.current;if(valid()&&el&&!actualWorkshopCanvas(el,selection))failed();},12000);};
        check();window.addEventListener("theme-power",check);return()=>{if(timer!==undefined)clearTimeout(timer);window.removeEventListener("theme-power",check);};
    },[selection.key]);
    useLayoutEffect(()=>{
        if(!ready||!root.current||!valid())return;
        return driver.afterCommit(()=>{
            const el=root.current;if(!el||!valid())return;const c=actualWorkshopCanvas(el,selection),visible=getComputedStyle(el).visibility==='visible';
            if(!c||!visible)return;
            themeBridge.rendererState({renderedStageId:selection.descriptor.id,renderedTransactionId:data.transactionId,stageMounted:true,layoutStable:true,firstFrame:'web-visible; physical-output-unverified',firstFrameGeometry:{width:c.clientWidth,height:c.clientHeight,canvas:c instanceof HTMLCanvasElement?[c.width,c.height]:null,viewport:[innerWidth,innerHeight],dpr:devicePixelRatio},stageId:selection.descriptor.id});
            themeBridge.visibleFrame(data.songId,data.transactionId);
            try{(window as any).maml?.putInt('webReady',1);}catch{}
            themeBridge.record('workshop-first-frame',{stageId:selection.descriptor.id,version:selection.descriptor.versionCode,visible:true,physicalVerified:false});
        });
    },[ready,selection.key,driver]);
    const surfaceKey=`${selection.descriptor.id}:${selection.descriptor.versionCode}`+(selection.descriptor.id==='ext:wjk.sweet-lyrics'?`:${data.songId}`:'');
    const resolved=lowPowerProps({...props,rearSafeArea:props.rearSafeArea??getRearSafeInset()??undefined,background:{...props.background,mode:props.background?.mode??'common'}});
    return <div ref={root} className="theme-slot" data-theme-workshop={selection.descriptor.id} style={{visibility:ready?'visible':'hidden'}}>
        <React.Suspense fallback={null}><WorkshopBoundary key={surfaceKey} onFailure={failed}>
            <WorkshopStageRenderer {...resolved} key={surfaceKey} descriptor={selection.descriptor} enabled={true}
                frameDriver={driver} trackInstance={`${data.owner}:${data.songId}`} duration={data.duration} loadFont={loadThemeWorkshopFont} verifyFont={verifyThemeWorkshopFont}
                onSurfaceReady={committed} onSurfaceError={failed}/>
        </WorkshopBoundary></React.Suspense>
    </div>;
}
