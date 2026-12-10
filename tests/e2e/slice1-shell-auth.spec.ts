import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'test-results', 'screenshots', 'slice1');
const VIEWPORTS = [
  { name: '320', width: 320, height: 640 },
  { name: '375', width: 375, height: 812 },
  { name: '768', width: 768, height: 1024 },
  { name: '1280', width: 1280, height: 800 },
  { name: '1920', width: 1920, height: 1080 },
] as const;

test.describe('Slice 1: Separate /login & /signin Routes, Auth Redirect Gate, Mobile OTP & Responsive Visuals', () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test('redirects signed-out traffic from / and /explore to /login, supports /signin and Mobile OTP, removes Discover & header search, and renders responsive layouts', async ({
    page,
    request,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    let sawEmulatorRecaptcha501 = false;

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (sawEmulatorRecaptcha501 && text.includes('status of 501 (Not Implemented)')) {
          return;
        }
        consoleErrors.push(text);
      }
    });
    page.on('response', (res) => {
      if (res.status() === 501 && res.url().includes('/v2/recaptchaConfig')) {
        // Expected Firebase Auth Emulator behavior when checking Enterprise config before mock reCAPTCHA
        sawEmulatorRecaptcha501 = true;
        return;
      }
      if (res.status() >= 400) {
        consoleErrors.push(`HTTP ${res.status()} on ${res.url()}`);
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    // 1. Verify /api/health
    const healthRes = await request.get('/api/health');
    expect(healthRes.ok()).toBeTruthy();
    const healthJson = await healthRes.json();
    expect(healthJson.ok).toBe(true);
    expect(healthJson.emulators).toBe(true);

    // 2. Visiting `/` and `/explore` signed out redirects to `/login` (never inline on `/`)
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('button', { name: /Continue with Google/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Password' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Mobile' })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Magic link/i })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Discover', exact: true })).toHaveCount(0);
    await expect(page.getByRole('complementary', { name: 'Catalog navigation' })).toHaveCount(0);

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'auth-1280-light.png'),
      fullPage: false,
    });

    await page.goto('/explore');
    await expect(page).toHaveURL(/\/login\?next=%2Fexplore/);
    await expect(page.getByRole('heading', { name: 'Web Store Directory' })).toHaveCount(0);

    // Verify dedicated `/signin` route works identically
    await page.goto('/signin');
    await expect(page).toHaveURL(/\/signin$/);
    await expect(page.getByRole('button', { name: /Continue with Google/i })).toBeVisible();

    // Check auth portal overflow at mobile 320px & 375px
    for (const vp of [
      { width: 320, height: 640 },
      { width: 375, height: 812 },
    ]) {
      await page.setViewportSize(vp);
      const authOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(authOverflow, `Auth portal overflow at ${vp.width}px`).toBe(false);
    }

    // 3. Complete Mobile OTP Sign-In on `/login` via Firebase Auth Emulator
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/login');
    await page.getByRole('tab', { name: 'Mobile' }).click();
    await page.getByLabel('Country code').selectOption('+1');
    const phoneDigits = '5550199420';
    const expectedE164 = '+15550199420';
    await page.getByLabel('Mobile number').fill(phoneDigits);
    await page.getByRole('button', { name: 'Send OTP code' }).click();

    await expect(page.getByLabel('6-digit OTP code')).toBeVisible();

    const codesRes = await request.get(
      'http://127.0.0.1:9099/emulator/v1/projects/webstorehere/verificationCodes',
    );
    expect(codesRes.ok()).toBeTruthy();
    const codesJson = await codesRes.json();
    const matchingCode = [...(codesJson.verificationCodes || [])]
      .reverse()
      .find((entry: { phoneNumber?: string; code?: string }) => entry.phoneNumber === expectedE164);
    expect(matchingCode?.code).toBeTruthy();

    await page.getByLabel('6-digit OTP code').fill(matchingCode.code);
    await page.getByRole('button', { name: 'Verify & sign in' }).click();

    // 4. Signed-in Discover loads on `/` directly with spotlight slides (NO header search & NO Discover search bar)
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Discover', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Modern Frontend Engineering' })).toBeVisible();
    await expect(page.getByText('Private Q4 Infrastructure Migration Notes')).toHaveCount(0);
    await expect(page.locator('header input[type="search"]')).toHaveCount(0);
    await expect(page.locator('#main-content input[type="search"]')).toHaveCount(0);

    // 5. `/` shortcut jumps from Discover to `/explore`, where directory search is ready
    await page.keyboard.press('/');
    await expect(page).toHaveURL(/\/explore/);
    await page.keyboard.press('/');
    const exploreSearch = page.getByLabel('Live search web store directory');
    await expect(exploreSearch).toBeFocused();
    await exploreSearch.fill('nextjs');
    await expect(page.getByText(/Next\.js Documentation/i).first()).toBeVisible();
    await expect(page.locator('header input[type="search"]')).toHaveCount(0);

    // 6. Screenshot Matrix across 320, 375, 768, 1280, 1920 in light & dark on signed-in Discover
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Discover', exact: true })).toBeVisible();
    await page.waitForTimeout(400);
    const brokenImages = await page.evaluate(() =>
      Array.from(document.images)
        .filter((img) => img.getBoundingClientRect().top < window.innerHeight)
        .filter((img) => img.complete && img.naturalWidth === 0)
        .map((img) => img.src),
    );
    expect(brokenImages, `Broken visible images: ${brokenImages.join(', ')}`).toEqual([]);

    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => {
        localStorage.setItem('shelfmark-theme', t);
        document.documentElement.classList.toggle('dark', t === 'dark');
        document.documentElement.style.colorScheme = t;
      }, theme);

      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.waitForTimeout(100);
        const hasOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        );
        expect(hasOverflow, `Horizontal overflow at ${vp.name}px (${theme})`).toBe(false);

        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, `home-${vp.name}-${theme}.png`),
          fullPage: false,
        });
      }
    }

    // Reset theme to light
    await page.evaluate(() => {
      localStorage.setItem('shelfmark-theme', 'light');
      document.documentElement.classList.remove('dark');
      document.documentElement.style.colorScheme = 'light';
    });
    await page.setViewportSize({ width: 1280, height: 800 });

    // 7. Verify Account menu (2 items: Settings + Sign out), phone identity, /settings, and Sign out redirects to `/login`
    await page.getByRole('button', { name: 'Account menu' }).click();
    await expect(
      page.getByRole('menu').getByText(expectedE164, { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByRole('menuitem')).toHaveCount(2);
    await page.getByRole('menuitem', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/settings/);
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();

    await page.getByRole('button', { name: 'Account menu' }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('button', { name: /Continue with Google/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Settings' })).toHaveCount(0);

    expect(consoleErrors, `Console errors: ${consoleErrors.join('\n')}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join('\n')}`).toEqual([]);
  });
});
