import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { useEffect, useRef, useState } from 'react';
import { getFoliaNative } from '../platform/foliaNative';
import type { ObsBrowserSourceConfig } from '../types/obsBrowserSource';
import { buildObsBrowserSourceConfigSignature, resolveObsBrowserSourceCoverUrl } from '../utils/obsBrowserSource';
import { resolveRearUploadedFont } from '../services/rearLyricsFont';
import { useTypographySettingsStore } from '../stores/useTypographySettingsStore';

type TvState = { active?: boolean; phase?: string };
type TvPlugin = {
    getTvCastState(): Promise<TvState>;
    publishTvStageConfig(payload: Record<string, unknown>): Promise<{accepted?: boolean}>;
    addListener(event: 'tvCastStateChanged', cb: (state: TvState) => void): Promise<PluginListenerHandle>;
};

/** A TV renderer gets only presentation data. The stream/clock/audio originate from the native cast session. */
export function useTvCastPublisher(config: ObsBrowserSourceConfig, sourceCover: string | null, duration: number, offset: number) {
    const [active, setActive] = useState(false);
    const uploaded = useTypographySettingsStore(s => s.lyricsCustomFont);
    const published = useRef('');
    const generation = useRef(0);
    useEffect(() => {
        if (Capacitor.getPlatform() !== 'android') return;
        const plugin = getFoliaNative<TvPlugin>();
        let closed = false, handle: PluginListenerHandle | undefined;
        const apply = (state: TvState) => { if (!closed) setActive(state.active === true); };
        // Subscribe first, then get current state. A late snapshot may not override a newer event.
        let seenEvent = false;
        void plugin.addListener('tvCastStateChanged', state => { seenEvent = true; apply(state); }).then(value => {
            if (closed) void value.remove();
            else { handle = value; void plugin.getTvCastState().then(state => { if (!seenEvent) apply(state); }).catch(() => {}); }
        }).catch(() => {});
        return () => { closed = true; void handle?.remove(); };
    }, []);

    useEffect(() => {
        const token = ++generation.current;
        if (!active) { published.current = ''; return; }
        const plugin = getFoliaNative<TvPlugin>();
        const safeCover = async () => {
            if (!sourceCover || (!sourceCover.startsWith('blob:') && !sourceCover.startsWith('data:'))) return null;
            try {
                const local = await resolveObsBrowserSourceCoverUrl(sourceCover);
                return local?.startsWith('data:image/') && local.length <= 2_500_000 ? local : null;
            } catch { return null; }
        };
        const send = async () => {
            // Never publish provider URLs or authorization state to a different document.
            const [cover, font] = await Promise.all([
                safeCover(),
                uploaded?.source === 'uploaded' && uploaded.fontId ? resolveRearUploadedFont(uploaded.fontId).catch(() => null) : Promise.resolve(null),
            ]);
            if (token !== generation.current) return;
            const presentation = {
                ...config, coverUrl: cover,
                background: config.background ? { ...config.background, transparent: false } : undefined,
                transparentBackground: false, visualizerFrameRate: 30 as const,
                tvUploadedFont: font && font.url.length <= 6_000_000 ? font : null,
                tvFallbackMode: config.visualizerMode,
            };
            const signature = buildObsBrowserSourceConfigSignature(presentation) + ':' + duration + ':' + offset;
            if (published.current === signature) return;
            for (let attempt = 0; attempt < 3 && token === generation.current; attempt++) {
                try {
                    const reply = await plugin.publishTvStageConfig({ config: presentation, duration, lyricOffsetMs: offset });
                    if (reply.accepted === true) {
                        if (token === generation.current) published.current = signature;
                        break;
                    }
                } catch { /* No authority to start or keep a failed cast session from web code. */ }
                if (attempt < 2) await new Promise<void>(resolve => setTimeout(resolve, 300 * (attempt + 1)));
            }
        };
        // Media playback state changes don't trigger a new fetch of already resolved data.
        void send();
        return () => { generation.current++; };
    }, [active, config, sourceCover, duration, offset, uploaded]);
}