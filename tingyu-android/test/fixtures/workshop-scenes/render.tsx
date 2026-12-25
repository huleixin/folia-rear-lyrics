import React,{Suspense} from 'react';
import {createRoot} from 'react-dom/client';
import {motionValue} from 'framer-motion';
import WorkshopGeometryStage from '../../../src/components/visualizer/workshop/WorkshopGeometryStage';
import {projectWorkshopActive,isGeometryDescriptor} from '../../../src/components/visualizer/workshop/stageContext';
import {projectRearWorkshopDescriptor} from '../../../src/services/rearWorkshopProjection';
import aurora from './aurora.stage.json';
import auroraManifest from './aurora.manifest.json';
import sunset from './sunset.stage.json';
import sunsetManifest from './sunset.manifest.json';
// render.tsx - offline browser fixture of actual WorkshopStageRenderer; no application mutation.
const params=new URLSearchParams(location.search),rear=params.get('target')==='rear',isSunset=params.get('scene')==='sunset';
const raw={manifest:isSunset?sunsetManifest:auroraManifest,stage:isSunset?sunset:aurora,parameters:{scale:1,showLyrics:true,audioReactive:true},generation:1,scope:'manual'};
const descriptor=rear?projectRearWorkshopDescriptor(raw,null,true):projectWorkshopActive(raw,'front');
if(!descriptor||!isGeometryDescriptor(descriptor))throw Error('Fixture rejected');
const clock=motionValue(2),power=motionValue(0),band=motionValue(0);
const bands={bass:band,lowMid:band,mid:band,vocal:band,treble:band,spectrum:motionValue(new Uint8Array(0))};
const theme={name:'Fixture',primaryColor:'#FFFFFF',secondaryColor:'#CDDFFF',accentColor:'#68AABB',backgroundColor:'#101010',fontStyle:'sans',animationIntensity:'normal'} as const;
const lines=[{fullText:'Silent test fixture',startTime:0,endTime:8,words:[{text:'Silent ',startTime:0,endTime:1},{text:'test ',startTime:1,endTime:3},{text:'fixture',startTime:3,endTime:8}]}];
createRoot(document.getElementById('root')!).render(<Suspense fallback={null}><WorkshopGeometryStage descriptor={descriptor} enabled trackInstance="fixture" currentTime={clock} currentLineIndex={0} lines={lines} theme={theme} audioPower={power} audioBands={bands} paused={true} staticMode={false} rearSafeArea={rear?{left:Math.round(innerWidth*.26),top:Math.round(innerHeight*.12),width:Math.round(innerWidth*.72),height:Math.round(innerHeight*.76)}:undefined}
 onSurfaceReady={()=>{document.body.dataset.ready='true';}} onSurfaceError={()=>{document.body.dataset.failed='true';}}/></Suspense>);
