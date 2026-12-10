# Progress Checklist — Shelfmark

Each slice follows the loop: **PLAN -> BUILD -> VERIFY -> CRITIQUE -> FIX -> COMMIT**.

- [x] **Slice 0 (Phase 0)**: Planning, Design System, Data Schema, Firestore/Storage Rules, and Emulator Rules Unit Tests
- [x] **Slice 1**: App Scaffold, Design Tokens, Chrome Web Store Layout Shell, Firebase Auth (Google + Email Link) & Emulator Seed
- [ ] **Slice 2**: Home Storefront & Explore (`/` & `/explore`), Featured Carousel, Discovery Rows, Link Cards, Detail Drawer/Page (`/l/[id]`)
- [ ] **Slice 3**: Paste-Anywhere Optimistic URL Ingestion, Duplicate Detection, SSRF-Safe Fetcher & Storage Icon Caching
- [ ] **Slice 4**: Personal Library (`/library`), Instant Search (`/`), Keyboard Shortcuts (`N`), Filtering & Bulk Actions with Undo
- [ ] **Slice 5**: Collections (`/collections`, `/collections/[id]`) & Public Collection Pages (`/c/[slug]`, OG Images, Save to Library)
- [ ] **Slice 6**: Final Hardening, Lighthouse Mobile Audit, Multi-Viewport/Theme Visual Review, `README.md`, `SECURITY.md`, Launch Checklist & Final Report

---

## Loop Memory & Notes

- _2026-12-08 (Slice 0)_: Phase 0 complete. Created `DECISIONS.md`, `PLAN.md`, `DESIGN.md`, `DATA.md`, `firestore.rules`, `storage.rules`, `firestore.indexes.json`, `firebase.json`, `.firebaserc`, `.env.example`, `.env.local` (gitignored), `scripts/with-emulators.mjs`, and emulator rules tests (`tests/rules/firestore.rules.test.ts` + `tests/rules/storage.rules.test.ts`).
  - **What I learned**: (1) Firestore rules `list.join(',')` coerces non-strings to strings, so explicit `val[i] is string` checks are required; (2) unrolling nested helper calls on 20-item arrays during `update` hit Firestore's 1000-expression AST limit until simplified with `diff().affectedKeys()` and inline index checks; (3) Windows workspace path spaces require spawning `node` directly (`shell: false`) in `with-emulators.mjs`.
  - **Next (Slice 1)**: Install Next.js App Router, Tailwind CSS, Radix UI primitives, `lucide-react`, `firebase-admin`, ESLint, Prettier, Playwright; scaffold design tokens in `globals.css`, responsive Chrome Web Store layout shell (top bar, pill search, account menu, collapsible left rail), Firebase client + Admin SDK + App Check wiring, Google + Email Link auth, and deterministic emulator seed script.
- _2026-12-09 (Slice 1)_: Slice 1 verified green (`typecheck`, `lint`, `format:check`, 4/4 `test:unit`, 11/11 `test:rules`, isolated `.next-e2e` build, Playwright E2E + Auth Emulator + 8 screenshots reviewed at 375/768/1280/1920 light & dark with 0 console/HTTP errors).
  - **What I learned**: (1) Windows Smart App Control blocks unsigned `@rollup/rollup-win32-x64-msvc.node` inside Vitest, so running unit/rules tests via `tsx --test` (`node:test`) avoids native `.node` addons cleanly; (2) `CustomProvider` App Check in emulator mode must not set `FIREBASE_APPCHECK_DEBUG_TOKEN=true` or it triggers 403s against `content-firebaseappcheck.googleapis.com`; (3) isolating `.next-e2e` prevents collision with concurrent `next dev`.
  - **Next (Slice 2)**: Build full Chrome Web Store Home storefront (`FeaturedCarousel` with pause/prev/next + reduced-motion, horizontal-scroll `"Trending"`, `"New"`, and authenticated `"Your recent"` shelves), interactive `Save` toggles wired to `POST /api/saves`, and interactive `LinkDetailDrawer` + `/l/[id]` tabs (`Overview`, `Collections`, `Related`, Share).
