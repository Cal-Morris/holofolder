import { test, expect, type Harness } from './fixtures';
import type { Locator } from '@playwright/test';

// Simulates the browser reporting "offline" (the network itself stays up so lazy chunks,
// which the service worker would serve in the real PWA, still load in the test).
async function goOffline(harness: Harness) {
  await harness.page.evaluate(() => {
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
    window.dispatchEvent(new Event('offline'));
  });
  await expect(harness.page.getByText(/^Offline · /)).toBeVisible();
}

function intersects(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

async function expectBannerClearOf(harness: Harness, dialog: Locator) {
  const banner = harness.page.locator('[data-top-banner-slot] > *').first();
  await expect(banner).toBeVisible();
  const bannerBox = (await banner.boundingBox())!;
  const close = harness.closeControl(dialog);
  await expect(close).toBeVisible();
  await expect.poll(async () => (await close.boundingBox()) !== null).toBe(true);
  expect(intersects(bannerBox, (await close.boundingBox())!), 'banner must not overlap the close button').toBe(false);
  await harness.expectHittable(close);
  await harness.expectWithinSafeViewport(close);
  // The sheet itself starts below the banner, so the pill never sits on top of its header.
  const dialogBox = (await dialog.boundingBox())!;
  expect(dialogBox.y, 'sheet starts below the banner').toBeGreaterThanOrEqual(bannerBox.y + bannerBox.height);
}

test.describe('top banner slot (offline / sync pill) with overlays', () => {
  test('card detail close button is never covered by the offline banner', { tag: '@matrix' }, async ({ harness }) => {
    await goOffline(harness);
    const dialog = await harness.openCardDetail();
    await expectBannerClearOf(harness, dialog);
    await harness.closeControl(dialog).click();
    await expect(dialog).toBeHidden();
    await expect(harness.page.getByTestId('connection-chip')).toBeVisible();
  });

  test('all cards view close button is never covered by the offline banner', async ({ harness }) => {
    await goOffline(harness);
    const detail = await harness.openCardDetail();
    await detail.getByRole('button', { name: /all bulbasaur cards/i }).click();
    const dialog = harness.page.getByRole('dialog', { name: /all bulbasaur cards/i });
    await expect(dialog).toBeVisible();
    await expectBannerClearOf(harness, dialog);
  });

  test('the banner yields to any open overlay', async ({ harness }) => {
    await goOffline(harness);
    await harness.page.getByRole('button', { name: 'View', exact: true }).click();
    const sheet = harness.page.getByRole('dialog', { name: 'View options' });
    await expect(sheet).toBeVisible();
    await harness.expectHittable(harness.closeControl(sheet));
  });
});

test('offline status leaves binder navigation and Search controls clear', { tag: '@matrix' }, async ({ harness }) => {
  const { page } = harness;
  const header = page.getByTestId('app-header');
  const initial = (await header.boundingBox())!;
  await goOffline(harness);
  const chip = page.getByTestId('connection-chip');
  await harness.expectWithinSafeViewport(chip);
  const box = (await chip.boundingBox())!;
  expect((await header.boundingBox())!.y).toBeGreaterThanOrEqual(box.y + box.height);
  const pager = page.getByLabel('Binder page number');
  await harness.expectHittable(pager);
  await harness.dock().getByRole('button', { name: 'Search', exact: true }).click();
  const quick = page.getByRole('button', { name: 'Quick mode', exact: true });
  await expect(quick).toBeVisible();
  await harness.expectHittable(quick);
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    Reflect.deleteProperty(window.navigator, 'onLine');
    window.dispatchEvent(new Event('online'));
  });
  await expect(chip).toBeHidden();
  await expect.poll(async () => (await header.boundingBox())?.y).toBe(initial.y);
});
