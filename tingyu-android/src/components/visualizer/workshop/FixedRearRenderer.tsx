import React,{useEffect,useRef,useState,useCallback} from 'react';
import type {VisualizerSharedProps} from '../definition';
import type {SecondBatchId} from './stageContext';
import type {ThirdBatchId} from './thirdBatch/loaders';
import {getRearSafeInset} from '../../../utils/visualizerSurface';
import {isFixedRearReceipt,type FixedRearReceipt} from '../../../services/rearFixedStageProjection';
const SecondBatch=React.lazy(()=>import('./secondBatch/SecondBatchStage').then(m=>({default:m.FixedSecondBatch})));
const ThirdBatch=React.lazy(()=>import('./thirdBatch/FixedThirdBatch'));
const thirdIds={'workshop-cinerama-fixed':'ext:tingyu.cinerama','workshop-huayu-fixed':'ext:tingyu.huayu','workshop-wave-light-fixed':'ext:tingyu.wave-light','workshop-visualizer-jump-fixed':'ext:tingyu.visualizer-jump','workshop-zhaixing-fixed':'ext:tingyu.zhaixing','workshop-cocteau-dreams-fixed':'ext:tingyu.cocteau-dreams','workshop-letterpress-fixed':'ext:tingyu.letterpress','workshop-stellar-stub-fixed':'ext:tingyu.stellar-stub','workshop-sandglint-fixed':'ext:tingyu.sandglint','workshop-lizi-665-color-gazette-fixed':'ext:tingyu.lizi-665-color-gazette','workshop-lizi-663-spring-verse-fixed':'ext:tingyu.lizi-663-spring-verse','workshop-lizi-664-deep-specimen-fixed':'ext:tingyu.lizi-664-deep-specimen'} as const;
const secondIds={ 'workshop-hz52-fixed':'ext:tingyu.hz52','workshop-iron-time-fixed':'ext:tingyu.iron-time','workshop-word-tide-fixed':'ext:tingyu.word-tide','workshop-vinyl-fixed':'ext:tingyu.vinyl','workshop-hz52-v2-fixed':'ext:tingyu.hz52','workshop-iron-time-v2-fixed':'ext:tingyu.iron-time','workshop-word-tide-v2-fixed':'ext:tingyu.word-tide','workshop-vinyl-v2-fixed':'ext:tingyu.vinyl'} as const;
const components={
 'workshop-scene-shift-fixed':React.lazy(()=>import('./FixedSceneShiftStage')),
 'workshop-pixel-journey-fixed':React.lazy(()=>import('./FixedPixelJourneyStage')),
 'workshop-moonfall-fixed':React.lazy(()=>import('./FixedMoonfallStage')),
 'workshop-sweet-lyrics-fixed':React.lazy(()=>import('./FixedSweetLyricsStage')),
};
class FixedErrorBoundary extends React.Component<React.PropsWithChildren<{onError:()=>void}>,{failed:boolean}>{
 state={failed:false};static getDerivedStateFromError(){return{failed:true};}componentDidCatch(){this.props.onError();}render(){return this.state.failed?null:this.props.children;}
}
/** This is a local ordinary-painter path. No Workshop RuntimeDescriptor or native protocol receipt. */
export default function FixedRearRenderer({receipt,props,fallback,onReady,onError}:{receipt:FixedRearReceipt;props:VisualizerSharedProps;fallback:React.ReactNode;onReady?:()=>void;onError?:()=>void}){
 const [state,setState]=useState<'preparing'|'visible'|'failed'>('preparing'),root=useRef<HTMLDivElement>(null),alive=useRef(true),reported=useRef(false),notified=useRef(false),failed=useRef(false);
 const fail=useCallback(()=>{if(alive.current&&!failed.current){failed.current=true;setState('failed');onError?.();}},[onError]);
 const ready=useCallback(()=>{const c=root.current?.querySelector<HTMLElement>('[data-fixed-stage]');if(!alive.current||failed.current||reported.current||!isFixedRearReceipt(receipt)||!c||c.dataset.fixedStage!==receipt.mode||c.dataset.fixedLine===undefined||c instanceof HTMLCanvasElement&&(c.width<=0||c.height<=0)||c.clientWidth<=0||c.clientHeight<=0)return;reported.current=true;setState('visible');},[receipt]);
 // Publish actual surface readiness after the visible DOM state has committed.
 useEffect(()=>{if(state==='visible'&&!notified.current&&isFixedRearReceipt(receipt)){notified.current=true;onReady?.();}},[state,receipt,onReady]);
 useEffect(()=>{alive.current=true;const id=window.setTimeout(()=>{if(!reported.current)fail();},4200);return()=>{alive.current=false;clearTimeout(id);};},[receipt.key,fail]);
 if(!isFixedRearReceipt(receipt)||state==='failed')return <>{fallback}</>;
 const id=secondIds[receipt.mode as keyof typeof secondIds] as SecondBatchId|undefined;
 const thirdId=thirdIds[receipt.mode as keyof typeof thirdIds] as ThirdBatchId|undefined;
 const Component=components[receipt.mode as keyof typeof components];return <><div ref={root} data-fixed-rear-mode={receipt.mode} style={{position:'absolute',inset:0,visibility:state==='visible'?'visible':'hidden',pointerEvents:'none'}}>
  <FixedErrorBoundary onError={fail}><React.Suspense fallback={null}>{thirdId?<ThirdBatch {...props} id={thirdId} mode={receipt.mode} rearSafeArea={props.rearSafeArea??getRearSafeInset()??undefined} onFixedReady={ready} onFixedError={fail}/>:id?<SecondBatch {...props} id={id} mode={receipt.mode} rearSafeArea={props.rearSafeArea??getRearSafeInset()??undefined} onFixedReady={ready} onFixedError={fail}/>:<Component {...props} rearSafeArea={props.rearSafeArea??getRearSafeInset()??undefined} onFixedReady={ready} onFixedError={fail}/>}</React.Suspense></FixedErrorBoundary>
 </div></>;
}
