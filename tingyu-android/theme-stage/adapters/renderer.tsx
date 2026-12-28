import {rearStagePresentation,useRearEffectScale} from '@tingyu/utils/rearStagePresentation';
import {applyVisualizerTuning} from '@tingyu/components/visualizer/tuningRegistry';
import VisualizerHarmonyOverlay from '@tingyu/components/visualizer/VisualizerHarmonyOverlay';
import {RearStageReadingProvider} from '@tingyu/components/visualizer/RearStageReadingArea';
import {getRearSafeInset} from '@tingyu/utils/visualizerSurface';
import React, {useLayoutEffect,useRef,useState} from 'react';
import {themeBridge} from '../transport';
import type {VisualizerSharedProps} from '@tingyu/components/visualizer/definition';
import {loaders} from '../generated/stage-loaders';
import {watchQuality} from '@tingyu/utils/stageQualityMonitor';
import {getRearQuality} from '@tingyu/utils/stagePowerPolicy';
import {lowPowerProps} from '../power';
import {subscribeStagePowerPolicy,getStagePowerPolicy} from '@tingyu/utils/stagePowerPolicy';
const stages=Object.fromEntries(Object.entries(loaders).map(([k,load])=>[k,React.lazy(async()=>{const mod=await load();return {default:(p:any)=>mod.default(p)};})])) as any;
(window as any).themeRuntimeError=(label:string,error:unknown)=>themeBridge.fail(label,error);
class StageBoundary extends React.Component<React.PropsWithChildren<{mode:string}>,{error:string|null}>{
 state={error:null as string|null};static getDerivedStateFromError(e:Error){return{error:String(e)}}
 componentDidCatch(e:Error){themeBridge.fail('stage:'+this.props.mode,e)}
 render(){return this.state.error?<div data-stage-error>{this.state.error}</div>:this.props.children}
}
export default function VisualizerRenderer({mode,transactionId,...props}:VisualizerSharedProps&{mode:keyof typeof loaders;transactionId:string}){
 const policy=React.useSyncExternalStore(subscribeStagePowerPolicy,getStagePowerPolicy,getStagePowerPolicy);
 const quality=React.useSyncExternalStore(subscribeStagePowerPolicy,getRearQuality,getRearQuality);
 const effectScale=useRearEffectScale(mode,quality);
 React.useEffect(()=>{
   if(quality==='auto' && policy.mode==='NORMAL' && !props.paused && !props.staticMode)
     return watchQuality(mode, (props as any).visualizerFrameRate ?? 60);
 },[quality,policy.mode,mode,props.paused,props.staticMode,(props as any).visualizerFrameRate]);
 const [selected,setSelected]=useState<keyof typeof loaders|null>(null),[ready,setReady]=useState(false);
 const slot=useRef<HTMLDivElement>(null),frozen=useRef<HTMLDivElement>(null),generation=useRef(0);
 useLayoutEffect(()=>{
  themeBridge.record('module-request',{transactionId,stageId:mode});
  const id=++generation.current;let cancelled=false;
  void Promise.all([loaders[mode](),document.fonts.ready]).then(()=>{
   if(cancelled||id!==generation.current)return;
   themeBridge.record('module-loaded',{transactionId,stageId:mode});
   const old=slot.current;
   if(old&&frozen.current&&ready){
    old.querySelectorAll('[data-theme-runtime]').forEach(e=>e.dispatchEvent(new Event('theme-freeze')));
    const clone=old.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('*').forEach(e=>(e as HTMLElement).style.animationPlayState='paused');
    const source=old.querySelectorAll('canvas');clone.querySelectorAll('canvas').forEach((c,i)=>{try{c.getContext('2d')?.drawImage(source[i],0,0)}catch{}});
    clone.style.visibility='visible';frozen.current.replaceChildren(clone);
   }
   themeBridge.rendererState({layoutStable:false,stageMounted:false,firstFrame:'waiting',preparingStage:mode});setReady(false);setSelected(mode);
  }).catch(e=>themeBridge.fail('module:'+mode,e));
  return()=>{cancelled=true;};
 },[mode]);
 useLayoutEffect(()=>{
  if(!selected||selected!==mode||!slot.current)return;
  let frame=0,stable=0,last='',disposed=false;const start=performance.now();
  themeBridge.record('layout-before',{transactionId,stageId:selected,viewport:[innerWidth,innerHeight],dpr:devicePixelRatio});
  const check=()=>{
   const el=slot.current;if(disposed||!el)return;
   const rect=el.getBoundingClientRect(),canvases=[...el.querySelectorAll('canvas')];
   const pixi=['hanabi','lumiere','sonnet','tempera','tune'].includes(selected);
   const runtimeReady=String(selected)==='miro'?!!el.querySelector('[data-miro-ready="true"]'):!pixi||!!el.querySelector('[data-theme-runtime="ready"]');
   const fits=[...el.querySelectorAll('[data-rear-fitted-content] > div')].map(e=>getComputedStyle(e).transform);
   const signature=JSON.stringify([rect.width,rect.height,canvases.map(c=>[c.width,c.height]),fits]);
   stable=signature===last?stable+1:0;last=signature;
   if(el.querySelector('[data-stage-error]'))return;
   if(rect.width>0&&rect.height>0&&document.fonts.status==='loaded'&&runtimeReady&&stable>=2&&el.childElementCount){
    setReady(true);frozen.current?.replaceChildren();try{(window as any).maml?.putInt('webReady',1);}catch{}
    themeBridge.rendererState({renderedTransactionId:transactionId,renderedStageId:selected,stageMounted:true,layoutStable:true,stageId:selected,firstFrameGeometry:{width:rect.width,height:rect.height,viewport:[innerWidth,innerHeight],document:[document.documentElement.clientWidth,document.documentElement.clientHeight],dpr:devicePixelRatio,rootFont:getComputedStyle(document.documentElement).fontSize,safeInset:getRearSafeInset(),lyricsFontScale:props.lyricsFontScale??1,fittedTransforms:fits},firstFrame:'DOM/canvas ready; physical pixels unverified'});
    themeBridge.record('layout-stable',{transactionId,stageId:selected,signature,prepareMs:performance.now()-start});
    frame=requestAnimationFrame(()=>{
     if(disposed||!slot.current)return;const root=slot.current,css=getComputedStyle(root),box=root.getBoundingClientRect();
     const ranges=[...root.querySelectorAll('span')].filter(e=>e.textContent?.trim()&&e.getBoundingClientRect().width>0&&getComputedStyle(e).opacity!=='0').length;
     const pixelEvidence=[...root.querySelectorAll('[data-theme-gpu]')].map(e=>(e as HTMLElement).dataset.themeGpu);
     const visible=css.visibility==='visible'&&box.width>0&&box.height>0;
     if (visible) themeBridge.visibleFrame(String(props.seed ?? ''),transactionId);
     themeBridge.rendererState({firstFrame:visible?'web-visible; physical-output-unverified':'not-visible',visibleTextNodes:ranges,pixelEvidence});
     themeBridge.record('first-frame-output',{transactionId,stageId:selected,visible,dimensions:[box.width,box.height],visibleTextNodes:ranges,pixelEvidence,physicalVerified:false});
    });return;
   }
   if(performance.now()-start>12000){themeBridge.fail('layout:'+selected,Error('readiness budget exceeded; runtime='+runtimeReady));return;}
   frame=requestAnimationFrame(check);
  };frame=requestAnimationFrame(check);return()=>{disposed=true;cancelAnimationFrame(frame);};
 },[selected,mode,props.seed,transactionId]);
 const Component=selected?stages[selected]:null;const resolved=lowPowerProps(rearStagePresentation(mode,applyVisualizerTuning(mode as any,{...props,background:{...props.background,mode:props.background?.mode??'common'}},props.visualizerTunings),quality,effectScale));const rearSafe=resolved.rearSafeArea??getRearSafeInset();const stageContent=Component?<><Component {...resolved}/><VisualizerHarmonyOverlay {...resolved} showText={resolved.showText??true}/></>:null;
 return <><div ref={frozen} className="theme-frozen"/><div ref={slot} className="theme-slot" style={{visibility:ready?'visible':'hidden'}}><React.Suspense fallback={null}>{Component&&<StageBoundary key={selected} mode={selected!}>{rearSafe&&['nebbia','machi','metaphor','miro'].includes(mode)?<RearStageReadingProvider area={rearSafe}>{stageContent}</RearStageReadingProvider>:stageContent}</StageBoundary>}</React.Suspense></div></>;
}
