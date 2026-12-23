import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { chromium } from 'playwright';

// Replay a published app config through the packaged rear route and its real GPU renderer.
// The Android endpoint and its persisted state are fixtures, not Xiaomi LSP evidence.
const [siteArg, outArg] = process.argv.slice(2);
if (!siteArg || !outArg) throw new Error('Usage: node test/manual/rear-tune-profile-proof.mjs <packaged-web-root> <output-dir>');
const site = resolve(siteArg), out = resolve(outArg);
mkdirSync(out, { recursive: true });
const configPath = join(out, 'profile-fixture.json');
const mime = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json',
    '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
const server = createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = resolve(join(site, pathname));
    if (!file.startsWith(site + sep) || !statSync(file, { throwIfNoEntry: false })?.isFile()) {
        res.writeHead(404).end(); return;
    }
    res.setHeader('content-type', mime[extname(file)] ?? 'application/octet-stream');
    createReadStream(file).pipe(res);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const errors = [], sends = [], draws = [];
const front = { scene: 'flight', character: 'original', keywordColors: true };
const rear = { scene: 'snow', character: 'folia', keywordColors: false };
const save = (revision, tune) => writeFileSync(configPath, JSON.stringify({ revision, tune }));
const lines = [{ id: 'tune-line-1', startTime: 0, endTime: 12, fullText: 'Let it snow across the sea',
    words: [{ text: 'Let it snow across the sea', startTime: 0, endTime: 12 }] }];
const songKey = 'qa:tune', epoch = 'qa:tune:1', outputSessionId = 'qa:audio';
const track = { engine: 'media3', songKey, epoch, outputSessionId, requestId: 'qa:request', sessionId: 'qa:app',
    eventRevision: 1, positionMs: 4200, durationMs: 15000, playing: false, playbackRate: 1, lyric: 'ready@1' };
const config = { activePlaybackContext: 'main', visualizerMode: 'tune', hasTrack: true, song: { id: songKey, name: 'Tune QA' },
    songArtist: 'QA', playbackSongKey: songKey, playbackEpoch: epoch, playbackSessionId: outputSessionId, seed: 'qa:tune',
    theme: { name: 'QA', backgroundColor: '#09090b', primaryColor: '#f4f4f5', accentColor: '#ae90ff',
        secondaryColor: '#71717a', fontStyle: 'sans', animationIntensity: 'normal' },
    visualizerOpacity: 1, lyricsFontScale: 1, rearQuality: 'max', isDaylight: false, staticMode: false,
    background: { mode: 'none', transparent: false }, lyrics: { lines, isWordByWord: true } };
const open = async label => {
    const page = await browser.newPage({ viewport: { width: 600, height: 360 }, serviceWorkers: 'block' });
    page.on('pageerror', err => errors.push([label, err.message]));
    await page.route('**/__folia_rear/**', async route => {
        const url = new URL(route.request().url());
        if (url.pathname.endsWith('/lyrics')) return route.fulfill({ json: { state: 'ready', isWordByWord: true, lines } });
        if (!url.pathname.endsWith('/state')) return route.fulfill({ json: {} });
        const { revision, tune } = JSON.parse(readFileSync(configPath));
        const changed = +url.searchParams.get('revision') !== revision;
        if (changed) sends.push({ label, revision, songKey, epoch, tune });
        return route.fulfill({ json: { revision, owner: track, track, ...(changed && {
            config: { ...config, visualizerTunings: { tune } }
        }) } });
    });
    await page.goto(base + '/rear-lyrics.html?safeLeftPx=160&physicalWidthPx=600');
    return page;
};
const capture = async (page, name) => {
    const stage = page.frameLocator('iframe[title="Folia camera-safe lyrics"]').locator('[data-stage-scene="tune"]:not([data-stage-scene-preparing])');
    await stage.locator('canvas').first().waitFor();
    const path = join(out, name + '.png');
    const png = await page.screenshot({ path });
    // Browser PNG decode yields a small RGB sampling grid. Identical options should be visually
    // closer after reopening than the different scenes forced using the same fixed song clock.
    const pixels = await page.evaluate(async data => {
        const img = new Image();
        img.src = 'data:image/png;base64,' + data;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = 40; c.height = 24;
        const context = c.getContext('2d');
        context.drawImage(img, 0, 0, 40, 24);
        return [...context.getImageData(0, 0, 40, 24).data].filter((_, i) => i % 4 !== 3);
    }, png.toString('base64'));
    const contrast = Math.max(...pixels) - Math.min(...pixels);
    assert(contrast > 30, name + ': expected painted content rather than a blank surface');
    draws.push({ name, contrast });
    return pixels;
};
const distance = (a, b) => a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length;
try {
    save(1, front);
    const page = await open('initial');
    await capture(page, '00-initial-飞行');
    await page.waitForTimeout(1600);
    const flight = await capture(page, '01-飞行');
    save(2, rear);
    await page.waitForFunction(() => performance.getEntriesByType('resource').some(e => e.name.includes('/state?revision=2')), null, { timeout: 15000 });
    await page.waitForTimeout(1800);
    const snow = await capture(page, '02-雪地-same-song');
    await page.close();

    const repeat = await open('reopen');
    await capture(repeat, '03-reopening-雪地');
    await repeat.waitForTimeout(1600);
    const reopened = await capture(repeat, '04-雪地-reopened');
    const changedDistance = distance(flight, snow), reopenDistance = distance(snow, reopened);
    assert(sends.some(e => e.label === 'initial' && e.revision === 2));
    assert(sends.some(e => e.label === 'reopen' && e.revision === 2));
    assert(changedDistance > 3, 'same-song scene update must visibly change the rendered output');
    assert(reopenDistance < changedDistance, 'reopened profile should more closely match the edited scene');
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ sends, draws, changedDistance, reopenDistance }, null, 2));
    writeFileSync(join(out, 'report.json'), JSON.stringify({ sends, draws, changedDistance, reopenDistance, errors }, null, 2));
} finally {
    await browser.close();
    server.close();
}