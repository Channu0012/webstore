import { expect, test } from '@playwright/test';

test.describe('Slice 3: Complete Firebase Auth, Firestore Library, Collections & Security E2E', () => {
  test('supports password sign-up, settings profile sync, SSRF guard, library CRUD, private notes, collection publish, and account deletion', async ({
    page,
    request,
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

    // 1. Deep health probe verifies Admin SDK + Firestore Emulator connectivity
    const deepHealth = await request.get('/api/health?deep=1');
    expect(deepHealth.ok()).toBeTruthy();
    const healthJson = await deepHealth.json();
    expect(healthJson.ok).toBe(true);
    expect(healthJson.firestoreReachable).toBe(true);

    // 2. Unauthenticated API calls must fail closed with 401
    const unauthIngest = await request.post('/api/links/ingest', {
      data: { url: 'https://example.com' },
    });
    expect(unauthIngest.status()).toBe(401);

    // 3. Sign up with Email & Password flow
    const uniqueSuffix = Date.now().toString(36);
    const email = `e2e-owner-${uniqueSuffix}@shelfmark.dev`;
    await page.goto('/signin');
    await page.getByRole('tab', { name: 'Password' }).click();
    await page.getByRole('button', { name: 'Create an account' }).click();
    await page.getByLabel('Display name').fill('Jordan Dev');
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password').fill('ShelfmarkTest123!');
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Discover', exact: true })).toBeVisible();

    // 4. Update profile & theme in Settings and verify Firestore persistence across reload
    await page.goto('/settings');
    await page.getByLabel('Display name').fill('Jordan Updated');
    await page.getByLabel(/Handle/i).fill(`jordan-${uniqueSuffix}`);
    await page.getByRole('button', { name: 'Save profile' }).click();
    await expect(page.getByText('Profile updated')).toBeVisible();

    await page.getByRole('button', { name: 'Dark', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Dark', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.waitForTimeout(300);
    await page.reload();
    await expect(page.getByLabel('Display name')).toHaveValue('Jordan Updated');
    await expect(page.getByLabel(/Handle/i)).toHaveValue(`jordan-${uniqueSuffix}`);
    await page.getByRole('button', { name: 'Light', exact: true }).click();
    await page.waitForTimeout(200);

    // 5. Save a public link to library and test private note + title edit in Library
    await page.goto('/');
    const firstCard = page.getByRole('region', { name: 'Trending' }).locator('article').first();
    await firstCard.getByRole('button', { name: 'Save' }).click();
    await expect(firstCard.getByRole('button', { name: 'Saved' })).toBeVisible();

    await page.goto('/library');
    await expect(page.locator('article').first()).toBeVisible();
    await page.locator('article').first().locator('button').first().click();
    const drawer = page.getByRole('dialog');
    await expect(drawer).toBeVisible();
    await drawer.getByRole('tab', { name: /Edit/i }).click();
    await drawer.getByLabel('Title').fill('My Annotated Reference');
    await drawer.getByLabel(/Private personal note/i).fill('Strictly owner-only secret note.');
    await drawer.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Link details saved')).toBeVisible();
    await page.keyboard.press('Escape');

    await page.reload();
    await expect(page.getByText('My Annotated Reference')).toBeVisible();

    // 6. Test instant Add-Link logo preview + URL safety validation + real SSRF API rejection
    await page.route('**/api/links/preview**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          url: 'https://github.com',
          domain: 'github.com',
          title: 'GitHub Preview',
          description: 'Where software is built.',
          iconUrl: '/api/logos?domain=github.com',
          ogImageUrl: null,
          fallbackColor: '#0E6B63',
          reusedFromCache: true,
          pageFetchError: null,
        }),
      });
    });

    await page.locator('main').getByRole('button', { name: 'Add link', exact: true }).click();
    const urlField = page.getByRole('textbox', { name: 'URL' });
    await urlField.fill('https://github.com');
    const previewCard = page.getByTestId('add-link-preview');
    await expect(previewCard).toBeVisible();
    await expect(previewCard.getByText('GitHub Preview')).toBeVisible();
    const previewImg = previewCard.locator('img');
    await expect(previewImg).toHaveAttribute('referrerpolicy', 'no-referrer');
    await expect(previewImg).toHaveAttribute('src', '/api/logos?domain=github.com');
    await page.unroute('**/api/links/preview**');

    await urlField.fill('javascript:alert(1)');
    await page.getByRole('button', { name: 'Save link' }).click();
    await expect(
      page.getByText(
        /Enter a valid http:\/\/ or https:\/\/ URL|Only http:\/\/ and https:\/\/ URLs/i,
      ),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();

    // Verify authenticated SSRF block directly against /api/links/ingest (must reject 169.254.169.254 with 400)
    const ssrfResult = await page.evaluate(async () => {
      const dbs = await indexedDB.databases();
      let token = '';
      for (const dbInfo of dbs) {
        if (!dbInfo.name || !dbInfo.name.includes('firebaseLocalStorage')) continue;
        token = await new Promise<string>((resolve) => {
          const req = indexedDB.open(dbInfo.name!);
          req.onsuccess = () => {
            const db = req.result;
            const tx = db.transaction('firebaseLocalStorage', 'readonly');
            const store = tx.objectStore('firebaseLocalStorage');
            const getAll = store.getAll();
            getAll.onsuccess = () => {
              const items = getAll.result as Array<{
                value?: { stsTokenManager?: { accessToken?: string } };
              }>;
              const found = items.find((i) => i?.value?.stsTokenManager?.accessToken);
              resolve(found?.value?.stsTokenManager?.accessToken || '');
            };
            getAll.onerror = () => resolve('');
          };
          req.onerror = () => resolve('');
        });
        if (token) break;
      }
      return token;
    });
    expect(ssrfResult).toBeTruthy();
    const ssrfRes = await request.post('/api/links/ingest', {
      headers: {
        Authorization: `Bearer ${ssrfResult}`,
        'X-Firebase-AppCheck': 'emulator-appcheck-token',
      },
      data: { url: 'http://169.254.169.254/latest/meta-data' },
    });
    expect(ssrfRes.status()).toBe(400);

    const previewSsrfRes = await request.get(
      '/api/links/preview?url=http%3A%2F%2F127.0.0.1%2Fadmin',
      {
        headers: {
          Authorization: `Bearer ${ssrfResult}`,
          'X-Firebase-AppCheck': 'emulator-appcheck-token',
        },
      },
    );
    expect(previewSsrfRes.status()).toBe(400);

    // 7. Create a collection, add link, publish it, and verify public /c/[slug] page
    await page.goto('/collections');
    await page.getByRole('button', { name: 'New collection' }).click();
    await page.getByLabel('Title').fill(`Curated Stack ${uniqueSuffix}`);
    await page.getByLabel('Description').fill('Production stack links.');
    await page.getByRole('button', { name: 'Create collection' }).click();

    await expect(page).toHaveURL(/\/collections\/.+/);
    await expect(page.getByRole('heading', { name: 'Collection Details' })).toBeVisible();

    const addButtons = page.getByRole('button', { name: 'Add', exact: true });
    await expect(addButtons.first()).toBeVisible();
    await addButtons.first().click();

    const customSlug = `curated-stack-${uniqueSuffix}`;
    await page.getByLabel('Share slug').fill(customSlug);
    await page.getByRole('button', { name: 'Publish collection' }).click();
    await expect(page.getByText('Collection published')).toBeVisible();

    await page.goto(`/c/${customSlug}`);
    await expect(
      page.getByRole('heading', { name: `Curated Stack ${uniqueSuffix}` }),
    ).toBeVisible();
    await expect(page.getByRole('main').getByText(/Curated by Jordan Updated/)).toBeVisible();

    await page.goto('/shelves');
    const publishedShelfCard = page
      .locator('article')
      .filter({ hasText: `Curated Stack ${uniqueSuffix}` })
      .first();
    await expect(publishedShelfCard).toBeVisible();
    await expect(publishedShelfCard.locator('img').first()).toBeVisible();

    // 8. Delete account & verify cleanup
    await page.goto('/settings');
    await page.getByRole('button', { name: /Delete account/i }).click();
    await page.getByLabel(new RegExp(email, 'i')).fill(email);
    await page.getByRole('button', { name: 'Permanently delete' }).click();
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole('button', { name: /Continue with Google/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Discover', exact: true })).toHaveCount(0);

    expect(consoleErrors, `Console errors: ${consoleErrors.join('\n')}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join('\n')}`).toEqual([]);
  });
});
