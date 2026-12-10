// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { motionValue } from 'framer-motion';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlayerState, type Line, type LyricData, type Theme } from '@/types';
import { buildDisplayWordsFromLayoutUnits, buildPostLyricLayoutUnits, resolveRenderableLineWords } from '@/utils/lyrics/cjkSemanticLayout';
import { describeLyricsShape } from '@/utils/lyricsDiagnostics';
import { findWordRanges } from '@/components/visualizer/cadenza/cadenzaFragments';
import { useVisualizerRuntime } from '@/components/visualizer/runtime';
import { usePlaybackVisualizerBridge } from '@/hooks/usePlaybackVisualizerBridge';
import { usePlaybackStore } from '@/stores/usePlaybackStore';
import { useAppViewStore } from '@/stores/useAppViewStore';
import { useRearRuntimeStore } from '@/stores/useRearRuntimeStore';
import { currentTime as signalCurrentTime, lyricCurrentTime as signalLyricCurrentTime } from '@/stores/motionSignals';
import ClassicVisualizer from '@/components/visualizer/classic/Visualizer';
import { transformCssForWebView95 } from '../../../dev/build/compatWebView95CssPlugin.mjs';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('react-i18next', async (importOriginal) => {
    const actual = await importOriginal<typeof import('react-i18next')>();
    return {
        ...actual,
        useTranslation: () => ({ t: (key: string) => key }),
    };
});

vi.mock('@/components/visualizer/VisualizerShell', () => ({
    default: ({ children }: { children: React.ReactNode }) => React.createElement('div', { 'data-testid': 'mock-shell' }, children),
}));

vi.mock('@/components/visualizer/VisualizerSubtitleOverlay', () => ({
    default: () => null,
}));

const BASE_THEME: Theme = {
    name: 'Test',
    primaryColor: '#ffffff',
    secondaryColor: '#cccccc',
    accentColor: '#6fe6c3',
    backgroundColor: '#071312',
    animationIntensity: 'calm',
    lyricsIcons: [],
} as unknown as Theme;

const audioBandsMock = {
    bass: motionValue(0),
    lowMid: motionValue(0),
    mid: motionValue(0),
    vocal: motionValue(0),
    treble: motionValue(0),
    spectrum: motionValue(new Uint8Array(0)),
};

afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    usePlaybackStore.setState({ lyrics: null, currentLineIndex: -1, playerState: PlayerState.IDLE });
    useAppViewStore.setState({ view: 'home' });
    useRearRuntimeStore.setState({ enabled: false, sleeping: false });
});

describe('WebView 95 CSS compat transform', () => {
    it('unwraps @layer blocks in order and emits dvh and translate/scale fallbacks', () => {
        const input = [
            '@layer properties{@supports (-webkit-hyphens:none){*,:before,:after{--tw-translate-x:0}}}',
            '@layer theme{:root{--spacing:0.25rem}}',
            '@layer base{body{margin:0}}',
            '@layer components;',
            '@layer utilities{.inset-0{inset:0}.h-screen{height:100dvh}.-translate-x-1\\/2{--tw-translate-x:-50%;translate:var(--tw-translate-x) var(--tw-translate-y)}.scale-105{--tw-scale-x:105%;--tw-scale-y:105%;scale:var(--tw-scale-x) var(--tw-scale-y)}}',
            '@layer folium-mods;',
        ].join('\n');

        const output = transformCssForWebView95(input);
        expect(output).not.toContain('@layer');
        expect(output).toContain('.inset-0');
        expect(output).toContain('height:100vh;height:100dvh');
        expect(output).toContain('@supports not (translate: 0)');
        expect(output).toContain('transform:translate(var(--tw-translate-x, 0), var(--tw-translate-y, 0))');
        expect(output).toContain('@supports not (scale: 1)');
        expect(output).toContain('transform:scale(var(--tw-scale-x, 1), var(--tw-scale-y, 1))');
        expect(output.indexOf('--spacing:0.25rem')).toBeLessThan(output.indexOf('.inset-0'));
    });
});

describe('isWordByWord=true with empty word fragments fallback', () => {
    it('falls back to full line text when words is empty or whitespace-only while keeping real word timing intact', () => {
        const emptyWordsLine: Line = {
            startTime: 10,
            endTime: 15,
            fullText: '我不难过',
            words: [],
        };
        const blankWordsLine: Line = {
            startTime: 16,
            endTime: 20,
            fullText: '这都不是真的',
            words: [{ text: '   ', startTime: 16, endTime: 17 }],
        };
        const krcLyrics: LyricData = {
            lines: [emptyWordsLine, blankWordsLine],
            isWordByWord: true,
        };

        expect(describeLyricsShape(krcLyrics)).toMatchObject({
            lines: 2,
            wordSegments: 0,
            isWordByWord: true,
        });

        expect(resolveRenderableLineWords(emptyWordsLine)).toEqual([
            { text: '我不难过', startTime: 10, endTime: 15 },
        ]);
        expect(resolveRenderableLineWords(blankWordsLine)).toEqual([
            { text: '这都不是真的', startTime: 16, endTime: 20 },
        ]);

        const units = buildPostLyricLayoutUnits(emptyWordsLine, { semantic: true, sticky: true });
        expect(buildDisplayWordsFromLayoutUnits(units).map(w => w.text)).toEqual(['我不难过']);

        const cadenzaRanges = findWordRanges(emptyWordsLine, ['我', '不', '难', '过'], BASE_THEME);
        expect(cadenzaRanges).toHaveLength(1);
        expect(cadenzaRanges[0]?.word.text).toBe('我不难过');

        // Normal word-by-word lyrics retain real per-word tokens.
        const timedLine: Line = {
            startTime: 22,
            endTime: 26,
            fullText: '我不难过',
            words: [
                { text: '我', startTime: 22, endTime: 23 },
                { text: '不', startTime: 23, endTime: 24 },
                { text: '难', startTime: 24, endTime: 25 },
                { text: '过', startTime: 25, endTime: 26 },
            ],
        };
        expect(resolveRenderableLineWords(timedLine)).toBe(timedLine.words);
        const timedUnits = buildPostLyricLayoutUnits(timedLine, { semantic: true, sticky: true });
        expect(buildDisplayWordsFromLayoutUnits(timedUnits)).toEqual(timedLine.words);
    });

    it('renders visible classic stage text for both mount orders and empty-word lines', async () => {
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({
            font: '',
            measureText: (text: string) => ({ width: text.length * 24 }),
        })) as unknown as typeof HTMLCanvasElement.prototype.getContext);
        const lines: Line[] = [
            { startTime: 10, endTime: 15, fullText: '我不难过', words: [] },
            { startTime: 15.5, endTime: 20, fullText: '这都不是真的', words: [] },
        ];
        const mvTime = motionValue(12);
        const host = document.createElement('div');
        document.body.appendChild(host);
        const root = createRoot(host);

        function StageHarness({ stageLines, lineIndex }: { stageLines: Line[]; lineIndex: number }) {
            return React.createElement(ClassicVisualizer, {
                currentTime: mvTime,
                currentLineIndex: lineIndex,
                lines: stageLines,
                theme: BASE_THEME,
                audioPower: motionValue(0),
                audioBands: audioBandsMock,
                showText: true,
                onBack: () => {},
            });
        }

        try {
            // Order 1: Lyrics already ready when stage mounts (even before currentLineIndex syncs from -1).
            await act(async () => root.render(React.createElement(StageHarness, { stageLines: lines, lineIndex: -1 })));
            expect(host.textContent).toContain('我不难过');

            // Advances to second line and stays visible after exit + re-mount.
            await act(async () => {
                mvTime.set(17);
            });
            await act(async () => {
                root.render(React.createElement(StageHarness, { stageLines: lines, lineIndex: 1 }));
            });
            expect(host.textContent).toContain('这都不是真的');

            await act(async () => root.render(null));
            await act(async () => root.render(React.createElement(StageHarness, { stageLines: lines, lineIndex: 1 })));
            expect(host.textContent).toContain('这都不是真的');

            // Order 2: Stage mounts before lyrics arrive, then lyrics arrive later.
            await act(async () => {
                mvTime.set(12);
            });
            await act(async () => root.render(React.createElement(StageHarness, { stageLines: [], lineIndex: -1 })));
            expect(host.textContent).toContain('ui.waitingForMusic');

            await act(async () => root.render(React.createElement(StageHarness, { stageLines: lines, lineIndex: -1 })));
            expect(host.textContent).toContain('我不难过');
        } finally {
            await act(async () => root.unmount());
            host.remove();
        }
    });
});

describe('usePlaybackVisualizerBridge & useVisualizerRuntime mount timing', () => {
    it('syncs currentTime and currentLineIndex when audio is paused and lyrics arrive before or after stage open', async () => {
        vi.useFakeTimers();
        vi.stubGlobal('Capacitor', { getPlatform: () => 'android' });
        vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => window.setTimeout(() => cb(performance.now()), 16));
        vi.stubGlobal('cancelAnimationFrame', clearTimeout);

        const audio = {
            currentTime: 12,
            paused: true,
            ended: false,
            seeking: false,
            readyState: 4,
            playbackRate: 1,
            src: 'https://example.com/song.mp3',
        } as unknown as HTMLAudioElement;
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({
            font: '',
            measureText: (text: string) => ({ width: text.length * 24 }),
        })) as unknown as typeof HTMLCanvasElement.prototype.getContext);
        const lines: Line[] = [
            { startTime: 10, endTime: 15, fullText: '我不难过', words: [] },
        ];
        const params = {
            audioRef: { current: audio },
            analyserRef: { current: null },
            animationFrameRef: { current: 0 },
            effectiveLoopMode: 'off' as const,
            isNowPlayingStageActive: false,
            isPlayerCapStageActive: false,
            stageActiveEntryKind: null,
            stageLyricsSession: null,
            stageLyricsClockRef: { current: { startTimeSec: 0, endTimeSec: 0, baseTimeSec: 0, startedAtMs: null } },
            getSyntheticStageLyricsTime: () => 0,
            syncStageLyricsClock: vi.fn(),
            getNowPlayingDisplayTime: () => 0,
            getPlayerCapDisplayTime: () => 0,
            syncNowPlayingClock: vi.fn(),
            lyricTimelineOffsetMs: 0,
            isTransitionAudible: () => false,
        };

        const runtimeRef: { current: { activeLine: Line | null } | null } = { current: null };
        function Harness() {
            usePlaybackVisualizerBridge(params);
            const storeLyrics = usePlaybackStore(s => s.lyrics);
            const lineIdx = usePlaybackStore(s => s.currentLineIndex);
            runtimeRef.current = useVisualizerRuntime({
                currentTime: signalCurrentTime,
                currentLineIndex: lineIdx,
                lines: storeLyrics?.lines ?? [],
            });
            return null;
        }

        const host = document.createElement('div');
        document.body.appendChild(host);
        const root = createRoot(host);
        try {
            // Stage opens paused with no lyrics yet, then lyrics arrive later.
            usePlaybackStore.setState({ playerState: PlayerState.PAUSED, duration: 298, lyrics: null, currentLineIndex: -1 });
            useAppViewStore.setState({ view: 'player' });
            await act(async () => root.render(React.createElement(Harness)));
            expect(runtimeRef.current?.activeLine).toBeNull();

            await act(async () => usePlaybackStore.setState({ lyrics: { lines, isWordByWord: true } }));
            expect(signalCurrentTime.get()).toBe(12);
            expect(signalLyricCurrentTime.get()).toBe(12);
            expect(usePlaybackStore.getState().currentLineIndex).toBe(0);
            expect(runtimeRef.current?.activeLine?.fullText).toBe('我不难过');
        } finally {
            await act(async () => root.unmount());
            host.remove();
        }
    });
});
