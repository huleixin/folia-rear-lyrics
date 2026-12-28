import React,{Suspense,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {motionValue} from 'framer-motion';
import WorkshopStageRenderer from '../../../src/components/visualizer/workshop/thirdBatch/ThirdBatchStage';
import FixedThirdBatch from '../../../src/components/visualizer/workshop/thirdBatch/FixedThirdBatch';
import type {ThirdBatchId} from '../../../src/components/visualizer/workshop/thirdBatch/loaders';
import {projectWorkshopActive,isThirdBatchDescriptor,type ThirdBatchRuntimeDescriptor} from '../../../src/components/visualizer/workshop/stageContext';
import {THIRD_BATCH_SCHEMAS,thirdBatchMinHost} from '../../../shared/workshopThirdBatch.mjs';
// Silent synthetic layout fixture. No music, remote artwork, saved settings or native mutations.
const query=new URLSearchParams(location.search),slug=query.get('stage')??'cinerama',id='ext:tingyu.'+slug;
const schema=THIRD_BATCH_SCHEMAS[id];if(!schema)throw Error('unknown fixture');
const lsp=query.get('host')==='lsp',rear=lsp||query.get('target')==='rear',target=rear?'rear':'front';
const settings=Object.fromEntries(schema.settings.map(s=>[s.id,s.default]));
if(slug==='cinerama'&&['bands','frame'].includes(query.get('marquee')??''))Object.assign(settings,{marquee:query.get('marquee'),heroWeight:1,smallWeight:0,ribbonWeight:0});
const descriptor=projectWorkshopActive({manifest:{id,versionCode:1,schemaVersion:2,hostApi:2,minAppVersionCode:thirdBatchMinHost(id),access:'pro',entryType:'declarative-v2',entryPath:'stage.json',targets:['front','rear'],backends:['web'],license:'AGPL-3.0'},stage:{renderer:schema.renderer},parameters:settings,generation:1,scope:'manual'},target);
if(!descriptor||!isThirdBatchDescriptor(descriptor))throw Error('fixture projection rejected');
const clock=motionValue(2.25),zero=motionValue(0),spectrum=motionValue(new Uint8Array(0));
let nextFrame=0;const pending=new Map<number,(time:number)=>void>();
const frameDriver={visible:()=>true,schedule:(fn:(time:number)=>void)=>{const id=++nextFrame;pending.set(id,fn);return id;},cancel:(id:number)=>{pending.delete(id);},afterCommit:(fn:()=>void)=>{fn();return()=>{};}};
const step=(time:number)=>{clock.set(time);const callbacks=[...pending.values()];pending.clear();callbacks.forEach(fn=>fn(performance.now()));};
const theme={name:'静默测试',primaryColor:'#F5F6FC',accentColor:'#82BCD2',secondaryColor:'#ABA6DD',backgroundColor:'#101018',fontStyle:'sans',animationIntensity:'normal',fontWeight:600} as const;
const lines=query.has('empty')?[]:[{fullText:'静默布局校验',startTime:0,endTime:5,words:[{text:'静默',startTime:0,endTime:1},{text:'布局',startTime:1,endTime:3},{text:'校验',startTime:3,endTime:5}],translation:'Silent layout check'},
 {fullText:'A second silent fixture',startTime:5,endTime:10,words:[{text:'A ',startTime:5,endTime:6},{text:'second ',startTime:6,endTime:7},{text:'silent ',startTime:7,endTime:8},{text:'fixture',startTime:8,endTime:10}]}];
function Fixture(){
 const [paused,setPaused]=useState(true),[enabled,setEnabled]=useState(true),[transparent,setTransparent]=useState(false);
 const [lyricMode,setLyricMode]=useState(query.has('late')?'empty':'full'),[colors,setColors]=useState('hexDark'),[fontScale,setFontScale]=useState(1);
 const [revision,setRevision]=useState(0),[backdrop,setBackdrop]=useState(query.get('backdrop')??'none');
 const background=backdrop==='latent'?{mode:'latent' as const,transparent:false}:backdrop==='inherited'?{mode:'latent' as const,transparent:true}:backdrop==='common'?{mode:'common' as const,transparent:false}:undefined;
 Object.assign(window,{workshopFixture:{backdrop:setBackdrop,seek:(t:number)=>clock.set(t),step,pause:setPaused,enable:setEnabled,transparent:setTransparent,lyrics:setLyricMode,colors:setColors,font:setFontScale,refresh:()=>setRevision(v=>v+1)}});
 const ready=()=>{document.body.dataset.ready='true';},error=()=>{document.body.dataset.failed='true';};
 const fixtureLines=query.has('long')?lines.map((line,i)=>{const text=i?'A longer silent layout fixture for the camera and clock boundaries':'这是一段用于检查相机与时钟避让的静默布局文字';return {...line,fullText:text,words:[{text,startTime:line.startTime,endTime:line.endTime}]};}):lines;
 const actualTheme=colors==='rgbDark'?{...theme,backgroundColor:'rgb(16 16 24)',primaryColor:'#292536'}:colors==='light'?{...theme,backgroundColor:'#f5f3ed',primaryColor:'#252336'}:colors==='washedLight'?{...theme,backgroundColor:'rgb(250 250 254)',primaryColor:'#f8f8ff'}:theme;
 const shared={enabled,background,trackInstance:'silent-layout-fixture',seed:'silent-layout-fixture',songTitle:'静默歌曲信息',songArtist:'布局测试',showText:!query.has('textOff'),currentTime:clock,currentLineIndex:0,lines:lyricMode==='empty'?[]:revision?fixtureLines.map(line=>({...line,words:line.words.map(word=>({...word}))})):fixtureLines,theme:actualTheme,lyricsFontScale:fontScale,frameDriver:query.has('manual')?frameDriver:undefined,audioPower:zero,audioBands:{bass:zero,lowMid:zero,mid:zero,vocal:zero,treble:zero,spectrum},paused,staticMode:false,rearSafeArea:rear?{left:innerWidth*.28,top:innerHeight*.025,width:innerWidth*.70,height:innerHeight*.95}:undefined};
 return <><div aria-hidden data-fixture-inherited-backdrop style={{position:'absolute',inset:0,background:'linear-gradient(120deg,#453720,#c9a063 55%,#6d412c)',display:backdrop==='inherited'?'block':'none'}}/>
 <Suspense fallback={null}>{lsp?<FixedThirdBatch {...shared} id={id as ThirdBatchId} mode={'workshop-'+slug+'-fixed'} onFixedReady={ready} onFixedError={error}/>:<WorkshopStageRenderer {...shared} descriptor={{...descriptor!,settings:{...descriptor!.settings,transparentBackground:transparent}} as ThirdBatchRuntimeDescriptor} onSurfaceReady={ready} onSurfaceError={error}/>}</Suspense></>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);
