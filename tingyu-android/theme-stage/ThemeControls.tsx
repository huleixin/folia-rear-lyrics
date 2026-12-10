import {themePower} from './power';
import React,{useEffect,useRef,useState}from'react';import{SkipBack,SkipForward,Play,Pause}from'lucide-react';import{useTranslation}from'react-i18next';import{themeBridge,type StageDelivery}from'./transport';
export default function ThemeControls({data}:{data:StageDelivery}){
 const{t}=useTranslation(),[progressVisible,setVisible]=useState(false),[sending,setSending]=useState(false),[controlFailed,setFailed]=useState(false);
 const theme=data.config.theme,controlsEnabled=data.config.rearTapControls!==false,aod=themePower().aod,playing=data.playing;const bar=useRef<HTMLDivElement>(null),elapsedText=useRef<HTMLSpanElement>(null),durationText=useRef<HTMLSpanElement>(null),timer=useRef(0);
 useEffect(()=>{const change=()=>{if(themePower().aod||themePower().asleep)setVisible(false);};window.addEventListener('theme-power',change);return()=>window.removeEventListener('theme-power',change);},[]);
 const reveal=()=>{if(!controlsEnabled||themePower().aod||themePower().asleep)return;setVisible(true);clearTimeout(timer.current);timer.current=window.setTimeout(()=>setVisible(false),2500);};
 useEffect(()=>{window.addEventListener('theme-reveal',reveal);return()=>{window.removeEventListener('theme-reveal',reveal);clearTimeout(timer.current);};},[controlsEnabled]);
 const control=async(action:'previous'|'play'|'pause'|'next')=>{if(sending)return;setSending(true);setFailed(false);reveal();try{await themeBridge.command(action);}catch{setFailed(true);}finally{setSending(false);}};
 useEffect(()=>{if(!progressVisible||aod)return;let frame=0;const format=(s:number)=>Math.floor(s/60).toString().padStart(2,'0')+':'+Math.floor(s%60).toString().padStart(2,'0');const tick=()=>{const duration=themeBridge.diagnostics().durationMs||0,pos=themeBridge.diagnostics().positionMs/1000;if(bar.current)bar.current.style.transform='scaleX('+(duration>0?Math.min(1,pos/(duration/1000)):0)+')';if(elapsedText.current)elapsedText.current.textContent=format(pos);if(durationText.current)durationText.current.textContent=format(duration/1000);if(playing)frame=requestAnimationFrame(tick);};tick();return()=>cancelAnimationFrame(frame);},[progressVisible,playing,data,aod]);
 return (<>
        <div hidden={aod||!controlsEnabled} data-testid="rear-progress" aria-hidden={!progressVisible}
            style={{ position: 'absolute', zIndex: 1, left: '40.6%', right: '6.6%', bottom: 'max(18px, 8%)', opacity: progressVisible ? 1 : 0,
                transition: 'opacity 180ms', pointerEvents: progressVisible ? 'auto' : 'none', color: theme?.primaryColor ?? '#eee' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 18, marginBottom: 7 }}>
                {([
                    ['previous', SkipBack, t('ui.previousTrack')], [playing ? 'pause' : 'play', playing ? Pause : Play, playing ? t('mobileLibrary.pause') : t('mobileLibrary.play')],
                    ['next', SkipForward, t('ui.nextTrack')],
                ] as const).map(([action, Icon, label]) => <button key={action} aria-label={label} disabled={sending} tabIndex={progressVisible ? 0 : -1}
                    onClick={() => void control(action)} style={{ width: 32, height: 30, display: 'grid', placeItems: 'center', border: 0, borderRadius: 20, color: 'inherit', background: '#0003' }}>
                    <Icon size={17} fill="currentColor" />
                </button>)}
            </div>
            {controlFailed && <span role="status" style={{ fontSize: 9 }}>{t('search.error')}</span>}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5, fontSize: 'clamp(10px, 2.8vmin, 16px)', fontVariantNumeric: 'tabular-nums' }}>
                <span ref={elapsedText}>00:00</span><span ref={durationText}>00:00</span>
            </div>
            <div style={{ height: 4, borderRadius: 8, background: 'currentColor', opacity: .25 }} />
            <div ref={bar} style={{ position: 'absolute', bottom: 0, width: '100%', height: 4, borderRadius: 8, background: 'currentColor', transformOrigin: 'left', transform: 'scaleX(0)' }} />
        </div>
</>);}
