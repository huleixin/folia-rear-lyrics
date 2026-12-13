import { createServer } from 'node:http';
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import worker from '../src/index.mjs';
import { fixture } from './harness.mjs';

const f = fixture();
const server = createServer(async (req, res) => {
  try {
    const chunks = [];
    for await (const b of req) chunks.push(b);
    const request = new Request('http://127.0.0.1:8791' + req.url, {
      method: req.method,
      headers: req.headers,
      ...(!['GET', 'HEAD'].includes(req.method) ? { body: Buffer.concat(chunks) } : {}),
    });
    const response = await worker.fetch(request, f.env);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    res.writeHead(500);
    res.end();
  }
});

await new Promise(r => server.listen(8791, '127.0.0.1', r));
let browser;
try {
  browser = await chromium.launch({ headless: true });
  for (const [name, width, height] of [['mobile', 390, 844], ['desktop', 1366, 860]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.goto('http://127.0.0.1:8791/admin');
    await page.locator('#token').fill(f.env.FEEDBACK_ADMIN_TOKEN);
    await page.getByRole('button', { name: '登录', exact: true }).click();
    await page.locator('#dashboard').waitFor({ state: 'visible' });

    if (width >= 768) {
      await page.locator('.nav-item[data-view="community"]').click();
    } else {
      await page.locator('.mnav-btn[data-mgroup="releases"]').click();
      await page.locator('#mobile-subtabs').getByRole('button', { name: '交流群管理' }).click();
    }
    await page.locator('#cg-list').getByText('听屿合伙人 2 群（1053984987）').waitFor({ state: 'visible' });
    await page.locator('#cg-preview-stage').getByText('各交流群交流内容一致，无需重复加入。').waitFor({ state: 'visible' });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow in ${name}`);

    if (name === 'desktop') {
      // Pre-save preview & full create -> list verification
      await page.locator('#btn-cg-new').click();
      await page.locator('#cg-name').fill('听屿合伙人 3 群');
      await page.locator('#cg-number').fill('666888999');
      await page.locator('#cg-status').selectOption('full');
      await page.locator('#cg-preview-theme').selectOption('glacier-dark');
      await page.locator('#cg-preview-device').selectOption('tablet');
      await page.locator('#cg-preview-stage').getByText('听屿合伙人 3 群').waitFor({ state: 'visible' });
      const disabledCount = await page.locator('#cg-preview-stage button:disabled').count();
      assert.equal(disabledCount, 1);

      await page.locator('#btn-cg-save').click();
      await page.locator('#cg-list').getByText('听屿合伙人 3 群（666888999）').waitFor({ state: 'visible' });
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS community browser ' + name);
  }
} finally {
  await browser?.close();
  await new Promise(r => server.close(r));
}
