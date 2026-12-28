import { afterEach, expect, it, vi } from 'vitest';
import { resolveRearRandomVisualizer } from '@/services/rearRandomVisualizer';
import { resolveRearStageConfig, validateRearAppearance } from '@/services/rearStageAppearance';
import { pickSongVisualizerMode } from '@/utils/randomVisualizerModes';
import { eligibleWorkshopIds,readRearWorkshopPool,mergeRearWorkshopPool,splitRearWorkshopPool,splitFrontWorkshopPool } from '@/utils/workshopRandomPool';
import { createRearLyricsTransport } from '@/services/rearLyricsTransport';
import {FOURTH_BATCH_SCHEMAS} from '../../../shared/workshopThirdBatch.mjs';
import type { ObsBrowserSourceConfig } from '@/types/obsBrowserSource';

// test/unit/services/rearRandomVisualizer.test.ts
const front = { hasTrack: true, playbackSongKey: 'qq:A', song: { id: 'A', name: 'A' }, visualizerMode: 'classic',
    theme: { name: 'Front' }, randomVisualizer: { enabled: true, modes: ['classic', 'hanabi'], seed: 'shared', initialSongKey: 'qq:A' },
    lyrics: { lines: [] } } as unknown as ObsBrowserSourceConfig;
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('waits for a different song, chooses only eligible styles, and cannot re-randomize on seek or reconnect', () => {
    expect(resolveRearRandomVisualizer(front)).toBe(front);
    for (let i = 0; i < 30; i++) {
        const song = { ...front, playbackSongKey: `qq:${i}` };
        const chosen = resolveRearRandomVisualizer(song);
        expect(front.randomVisualizer!.modes).toContain(chosen.visualizerMode);
        expect(chosen.visualizerMode).toBe(pickSongVisualizerMode(front.randomVisualizer!.modes, song.playbackSongKey, 'shared'));
        expect(resolveRearRandomVisualizer({ ...chosen, updatedAt: Date.now() + 5000 }).visualizerMode).toBe(chosen.visualizerMode);
    }
});

it('restores independent random rules without overriding live song identity or writing front settings', () => {
    const rear = validateRearAppearance({ version: 1, mode: 'independent', profile: {
        visual: { ...front, visualizerMode: 'monet', randomVisualizer: { ...front.randomVisualizer, modes: ['hanabi'], initialSongKey: 'qq:A' } }, font: null,
    } });
    const selected = resolveRearRandomVisualizer(resolveRearStageConfig({ ...front, playbackSongKey: 'qq:B' }, rear));
    expect(selected.visualizerMode).toBe('hanabi'); expect(selected.playbackSongKey).toBe('qq:B');
    expect(front.visualizerMode).toBe('classic'); expect(front.randomVisualizer!.modes).toEqual(['classic', 'hanabi']);
    expect(rear.profile!.visual).not.toHaveProperty('playbackSongKey');
});

it('switches style from the native track while the foreground publisher is frozen, then survives late config updates', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout, clearTimeout,location:new URL('https://rear.folia.local/') }));
    vi.stubGlobal('Image', function () { return { set src(_value: string) {} }; });
    const state = { revision: 1, config: { ...front, randomVisualizer: { ...front.randomVisualizer, modes: ['hanabi'] } },
        clock: { currentTime: 120, duration: 120, playerState: 'PLAYING', playbackRate: 1, sentAtMs: Date.now() - 60000 },
        track: { songKey: 'qq:B', epoch: 'B#2', title: 'B', positionMs: 2000, durationMs: 100000, playing: true } };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({ ok: true, json: async () => url.includes('/lyrics') ? { state: 'ready', lines: [] } : state })));
    const config = vi.fn();
    const stop = createRearLyricsTransport(() => {}, () => {}, false).subscribe({ config, clock: vi.fn(), audio: vi.fn(), connected: vi.fn() });
    await vi.advanceTimersByTimeAsync(300);
    expect(config.mock.lastCall![0]).toMatchObject({ playbackSongKey: 'qq:B', visualizerMode: 'hanabi' });
    state.revision++;
    await vi.advanceTimersByTimeAsync(1000);
    expect(config.mock.lastCall![0]).toMatchObject({ playbackSongKey: 'qq:B', visualizerMode: 'hanabi' });
    stop();
});

it('honors the native selection receipt instead of making a second random choice',()=>{
    const config={...front,playbackSongKey:'qq:B',visualizerMode:'classic' as const,randomVisualizerSongKey:'qq:B',randomVisualizerSelectedMode:'hanabi' as const};
    expect(resolveRearRandomVisualizer(config).visualizerMode).toBe('hanabi');
    expect(resolveRearRandomVisualizer({...config,randomVisualizerSongKey:'qq:old',randomVisualizerSelectedMode:'monet'}).visualizerMode).toBe(pickSongVisualizerMode(front.randomVisualizer!.modes,'qq:B','shared'));
});

it('keeps the native free-random receipt for the current track after a pool edit', () => {
    const config = { ...front, playbackSongKey: 'qq:B', randomVisualizerSongKey: 'qq:B',
        randomVisualizerSelectedMode: 'hanabi' as const,
        randomVisualizer: { ...front.randomVisualizer!, modes: ['classic' as const] } };
    expect(resolveRearRandomVisualizer(config).visualizerMode).toBe('hanabi');
});

it('keeps rear extension intent independent, default-all dynamic, and legacy custom pools unchanged',()=>{
    const a='ext:tingyu.cinerama',b='ext:local.future',hidden='ext:local.hidden';
    const rows=[
        {available:true,manifest:{id:a,targets:['front','rear']},availability:{front:{canUse:true},rear:{canUse:true}}},
        {available:true,manifest:{id:b,targets:['rear']},availability:{rear:{canUse:true}}},
        {available:true,manifest:{id:hidden,targets:['front','rear']},availability:{front:{canUse:true},rear:{canUse:false}}},
    ];
    const eligible=eligibleWorkshopIds(rows,'rear');
    expect(eligible).toEqual([a,b]);expect(eligibleWorkshopIds(rows,'front')).toEqual([a,hidden]);
    expect(readRearWorkshopPool(undefined,eligible)).toEqual([a,b]);
    expect(readRearWorkshopPool({},eligible)).toEqual([]);
    expect(readRearWorkshopPool({workshopDefaultAll:true},eligible)).toEqual([a,b]);
    expect(readRearWorkshopPool({workshopExtensionIds:[a,hidden]},eligible)).toEqual([a]);
    expect(mergeRearWorkshopPool({workshopExtensionIds:[a,hidden]},[b],eligible,false,true)).toEqual(
        {workshopDefaultAll:false,workshopExtensionIds:[b,hidden],workshopOnly:true});
    expect(mergeRearWorkshopPool({},eligible,eligible,true)).toEqual({workshopDefaultAll:true,workshopExtensionIds:[],workshopOnly:false});
    expect(mergeRearWorkshopPool({workshopOnly:true,workshopExtensionIds:[a]},[],[],true)).toEqual({workshopDefaultAll:false,workshopExtensionIds:[a],workshopOnly:false});
    // Only the rear pool can omit ordinary styles; native fallback builtins remain separate.
    expect(splitRearWorkshopPool([a,b],['classic'],eligible)).toEqual({builtins:[],extensions:[a,b]});
    expect(splitFrontWorkshopPool([a,b],['classic'],eligible)).toBeNull();
    expect(splitRearWorkshopPool([hidden],['classic'],eligible)).toBeNull();
});

it('restores rear-only extension pool safely without copying it into the front profile',()=>{
    const a='ext:tingyu.cinerama';
    const rear=validateRearAppearance({version:1,mode:'independent',profile:{visual:{
        ...front,randomVisualizer:{...front.randomVisualizer,modes:['monet'],seed:'rear-seed',workshopOnly:true,
            workshopExtensionIds:[a,a,'file:secret','ext:b/invalid','workshop-spoof-fixed']}
    },font:null}});
    expect(rear.profile!.visual.randomVisualizer).toMatchObject({workshopOnly:true,workshopExtensionIds:[a],modes:['monet']});
    const published=resolveRearStageConfig(front,rear);
    expect(published.randomVisualizer).toMatchObject({seed:'rear-seed:rear',workshopOnly:true,workshopExtensionIds:[a]});
    expect(front.randomVisualizer).not.toHaveProperty('workshopExtensionIds');
    expect(resolveRearStageConfig(front,{...rear,mode:'follow'})).toBe(front);
});


it('discovers all six new fixed resources without hard-coding a random pool and isolates revoked rear eligibility',()=>{
 const ids=Object.keys(FOURTH_BATCH_SCHEMAS);
 const rows=ids.map(id=>({available:true,manifest:{id,targets:['front','rear']},availability:{front:{canUse:true},rear:{canUse:true}}}));
 expect(ids).toHaveLength(6);
 expect(readRearWorkshopPool({workshopDefaultAll:true},eligibleWorkshopIds(rows,'rear'))).toEqual(ids);
 const frontOnly=ids.slice(0,2),rearOnly=ids.slice(2,4);
 expect(readRearWorkshopPool({workshopExtensionIds:rearOnly},eligibleWorkshopIds(rows,'rear'))).toEqual(rearOnly);
 rows[2].availability.rear.canUse=false;
 expect(eligibleWorkshopIds(rows,'front')).toEqual(ids);
 expect(readRearWorkshopPool({workshopExtensionIds:rearOnly},eligibleWorkshopIds(rows,'rear'))).toEqual([rearOnly[1]]);
 expect(splitFrontWorkshopPool(['classic',...frontOnly],['classic'],eligibleWorkshopIds(rows,'front'))).toEqual({builtins:['classic'],extensions:frontOnly});
});
