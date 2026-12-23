import { expect, test } from './fixtures';
import { rearStageConfig } from './rearStageFixture';
import type { RearStageProSelection } from '../../src/types/rearStagePro';

// Real app-owned rear document/iframe and actual stage mount. Native state is routed here,
// so these are app-transport presentation assertions, not a Xiaomi or Media3 device test.
for (const gapMs of [650, 1250]) test(`rear automatic boundary keeps the visible stage through a ${gapMs}ms native receipt gap`, async ({page}, info) => {
    await page.setViewportSize({ width: 522, height: 318 });
    const config = { ...rearStageConfig('still'), activePlaybackContext: 'main', staticMode: false, rearQuality: 'eco',
        background: { mode: 'none', transparent: false } };
    let track = { engine: 'media3', songKey: 'qa:one', epoch: 'song-1', outputSessionId: 'session-1',
        sessionId: 'qa-process', eventRevision: 1, positionMs: 8_000, durationMs: 90_000, playing: true, lyric: 'ready@1' };
    const decision = (stage: 'classic' | 'claddagh', id: number): RearStageProSelection =>
        ({ trackId: track.songKey, epoch: track.epoch, outputSessionId: track.outputSessionId, generation: id,
            mode: 'smart', stage, sceneId: id, rhythm: false });
    let receipt = decision('classic', 1);
    let staleProposal = false, holdFirstReceipt = false, firstReadAt = 0;
    const outcomes: object[] = [], presented: object[] = [], errors: string[] = [];
    let reads = 0, aodReads = 0;
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/__folia_rear/**', route => {
        const url = new URL(route.request().url());
        if (url.pathname.endsWith('/state')) {
            reads++;
            if (url.searchParams.get('aod') === '1') aodReads++;
            if (holdFirstReceipt && !firstReadAt) firstReadAt = Date.now();
            const withheld = holdFirstReceipt && Date.now() - firstReadAt < gapMs;
            return route.fulfill({ json: { revision: 6 + track.eventRevision, config: { ...config,
                playbackSongKey: track.songKey, playbackEpoch: track.epoch, playbackSessionId: track.outputSessionId },
                owner: track, track,
                stageProSelection: withheld ? null : staleProposal ? { ...receipt, sceneProposal: { id: 101, style: 'still', positionMs: 8000 }, showSwitch: true } : receipt } });
        }
        if (url.pathname.endsWith('/lyrics')) return route.fulfill({json: {state: 'ready', lines: config.lyrics?.lines ?? []}});
        if (url.pathname.endsWith('/trace')) {
            const event = url.searchParams.get('event');
            if (event === 'stage-scene-outcome' || event === 'stage-scene-presented') {
                const detail = JSON.parse(url.searchParams.get('detail')!);
                (event === 'stage-scene-outcome' ? outcomes : presented).push({
                    ...detail, song: url.searchParams.get('song'), output: url.searchParams.get('outputSessionId'),
                });
                if (gapMs > 950 && event === 'stage-scene-outcome' && detail.reason === 'decision_delivery_timeout'
                    && detail.retainedStyle === 'classic' && detail.id === 2) {
                    // The current native owner accepts the proven retained style as this
                    // song's final fallback. Never ask a new renderer to start.
                    receipt = decision('classic', 3);
                }
            }
        }
        return route.fulfill({json:{}});
    });
    await page.goto('/rear-lyrics.html?safeLeftPx=130&physicalWidthPx=522');
    const frame = page.frameLocator('iframe');
    const visibleScene = frame.locator('[data-stage-scene]:not([data-stage-scene-preparing])');
    const pendingScene = frame.locator('[data-stage-scene-preparing]');
    await expect(visibleScene).toHaveAttribute('data-stage-scene', 'classic');
    await expect.poll(() => presented).toEqual([expect.objectContaining({ id: 1, style: 'classic', song: 'qa:one', output: 'session-1' })]);
    await page.screenshot({path:info.outputPath('rear-first-stage.png')});

    staleProposal = true;
    const after = reads + 3;
    await expect.poll(() => reads).toBeGreaterThanOrEqual(after);
    await expect(visibleScene).toHaveAttribute('data-stage-scene', 'classic');
    await expect(pendingScene).toHaveCount(0);
    expect(presented).toHaveLength(1);

    await page.evaluate(() => window.dispatchEvent(new CustomEvent('folia-rear-mode',{detail:{mode:'AOD',sequence:1}})));
    await expect.poll(() => aodReads).toBeGreaterThan(0);
    await expect(visibleScene).toHaveAttribute('data-stage-scene', 'classic');
    const beforeTrackTwo = aodReads;
    await page.evaluate(() => {
        const child = document.querySelector('iframe')?.contentDocument;
        const seen: string[] = [];
        const observer = new MutationObserver(() => {
            const mode = child?.querySelector('[data-stage-scene]:not([data-stage-scene-preparing])')?.getAttribute('data-stage-scene');
            if (mode && seen.at(-1) !== mode) seen.push(mode);
        });
        observer.observe(child!.documentElement, { subtree: true, attributes: true, childList: true });
        (window as Window & { rearObservedBoundary?: string[] }).rearObservedBoundary = seen;
    });
    holdFirstReceipt = true;
    track = { ...track, songKey: 'qa:two', epoch: 'song-2', positionMs: 200, eventRevision: 2 };
    receipt = decision('claddagh', 2);
    staleProposal = false;
    await expect.poll(() => aodReads).toBeGreaterThan(beforeTrackTwo);
    const fallback = gapMs > 950;
    const finalStyle = fallback ? 'classic' : 'claddagh';
    const finalId = fallback ? 3 : 2;
    await expect.poll(() => presented).toContainEqual(expect.objectContaining({ id: finalId, style: finalStyle, song: 'qa:two', output: 'session-1' }));
    await expect(visibleScene).toHaveAttribute('data-stage-scene', finalStyle);
    await expect(pendingScene).toHaveCount(0);
    expect(presented).toHaveLength(2);
    const observed = await page.evaluate(() => (window as Window & { rearObservedBoundary?: string[] }).rearObservedBoundary);
    expect(observed).not.toContain('still');
    if (fallback) {
        expect(observed).not.toContain('claddagh');
        expect(outcomes).toEqual([expect.objectContaining({ id: 2, style: 'claddagh', retainedStyle: 'classic', reason: 'decision_delivery_timeout' })]);
    } else {
        expect(observed).toContain('claddagh');
        expect(outcomes).toEqual([]);
    }
    expect(errors).toEqual([]);
});
