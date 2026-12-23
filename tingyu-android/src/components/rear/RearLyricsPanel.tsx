import {useRearAod} from '../../services/rearAodRuntime';
import {rearBootTrace} from '../../services/rearBootTrace';
import { useRearStageActive } from '../../hooks/useStageActivity';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ObsBrowserSourceApp from '../obs/ObsBrowserSourceApp';
import {copyFixedRearReceipt} from '../../services/rearFixedStageProjection';
import { createRearLyricsTransport } from '../../services/rearLyricsTransport';
import type { ObsBrowserSourceClock } from '../../types/obsBrowserSource';
import { isRearMachiGestureTarget, isRearMachiPanelTarget } from './rearMachiInteraction';
import { PlayerState, type Theme } from '../../types';
import { SkipBack, SkipForward, Play, Pause } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { subscribeRearStateRelay } from '../../services/rearStateRelay';
import {useRearLayoutEvidence} from '../../hooks/useRearLayoutEvidence';

// src/components/rear/RearLyricsPanel.tsx
// The renderer lays out on the right, but its transitions paint across the full rear iframe.
export default function RearLyricsPanel() {
    const aod=useRearAod();
    const { t } = useTranslation();
    const active = useRearStageActive();
    const [playing, setPlaying] = useState(false);
    const playingRef = useRef(false);
    const [sending, setSending] = useState(false);
    const [controlFailed, setControlFailed] = useState(false);
    const clock = useRef<ObsBrowserSourceClock | null>(null);
    const refreshPausedProgress = useRef<(() => void) | null>(null);
    const bar = useRef<HTMLDivElement>(null), elapsedText = useRef<HTMLSpanElement>(null), durationText = useRef<HTMLSpanElement>(null);
    const hideTimer = useRef(0);
    const [progressVisible, setProgressVisible] = useState(false);
    const [controlsEnabled,setControlsEnabled]=useState(false);
    const controlsAllowed=useRef(false);
    const inputAllowed=useRef(active && !aod);
    inputAllowed.current=active && !aod;
    const [machiMode, setMachiMode] = useState(false);
    const [theme, setTheme] = useState<Theme | null>(null);
    const lyricEvidence=useRef({lines:0,hasTrack:false});
    useRearLayoutEvidence(lyricEvidence);
    const transport = useMemo(() => {
        const source = createRearLyricsTransport(value => {
            clock.current = value;
            refreshPausedProgress.current?.();
            const next = value.playerState === PlayerState.PLAYING;
            if (next !== playingRef.current) { playingRef.current = next; setPlaying(next); }
        }, config => {
            setTheme(config.theme);
            setMachiMode(config.visualizerMode === 'machi');
            controlsAllowed.current=config.rearTapControls!==false;
            setControlsEnabled(controlsAllowed.current);
            lyricEvidence.current={lines:config.lyrics?.lines.length??0,hasTrack:config.hasTrack===true};
            window.dispatchEvent(new Event('folia-rear-content-config'));
        }, true, {
            receiveSnapshots: window.parent !== window ? subscribeRearStateRelay : undefined,
        });
        return { subscribe: (events: Parameters<typeof source.subscribe>[0]) => source.subscribe({ ...events,
            // The outer document draws the selected background once across the whole rear panel.
            config: config => {rearBootTrace('config-received');events.config(copyFixedRearReceipt(config,{ ...config, background: { ...config.background, transparent: true } }));},
        }) };
    }, []);
    const control = async (action: 'previous' | 'play' | 'pause' | 'next') => {
        if (sending) return;
        setSending(true); setControlFailed(false); reveal();
        try {
            const result = await fetch(`/__folia_rear/control?action=${action}`, { method: 'POST', cache: 'no-store' });
            if (!result.ok) throw new Error('Rear control unavailable');
        } catch { setControlFailed(true); }
        finally { window.setTimeout(() => setSending(false), 250); }
    };
    const reveal = useCallback(() => {
        if(!controlsAllowed.current || !inputAllowed.current)return;
        setProgressVisible(true); clearTimeout(hideTimer.current);
        hideTimer.current = window.setTimeout(() => setProgressVisible(false), 2500);
    }, []);
    // 只在真正点按 / 显式 reveal 指令时出现；配置到达、舞台重载都不自动弹，避免“突然冒出的音乐控件”。
    useEffect(()=>{if(!controlsEnabled || !active || aod){clearTimeout(hideTimer.current);setProgressVisible(false);}},[controlsEnabled,active,aod]);
    const configured = useCallback(() => {
        rearBootTrace('configured');
        void fetch('/__folia_rear/ready', { cache: 'no-store' }).catch(() => undefined);
    }, []);
    useEffect(() => {
        rearBootTrace('iframe-mounted');
        document.title = 'Folia Rear Lyrics';
        document.documentElement.dataset.foliaSurface = 'rear-lyrics-panel';
        window.addEventListener('folia-rear-reveal', reveal);
        return () => { clearTimeout(hideTimer.current); window.removeEventListener('folia-rear-reveal', reveal); };
    }, [reveal]);
    useEffect(() => {
        if (aod || !progressVisible || !active) return;
        let frame = 0;
        const format = (time: number) => `${Math.floor(time / 60).toString().padStart(2, '0')}:${Math.floor(time % 60).toString().padStart(2, '0')}`;
        const update = () => {
            const value = clock.current;
            if (value) {
                const advance = value.playerState === PlayerState.PLAYING ? Math.max(0, Date.now() - value.sentAtMs) / 1000 * value.playbackRate : 0;
                const elapsed = Math.min(value.duration || Infinity, Math.max(0, value.currentTime + advance));
                if (bar.current) bar.current.style.transform = `scaleX(${value.duration > 0 ? Math.min(1, elapsed / value.duration) : 0})`;
                if (elapsedText.current) elapsedText.current.textContent = format(elapsed);
                if (durationText.current) durationText.current.textContent = format(value.duration);
            }
            if (playing) frame = requestAnimationFrame(update);
        };
        refreshPausedProgress.current = playing ? null : update;
        update();
        return () => { refreshPausedProgress.current = null; cancelAnimationFrame(frame); };
    }, [progressVisible, active, playing,aod]);
    return <main data-testid="rear-lyrics-panel"
        onPointerDownCapture={event => {
            if (isRearMachiGestureTarget(event.target) || isRearMachiPanelTarget(event.target)) return;
            reveal();
        }}
        onClick={event => {
            // Machi owns pointer movement and cancels any synthetic click after drag or a held pointer.
            // Preserve the configured playback-bar reveal only for a genuine, uncancelled tap.
            if (!isRearMachiPanelTarget(event.target) && isRearMachiGestureTarget(event.target) && !event.defaultPrevented) reveal();
        }}
        style={{ position: 'fixed', inset: 0, isolation: 'isolate', overflow: 'hidden', touchAction: 'none', userSelect: 'none', background: 'transparent' }}>
        <div style={{ position: 'absolute', inset: 0, zIndex: 0, pointerEvents: machiMode && active && !aod ? 'auto' : 'none' }}>
            <ObsBrowserSourceApp transport={transport} onConfigured={configured} />
        </div>
        <div hidden={aod||!controlsEnabled} data-testid="rear-progress" aria-hidden={!progressVisible}
            style={{ position: 'absolute', zIndex: 1, left: '40.6%', right: machiMode ? 'max(6.6%, 60px)' : '6.6%', bottom: 'max(18px, 8%)', opacity: progressVisible ? 1 : 0,
                transition: 'opacity 180ms', pointerEvents: progressVisible ? 'auto' : 'none', color: theme?.primaryColor ?? '#eee' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: machiMode ? 'clamp(6px, 2vmin, 18px)' : 18, flexWrap: machiMode ? 'wrap' : undefined, marginBottom: 7 }}>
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
    </main>;
}
