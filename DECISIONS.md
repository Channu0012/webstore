# Architecture & Product Decisions Log — Shelfmark

Every meaningful product, architecture, security, design, and tooling decision is recorded here chronologically.

---

## DEC-001: Product Name & Brand Identity

- **Decision**: Name the product **Shelfmark** (`shelfmark.app`).
- **Rationale**: A shelfmark is the exact catalog identifier that makes any volume instantly retrievable on a shelf. It communicates calm library organization and store-grade curation without imitating Chrome Web Store's name, Google brand, or colors.
- **Identity Rules**: Geometric rounded-frame + bookmark-notch SVG mark; no emoji icons; restrained accent color (**Deep Spruce Teal** `#0E6B63` light / `#2DD4BF` dark) paired with neutral cool-slate surfaces.

## DEC-002: Color Palette & WCAG AA Contrast Strategy

- **Decision**: Adopt a single restrained accent (`#0E6B63` light / `#2DD4BF` dark) on cool neutral canvases (`#F7F8FA` canvas, `#FFFFFF` card in light; `#0E1116` canvas, `#161B22` card in dark).
- **Verification**: Contrast ratios computed against sRGB relative luminance:
  - Primary body text `#111827` on `#FFFFFF` = **17.74:1**; `#F3F4F6` on `#161B22` = **15.72:1**.
  - Secondary text `#5B6472` on `#FFFFFF` = **5.98:1**; `#9CA3AF` on `#161B22` = **6.81:1**.
  - Accent `#0E6B63` on `#FFFFFF` = **6.36:1** (`#FFFFFF` on `#0E6B63` = **6.36:1**). Dark accent `#2DD4BF` on `#161B22` = **9.29:1** (`#091315` on `#2DD4BF` = **10.11:1**).
  - Control borders (`#6B7280` light = **4.83:1**; `#636E7B` dark = **3.33:1**) meet WCAG 1.4.11 non-text contrast (≥ 3.0:1).

## DEC-003: Typography & 8pt Spatial System

- **Decision**: Use **Inter** via `next/font/google` as the sole UI typeface with `font-variant-numeric: tabular-nums` for counts/stats, and system monospace only for code/shortcuts/URLs where clarity benefits.
- **Scale & Spacing**: Strict 8pt base spacing grid (`4px` half-step allowed for tight badge/icon padding only) and a unified 7-step type scale (`12px` caption, `13px` meta, `14px` body-sm, `16px` body, `18px` card-title/subhead, `24px` section-head, `32px` page-title).

## DEC-004: Firestore Data Model & Privacy Boundary

- **Decision**: Use four top-level domain collections (`users`, `links`, `collections`, `saves`) plus a server-only `rateLimits` collection (`allow read, write: if false;` in `firestore.rules`).
- **Privacy Design**:
  - `users/{uid}` is strictly owner-only (`email` and preferences are never publicly readable).
  - Public collections denormalize non-PII `ownerDisplayName` onto the collection document at creation/update time so visitors never read `users/{uid}`.
  - `links/{linkId}` uses deterministic ID `${ownerId}_${urlHash16}` (first 16 hex chars of SHA-256 of normalized URL) for atomic duplicate detection and idempotency.
  - Links default to `visibility: 'private'` (owner-only read). Only links explicitly published or included in a `public` collection carry `visibility: 'public'`. Private personal notes are stored in `users/{uid}/linkNotes/{linkId}` (or kept strictly private) rather than on a `visibility: 'public'` link doc, preventing accidental leakage.
  - `featured` boolean on `collections` and `saveCount` increments are protected in `firestore.rules` so clients cannot self-promote to Featured or inflate counts; only Admin SDK server route handlers modify them.

## DEC-005: Server-Side Ingestion, SSRF Defense & Storage Icon Caching

- **Decision**: All external URL fetching runs exclusively in authenticated, App-Check-verified Next.js Route Handlers (`/api/links/ingest`).
- **SSRF Controls**:
  - Parse URL via `new URL()`, allow only `http:` and `https:` protocols (reject credentials in URL, non-standard risky ports optional or allow 80/443/8080/8443? Better: allow standard 80/443 or any valid public port while strictly blocking private/loopback/link-local/carrier-grade NAT/reserved IP ranges).
  - Resolve DNS (`dns.lookup(..., { all: true })`) before EVERY HTTP hop (including manual redirects, max 4 redirects) and reject any address in RFC1918, loopback (`127.0.0.0/8`, `::1`), link-local (`169.254.0.0/16`, `fe80::/10`), CGNAT (`100.64.0.0/10`), unique local IPv6 (`fc00::/7`), unspecified (`0.0.0.0/8`, `::`), or IPv4-mapped IPv6 (`::ffff:127.0.0.1` etc.). Connect directly to the validated IP with `Host` header / custom `lookup` hook on `undici`/Node `fetch` to prevent DNS rebinding TOCTOU!
  - Enforce 5-second total/per-hop AbortController timeout and 1 MB streaming body byte cap (`Content-Length` check + byte counter on stream).
- **Icon Storage Security**:
  - Fetch icon through the same SSRF-safe fetcher (max 256 KB).
  - Validate magic bytes for PNG, JPEG, GIF, WebP, ICO; for SVG (`image/svg+xml`), strictly sanitize by rejecting or stripping `<script>`, `on*` event attributes, `<foreignObject>`, `<iframe>`, `<embed>`, `<object>`, and `javascript:`/`data:text/html` URIs (or fall back to letter tile if unsafe).
  - Store in Cloud Storage under `icons/{iconUrlSha256}.{ext}` so broken external favicons never break cards, and lock `storage.rules` so clients cannot write to `icons/`.

## DEC-006: Firebase App Check & Auth Strategy

- **Decision**: Wire Firebase App Check (`initializeAppCheck` with `ReCaptchaV3Provider` when site key is configured, and `FIREBASE_APPCHECK_DEBUG_TOKEN` in emulator/dev mode). Server API routes verify both `Authorization: Bearer <Firebase ID Token>` via `adminAuth.verifyIdToken(...)` and `X-Firebase-AppCheck` via `adminAppCheck.verifyToken(...)` (bypassed only when running explicitly against Firebase Emulator with `NEXT_PUBLIC_USE_EMULATORS=true` if App Check token is absent or using debug token, while enforcing verification whenever configured!).
- **Auth Providers**: Google OAuth (`signInWithPopup` / `signInWithRedirect` fallback) + Passwordless Email Link (`sendSignInLinkToEmail` / `signInWithEmailLink`) supported cleanly against Firebase Auth Emulator (including Playwright E2E reading emulator `oobCodes` REST endpoint to verify the real magic-link flow).

## DEC-007: Public SSR + Client Firestore SDK Architecture

- **Decision**: Public catalog pages (`/`, `/explore`, `/c/[slug]`, `/l/[id]`) render initial content via Next.js Server Components using Firebase Admin SDK (pointed at `FIRESTORE_EMULATOR_HOST` in dev/test) for instant LCP, SEO metadata, and OpenGraph tags, then hydrate with client components that use Firebase Client SDK (`firestore.rules`-enforced) for live personalization ("Your recent", saved state badges, instant search). Private workspace routes (`/library`, `/collections`, `/settings`) read/write directly through Firebase Client SDK (100% covered by `firestore.rules`) plus authenticated API route handlers for server-side ingestion/cloning.

## DEC-008: Testing & Quality Stack

- **Decision**:
  - **Unit + Rules Tests**: `vitest` + `@firebase/rules-unit-testing` running against the real Firebase Emulator Suite.
  - **E2E + Visual + Console Audit**: `@playwright/test` running against Next.js + Firebase Emulator Suite, capturing screenshots at `375`, `768`, `1280`, and `1920` px in both `light` and `dark` themes and asserting zero `console.error` / `pageerror`.
  - **Code Quality**: TypeScript `strict: true` + `noUncheckedIndexedAccess: true`, ESLint (`eslint-config-next`), Prettier.
  - **Justification for dependencies**:
    - `firebase`, `firebase-admin`: fixed stack requirement.
    - `lucide-react`, `@radix-ui/react-dialog`, `@radix-ui/react-tabs`, `@radix-ui/react-dropdown-menu`, `@radix-ui/react-checkbox`, `@radix-ui/react-toast` (or custom accessible toast/sonner? Let's use Radix primitives directly so every dependency is minimal and justified): fixed stack requirement (Radix/shadcn + lucide).
    - `clsx`, `tailwind-merge`: standard shadcn class merging helper (`cn`).
    - `cheerio` (or lightweight HTML parser like `linkedom` / `node-html-parser`): fast, zero-native-addon HTML `<head>` meta/icon extraction on server (justification: avoids brittle regex HTML parsing for `<meta>` and `<link rel="icon">`).
    - `vitest`, `@firebase/rules-unit-testing`, `@playwright/test`, `prettier`, `tsx`: test & formatting toolchain.

## DEC-009: Environment Separation (`webstorehere` vs `demo-shelfmark`) & Emulator Runner

- **Decision**: Store the project's Firebase Web SDK config (`webstorehere`) strictly in gitignored `.env.local` (loaded at runtime via `process.env.NEXT_PUBLIC_FIREBASE_*`), never committed to source control. Set `.firebaserc` default project to `webstorehere` for App Hosting / deploy, while keeping `demo-shelfmark` in automated emulator tests so test runs remain completely isolated from production.
- **Tooling Note**: On Windows, `firebase emulators:exec` can hang 10s on Logging Emulator shutdown (`firebase-tools@14.27`), and `.cmd` wrappers fail on spaces in the workspace path (`web store`). Created `scripts/with-emulators.mjs` spawning `firebase.js` directly with `shell: false`, polling the Emulator Hub, running the target test command, and cleanly terminating the emulator process tree.
- **Rules Lesson**: Firestore Security Rules enforce a 1000-expression evaluation budget per request and `list.join()` coerces numbers to strings. Replaced deep recursive list validation with inline `isTagList`/`isCollectionIdList` checks plus `diff().affectedKeys()` on updates; all 11 Firestore + Storage rules tests pass on the emulator.

## DEC-010: Self-Hosted Inter Variable Font (`@fontsource-variable/inter`)

- **Decision**: Load Inter via `next/font/local` referencing `@fontsource-variable/inter/files/inter-latin-wght-normal.woff2` instead of fetching from `fonts.googleapis.com` at build time.
- **Rationale**: Eliminates external network dependency during builds/CI, guarantees deterministic offline/sandbox builds, and delivers the single variable Inter typeface with `display: swap`.

## DEC-011: Node Native Test Runner (`tsx --test`) Under Windows Smart App Control

- **Decision**: Execute unit and Firestore/Storage rules tests via Node's built-in `node:test` + `tsx --test` (`scripts/run-tests.mjs`) instead of Vitest/Rollup.
- **Rationale**: Windows Smart App Control blocks unsigned native `.node` addons (`@rollup/rollup-win32-x64-msvc.node`). `tsx --test` + `node:test` + `node:assert/strict` requires zero unsigned `.node` binaries and runs in <1s.
