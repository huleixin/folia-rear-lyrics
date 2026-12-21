// Explicit integration: node --test tools/tingyu-pro-sandbox/admin.browser.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { startSandbox } from './service.mjs';

const executable = [process.env.TINGYU_SANDBOX_TEST_BROWSER,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(x=>x&&existsSync(x));
const makeKey=()=>randomBytes(32).toString('base64url');

test('actual admin page writes and reads loopback SQLite, shows one-time code only, never goes off-host', {timeout:70_000},async()=>{
    const adminKey=makeKey(),testerKey=makeKey();
    const s=await startSandbox({confirmLocal:true,dbPath:':memory:',port:0,adminKey,testerKey});
    let browser;
    try {
        browser=await chromium.launch({...(executable?{executablePath:executable}:{}),args:['--disable-dev-shm-usage']});
        const page=await browser.newPage({viewport:{width:1180,height:820}});
        const issues=[],outgoing=[];
        page.on('pageerror',error=>issues.push(error.name));
        page.on('request',r=>outgoing.push(r.url()));
        await page.goto(s.origin+'/admin',{waitUntil:'networkidle'});
        assert.equal(await page.locator('#gate').isVisible(),true);
        await page.locator('#login input[name=key]').fill(adminKey);
        await page.locator('#login button').click();
        await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('已进入本地管理台'));
        assert.equal(await page.locator('#login input[name=key]').inputValue(),'');
        await page.locator('#catalog input[name=priceCents]').fill('391');
        await page.locator('#catalog select[name=state]').selectOption('enabled');
        await page.locator('#catalog input[name=mappingDraft]').fill('fixture-afdian-qa-month');
        await page.locator('#catalog button').click();
        await page.waitForFunction(()=>document.querySelector('#catalogStatus').textContent.includes('已保存并回读'));
        await page.reload({waitUntil:'networkidle'});
        assert.equal(await page.locator('#catalog input[name=priceCents]').inputValue(),'391');
        await page.locator('#catalogHistory button').click();
        await page.waitForFunction(()=>document.querySelector('#history').textContent.includes('fixture-afdian-qa-month'));
        await page.locator('#issue input[name=note]').fill('证据：本地合成用例');
        await page.locator('#issue button').click();
        await page.locator('#secret').waitFor();
        const secret=await page.locator('#codeText').textContent();
        assert.ok(secret.startsWith('TYP-SBX-'));
        assert.ok(!(await page.locator('#cards').textContent()).includes(secret));
        await page.locator('#clearSecret').click();
        assert.equal(await page.locator('#codeText').textContent(),'');
        await page.locator('#flags input[name=testRedeem]').check();
        await page.locator('#flags button').click();
        await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('运行开关已保存'));
        await page.locator('#historySeed select[name=fixture]').selectOption('rear');
        await page.locator('#historySeed button').click();
        await page.waitForFunction(()=>document.querySelector('#historicalResult').textContent.includes('¥21.00'));
        await page.locator('#simulate input[name=amountCents]').fill('391');
        await page.locator('#simulate button').click();
        await page.waitForFunction(()=>document.querySelector('#orderResult').textContent.includes('"issued": true'));
        const callbackSecret=await page.locator('#codeText').textContent();
        assert.ok(callbackSecret.startsWith('TYP-SBX-'));
        assert.ok(!(await page.locator('#orderResult').textContent()).includes(callbackSecret));
        await page.locator('#simulate button').click();
        await page.waitForFunction(()=>document.querySelector('#orderResult').textContent.includes('"idempotent": true'));
        await page.locator('#clearSecret').click();
        await page.locator('#refreshAudit').click();
        await page.waitForFunction(()=>document.querySelector('#audit').textContent.includes('card_issue'));
        assert.ok(!(await page.locator('#audit').textContent()).includes(callbackSecret));
        await page.locator('#restore input[name=revision]').fill('1');
        page.once('dialog',d=>d.accept());
        await page.locator('#restore button').click();
        await page.waitForFunction(()=>document.querySelector('#catalogStatus').textContent.includes('已回退'));
        assert.equal(await page.locator('#catalog input[name=priceCents]').inputValue(),'390');
        if(process.env.TINGYU_QA_ADMIN_SCREENSHOT) await page.screenshot({path:process.env.TINGYU_QA_ADMIN_SCREENSHOT,fullPage:true});
        await page.setViewportSize({width:375,height:780});
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        assert.deepEqual(issues,[]);
        assert.ok(outgoing.every(url=>new URL(url).origin===s.origin));
    } finally {
        await browser?.close();
        await s.close();
    }
});
