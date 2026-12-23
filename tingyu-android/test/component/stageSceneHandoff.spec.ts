import { test, expect } from './fixtures';

test('target draw is hidden until native acknowledges; renderer stays mounted across commit', async ({ page }) => {
    await page.goto('/dev/stage-scene-handoff.html');
    await expect(page.locator('[data-stage-scene=classic]')).toBeVisible();
    await page.getByRole('button', { name: 'Prepare Cadenza' }).click();
    const incoming = page.locator('[data-stage-scene=cadenza]');
    await expect(page.getByTestId('stage-ready')).toHaveText('1');
    await expect(incoming).toHaveAttribute('inert', '');
    await expect(incoming).toHaveCSS('opacity', '0');
    await expect(page.locator('[data-stage-scene=classic]')).toBeVisible();
    await incoming.evaluate(element => { element.setAttribute('data-test-mount', 'prepared-instance'); });
    await page.getByRole('button', { name: 'Native acknowledgement' }).click();
    await expect(page.locator('[data-stage-scene=classic]')).toHaveCount(0);
    await expect(incoming).toHaveCSS('opacity', '1');
    await expect(incoming).not.toHaveAttribute('inert');
    await expect(incoming).toHaveAttribute('data-test-mount', 'prepared-instance');
    await expect(page.getByTestId('stage-presented')).toHaveText('1');
});

test('first-frame timeout drops hidden stage and preserves original even on a late reply', async ({ page }) => {
    await page.goto('/dev/stage-scene-handoff.html');
    const original = page.locator('[data-stage-scene=classic]');
    await original.evaluate(element => { element.setAttribute('data-test-mount', 'original-instance'); });
    await page.getByRole('button', { name: 'Prepare stalled stage' }).click();
    await expect(page.locator('[data-stage-scene=fume]')).toHaveCSS('opacity', '0');
    await expect(page.getByTestId('stage-failure')).toHaveText('1:first-frame-timeout');
    await expect(page.locator('[data-stage-scene=fume]')).toHaveCount(0);
    await expect(original).toHaveAttribute('data-test-mount', 'original-instance');
    await expect(page.getByRole('button', { name: 'Native acknowledgement' })).toBeDisabled();
});

test('leaving the track cancels the in-flight renderer and watchdog', async ({ page }) => {
    await page.goto('/dev/stage-scene-handoff.html');
    await page.getByRole('button', { name: 'Prepare stalled stage' }).click();
    await expect(page.locator('[data-stage-scene=fume]')).toHaveCount(1);
    await page.getByRole('button', { name: 'Change track' }).click();
    await expect(page.locator('[data-stage-scene=fume]')).toHaveCount(0);
    await page.waitForTimeout(1150);
    await expect(page.getByTestId('stage-failure')).toHaveText('');
    await expect(page.getByRole('button', { name: 'Native acknowledgement' })).toBeDisabled();
});

