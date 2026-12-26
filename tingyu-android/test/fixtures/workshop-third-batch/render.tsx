import React,{Suspense,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {motionValue} from 'framer-motion';
import WorkshopStageRenderer from '../../../src/components/visualizer/workshop/thirdBatch/ThirdBatchStage';
import {projectWorkshopActive,isThirdBatchDescriptor,type ThirdBatchRuntimeDescriptor} from '../../../src/components/visualizer/workshop/stageContext';
import {THIRD_BATCH_SCHEMAS} from '../../../shared/workshopThirdBatch.mjs';
// Silent synthetic layout fixture. No music, remote artwork, saved settings or native mutations.
const query=new URLSearchParams(location.search),slug=query.get('stage')??'cinerama',id='ext:tingyu.'+slug;
const schema=THIRD_BATCH_SCHEMAS[id];if(!schema)throw Error('unknown fixture');
const rear=query.get('target')==='rear',target=rear?'rear':'front';
const settings=Object.fromEntries(schema.settings.map(s=>[s.id,s.default]));
const descriptor=projectWorkshopActive({manifest:{id,versionCode:1,schemaVersion:2,hostApi:2,minAppVersionCode:610,access:'pro',entryType:'declarative-v2',entryPath:'stage.json',targets:['front','rear'],backends:['web'],license:'AGPL-3.0'},stage:{renderer:schema.renderer},parameters:settings,generation:1,scope:'manual'},target);
if(!descriptor||!isThirdBatchDescriptor(descriptor))throw Error('fixture projection rejected');
const clock=motionValue(2.25),zero=motionValue(0),spectrum=motionValue(new Uint8Array(0));
const theme={name:'静默测试',primaryColor:'#F5F6FC',accentColor:'#82BCD2',secondaryColor:'#ABA6DD',backgroundColor:'#101018',fontStyle:'sans',animationIntensity:'normal',fontWeight:600} as const;
const lines=query.has('empty')?[]:[{fullText:'静默布局校验',startTime:0,endTime:5,words:[{text:'静默',startTime:0,endTime:1},{text:'布局',startTime:1,endTime:3},{text:'校验',startTime:3,endTime:5}],translation:'Silent layout check'},
 {fullText:'A second silent fixture',startTime:5,endTime:10,words:[{text:'A ',startTime:5,endTime:6},{text:'second ',startTime:6,endTime:7},{text:'silent ',startTime:7,endTime:8},{text:'fixture',startTime:8,endTime:10}]}];
function Fixture(){
 const [paused,setPaused]=useState(true),[enabled,setEnabled]=useState(true),[transparent,setTransparent]=useState(false);
 Object.assign(window,{workshopFixture:{seek:(t:number)=>clock.set(t),pause:setPaused,enable:setEnabled,transparent:setTransparent}});
 return <Suspense fallback={null}><WorkshopStageRenderer descriptor={{...descriptor!,settings:{...descriptor!.settings,transparentBackground:transparent}} as ThirdBatchRuntimeDescriptor} enabled={enabled} trackInstance="silent-layout-fixture" songTitle="静默歌曲信息" songArtist="布局测试" showText={!query.has('textOff')} currentTime={clock} currentLineIndex={0} lines={lines} theme={theme} audioPower={zero} audioBands={{bass:zero,lowMid:zero,mid:zero,vocal:zero,treble:zero,spectrum}} paused={paused} staticMode={false} rearSafeArea={rear?{left:innerWidth*.24,top:innerHeight*.1,width:innerWidth*.74,height:innerHeight*.8}:undefined} onSurfaceReady={()=>{document.body.dataset.ready='true';}} onSurfaceError={()=>{document.body.dataset.failed='true';}}/></Suspense>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);
