// Run explicitly: node --test tools/tingyu-pro-sandbox/preview.browser.test.mjs
// Uses in-memory data, cryptographically random test-only keys, and a private Chromium context.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { chromium } from 'playwright';
import { startSandbox } from './service.mjs';

const executable = [
  process.env.TINGYU_SANDBOX_TEST_BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
].find(value=>value&&existsSync(value));
const makeKey = () => randomBytes(32).toString('base64url');

test('sandbox preview through real loopback API: layout, expiry, permanent, unbinding, recovery, and flags', {timeout:80_000}, async()=>{
  const adminKey=makeKey(), testerKey=makeKey();
  let clock=Date.now();
  const sandbox=await startSandbox({confirmLocal:true,port:0,dbPath:':memory:',adminKey,testerKey,now:()=>clock});
  let browser;
  try{
    const origin=sandbox.origin;
    // A separate admin context is intentionally represented by this header-only test API caller.
    const adminLogin=await fetch(origin+'/api/session/login',{method:'POST',
      headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({role:'admin',key:adminKey})});
    assert.equal(adminLogin.status,200);
    let cookie=adminLogin.headers.get('set-cookie').split(';')[0];
    let admin=await adminLogin.json();
    const adminPost=async(path,data)=>{
      const r=await fetch(origin+'/api/admin/'+path,{method:'POST',
        headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json','X-CSRF-Token':admin.csrf},body:JSON.stringify(data)});
      const body=await r.json();
      assert.equal(r.status,200,path+': '+String(body.error??''));
      return body;
    };

    browser=await chromium.launch({ ...(executable?{executablePath:executable}:{}),args:['--disable-dev-shm-usage'] });
    const context=await browser.newContext({viewport:{width:360,height:780},colorScheme:'light'});
    const page=await context.newPage();
    const pageErrors=[];
    const outgoing=[];
    page.on('pageerror',e=>pageErrors.push(e.name));
    page.on('request',r=>outgoing.push(r.url()));
    await page.goto(origin+'/preview',{waitUntil:'networkidle'});
    assert.equal(await page.locator('#sign-in').isVisible(),true);
    const signIn=async()=>{
      await page.locator('#tester-key').fill(testerKey);
      await page.locator('#sign-in-form button').click();
      await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('已进入'));
    };
    await signIn();
    assert.equal(await page.locator('input[name=test-plan]:checked').inputValue(),'test-pro-lifetime');
    assert.deepEqual(await page.locator('#plans strong').allTextContents(),['¥3.90','¥14.90','¥24.90']);
    assert.equal(await page.locator('#redemption-off').isVisible(),true);
    assert.equal(await page.locator('#membership').textContent(),'未开通');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);

    await adminPost('flags',{testRedeem:true});
    await page.locator('#refresh').click();
    await page.waitForFunction(()=>!document.querySelector('#redemption-tools').hidden);
    await adminPost('history',{id:'fixture-rear-grant',subject:'fixture-listener',paidOrderId:'fixture-rear-order',
      product:'android',kind:'rear_quality_pro',paidCents:390,paid:true,verifiedSameBuyer:true});
    await page.locator('#refresh').click();
    await page.waitForFunction(()=>document.querySelector('#membership').textContent.includes('历史权益'));
    assert.match(await page.locator('#quote').textContent(),/21\.00/);
    await page.locator('#card').fill('not-a-fixture-card');
    const pending=outgoing.length;
    await page.locator('#redeem-form button').click();
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('不能把真实卡密提交'));
    assert.equal(outgoing.length,pending);

    const month=await adminPost('cards',{sku:'test-pro-month',note:'fixture-preview-browser'});
    await page.locator('#card').fill(month.card);
    await page.locator('#redeem-form button').click();
    await page.waitForFunction(()=>document.querySelector('#membership').textContent.startsWith('有效至'));
    assert.equal(await page.locator('#card').inputValue(),'');
    clock += 31*86_400_000;
    await page.locator('#refresh').click();
    await page.locator('#sign-in').waitFor({state:'visible'});
    await signIn();
    assert.equal(await page.locator('#membership').textContent(),'持有部分历史权益');
    assert.deepEqual(await page.locator('#capabilities strong').allTextContents(),['背屏画质']);
    const secondLogin=await fetch(origin+'/api/session/login',{method:'POST',
      headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({role:'admin',key:adminKey})});
    assert.equal(secondLogin.status,200);
    cookie=secondLogin.headers.get('set-cookie').split(';')[0];
    admin=await secondLogin.json();
    const perpetual=await adminPost('cards',{sku:'test-pro-lifetime',note:'fixture-preview-browser'});
    await page.locator('#card').fill(perpetual.card);
    await page.locator('#redeem-form button').click();
    await page.waitForFunction(()=>document.querySelector('#membership').textContent==='永久');

    await page.locator('summary').last().click();
    await page.locator('#unbind').click();
    assert.match(await page.locator('#unbind').textContent(),/确认/);
    await page.locator('#unbind').click();
    await page.locator('#issued-value').waitFor({state:'visible'});
    const recovery=await page.locator('#issued-value').textContent();
    assert.equal(recovery.startsWith('TYR-SBX-'),true);
    await page.locator('#recovery').fill(recovery);
    await page.locator('#recover-form button').click();
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('沙箱授权已恢复'));
    assert.equal(await page.locator('#issued-code').isVisible(),false);

    await adminPost('flags',{legacyView:true,testRedeem:false});
    await page.locator('#refresh').click();
    await page.waitForFunction(()=>document.querySelector('#offer-panel').hidden);
    assert.equal(await page.locator('#redemption-off').isVisible(),true);
    assert.equal(await page.locator('#membership').textContent(),'永久');
    await page.setViewportSize({width:768,height:800});
    await page.emulateMedia({colorScheme:'dark'});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    if(process.env.TINGYU_SANDBOX_PREVIEW_SCREENSHOT) {
      await adminPost('flags',{legacyView:false,showNew:true,testRedeem:false});
      await page.locator('#refresh').click();
      await page.waitForFunction(()=>!document.querySelector('#offer-panel').hidden);
      await page.setViewportSize({width:390,height:1250});
      await page.screenshot({path:process.env.TINGYU_SANDBOX_PREVIEW_SCREENSHOT,fullPage:true});
    }
    await page.locator('#logout').click();
    await page.locator('#sign-in').waitFor({state:'visible'});
    assert.deepEqual(pageErrors,[]);
    assert.equal(outgoing.every(url=>url.startsWith(origin+'/')),true);
  }finally{
    await browser?.close();
    await sandbox.close();
  }
});
