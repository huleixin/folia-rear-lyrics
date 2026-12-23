import React,{useEffect,useRef,useState,useCallback} from 'react';
import type {VisualizerSharedProps} from '../definition';
import {getRearSafeInset} from '../../../utils/visualizerSurface';
import {isFixedRearReceipt,type FixedRearReceipt} from '../../../services/rearFixedStageProjection';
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
 const [state,setState]=useState<'preparing'|'visible'|'failed'>('preparing'),root=useRef<HTMLDivElement>(null),alive=useRef(true),reported=useRef(false),failed=useRef(false);
 const fail=useCallback(()=>{if(alive.current&&!failed.current){failed.current=true;setState('failed');onError?.();}},[onError]);
 const ready=useCallback(()=>{const c=root.current?.querySelector<HTMLCanvasElement>('canvas[data-fixed-stage]');if(!alive.current||failed.current||reported.current||!isFixedRearReceipt(receipt)||!c||c.dataset.fixedStage!==receipt.mode||c.dataset.fixedLine===undefined||c.width<=0||c.height<=0||c.clientWidth<=0||c.clientHeight<=0)return;reported.current=true;setState('visible');onReady?.();},[receipt,onReady]);
 useEffect(()=>{alive.current=true;const id=window.setTimeout(()=>{if(!reported.current)fail();},4200);return()=>{alive.current=false;clearTimeout(id);};},[receipt.key,fail]);
 if(!isFixedRearReceipt(receipt)||state==='failed')return <>{fallback}</>;
 const Component=components[receipt.mode];return <>{state!=='visible'&&fallback}<div ref={root} data-fixed-rear-mode={receipt.mode} style={{position:'absolute',inset:0,visibility:state==='visible'?'visible':'hidden',pointerEvents:'none'}}>
  <FixedErrorBoundary onError={fail}><React.Suspense fallback={null}><Component {...props} rearSafeArea={props.rearSafeArea??getRearSafeInset()??undefined} onFixedReady={ready} onFixedError={fail}/></React.Suspense></FixedErrorBoundary>
 </div></>;
}