import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'test-results', 'screenshots', 'slice2');
const VIEWPORTS = [
  { name: '375', width: 375, height: 812 },
  { name: '768', width: 768, height: 1024 },
  { name: '1280', width: 1280, height: 800 },
  { name: '1920', width: 1920, height: 1080 },
] as const;

test.describe('Slice 2: Storefront Carousel, Shelves, Detail Drawer & Save Flow', () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test('navigates featured carousel, opens detail drawer tabs, saves link to library, and passes multi-viewport checks', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
    page.on('response', (res) => {
      if (res.status() >= 400) {
        consoleErrors.push(`HTTP ${res.status()} on ${res.url()}`);
      }
    });

    // 1. Visiting `/` signed out redirects to `/login`; authenticate cleanly first
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('button', { name: /Continue with Google/i })).toBeVisible();

    const email = `slice2-${Date.now().toString(36)}@shelfmark.dev`;
    await page.getByRole('tab', { name: 'Password' }).click();
    await page.getByRole('button', { name: 'Create an account' }).click();
    await page.getByLabel('Display name').fill('Slice2 Tester');
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password').fill('ShelfmarkTest123!');
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Modern Frontend Engineering' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Your recent' })).toBeVisible();

    // 2. Featured carousel controls
    await page.getByRole('button', { name: 'Pause carousel rotation' }).click();
    await expect(page.getByRole('button', { name: 'Play carousel rotation' })).toBeVisible();
    await page.getByRole('button', { name: 'Next featured collection' }).click();
    await expect(page.getByRole('heading', { name: 'Design Systems & WCAG Craft' })).toBeVisible();
    await page.getByRole('button', { name: 'Previous featured collection' }).click();
    await expect(page.getByRole('heading', { name: 'Modern Frontend Engineering' })).toBeVisible();

    // 3. Open LinkDetailDrawer and switch tabs (Overview -> Collections -> Related)
    const trendingSection = page.getByRole('region', { name: 'Trending' });
    await trendingSection
      .getByRole('button', { name: /Next\.js Documentation/i })
      .first()
      .click();
    const drawer = page.getByRole('dialog');
    await expect(drawer).toBeVisible();
    await drawer.getByRole('tab', { name: /Collections/i }).click();
    await expect(drawer.getByText('Modern Frontend Engineering')).toBeVisible();
    await drawer.getByRole('tab', { name: /Related/i }).click();
    await expect(drawer.getByText(/Playwright|Vitest|Firebase/i).first()).toBeVisible();
    await drawer.getByRole('tab', { name: /Overview/i }).click();

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'drawer-1280-light.png') });
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();

    // 4. Screenshot matrix across 375, 768, 1280, 1920 light & dark
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => {
        localStorage.setItem('shelfmark-theme', t);
        document.documentElement.classList.toggle('dark', t === 'dark');
        document.documentElement.style.colorScheme = t;
      }, theme);
      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.waitForTimeout(100);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        );
        expect(overflow, `Overflow at ${vp.name}px (${theme})`).toBe(false);
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, `home-${vp.name}-${theme}.png`),
        });
      }
    }

    // Reset to light desktop
    await page.evaluate(() => {
      localStorage.setItem('shelfmark-theme', 'light');
      document.documentElement.classList.remove('dark');
      document.documentElement.style.colorScheme = 'light';
    });
    await page.setViewportSize({ width: 1280, height: 800 });

    // 5. Save first trending card & confirm persistence across reload
    const firstCard = page.getByRole('region', { name: 'Trending' }).locator('article').first();
    await firstCard.getByRole('button', { name: 'Save' }).click();
    await expect(firstCard.getByRole('button', { name: 'Saved' })).toBeVisible();

    await page.reload();
    await expect(
      page.getByRole('region', { name: 'Your recent' }).locator('article').first(),
    ).toBeVisible();
    await expect(
      page
        .getByRole('region', { name: 'Trending' })
        .locator('article')
        .first()
        .getByRole('button', { name: 'Saved' }),
    ).toBeVisible();

    expect(consoleErrors, `Console errors: ${consoleErrors.join('\n')}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join('\n')}`).toEqual([]);
  });
});
