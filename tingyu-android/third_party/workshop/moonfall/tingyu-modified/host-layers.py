from pathlib import Path
p=Path(r'C:\Users\DELL\tingyu-workshop-phase2\moonfall\MoonfallStage.tsx')
s=p.read_text(encoding='utf-8-sig')
s=s.replace("import {afterStageDomCommit} from '../../../utils/stageSurfaceFrame';","""import {afterStageDomCommit} from '../../../utils/stageSurfaceFrame';
import VisualizerBackgroundRenderer from '../backgrounds/VisualizerBackgroundRenderer';
import VisualizerSubtitleOverlay from '../VisualizerSubtitleOverlay';
import VisualizerHarmonyOverlay from '../VisualizerHarmonyOverlay';
import {useVisualizerRuntime} from '../runtime';
import {getLineRenderEndTime} from '../../../utils/lyrics/renderHints';""")
s=s.replace("const lyrics=useMemo(()=>projectLyrics(props.lines),[props.lines]);","""const lyrics=useMemo(()=>projectLyrics(props.lines),[props.lines]);
 const {activeLine,recentCompletedLine,nextLines}=useVisualizerRuntime({currentTime:props.currentTime,currentLineIndex:props.currentLineIndex,lines:props.lines,getLineEndTime:getLineRenderEndTime});""")
s=s.replace('(low?.66:1)','(low ? .66 : 1)')
old="""  <div ref={frameHost} style={{position:'absolute',inset:0,overflow:'hidden'}}/>
 </div>;"""
new="""  {options.transparentBackground===true && props.background?.transparent!==true && <div style={{position:'absolute',inset:0,pointerEvents:'none'}}>
    <VisualizerBackgroundRenderer config={props.background} theme={theme} isDaylight={props.isDaylight} coverUrl={props.coverUrl}
      audioPower={props.audioPower} audioBands={props.audioBands} seed={props.seed} staticMode={props.staticMode} paused={props.paused}/>
  </div>}
  <div ref={frameHost} style={{position:'absolute',inset:0,overflow:'hidden'}}/>
  <VisualizerSubtitleOverlay showText={props.showText!==false} activeLine={activeLine} recentCompletedLine={recentCompletedLine} nextLines={nextLines}
    theme={theme} subtitleTheme={props.subtitleTheme} translationFontSize="16px" upcomingFontSize="14px" subtitleFontScale={props.subtitleFontScale}
    isPlayerChromeHidden={props.isPlayerChromeHidden} subtitleOverlayOpacity={props.subtitleOverlayOpacity} subtitleOverlayBackground={props.subtitleOverlayBackground}
    subtitleUpcomingLyricsBlur={props.subtitleUpcomingLyricsBlur} hideTranslationSubtitle={props.hideTranslationSubtitle} showSubtitleTranslation={props.showSubtitleTranslation}
    subtitleContentMode={props.subtitleContentMode} subtitleOverlayLayout={props.subtitleOverlayLayout} rearSafeArea={props.rearSafeArea}/>
  <VisualizerHarmonyOverlay currentTime={props.currentTime} lines={props.lines} showText={props.showText!==false} theme={theme} subtitleTheme={props.subtitleTheme}
    isPlayerChromeHidden={props.isPlayerChromeHidden} hideTranslationSubtitle={props.hideTranslationSubtitle} showSubtitleTranslation={props.showSubtitleTranslation}
    subtitleContentMode={props.subtitleContentMode} showHarmonySubtitle={props.showHarmonySubtitle} harmonySubtitleBackground={props.harmonySubtitleBackground}
    subtitleFontScale={props.subtitleFontScale} rearSafeArea={props.rearSafeArea}/>
 </div>;"""
assert old in s;s=s.replace(old,new)
p.write_text(s,encoding='utf-8')
