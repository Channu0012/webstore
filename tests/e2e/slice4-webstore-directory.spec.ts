import { expect, test } from '@playwright/test';

test.describe('Slice 4: 1,000+ Web Store Directory, Filters, Pagination & Curated Saves', () => {
  test('renders 1,000+ categorized web tools behind /login gate with slide-first Discover, Explore live search, sidebar category filter, pagination, curated shelf search, and live Firestore saving', async ({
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

    // 1. Machine endpoints, robots.txt, sitemap.xml & security headers
    const robotsRes = await request.get('/robots.txt');
    expect(robotsRes.status()).toBe(200);
    const robotsTxt = await robotsRes.text();
    expect(robotsTxt).toContain('Disallow: /api/');
    expect(robotsTxt).toContain('/login');

    const sitemapRes = await request.get('/sitemap.xml');
    expect(sitemapRes.status()).toBe(200);
    const sitemapXml = await sitemapRes.text();
    expect(sitemapXml).toContain('/explore');

    const unauthCustomLogo = await request.get('/api/logos?url=https://example.org/icon.png');
    expect(unauthCustomLogo.status()).toBe(401);

    const dirRes = await request.get('/api/directory?page=1&limit=36');
    expect(dirRes.ok()).toBeTruthy();
    expect(dirRes.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(dirRes.headers()['x-frame-options']).toBe('DENY');
    const dirJson = await dirRes.json();
    expect(dirJson.totalCatalogCount).toBeGreaterThanOrEqual(1000);
    expect(dirJson.links.length).toBe(36);
    expect(dirJson.hasMore).toBe(true);

    // 2. Unauthenticated visit to `/` redirects cleanly to `/login` (never renders Discover or inline login on `/`)
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('button', { name: /Continue with Google/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Discover', exact: true })).toHaveCount(0);

    const email = `webstore-${Date.now().toString(36)}@shelfmark.dev`;
    await page.getByRole('tab', { name: 'Password' }).click();
    await page.getByRole('button', { name: 'Create an account' }).click();
    await page.getByLabel('Display name').fill('Web Store Tester');
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password').fill('ShelfmarkTest123!');
    await page.getByRole('button', { name: 'Create account' }).click();

    // 3. Discover lands on `/` with light theme, NO search bar on Discover or Header, and slides directly visible
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    await expect(page.locator('header input[type="search"]')).toHaveCount(0);
    await expect(page.locator('#main-content input[type="search"]')).toHaveCount(0);
    await expect(
      page.locator('header').getByRole('button', { name: /Switch to .* theme/i }),
    ).toHaveCount(0);
    await expect(page.getByText(/indexed web apps/i)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Modern Frontend Engineering' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Trending', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Browse by category' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Browse all/i })).toHaveCount(0);

    const overflowDesktop = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflowDesktop).toBe(false);

    // 4. Mobile responsiveness check (375px)
    await page.setViewportSize({ width: 375, height: 812 });
    const overflowMobile = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflowMobile).toBe(false);
    await page.setViewportSize({ width: 1280, height: 800 });

    // 5. Explore directory pagination, real-time live typing search, sidebar category filter, sort
    await page.goto('/explore');
    await expect(page.getByRole('navigation', { name: 'Filter by category' })).toHaveCount(0);
    await expect(page.getByText('Quick try:')).toHaveCount(0);
    await expect(page.getByText('Topics:')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Curated Starter Shelves' })).toHaveCount(0);
    await expect(page.getByText(/Showing 36 of 1,/)).toBeVisible();
    await page.getByRole('button', { name: /Load more tools/i }).click();
    await expect(page.getByText(/Showing 72 of 1,/)).toBeVisible();

    const exploreSearch = page.getByLabel('Live search web store directory');
    await exploreSearch.fill('phot');
    await expect(page.getByTestId('explore-live-suggestions')).toBeVisible();
    await expect(page.locator('article').filter({ hasText: 'Photopea' }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Clear directory search' }).click();
    await expect(page.getByText(/Showing 36 of 1,/)).toBeVisible();

    await page.getByRole('link', { name: 'Name A–Z' }).click();
    await expect(page).toHaveURL(/sort=az/);
    await page
      .getByRole('complementary', { name: 'Catalog navigation' })
      .getByRole('link', { name: /^AI & Research/ })
      .click();
    await expect(page).toHaveURL(/category=ai/);

    // 5b. Dedicated Starter Shelves page via Sidebar navigation
    await page
      .getByRole('complementary', { name: 'Catalog navigation' })
      .getByRole('link', { name: 'Starter Shelves' })
      .click();
    await expect(page).toHaveURL(/\/shelves$/);
    await expect(page.getByRole('heading', { name: 'Curated Starter Shelves' })).toBeVisible();
    const shelvesSearch = page.getByLabel('Search curated starter shelves');
    await shelvesSearch.fill('AI Builders');
    await expect(page.getByRole('heading', { name: 'AI Builders & Agents Stack' })).toBeVisible();
    await page.getByRole('button', { name: 'Clear shelves search' }).click();

    // 6. Curated starter shelf route renders rich member list + live collection search
    await page.getByRole('link', { name: /AI Builders & Agents Stack/i }).click();
    await expect(page).toHaveURL(/\/c\/ai-builders-agents-stack/);
    await expect(page.getByRole('heading', { name: 'AI Builders & Agents Stack' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'ChatGPT', exact: true })).toBeVisible();
    const stackSearch = page.getByLabel('Search tools in collection');
    await stackSearch.fill('claude');
    await expect(page.getByRole('heading', { name: 'ChatGPT', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Clear collection tool search' }).click();
    await expect(page.getByRole('heading', { name: 'ChatGPT', exact: true })).toBeVisible();

    // 7. Curated item drawer renders clean overview and broken-image audit passes
    await page.goto('/explore?category=design&q=figma');
    await page
      .locator('article')
      .filter({ hasText: 'Figma' })
      .first()
      .getByRole('button', { name: 'Figma', exact: true })
      .click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');

    // Navigate page-to-page onto dedicated /l/[id] tool page as well
    await page
      .locator('article')
      .filter({ hasText: 'Figma' })
      .first()
      .getByRole('button', { name: 'Figma', exact: true })
      .click();
    await page.getByRole('dialog').getByRole('link', { name: 'Open page' }).click();
    await expect(page).toHaveURL(/\/l\//);
    await expect(page.getByRole('heading', { name: 'Figma' })).toBeVisible();
    await page.goto('/explore?category=design&q=figma');

    const brokenImages = await page.evaluate(
      () =>
        Array.from(document.querySelectorAll('img'))
          .filter((img) => img.getBoundingClientRect().top < window.innerHeight + 100)
          .filter((img) => img.complete && img.naturalWidth === 0).length,
    );
    expect(brokenImages).toBe(0);

    // 8. Save curated Web Store item -> persists to My Library & search Library + Add Custom Link
    await page.goto('/explore?category=design&q=photopea');
    const photopeaCard = page.locator('article').filter({ hasText: 'Photopea' }).first();
    await photopeaCard.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(photopeaCard.getByRole('button', { name: 'Saved', exact: true })).toBeVisible();

    await page.goto('/library');
    await expect(page.getByRole('heading', { name: 'Photopea', exact: true })).toBeVisible();

    await page.getByRole('banner').getByRole('button', { name: 'Add link', exact: true }).click();
    await page.getByRole('textbox', { name: 'URL' }).fill('https://github.com/vercel/next.js');
    await page.getByLabel(/Tool name/i).fill('Added Custom Web Tool');
    await page.getByRole('button', { name: 'Save link' }).click();
    await expect(
      page.getByRole('heading', { name: 'Added Custom Web Tool', exact: true }),
    ).toBeVisible();

    const librarySearch = page.getByLabel('Filter your library');
    await librarySearch.fill('Added Custom');
    await expect(page.getByRole('heading', { name: 'Photopea', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Clear library filter' }).click();
    await expect(page.getByRole('heading', { name: 'Photopea', exact: true })).toBeVisible();

    // 9. Profile menu stays clean (Settings + Sign out only) & Settings updates theme and text font
    await page.getByRole('button', { name: 'Account menu' }).click();
    await expect(page.getByRole('menuitem')).toHaveCount(2);
    await expect(page.getByRole('menuitem', { name: 'Settings' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Sign out' })).toBeVisible();
    await page.getByRole('menuitem', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/settings/);

    await page.getByRole('button', { name: /Classic Serif/i }).click();
    await expect(page.locator('html')).toHaveAttribute('data-font', 'serif');
    await page.getByRole('button', { name: 'Dark', exact: true }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-font', 'serif');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
