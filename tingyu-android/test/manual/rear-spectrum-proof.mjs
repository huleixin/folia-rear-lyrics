import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { chromium } from 'playwright';

// Exercise the packaged rear page, outer/inner relay and real renderer. The Android endpoint and
// its timebase are deliberately substituted; do not count these clips as physical display proof.
const [siteArg, pcmArg, outArg] = process.argv.slice(2);
if (!siteArg || !pcmArg || !outArg) {
    throw new Error('Usage: node test/manual/rear-spectrum-proof.mjs <packaged-web-root> <pcm-feature-csv> <output-dir>');
}
const site = resolve(siteArg), out = resolve(outArg);
const styles = (process.env.REAR_QA_STYLES ??
    'tune,hanabi,claddagh,classic,nebbia,pendolo,monet,cadenza,diorama,lumiere,tempera,machi,fume,tilt,sonnet,metaphor,partita,cappella,still').split(',');
const strengths = (process.env.REAR_QA_STRENGTHS ?? 'balanced').split(',');
const sizes = (process.env.REAR_QA_SIZE ?? '600x360').split('x').map(Number);
const eco = process.env.REAR_QA_ECO === '1';
const baseline = process.env.REAR_QA_BASELINE === '1';
const lifecycle = process.env.REAR_QA_LIFECYCLE === '1';
const boundaryGap = Math.max(0, Number(process.env.REAR_QA_BOUNDARY_GAP ?? 0));
const freeBase = process.env.REAR_QA_BASE_STAGE;
const points = readFileSync(pcmArg, 'utf8').trim().split(/\r?\n/).slice(1).map((line, sequence) => {
    const [time, phase, intensity, , , rms, shortEnergy, longEnergy, low, mid, high, transient] = line.split(',');
    return { positionMs: Math.round(+time * 1000), sequence, phase, intensity: +intensity,
        rms: +rms, shortEnergy: +shortEnergy, longEnergy: +longEnergy, low: +low, mid: +mid, high: +high, transient: +transient };
});
const first = points[0].positionMs;
const interval = points[1].positionMs - first;
const frames = (process.env.REAR_QA_CAPTURE_FRAMES ?? "1200,2800,4100,5300,6440,8100,9400").split(",").map(Number);
const mime = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html',
    '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml',
    '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
const server = createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const filename = resolve(join(site, pathname));
    if (!filename.startsWith(site + sep) || !existsSync(filename) || !statSync(filename).isFile()) {
        res.writeHead(404).end(); return;
    }
    res.setHeader('content-type', mime[extname(filename)] ?? 'application/octet-stream');
    createReadStream(filename).pipe(res);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const theme = { name: 'Midnight Default', backgroundColor: '#09090b', primaryColor: '#f4f4f5',
    accentColor: '#ae90ff', secondaryColor: '#71717a', fontStyle: 'sans', animationIntensity: 'normal' };
const lines = [
    { text: '低音经过，街灯还亮着', startTime: 0, endTime: 3.1 },
    { text: '风沿着屋檐慢慢走过', startTime: 3.1, endTime: 5.95 },
    { text: '跟着落点，脚步又收住', startTime: 5.95, endTime: 8.8 },
    { text: '最后一束光往远处走', startTime: 8.8, endTime: 12 },
].map(({ text, startTime, endTime }, index) => {
    const glyphs = [...text];
    const span = (endTime - startTime - .2) / glyphs.length;
    return { id: 'line-' + index, fullText: text, startTime, endTime,
        words: glyphs.map((char, i) => ({ text: char, startTime: startTime + i * span, endTime: startTime + (i + 1) * span })) };
});
const runs = [];
try {
    for (const style of styles) for (const strength of strengths) {
        const page = await browser.newPage({ viewport: { width: sizes[0], height: sizes[1] }, serviceWorkers: 'block', reducedMotion: 'no-preference' });
        const run = { style, strength, errors: [], receipts: [], frames: [], samples: [], polls: 0 };
        runs.push(run);
        if (process.env.REAR_QA_DIAGNOSTICS === '1') {
            await page.addInitScript(() => {
                const deltas = [], tasks = [];
                window._spectrumQa = { deltas, tasks };
                let prior = 0;
                function tick(t) {
                    if (prior && deltas.length < 2400) deltas.push(t - prior);
                    prior = t;
                    requestAnimationFrame(tick);
                }
                requestAnimationFrame(tick);
                try { new PerformanceObserver(result => tasks.push(...result.getEntries().map(e => e.duration))).observe({ type:'longtask', buffered:true }); }
                catch {}
            });
        }
        let startAt, running = true, testTrack = 1, fakeOldPlan, revision = 1;
        let actualStyle = style;
        const pos = () => startAt ? Math.max(0, Math.round(performance.now() - startAt)) : 0;
        page.on('pageerror', error => run.errors.push(error.stack ?? error.message));
        await page.route('**/*', route => {
            const url = route.request().url();
            return url.startsWith(base + '/') || /^(data|blob):/.test(url) ? route.continue() : route.abort();
        });
        await page.route('**/__folia_rear/**', route => {
            const url = new URL(route.request().url()), ms = pos();
            if (url.pathname.endsWith('/trace')) {
                const event = url.searchParams.get('event');
                if (event?.startsWith('stage-')) {
                    const raw = url.searchParams.get('detail') ?? '';
                    let detail;
                    try { detail = JSON.parse(raw); } catch { detail = raw; }
                    run.receipts.push({ at: ms, event, detail });
                }
                return route.fulfill({ json: {} });
            }
            if (url.pathname.endsWith('/lyrics')) return route.fulfill({ json: { state: 'ready', isWordByWord: true, lines } });
            if (!url.pathname.endsWith('/state')) return route.fulfill({ json: {} });
            run.polls++;
            const requestedRevision = +url.searchParams.get('revision');
            const track = { engine: 'media3', songKey: 'qa:' + testTrack, outputSessionId: 'qa-speaker', epoch: 'ep:' + testTrack,
                requestId: 'request-' + testTrack, sessionId: 'mock-process', eventRevision: revision, title: 'ControlledBands',
                artist: '听屿 QA', durationMs: 9600, positionMs: ms, playing: running, playbackRate: 1, lyric: 'ready@1' };
            const point = startAt && ms >= first && ms <= 9600 ? points[Math.min(points.length - 1, Math.floor((ms - first) / interval))] : undefined;
            const music = point ? { ...point, ageMs: ms - point.positionMs } : undefined;
            const config = requestedRevision !== revision ? {
                activePlaybackContext: 'main', hasTrack: true, song: { id: track.songKey, name: track.title }, songArtist: track.artist,
                playbackSongKey: track.songKey, playbackEpoch: track.epoch, playbackSessionId: track.outputSessionId, seed: 'rear-spectrum-v1',
                theme, subtitleTheme: theme, visualizerMode: freeBase ?? actualStyle, visualizerOpacity: 1, rearQuality: eco ? 'eco' : 'max',
                background: { mode: 'common', transparent: false }, rearTapControls: false, lyrics: { lines, isWordByWord: true },
            } : undefined;
            const stageProSelection = {
                stage: actualStyle, trackId: track.songKey, outputSessionId: track.outputSessionId, epoch: track.epoch,
                mode: 'smart', generation: testTrack, sceneId: baseline ? 0 : testTrack,
                rhythm: strength !== 'off', spectrumStrength: strength === 'off' ? 'balanced' : strength,
                musicSupported: actualStyle !== 'still', music, sceneProposal: fakeOldPlan, showSwitch: !!fakeOldPlan,
            };
            if (music) run.samples.push({ mediaMs: ms, seq: music.sequence, low: music.low, mid: music.mid, high: music.high, transient: music.transient });
            return route.fulfill({ json: { revision, track, owner: track, config,
                stageProSelection: testTrack > 1 && ms < boundaryGap ? null : stageProSelection } });
        });
        try {
            await page.goto(base + '/rear-lyrics.html?safeLeftPx=' + Math.round(sizes[0] * .266) + '&physicalWidthPx=' + sizes[0], { waitUntil: 'domcontentloaded', timeout: 25_000 });
            const frame = page.frameLocator('iframe[title="Folia camera-safe lyrics"]');
            const stage = frame.locator('[data-stage-scene]:not([data-stage-scene-preparing])');
            await frame.locator('[data-stage-scene="' + style + '"]:not([data-stage-scene-preparing])').waitFor({ timeout: 15000 });
            if (!baseline) await page.waitForFunction(() => !!document.querySelector('iframe')?.contentDocument?.querySelector('canvas')
                || !!document.querySelector('iframe')?.contentDocument?.querySelector('[data-stage-render-ready]'), null, { timeout: 2500 }).catch(() => {});
            if (eco && !baseline) await page.evaluate(() => window.dispatchEvent(new CustomEvent('folia-rear-mode', { detail: { mode: 'AOD', sequence: 1 } })));
            startAt = performance.now();
            for (const target of frames) {
                if (pos() < target) await page.waitForTimeout(target - pos());
                const observed = await stage.getAttribute('data-stage-scene');
                const actual = pos(), file = style + '-' + strength + '-' + target + '.png';
                await page.screenshot({ path: join(out, file), timeout: 12000 });
                run.frames.push({ target, actual, end: pos(), observed, file });
            }
            if (lifecycle && !baseline && styles.length === 1) {
                fakeOldPlan = { id: 999, style: style === 'classic' ? 'sonnet' : 'classic', positionMs: 9400 };
                await page.waitForTimeout(450);
                const afterStale = await stage.getAttribute('data-stage-scene');
                const warming = await frame.locator('[data-stage-scene-preparing]').count();
                await page.evaluate(() => window.dispatchEvent(new CustomEvent('folia-rear-mode', { detail: { mode: 'HIDDEN', sequence: 4 } })));
                await page.waitForTimeout(220);
                const before = run.polls;
                await page.waitForTimeout(530);
                const hiddenPolls = run.polls - before;
                await page.evaluate(() => window.dispatchEvent(new CustomEvent('folia-rear-mode', { detail: { mode: 'NORMAL', sequence: 5 } })));
                await page.waitForTimeout(430);
                const resumed = await stage.getAttribute('data-stage-scene');
                running = false;
                await page.waitForTimeout(430);
                const paused = await stage.getAttribute('data-stage-scene');
                testTrack++;
                revision++;
                actualStyle = style === 'classic' ? 'sonnet' : 'classic';
                fakeOldPlan = undefined;
                running = true;
                startAt = performance.now();
                const interim = boundaryGap > 0 ? await page.evaluate(async (deadline) => {
                    const mode = () => document.querySelector('iframe')?.contentDocument?.querySelector(
                        '[data-stage-scene]:not([data-stage-scene-preparing])')?.getAttribute('data-stage-scene');
                    const observed = new Set();
                    const start = performance.now();
                    while (performance.now() - start <= deadline) {
                        observed.add(mode());
                        await new Promise(resolve => requestAnimationFrame(resolve));
                    }
                    return [...observed];
                }, boundaryGap + 350) : undefined;
                await frame.locator('[data-stage-scene="' + actualStyle + '"]:not([data-stage-scene-preparing])').waitFor({ timeout: 5000 });
                await page.waitForTimeout(1300);
                run.lifecycle = { afterStale, warming, hiddenPolls, resumed, paused, interim, next: await stage.getAttribute('data-stage-scene') };
            }
            if (process.env.REAR_QA_DIAGNOSTICS === '1') run.browserTimes = await page.locator('iframe').evaluate(el => el.contentWindow._spectrumQa);
        } catch (error) { run.errors.push(error.message); }
        await page.close();
        const musicReceipts = run.receipts.filter(item => item.event === 'stage-music-applied');
        console.log(style, strength, 'frames', run.frames.length, 'music drawn', musicReceipts.length,
            'initial presented', run.receipts.filter(item => item.event === 'stage-scene-presented').length, 'errors', run.errors.length);
        writeFileSync(join(out, 'report.json'), JSON.stringify({ scope: 'Packaged app-owned rear outer/iframe with routed native snapshots, measured fixture PCM feature trace, Chromium SwiftShader (not Android or Xiaomi test). Browser photo operations may shift capture times; use actual/end timestamp.', baseline, viewport: sizes, eco, runs }, null, 2));
    }
} finally { await browser.close(); server.close(); }
if (runs.some(run => run.errors.length || run.frames.length !== frames.length ||
    run.frames.some(row => row.observed !== run.style) ||
    (run.style !== 'still' && run.strength !== 'off' && !baseline && !run.receipts.some(item => item.event === 'stage-music-applied')))) process.exitCode = 1;
