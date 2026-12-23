import {rearStageLines} from '@tingyu/utils/rearStagePresentation';
import {requestThemeClock,cancelThemeClock,themePower} from './power';
import 'pixi.js/unsafe-eval';
import { updateHostCadence } from './power';
import React,{useEffect,useRef,useState}from'react';
import {flushSync} from 'react-dom';
import{createRoot}from'react-dom/client';
import{motionValue}from'framer-motion';
import'./generated/i18n';import'@tingyu/index.css';import'./host.css';
import VisualizerRenderer from './adapters/renderer';
import ThemeWorkshopRenderer,{actualWorkshopCanvas} from './ThemeWorkshopRenderer';
import {setVisualizerRenderingSuspended}from'@tingyu/utils/visualizerFrameChannel';
import {themeBridge,type StageDelivery}from'./transport';
import ThemeControls from './ThemeControls';
import {StandbyWallpaper,useWallpaper} from './StandbyWallpaper';
import './aodMetadata';
const time=motionValue(0),power=motionValue(0),spectrum=motionValue(new Uint8Array(0));const bands={bass:motionValue(0),lowMid:motionValue(0),mid:motionValue(0),vocal:motionValue(0),treble:motionValue(0),spectrum};
document.documentElement.dataset.foliaSurface='rear-lyrics-panel';
function App(){const wallpaper=useWallpaper();const[data,setData]=useState<StageDelivery|null>(null),[index,setIndex]=useState(-1);const lineIndex=useRef(-1);const live=useRef(data);live.current=data;
 const [failedWorkshop,setFailedWorkshop]=useState<string|null>(null);
 const failedWorkshopRef=useRef(failedWorkshop);failedWorkshopRef.current=failedWorkshop;
 const sample=(d:StageDelivery)=>{const sec=d.position()/1000;time.set(sec);let lo=0,hi=d.lines.length;while(lo<hi){const mid=(lo+hi)>>>1;if(d.lines[mid].startTime<=sec)lo=mid+1;else hi=mid;}if(lineIndex.current!==lo-1){lineIndex.current=lo-1;setIndex(lo-1);}};
 useEffect(()=>themeBridge.subscribe(d=>{setData(d);if(d){power.set(d.audio.audioPower||0);for(const key of ['bass','lowMid','mid','vocal','treble']as const)bands[key].set(d.audio.bands?.[key]||0);sample(d);}}),[]);
 useEffect(()=>{
  const paint=()=>{
   const d=live.current;
   if(!d?.playing || !themePower().aod)return;
   // Commit the new lyric row before drawing the GPU stage in this native host tick.
   flushSync(()=>sample(d));
   window.dispatchEvent(new Event('theme-aod-paint'));
   themeBridge.frame(time.get()*1000);
   const selection=d.workshop;
   if(!selection || failedWorkshopRef.current===selection.key) themeBridge.nativeStageDrawn(d.transactionId,lineIndex.current);
   else {const root=document.querySelector<HTMLElement>('[data-theme-workshop]');if(root&&themeBridge.workshopCurrent(selection.key)&&actualWorkshopCanvas(root,selection,time.get()))themeBridge.nativeStageDrawn(d.transactionId,lineIndex.current);}
  };
  window.addEventListener('theme-aod-frame',paint);
  return ()=>window.removeEventListener('theme-aod-frame',paint);
 },[]);
 useEffect(()=>{if(!data?.playing)return;let frame=0,wall=Date.now();const tick=()=>{updateHostCadence();if(Date.now()-wall>7000)themeBridge.lifecycle(themePower().aod?'enterAod':'resume-gap');wall=Date.now();if(live.current)sample(live.current);themeBridge.frame(time.get()*1000);frame=requestThemeClock(tick);};frame=requestThemeClock(tick);return()=>cancelThemeClock(frame);},[data?.playing]);
 const displayLines=React.useMemo(()=>data?(data.workshop&&failedWorkshop!==data.workshop.key?data.lines:rearStageLines(data.config?.visualizerMode,data.lines,data.isWordByWord)):[],[data?.config?.visualizerMode,data?.lines,data?.isWordByWord,data?.workshop?.key,failedWorkshop]);
 if(wallpaper)return <StandbyWallpaper spec={wallpaper}/>;
 if(!data||!data.config?.theme)return <div id="theme-standby"/>;
 const c=data.config,mode=c.visualizerMode,selection=data.workshop&&failedWorkshop!==data.workshop.key&&themeBridge.workshopCurrent(data.workshop.key)?data.workshop:null;return <main onPointerDownCapture={()=>window.dispatchEvent(new Event('theme-reveal'))} style={{position:'fixed',inset:0,overflow:'hidden',touchAction:'none',userSelect:'none'}}>
 {selection?<ThemeWorkshopRenderer {...c} selection={selection} data={data} currentTime={time} currentLineIndex={index} lines={displayLines} theme={c.theme} audioPower={power} audioBands={bands} seed={data.songId} coverUrl={data.coverUrl} showText isPlayerChromeHidden isPreviewMode={false} paused={!data.playing} onFailure={()=>setFailedWorkshop(selection.key)}/>
 : <VisualizerRenderer {...c} mode={mode} transactionId={data.transactionId} currentTime={time} currentLineIndex={index} lines={displayLines} theme={c.theme} audioPower={power} audioBands={bands} seed={data.songId} coverUrl={data.coverUrl} showText isPlayerChromeHidden isPreviewMode={false} paused={!data.playing}/>}
 <ThemeControls data={data}/></main>;
}
class Boundary extends React.Component<React.PropsWithChildren,{error:boolean}>{state={error:false};static getDerivedStateFromError(){return{error:true};}componentDidCatch(e:Error){themeBridge.fail('host',e)}render(){return this.state.error?<div id="theme-standby">暂时无法显示，请重新唤醒背屏</div>:this.props.children}}
createRoot(document.getElementById('root')!).render(<Boundary><App/></Boundary>);themeBridge.start();
window.addEventListener('error',e=>themeBridge.fail('script',e.message));window.addEventListener('unhandledrejection',e=>themeBridge.fail('async',e.reason));
