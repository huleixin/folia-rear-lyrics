import { test, expect } from './fixtures';
import { rearStageConfig } from './rearStageFixture';

// Actual app-owned rear iframe document; does not prove physical host input forwarding.
test.use({ viewport: { width: 640, height: 390 }, hasTouch: true });
test('rear Machi touch changes camera, does not reveal playback controls on drag, and sleeps safely', async ({ page }) => {
    const config = { ...rearStageConfig('machi'), staticMode: false, rearTapControls: true };
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/__folia_rear/state*', route => route.fulfill({ json: {
        revision: 1, config,
        clock: { currentTime: 40, duration: 213, sentAtMs: Date.now(), playbackRate: 1, playerState: 'PAUSED' },
    } }));
    await page.goto('/rear-lyrics.html?layer=lyrics');
    const gesture = page.locator('[data-machi-gesture]').first();
    await expect(gesture).toBeVisible();
    const progress = page.getByTestId('rear-progress');
    await expect(progress).toHaveCSS('opacity', '0', { timeout: 6000 });
    const canvas = page.locator('[data-machi-ready="true"] canvas').first();
    await expect(canvas).toBeVisible();
    const gear=page.locator('[data-machi-gear]');
    const framing=page.locator('[data-machi-framing-panel]');
    await expect(gear).toBeVisible();
    await gear.tap();
    await expect(framing).toBeVisible();
    await expect(gear).toHaveCount(0);
    await expect(progress).toHaveCSS('opacity','0');
    await framing.locator('.machi-framing-close').tap();
    await expect(framing).toHaveCount(0);
    await expect(gear).toBeVisible();
    await expect(progress).toHaveCSS('opacity','0');
    const view = () => page.evaluate(() => {
        const debug = (window as any).__machiDebug;
        return debug.runtime.currentView() as { azimuth: number; elevation: number; zoom: number };
    });
    const before = await view();
    const oldFrame = await canvas.screenshot();
    const box = await gesture.boundingBox();
    expect(box).not.toBeNull();
    const x = box!.x + box!.width * .5, y = box!.y + box!.height * .5;
    const dx = Math.max(12, box!.width * .12);
    const session = await page.context().newCDPSession(page);
    const touch = (type:'touchStart'|'touchMove'|'touchEnd', points:{x:number;y:number}[]) =>
        session.send('Input.dispatchTouchEvent', {type,touchPoints:points});
    try {
        await touch('touchStart', [{x,y}]);await page.waitForTimeout(750);await touch('touchEnd',[]);
        await expect(framing).toHaveCount(0); // long press is no longer a framing entry
        await expect(gear).toBeVisible();
        await expect(progress).toHaveCSS('opacity','0',{timeout:6000});
        await touch('touchStart', [{x,y}]);
        for(let i=1;i<=6;i++) await touch('touchMove', [{x:x+dx*i/6,y}]);
        await touch('touchEnd', []);
        await expect.poll(async()=>Math.abs((await view()).azimuth-before.azimuth)).toBeGreaterThan(.2);
        const newFrame = await canvas.screenshot();
        expect(newFrame.equals(oldFrame), 'visible camera frame must actually change').toBe(false);
        await expect(progress).toHaveCSS('opacity','0');
        // A true, non-drag tap retains the explicitly configured playback-bar behavior.
        await touch('touchStart',[{x,y}]);await touch('touchEnd',[]);
        await expect(progress).toHaveCSS('opacity','1');
        await page.evaluate(()=>window.dispatchEvent(new CustomEvent('folia-rear-mode',{detail:{mode:'AOD',sequence:1}})));
        await expect(progress).toBeHidden();
        await expect(gesture).toHaveCount(0);
        await expect(gear).toHaveCount(0);
        await expect(framing).toHaveCount(0);
        await page.evaluate(()=>window.dispatchEvent(new CustomEvent('folia-rear-mode',{detail:{mode:'HIDDEN',sequence:2}})));
        await expect(gesture).toHaveCount(0);
        await expect(gear).toHaveCount(0);
        await expect(framing).toHaveCount(0);
        await page.evaluate(()=>window.dispatchEvent(new CustomEvent('folia-rear-mode',{detail:{mode:'NORMAL',sequence:3}})));
        await expect(gesture).toBeVisible();
        await expect(gear).toBeVisible();
        await expect(progress).toHaveCSS('opacity','0');
        expect(errors).toEqual([]);
    } finally { await session.detach(); }
});
