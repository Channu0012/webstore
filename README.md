# Shelfmark

**Shelfmark** is a production-ready, full-stack **Web Store & Personal Link Launchpad** built with **Next.js 15 (App Router)**, **React 19**, **Tailwind CSS v4**, and **Firebase** (Authentication, Cloud Firestore, Cloud Storage, and optional App Check).

Users sign in to explore **1,135+ curated web apps and AI tools** across 7 categories, browse **16+ curated and community Starter Shelves**, ingest custom URLs with automated SSRF-safe metadata & site logo resolution, sync a personal Library across devices, and publish shareable public collections with dynamic Open Graph cards.

---

## Key Capabilities

- **Curated Web Store (`/`, `/explore`, `/shelves`, `/c/[slug]`, `/l/[id]`)**
  - **Discover (`/`)**: Slide-first spotlight carousel highlighting featured tool stacks and recent saves.
  - **Explore All (`/explore`)**: Live search suggestions (`/api/search/suggest`), category filtering (`Developer Tools`, `Design & UI`, `AI & Research`, `Docs & Reference`, `Productivity`, `Media & Audio`, `General`), sorting, and paginated browsing.
  - **Starter Shelves (`/shelves`)**: Dedicated searchable and sortable directory displaying both built-in curated stacks and user-published public collections with multi-icon app logo grids.
  - **Shareable Collection Pages (`/c/[slug]`)**: Public collection landing pages with dynamically generated Open Graph images (`/c/[slug]/opengraph-image`).
- **Authentication Portal (`/login`, `/signin`)**
  - Dedicated sign-in and sign-up routes protecting workspace navigation.
  - Supports **Continue with Google**, **Email & Password** (sign in, sign up, and password reset), and **Mobile Phone OTP**.
  - Strict open-redirect sanitization via `resolveSafeNextPath`.
- **Automatic Logo & Metadata Ingestion (`/api/links/ingest`, `/api/links/preview`, `/api/logos`)**
  - Server-side resolution walks `<link rel="apple-touch-icon">` / `<link rel="icon">`, `/favicon.ico`, fallback icon providers, and crisp deterministic letter avatars as a zero-broken-image guarantee.
  - Live URL preview in the **Add Link** dialog before saving.
  - Frontend `<LinkLogoTile>` applies `referrerPolicy="no-referrer"`, intersection-based lazy loading, and ordered client fallbacks.
- **Personal Library & Custom Stacks (`/library`, `/collections`, `/collections/[id]`, `/settings`)**
  - Save curated or custom links, attach private per-user notes (`users/{uid}/linkNotes/{linkId}`), organize links into collections, and toggle public/private visibility with atomic slug claiming (`/api/collections/[id]/visibility`).
  - Persistent light/dark/system themes and typography preferences synced in user settings.

---

## Security Architecture

Shelfmark applies defense-in-depth across client rules, server routes, network fetches, and HTTP headers:

1. **SSRF & Fetch Hardening (`src/lib/server/ssrf-fetch.ts`)**
   - Rejects non-HTTP(S) protocols, embedded URL credentials, `localhost`, loopback (`127.0.0.0/8`), RFC1918 private networks, CGNAT (`100.64.0.0/10`), link-local / cloud metadata (`169.254.0.0/16`), and private/mapped IPv6 addresses before socket connection.
   - Enforces strict request timeouts, response size limits, binary magic-byte image checks, and SVG sanitization (`metadata-extract.ts`) stripping `<script>`, event handlers, and external references.
2. **Scoped API Rate Limiting (`src/lib/server/rate-limit.ts`)**
   - Sliding-window per-user and per-IP rate limiting across all `/api/*` endpoints (`/api/links/ingest`, `/api/links/preview`, `/api/links/[id]/refresh`, `/api/links/backfill-logos`, `/api/logos`, `/api/collections/[id]/visibility`, `/api/profile`, `/api/saves`, `/api/account`, `/api/directory`, `/api/search/suggest`, `/api/health`).
3. **Strict Firestore & Cloud Storage Rules (`firestore.rules`, `storage.rules`)**
   - Default-deny catch-all rules (`match /{document=**}` and `match /{allPaths=**}`).
   - Strict field allowlists, string/array length caps, hex/URL format validation, immutable server-managed fields (`saveCount`, `iconUrl`, `iconStoragePath`, `ogImageUrl`, `fetchedAt`), and server-only `collectionSlugs`, `rateLimits`, and `siteLogos`.
   - Cloud Storage `icons/{iconFile}` grants public `get` only while blocking directory listing and all direct client writes.
4. **Security Response Headers (`next.config.ts`)**
   - Enforces Content Security Policy (`frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `poweredByHeader: false`, and production HSTS.
5. **Secret Hygiene**
   - Never commit `.env*`, service account JSON credentials, or private keys (`.gitignore` excludes `.env`, `.env*.local`, `*firebase-adminsdk*.json`, `*service-account*.json`, `*.pem`, `*.key`, and `.vercel/`).
   - `NEXT_PUBLIC_FIREBASE_*` keys are strictly public Firebase Web SDK configuration; privileged Admin SDK operations accept `FIREBASE_SERVICE_ACCOUNT_KEY` or `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY` (or Application Default Credentials on Google Cloud / Firebase App Hosting) strictly via runtime environment variables.

---

## Tech Stack

- **Framework**: Next.js 15 (App Router), React 19, TypeScript 5
- **Styling & UI**: Tailwind CSS v4, Radix UI (`Dialog`, `DropdownMenu`, `Tabs`, `Tooltip`, `Checkbox`), Lucide Icons
- **Backend & Data**: Firebase Auth, Cloud Firestore, Cloud Storage, Firebase Admin SDK, Firebase App Check
- **HTML Parsing**: Cheerio
- **Quality & Testing**: ESLint, Prettier, Vitest (Unit tests + `@firebase/rules-unit-testing`), Playwright (End-to-End against live Firebase Emulators)

---

## Local Setup & Development

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` (already gitignored):

```bash
cp .env.example .env.local
```

| Variable                                   | Scope                    | Description                                                                                            |
| ------------------------------------------ | ------------------------ | ------------------------------------------------------------------------------------------------------ |
| `NEXT_PUBLIC_FIREBASE_API_KEY`             | Public client            | Firebase Web API key                                                                                   |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`         | Public client            | Firebase Auth domain (`<project>.firebaseapp.com`)                                                     |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID`          | Public client            | Firebase project ID                                                                                    |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`      | Public client            | Firebase Storage bucket                                                                                |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | Public client            | Firebase Cloud Messaging sender ID                                                                     |
| `NEXT_PUBLIC_FIREBASE_APP_ID`              | Public client            | Firebase Web App ID                                                                                    |
| `NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID`      | Public client (optional) | Google Analytics measurement ID                                                                        |
| `NEXT_PUBLIC_USE_EMULATORS`                | Client/Server            | Set `'true'` for local Firebase Emulators, `'false'` in production                                     |
| `NEXT_PUBLIC_RECAPTCHA_SITE_KEY`           | Public client (optional) | ReCaptcha v3 site key for Firebase App Check                                                           |
| `ENFORCE_APP_CHECK`                        | Server (optional)        | Set `'true'` to enforce App Check verification on API routes                                           |
| `FIREBASE_PROJECT_ID`                      | Server                   | Firebase project ID for Admin SDK                                                                      |
| `FIREBASE_STORAGE_BUCKET`                  | Server                   | Storage bucket for server-cached favicons                                                              |
| `FIREBASE_SERVICE_ACCOUNT_KEY`             | **Secret (Server only)** | Single-line JSON service account credentials (or use `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY`) |
| `NEXT_PUBLIC_APP_URL`                      | Public URL               | Canonical app URL (`http://localhost:3000` locally or production URL on Vercel)                        |

### 3. Run Locally with Firebase Emulators

Starts Auth, Firestore, and Storage emulators, seeds sample users/links/collections, and launches the Next.js dev server:

```bash
npm run dev:local
```

> **Standard Next.js dev server against production Firebase** (set `NEXT_PUBLIC_USE_EMULATORS=false` in `.env.local`):
>
> ```bash
> npm run dev
> ```

---

## Verification & Test Suites

Run static analysis, security rules tests, unit tests, and end-to-end Playwright specs:

```bash
# Typechecking, lint (zero warnings), and formatting
npm run typecheck
npm run lint -- --max-warnings 0
npm run format:check

# Unit tests (catalog integrity, URL normalization, SSRF & SVG sanitization)
npm run test:unit

# Firestore & Cloud Storage Security Rules tests (starts emulators automatically)
npm run test:rules

# Full-stack Playwright E2E tests (auth gates, saves, collections, starter shelves, responsive viewports)
npm run test:e2e
```

---

## Deploying to Vercel & Firebase

1. **Publish Firebase Rules & Indexes**:
   Deploy `firestore.rules`, `firestore.indexes.json`, and `storage.rules` to your Firebase project:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes,storage
   ```
2. **Enable Auth Providers & Authorized Domains**:
   In Firebase Console -> **Authentication**:
   - Enable **Google**, **Email/Password**, and **Phone** providers.
   - Add your deployed production domain (e.g., `your-app.vercel.app`) under **Settings -> Authorized domains**.
3. **Configure Vercel Environment Variables**:
   Add all client `NEXT_PUBLIC_FIREBASE_*` keys, `NEXT_PUBLIC_USE_EMULATORS=false`, `FIREBASE_PROJECT_ID`, `FIREBASE_STORAGE_BUCKET`, `NEXT_PUBLIC_APP_URL`, and optionally server Admin credentials (`FIREBASE_SERVICE_ACCOUNT_KEY`) inside Vercel Project Settings (never inside Git).
4. **Deploy**:
   Connect the GitHub repository to Vercel or deploy via Vercel CLI (`vercel --prod`).

---

## Project Structure

```text
src/
  app/                 Next.js App Router pages, layouts, and API routes
  components/          UI primitives, auth portal, storefront shelves, drawers
  hooks/               Firestore real-time library & collection hooks
  lib/
    catalog/           Curated 1,100+ tool index, collections, icon manifest
    data/              Public catalog queries, carousel & shelf enrichment
    firebase/          Client SDK init, Admin SDK verification, REST helpers
    server/            SSRF-safe fetch, HTML/SVG sanitization, rate limiting
    url/               Canonical URL normalization, hashing, logo fallbacks
tests/
  unit/                Vitest unit specs (catalog, normalize, SSRF, sanitization)
  rules/               Firestore & Storage Security Rules unit tests
  e2e/                 Playwright browser specs across viewports & light/dark themes
firestore.rules        Schema-validated Firestore access control rules
storage.rules          Cloud Storage read-only icon bucket rules
firestore.indexes.json Composite indexes for public/private queries
```
