// Local video-only comparison. Real Chromium decoding, simulated MAML transport.
// node dev/build/checkStandbyMotion.mjs clip.mp4 output-directory [extracted-web-folder]
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFileSync, mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {crc32} from 'node:zlib';
import assert from 'node:assert/strict';

const [clip, output, web = 'theme-stage'] = process.argv.slice(2);
const bytes = readFileSync(clip);
const sha256 = createHash('sha256').update(bytes).digest('hex');
const n = bytes.length, checksum = crc32(bytes);
const block = readFileSync(join(web, 'standby-direct.js'), 'utf8').includes('&direct=1') ? 131072 : 32768;
const packets = Array.from({length: Math.ceil(n / block)}, (_, chunk) => ({
    chunk, chunks: Math.ceil(n / block), rawBytes: n, wireBytes: n, encoding: 'identity',
    sha256, crc32: checksum, wireCrc32: checksum,
    data: bytes.subarray(chunk * block, (chunk + 1) * block).toString('base64'),
}));
mkdirSync(output, {recursive: true});
const assets = new Set(['standby-direct.html', 'standby-direct.js', 'core.js']);
const server = createServer((req, res) => {
    const file = req.url.slice(1);
    if (file === 'standby/night-island.mp4') {
        res.setHeader('Content-Type', 'video/mp4');
        res.end(bytes);
    } else if (assets.has(file)) {
        res.setHeader('Content-Type', file.endsWith('.html') ? 'text/html' : 'text/javascript');
        res.end(readFileSync(join(web, file)));
    } else res.writeHead(404).end();
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({channel: 'chrome', headless: true});
try {
    for (const mode of ['default', 'import', 'rejected', 'corrupt']) {
        const page = await browser.newPage({viewport: {width: 960, height: 640}});
        let transfers = 0;
        await page.exposeFunction('getPacket', i => {
            transfers++;
            return mode === 'corrupt' ? {...packets[i], chunk: i + 1} : packets[i];
        });
        await page.addInitScript(mode => {
            const vars = window.vars = {standbyDirectActive: 1, poster_id: mode, poster_revision: 'test'};
            window.started = performance.now();
            window.maml = {
                getDoubleByName: k => vars[k] || 0, getStringByName: k => vars[k],
                putInt: (k, v) => vars[k] = v, putString: (k, v) => vars[k] = v,
                async doAction(action) {
                    if (action === 'standbyDirectTrace') {
                        vars.report = JSON.parse(new URL(vars.standbyDirectLogUri).searchParams.get('data')).detail;
                    }
                    if (action !== 'standbyDirectRequest') return;
                    const u = new URL(vars.standbyDirectUri);
                    const p = u.searchParams;
                    let result = {};
                    if (u.pathname === '/snapshot') result = {idle: true, wallpaper: {
                        id: mode, revision: 'test', kind: 'video', mime: 'video/mp4', loop: mode !== 'import',
                        width: 1280, height: 853, zoom: 1, x: .5, y: .5,
                    }};
                    if (u.pathname === '/standby') result = await window.getPacket(Number(p.get('chunk')));
                    if (u.pathname === '/telemetry') vars.report = JSON.parse(p.get('data')).detail;
                    setTimeout(() => window.tingyuStandbyAccept(btoa(JSON.stringify({ok: true, rid: p.get('rid'), result}))), 0);
                },
            };
            if (mode === 'rejected') HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('blocked', 'NotAllowedError'));
        }, mode);
        await page.goto('http://127.0.0.1:' + server.address().port + '/standby-direct.html');
        await page.waitForFunction(() => vars.standbyDirectReady || vars.standbyDirectFailed, null, {timeout: 15000});
        const state = await page.evaluate(() => {
            const v = document.querySelector('video');
            return {ms: Math.round(performance.now() - started), failed: vars.standbyDirectFailed,
                width: v.videoWidth, height: v.videoHeight, muted: v.muted, loop: v.loop, src: v.src.split(':')[0]};
        });
        console.log(mode, JSON.stringify({sha256, transfers, ...state}));
        if (mode === 'corrupt' || mode === 'rejected') {
            assert.equal(state.failed, 1);
            if (block > 32768) assert.equal(await page.evaluate(() => vars.report.reason),
                mode === 'rejected' ? 'NotAllowedError' : 'Wrong standby chunk');
            await page.close();
            continue;
        }
        assert.ok(!state.failed && state.muted && state.loop === (mode === 'default'));
        assert.equal(transfers, mode === 'default' ? 0 : packets.length);
        assert.equal(state.src, mode === 'default' ? 'http' : 'blob');
        await page.evaluate(() => window.tingyuStandbySync(true));
        const frames = await page.evaluate(async () => {
            const v = document.querySelector('video'), samples = [];
            const c = document.createElement('canvas');
            c.width = v.videoWidth;
            c.height = v.videoHeight;
            for (const t of [.4, 1.5]) await new Promise(resolve => {
                v.requestVideoFrameCallback(function capture(_, meta) {
                    if (meta.mediaTime < t) return v.requestVideoFrameCallback(capture);
                    c.getContext('2d').drawImage(v, 0, 0);
                    samples.push({time: meta.mediaTime, data: c.toDataURL()});
                    resolve();
                });
            });
            return samples;
        });
        assert.notEqual(frames[0].data, frames[1].data);
        for (const f of frames) writeFileSync(join(output, mode + '-' + f.time + '.png'), Buffer.from(f.data.split(',')[1], 'base64'));
        await page.screenshot({path: join(output, mode + '-viewport.png')});
        if (mode === 'import') await page.waitForFunction(() => vars.standbyDirectDone);
        else await page.waitForFunction(() => document.querySelector('video').currentTime < 1);
        await page.evaluate(() => {vars.standbyDirectActive = 0; window.tingyuStandbyPause();});
        assert.ok(await page.evaluate(() => document.querySelector('video').paused && !document.querySelector('video').src));
        await page.evaluate(() => {vars.standbyDirectActive = 1; window.tingyuStandbySync();});
        await page.waitForFunction(() => vars.standbyDirectReady);
        assert.equal(transfers, mode === 'default' ? 0 : packets.length);
        console.log(mode, frames.map(f => f.time), 'wake OK');
        await page.close();
    }
} finally {
    await browser.close();
    server.close();
}
