import React,{useMemo,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {motionValue} from 'framer-motion';
import entry from '../../../src/components/visualizer/miro/entry';
const getVisualizerRegistryEntry=(_mode:string)=>entry;
import {normalizeMiroTuning} from '../../../src/components/visualizer/miro/types';
const applyVisualizerTuning=(_mode:string,props:VisualizerSharedProps,tunings:VisualizerSharedProps['visualizerTunings'])=>({...props,miroTuning:normalizeMiroTuning(tunings?.miro)});
import {RearStageReadingProvider} from '../../../src/components/visualizer/RearStageReadingArea';
import type {VisualizerSharedProps} from '../../../src/components/visualizer/definition';
import { DEFAULT_THEME,DAYLIGHT_THEME } from '../../../src/services/baseThemes';
import type {AudioBands, Line} from '../../../src/types';
import { DEFAULT_MIRO_TUNING,mergeMiroTuning,type MiroTuning} from '../../../src/components/visualizer/miro/types';
import './isolated.css';
import i18n from '../../../src/i18n/config';
i18n.changeLanguage('zh-CN');
const params=new URLSearchParams(location.search);
const rear=params.has('rear');
const rawText='纸窗照月色，细雨漫过长街';
const text2='Lanterns drift into evening mist';
const words=(text:string,start:number,end:number)=>Array.from(text).map((text,i,a)=>({text,startTime:start+(end-start)*i/a.length,endTime:start+(end-start)*(i+1)/a.length}));
const original:Line[]=[
    {fullText:rawText,startTime:1,endTime:5,words:words(rawText,1,5),translation:'Moonlight falls softly.',romanization:'Paper window, silver light'},
    {fullText:text2,startTime:5.2,endTime:9.2,words:[],translation:'灯火渐远，薄雾笼罩。',romanization:'Soft evening'},
    {fullText:'下一页',startTime:13,endTime:16,words:words('下一页',13,16)},
];
const next:Line[]=[{fullText:'全新的歌',startTime:1,endTime:8,words:words('全新的歌',1,8)}];
function App(){
    const [light,setLight]=useState(params.has('day'));
    const [lines,setLines]=useState(original);
    const [tuning,setTuning]=useState(DEFAULT_MIRO_TUNING);
    const [paused,setPaused]=useState(true);
    const [visible,setVisible]=useState(true);
    const time=useMemo(()=>motionValue(3.7),[]);
    const power=useMemo(()=>motionValue(120),[]);
    const bands=useMemo(()=>({bass:motionValue(80),lowMid:motionValue(30),mid:motionValue(60),highMid:motionValue(30),treble:motionValue(10),vocal:motionValue(20),spectrum:motionValue(new Uint8Array()),volume:motionValue(120)} as AudioBands),[]);
    const theme={...(light?DAYLIGHT_THEME:DEFAULT_THEME),wordColors:[{word:'月色',color:light?'#bb3300':'#ffe090'}]};
    const Lsp=params.get('rear')==='lsp', topRatio=Lsp ? .19 : .07, bottomRatio=Lsp ? .21 : .07;
    const safe=rear?{left:Math.floor(innerWidth*.42),top:Math.floor(innerHeight*topRatio),width:Math.floor(innerWidth*.54),height:Math.floor(innerHeight*(1-topRatio-bottomRatio))}:undefined;
    Object.assign(window,{miroFixture:{setTime:(value:number)=>time.set(value),power:(v:number)=>power.set(v),setTuning:(patch:Partial<MiroTuning>)=>setTuning(old=>mergeMiroTuning(old,patch)),setLight,
        changeSong:()=>{setLines(next);time.set(3.7);},setPaused,setVisible}});
    const props:VisualizerSharedProps={lines,currentLineIndex:0,currentTime:time,theme,isDaylight:light,audioPower:power,audioBands:bands,songTitle:'Miro / Synthetic Probe',songArtist:'Fixture',visualizerTunings:{miro:tuning},rearSafeArea:safe,showSubtitleTranslation:true,subtitleContentMode:'both',showHarmonySubtitle:false,paused,background:{mode:'common'}};
    const stage=<React.Suspense fallback={null}>{getVisualizerRegistryEntry('miro').render(applyVisualizerTuning('miro',props,props.visualizerTunings))}</React.Suspense>;
    const settings=params.has('settings');
    const registry=getVisualizerRegistryEntry('miro');
    return <div style={{position:'absolute',inset:0,background:'#3b475e'}}>{visible&&(safe?<RearStageReadingProvider area={safe}>{stage}</RearStageReadingProvider>:stage)}
        {settings&&<aside style={{position:'absolute',right:8,top:8,width:280,padding:10,background:'#edf0f4',color:'#202839',borderRadius:12,'--text-primary':'#202839','--text-secondary':'#57637a'} as React.CSSProperties}>
            {registry.renderSettingsPanel?.({t:(key:string)=>i18n.t(key),isDaylight:light,theme,controlCardBg:'#fff',rangeInputClass:'w-full',miroTuning:tuning,onMiroTuningChange:patch=>setTuning(old=>mergeMiroTuning(old,patch))})}
        </aside>}</div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
