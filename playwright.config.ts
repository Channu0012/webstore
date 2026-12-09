import fs from 'node:fs';
import { defineConfig } from '@playwright/test';

const cachedChromium =
  'C:\\Users\\chann\\AppData\\Local\\ms-playwright\\chromium-1243\\chrome-win64\\chrome.exe';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:3100',
    trace: 'retain-on-failure',
    launchOptions: fs.existsSync(cachedChromium) ? { executablePath: cachedChromium } : {},
  },
  webServer: {
    command: 'node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3100',
    url: 'http://127.0.0.1:3100/api/health',
    reuseExistingServer: false,
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: 60_000,
    env: {
      NEXT_DIST_DIR: '.next-e2e',
      NEXT_PUBLIC_USE_EMULATORS: 'true',
      NEXT_PUBLIC_APPCHECK_DEBUG_TOKEN: 'true',
      NEXT_PUBLIC_APP_URL: 'http://127.0.0.1:3100',
      FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
      FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
      FIREBASE_STORAGE_EMULATOR_HOST: '127.0.0.1:9199',
      FIREBASE_PROJECT_ID: 'webstorehere',
      FIREBASE_STORAGE_BUCKET: 'webstorehere.firebasestorage.app',
    },
  },
});
