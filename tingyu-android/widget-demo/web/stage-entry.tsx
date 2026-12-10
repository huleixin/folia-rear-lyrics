import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { motionValue } from 'framer-motion';
import 'pixi.js/unsafe-eval';
import '../generated/i18n';
import '@tingyu/index.css';
import './stage.css';
import { DEFAULT_LUMIERE_TUNING, PlayerState, type Line } from '@tingyu/types';
import { DEFAULT_THEME } from '@tingyu/services/baseThemes';
import { rearStageLines } from '@tingyu/utils/rearStagePresentation';
import { setVisualizerRenderingSuspended } from '@tingyu/utils/visualizerFrameChannel';
import { setRearQuality } from '@tingyu/utils/stagePowerPolicy';
import { createRearClockSynchronizer } from '@tingyu/utils/rearLyricsClock';
import { resolveObsBrowserSourceClockTime } from '@tingyu/utils/obsBrowserSource';
import type { RearLyricsClock } from '@tingyu/types/rearLyricsClock';
import { defaultStage, host, nextStage, observeVisibility, readCover, readLyrics, readState, report, selectStage,
    selectionStamp, stageName, type Snapshot } from './bridge';
import { loopDuration, loopLines, loopTitle } from './fixture';
import Stage, { type DemoStageId } from './Stage';

// Only line boundaries and transport state update React. Motion values carry the continuous clock.
document.documentElement.dataset.foliaSurface = 'rear-lyrics-panel';
const url = new URL(location.href);
if (url.searchParams.get('safeLeftPx') !== '0') {
    url.searchParams.set('safeLeftPx', '0');
    history.replaceState(null, '', url);
}
setRearQuality('max');
const time = motionValue(0);
const power = motionValue(0);
const audioBands = { bass: motionValue(0), lowMid: motionValue(0), mid: motionValue(0),
    vocal: motionValue(0), treble: motionValue(0), spectrum: motionValue(new Uint8Array()) };
const gold = { ...DEFAULT_THEME, backgroundColor: '#100b08', primaryColor: '#ffefcc',
    accentColor: '#efa954', secondaryColor: '#9c744c', fontStyle: 'serif' as const };
const goldTuning = { ...DEFAULT_LUMIERE_TUNING, themeColorMix: 0 };
// This seed selects the original vertical optics for each shot of the packaged lyric fixture.
const goldSeed = 'tingyu-dark-gold-61';
const background = { mode: 'common' as const };
const NO_LINES: Line[] = [];
const boot: Snapshot = { stage: defaultStage, source: 'loop', stamp: 0, loopMs: 0 };

function lineAt(lines: Line[], time: number) {
    let left = 0, right = lines.length;
    while (left < right) {
        const mid = (left + right) >>> 1;
        if (lines[mid].startTime <= time) left = mid + 1;
        else right = mid;
    }
    return left - 1;
}

function Widget() {
    const state = useRef(boot);
    const anchor = useRef(performance.now());
    const clockSync = useMemo(createRearClockSynchronizer, []);
    const liveClock = useRef<RearLyricsClock | null>(null);
    const [stage, setStage] = useState(defaultStage);
    const chosen = useRef(defaultStage);
    const pendingSelection = useRef(0);
    const [visible, setVisible] = useState(!document.hidden);
    const [connected, setConnected] = useState(host !== 'desktop');
    const [display, setDisplay] = useState({ source: 'loop', title: loopTitle, artist: '', playing: true, identity: 'loop' });
    const [documentLyrics, setLyrics] = useState({ identity: 'loop', lines: loopLines, word: true, state: 'ready' });
    const [cover, setCover] = useState<{ identity: string; url: string } | null>(null);
    const [index, setIndex] = useState(0);
    const currentIndex = useRef(0);
    const [announcement, announce] = useState(0);
    const [failure, setFailure] = useState('');
    const latestLyric = useRef('');
    const lyricRequest = useRef<AbortController | null>(null);
    const latestCover = useRef('');
    const coverRequest = useRef<AbortController | null>(null);

    const pick = (id: string) => {
        if (id === chosen.current) return;
        chosen.current = id;
        setStage(id);
        announce(number => number + 1);
    };

    useEffect(() => observeVisibility(setVisible), []);
    useEffect(() => {
        setVisualizerRenderingSuspended(!visible);
        if (!visible) return;
        let alive = true;
        let timer = 0;
        const refresh = async () => {
            try {
                const snapshot = await readState();
                if (!alive) return;
                setConnected(true);
                setFailure('');
                if (snapshot.stamp >= pendingSelection.current) pick(snapshot.stage);
                const identity = snapshot.source === 'loop' ? 'loop' : JSON.stringify([snapshot.song, snapshot.epoch]);
                const lyricIdentity = JSON.stringify([identity, snapshot.lyricRevision]);
                const coverIdentity = JSON.stringify([identity, snapshot.coverRevision]);
                state.current = snapshot;
                anchor.current = performance.now();
                if (snapshot.source === 'live') {
                    liveClock.current = clockSync.accept({
                        timelineId: identity, discontinuity: String(snapshot.clockRevision ?? ''),
                        currentTime: (snapshot.positionMs ?? 0) / 1000, duration: (snapshot.durationMs ?? 0) / 1000,
                        sentAtMs: snapshot.capturedWallMs ?? Date.now(), playbackRate: snapshot.rate ?? 1,
                        playerState: snapshot.playing ? PlayerState.PLAYING : PlayerState.PAUSED,
                    });
                } else liveClock.current = null;
                const current = { source: snapshot.source, identity, title: snapshot.title ?? loopTitle,
                    artist: snapshot.artist ?? '', playing: snapshot.source === 'loop' || Boolean(snapshot.playing) };
                setDisplay(previous => previous.identity === current.identity && previous.title === current.title
                    && previous.artist === current.artist && previous.playing === current.playing ? previous : current);
                if (latestLyric.current !== lyricIdentity) {
                    latestLyric.current = lyricIdentity;
                    lyricRequest.current?.abort();
                    if (snapshot.source === 'loop') {
                        setLyrics({ identity, lines: loopLines, word: true, state: 'ready' });
                    } else {
                        const controller = new AbortController();
                        lyricRequest.current = controller;
                        setLyrics(previous => previous.identity === identity && (snapshot.lyricChunks ?? 0) > 0
                            ? previous : { identity, lines: NO_LINES, word: false, state: snapshot.lyricState ?? '' });
                        void readLyrics(snapshot, controller.signal).then(result => {
                            if (!alive || controller.signal.aborted) return;
                            if (result) setLyrics({ identity, lines: result.lines ?? NO_LINES, word: result.isWordByWord,
                                state: snapshot.lyricState ?? '' });
                            else if (snapshot.lyricChunks) latestLyric.current = '';
                        }, () => { if (alive && !controller.signal.aborted) latestLyric.current = ''; });
                    }
                }
                if (latestCover.current !== coverIdentity) {
                    latestCover.current = coverIdentity;
                    coverRequest.current?.abort();
                    if (!snapshot.coverChunks) setCover(null);
                    else {
                        const controller = new AbortController();
                        coverRequest.current = controller;
                        void readCover(snapshot, controller.signal).then(blob => {
                            if (!alive || controller.signal.aborted) return;
                            if (blob) setCover({ identity, url: URL.createObjectURL(blob) });
                            else latestCover.current = '';
                        }, () => { if (alive && !controller.signal.aborted) latestCover.current = ''; });
                    }
                }
            } catch (error) {
                if (alive) {
                    setFailure(String(error));
                    if (host === 'desktop') setConnected(false);
                }
            } finally {
                if (alive) timer = window.setTimeout(refresh, 300);
            }
        };
        void refresh();
        return () => {
            alive = false;
            clearTimeout(timer);
            lyricRequest.current?.abort();
            coverRequest.current?.abort();
            latestLyric.current = '';
            latestCover.current = '';
        };
    }, [visible, clockSync]);
    useEffect(() => () => { if (cover) URL.revokeObjectURL(cover.url); }, [cover]);

    const rawLines = documentLyrics.identity === display.identity ? documentLyrics.lines : NO_LINES;
    const lines = useMemo(() => rearStageLines(stage as DemoStageId, rawLines, documentLyrics.word),
        [stage, rawLines, documentLyrics.word]);
    const clockLines = useRef(lines);
    clockLines.current = lines;
    useEffect(() => {
        if (!visible) return;
        let frame = 0;
        const tick = (now: number) => {
            const snapshot = state.current;
            const elapsed = Math.max(0, now - anchor.current);
            const current = snapshot.source === 'loop' ? (snapshot.loopMs / 1000 + elapsed / 1000) % loopDuration
                : resolveObsBrowserSourceClockTime(liveClock.current);
            time.set(current);
            const next = lineAt(clockLines.current, current);
            if (next !== currentIndex.current) {
                currentIndex.current = next;
                setIndex(next);
            }
            frame = requestAnimationFrame(tick);
        };
        tick(performance.now());
        return () => cancelAnimationFrame(frame);
    }, [visible]);

    const step = () => {
        const id = nextStage(chosen.current);
        const stamp = selectionStamp();
        pendingSelection.current = stamp;
        pick(id);
        void selectStage(id, stamp).then(result => {
            if (pendingSelection.current !== stamp) return;
            pendingSelection.current = 0;
            pick(result.stage);
        }, error => {
            if (pendingSelection.current !== stamp) return;
            pendingSelection.current = 0;
            setFailure(String(error));
        });
    };

    const absent = display.source === 'live' && !rawLines.length;
    return <main className="widget" aria-label={stageName(stage)}>
        {visible && connected && <Stage key={stage} mode={stage as DemoStageId} currentTime={time}
            currentLineIndex={index} lines={lines} theme={stage === defaultStage ? gold : DEFAULT_THEME}
            lumiereTuning={stage === defaultStage ? goldTuning : undefined} background={background}
            audioPower={power} audioBands={audioBands} seed={display.identity === 'loop' ? goldSeed : display.identity}
            coverUrl={cover?.identity === display.identity ? cover.url : undefined}
            songTitle={display.title} songArtist={display.artist} paused={!display.playing} showText
            isPlayerChromeHidden onReport={(status, detail) => { void report(stage, status, detail).catch(() => {}); }} />}
        <button className="widget-next" onClick={step} disabled={!connected}>切换舞台</button>
        {announcement > 0 && <div key={announcement} className="widget-label" role="status">{stageName(stage)}</div>}
        {(failure || absent) && <p className="widget-note" role="status">
            {failure || (display.title ? `歌词状态 · ${documentLyrics.state || '等待逐字数据'}` : '请先在 Demo 播放器播放')}
        </p>}
    </main>;
}

createRoot(document.getElementById('root')!).render(<Widget />);
