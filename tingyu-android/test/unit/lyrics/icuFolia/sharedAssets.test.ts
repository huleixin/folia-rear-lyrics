import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { build } from 'vite';
import { describe, expect, it } from 'vitest';
import { icuFoliaDataPlugin } from '../../../../dev/icuFolia/icuFoliaDataPlugin.mjs';

describe('Capacitor ICU-Folia model packaging', () => {
    it('emits one byte-identical content-addressed dictionary and HMM for window and ES worker', async () => {
        const root = await mkdtemp(path.join(os.tmpdir(), 'tingyu-icu-build-'));
        try {
            await writeFile(path.join(root, 'index.html'), '<script type="module" src="./main.js"></script>');
            await writeFile(path.join(root, 'main.js'), `
                import { loadDict, loadHmm } from 'virtual:icu-folia-loaders';
                window.loadModels = () => Promise.all([loadDict(), loadHmm()]);
                window.startWorker = () => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
            `);
            await writeFile(path.join(root, 'worker.js'), `
                import { loadDict, loadHmm } from 'virtual:icu-folia-loaders';
                self.onmessage = async () => self.postMessage(await Promise.all([loadDict(), loadHmm()]));
            `);
            await build({
                configFile: false, root, logLevel: 'silent',
                plugins: [icuFoliaDataPlugin({ sharedAssets: true })],
                worker: { format: 'es', plugins: () => [icuFoliaDataPlugin({ sharedAssets: true })] },
                build: { target: 'chrome95' },
            });
            const assets = path.join(root, 'dist/assets');
            const files = await readdir(assets);
            const main = files.find(file => /^index-.*\.js$/.test(file))!;
            const worker = files.find(file => /^worker-.*\.js$/.test(file))!;
            expect(main).toBeTruthy();
            expect(worker).toBeTruthy();
            const [mainCode, workerCode] = await Promise.all([main, worker].map(file => readFile(path.join(assets, file), 'utf8')));
            expect(mainCode.length).toBeLessThan(50_000);
            expect(workerCode.length).toBeLessThan(50_000);
            expect(files.some(file => file.startsWith('_virtual_icu-folia-'))).toBe(false);
            for (const name of ['dict', 'hmm']) {
                const matches = files.filter(file => file.startsWith(`icu-folia-${name}-`));
                expect(matches).toHaveLength(1);
                const file = matches[0];
                const bytes = await readFile(path.join(assets, file));
                const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 20);
                expect(file).toBe(`icu-folia-${name}-${hash}.js`);
                expect(mainCode).toContain(`/assets/${file}`);
                expect(workerCode).toContain(`/assets/${file}`);
                // The emitted module is the same data-generation output as the non-Capacitor
                // virtual module, not a reduced dictionary or a re-quantized HMM.
                const plugin = icuFoliaDataPlugin();
                const load = plugin.load.bind({ addWatchFile() {} });
                expect(bytes.toString('utf8')).toBe(load(`\0virtual:icu-folia-${name}`));
            }
        } finally {
            await rm(root, { recursive: true, force: true });
        }
    }, 90_000);
});
