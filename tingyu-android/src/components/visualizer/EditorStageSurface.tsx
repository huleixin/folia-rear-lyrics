import { requestVisualizerAnimationFrame, cancelVisualizerAnimationFrame } from '../../utils/visualizerFrameChannel';
import '../../utils/intlSegmenter';
import '../../i18n/config';
import '../../index.css';
import React, { useCallback, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { useMotionValue } from 'framer-motion';
import { Sparkles } from 'lucide-react';
import { installGlobalVisualizerFrameRateLimiter } from '../../utils/frameRateLimiter';
import { setVisualizerRenderingSuspended } from '../../utils/visualizerFrameChannel';
import { resolveRearReadingBox } from '../../utils/visualizerSurface';
import { VIS_PLAYGROUND_PREVIEW_PLACEHOLDERS } from './PreviewPlaceholder';
import { useVisPlaygroundPreviewPlayback } from './useVisPlaygroundPreviewPlayback';
import { usePreviewLineIndex } from './usePreviewLineIndex';
import { hasVisualizerMode } from './registry';
import VisualizerRenderer from './VisualizerRenderer';
import { shareStageValues, type EditorStageConfig } from './editorStageConfig';
import {projectWorkshopPreview} from './workshop/stageContext';
import {hasDrawableEditorStage} from './editorStageDrawable';
import {loadEditorWorkshopFont} from '../../services/stageWorkshopBridge';
const WorkshopStageRenderer=React.lazy(()=>import('./workshop/WorkshopStageRenderer'));

installGlobalVisualizerFrameRateLimiter(undefined, true);
const root = createRoot(document.getElementById('root')!);
let previous: EditorStageConfig | undefined;
export function suspend(value: boolean) {
    if (value) window.dispatchEvent(new Event('ty-editor-suspend'));
    setVisualizerRenderingSuspended(value);
}

export async function prepare({props}: EditorStageConfig) {
    if (!hasVisualizerMode(props.mode)) throw new Error('Unknown editor stage');
    const families = [props.theme, props.subtitleTheme].flatMap(t => [t?.fontFamily,...(t?.fontFamilyStack ?? [])]);
    if (families.some(name => name?.startsWith('FoliaUploadedLyricsFont_'))) {
        const fonts = await import('../../services/customLyricsFont');
        const stored = await fonts.getStoredUploadedLyricsFont();
        if (stored && families.includes(stored.family)) await fonts.registerUploadedLyricsFont(stored);
    }
}

type SurfaceProps = {config: EditorStageConfig; ticket: number; ready: () => void; failed: () => void};
function EditorStageSurface({config, ticket, ready, failed}: SurfaceProps) {
    const {props, text, paused, rear, live} = config;
    const fixture = VIS_PLAYGROUND_PREVIEW_PLACEHOLDERS[text];
    const workshop=useMemo(()=>projectWorkshopPreview(config.workshopPreview,rear?'rear':'front'),[rear,config.workshopPreview]);
    const currentTime = useMotionValue(0);
    const audioPower = useMotionValue(0.24);
    const bass = useMotionValue(0.18);
    const lowMid = useMotionValue(0.15);
    const mid = useMotionValue(0.12);
    const vocal = useMotionValue(0.2);
    const treble = useMotionValue(0.1);
    const spectrum = useMotionValue(new Uint8Array(64));
    const audioBands = useMemo(() => ({ bass, lowMid, mid, vocal, treble, spectrum }),
        [bass, lowMid, mid, vocal, treble, spectrum]);
    const timeline = useMemo(() => live ? {...fixture, lines:live.lines} : fixture, [fixture, live?.lines]);
    const currentLineIndex = usePreviewLineIndex(currentTime, timeline, props.mode);
    React.useEffect(() => {
        if (!live) return;
        let frame=0;
        const running=live.playing && !paused;
        const tick=()=>{
            currentTime.set(Math.max(0,live.seconds + (running ? Math.max(0,Date.now()-live.clockMs)/1000 : 0)));
            if(running) frame=requestVisualizerAnimationFrame(tick);
        };
        audioPower.set(0);
        bass.set(0); lowMid.set(0); mid.set(0); vocal.set(0); treble.set(0);
        spectrum.set(new Uint8Array(0));
        tick();
        return ()=>cancelVisualizerAnimationFrame(frame);
    },[currentTime,audioPower,bass,lowMid,mid,vocal,treble,spectrum,live?.seconds,live?.clockMs,live?.playing,paused]);
    useVisPlaygroundPreviewPlayback({currentTime, audioPower, ...audioBands, visualizerMode: props.mode,
        loopDuration: fixture.loopDuration, playbackKey: text, isPaused: paused || !!live, isolatedEditor: true});
    // AndroidView can report a non-zero innerHeight while a 100%-height
    // ancestor resolves to zero. Use the measured CSS viewport, never a phone preset.
    const shell = React.useRef<HTMLDivElement>(null);
    React.useLayoutEffect(() => {
        const node = shell.current;
        if (!node) return;
        const resize = () => {
            if (innerWidth > 0 && innerHeight > 0) {
                node.style.width = innerWidth + 'px';
                node.style.height = innerHeight + 'px';
            }
        };
        resize();
        window.addEventListener('resize',resize);
        return () => window.removeEventListener('resize',resize);
    }, []);
    const canvas = React.useRef<HTMLDivElement>(null);
    const [area, setArea] = React.useState<ReturnType<typeof resolveRearReadingBox>>();
    React.useLayoutEffect(() => {
        const node = canvas.current;
        if (!rear || !node) return;
        const measure = () => setArea(resolveRearReadingBox(node.clientWidth, node.clientHeight));
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(node);
        return () => observer.disconnect();
    }, [rear]);
    const pending = React.useRef<AbortController | null>(null);
    React.useLayoutEffect(() => () => pending.current?.abort(), [ticket]);
    const committed = useCallback(async () => {
        const node = canvas.current;
        if (!node || !node.isConnected) return;
        const wait = new AbortController();
        pending.current?.abort();
        pending.current = wait;
        const {signal} = wait;
        const valid = () => !signal.aborted && node.isConnected && node.dataset.request === String(ticket);
        const report = (step: string) => {
            if (location.search === '?trace') console.debug('TY.editor:' + step + ':' + ticket);
        };
        report('committed');
        // A workshop descriptor owns this real surface even when the persisted built-in
        // fallback mode is Hanabi. Its trusted onSurfaceReady is called only after draw;
        // confirm that the exact installed extension/version canvas is still present and
        // measured. Never apply another renderer's structural fence to it.
        const drawable = () => hasDrawableEditorStage(node, props.mode, workshop);
        if (!drawable()) await new Promise<void>(resolve => {
            const check = () => { if (!valid() || drawable()) finish(); };
            const resized = new ResizeObserver(check);
            const attached = new MutationObserver(check);
            function finish() { resized.disconnect(); attached.disconnect(); resolve(); }
            signal.addEventListener('abort',finish,{once:true});
            resized.observe(node);
            attached.observe(node,{subtree:true,childList:true,...(workshop?{attributes:true,attributeFilter:['data-workshop-stage','data-workshop-version','data-workshop-line','width','height']}:{} )});
            check();
        });
        if (!valid()) return;
        report('layout');
        await document.fonts.ready;
        if (!valid()) return;
        report('fonts');
        // Lazy images outside the canvas may never decode while covered.
        await Promise.all(Array.from(node.querySelectorAll('img'), image =>
            image.currentSrc && image.loading !== 'lazy' && !image.complete ?
                image.decode().catch(() => undefined) : undefined));
        if (!valid()) return;
        report('decoded');
        window.requestAnimationFrame(() => {
            if (valid() && drawable()) ready();
        });
    }, [ready, ticket, props.mode, workshop?.id, workshop?.versionCode, workshop?.generation]);

    return <div data-folia-stage-preview="true" ref={shell}
        style={{position:'fixed',left:0,top:0,transform:'translate3d(0,0,0)',
            contain:'layout paint',isolation:'isolate',boxSizing:'border-box'}}
        className="w-full overflow-hidden rounded-[28px] border border-white/10 bg-black/20">
        <div className="absolute left-4 top-4 z-20 inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/25 px-3 py-1.5 text-xs uppercase tracking-[0.22em] backdrop-blur-md" style={{color:'rgba(255,255,255,0.78)'}}>
            <Sparkles size={13} /><span>{config.caption}</span>
        </div>
        <div className="absolute right-4 top-4 z-20 rounded-full border border-white/10 bg-black/25 px-3 py-1.5 text-xs backdrop-blur-md" style={{color:'rgba(255,255,255,0.78)'}}>{config.label}</div>
        <div style={{position:'absolute',inset:0}} data-request={ticket} ref={canvas}>
            {workshop?<React.Suspense fallback={null}>
                <WorkshopStageRenderer {...props} descriptor={workshop} enabled={true} loadFont={loadEditorWorkshopFont}
                    trackInstance={live?.title??text} duration={live?undefined:fixture.loopDuration}
                    currentTime={currentTime} currentLineIndex={currentLineIndex} lines={timeline.lines}
                    audioPower={audioPower} audioBands={audioBands} songTitle={live?.title??fixture.title}
                    paused={paused||(live?!live.playing:false)} surfaceRequest={ticket} onSurfaceReady={committed} onSurfaceError={failed}/>
                </React.Suspense>:(!rear || area) && <VisualizerRenderer {...props} key={props.mode}
                sceneOwner={rear ? 'rear-editor' : 'stage-editor'} rearSafeArea={rear ? area : undefined}
                currentTime={currentTime} currentLineIndex={currentLineIndex} lines={timeline.lines}
                audioPower={audioPower} audioBands={audioBands} songTitle={live?.title ?? fixture.title} coverUrl={live ? live.coverUrl : fixture.coverUrl}
                surfaceRequest={ticket} onSurfaceReady={committed} onSurfaceError={failed}/>}
        </div>
    </div>;
}

export function render(config: EditorStageConfig, ticket: number, ready: () => void, failed: () => void) {
    const shared = previous = previous ? shareStageValues(previous,config) : config;
    React.startTransition(() => root.render(<EditorStageSurface config={shared} ticket={ticket} ready={ready} failed={failed}/>));
}
