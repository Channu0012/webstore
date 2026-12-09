# Product Plan — Shelfmark

**Shelfmark** is a production link library and curated web directory where users paste any URL, get automatic metadata and cached site icons, organize links into private or public collections, and discover/save curated collections from others.

---

## 1. Feature Split: MVP vs v1.1

### MVP (Launch Scope — All Quality Gates Enforced)

1. **Authentication & Account Menu**
   - Google OAuth sign-in and Passwordless Email Link sign-in via Firebase Auth (+ Emulator support).
   - Account menu with profile info, Light / Dark / System theme switcher, link to Personal Library & Settings, Sign Out.
2. **Chrome Web Store-Structured Discovery Shell**
   - Persistent sticky top bar: Shelfmark brand mark, large pill search bar (`/` shortcut, instant filtering & suggestions), quick `+ Add URL` (`N` shortcut) button, theme toggle, account menu.
   - Persistent collapsible left rail on desktop (drawer on mobile): Explore Home, Categories (Developer Tools, Design, AI & ML, Docs & Reference, Productivity, Media), My Library, My Collections, Saved From Community.
3. **Home & Discovery (`/`, `/explore`)**
   - Featured Collections Carousel (keyboard accessible prev/next, pause/play control, reduced-motion static fallback, slide announcements).
   - Horizontal-scroll curated card rows: **Trending**, **New**, **Your Recent** (when signed in), plus category filter view.
   - Link Card: cached logo tile (or deterministic crisp letter tile fallback), title, clean domain, 2-line description, max 3 tags, one-click Save button with instant visual state.
4. **Link Detail Drawer & Dedicated Page (`/l/[id]`)**
   - Large logo tile, full title, canonical domain + external launch link, full description, metadata status indicator.
   - Accessible Tabs (`Overview`, `Collections`, `Related`), primary `Save` / `Saved` toggle button, copy share link button, and owner actions (edit metadata, add to collections, retry metadata fetch, delete).
5. **Paste-Anywhere Optimistic URL Ingestion & SSRF-Safe Fetcher**
   - Global paste listener (when not typing in an input/textarea), `+ Add URL` dialog (`N` shortcut), and paste bar.
   - Client-side URL validation, canonical URL normalization (lowercasing host, stripping `utm_*`/`fbclid`/`gclid`/`ref` noise, fragment handling), and instant duplicate detection.
   - Immediate optimistic card rendered in `pending` state.
   - Server-side `POST /api/links/ingest`: Firebase ID token + App Check verification, per-user Firestore rate limit, SSRF-safe HTTP/HTTPS fetcher (DNS lookup + private/loopback/link-local IP block on every redirect hop, max 4 redirects, 5s timeout, 1MB cap), `<title>`, `<meta description>`, `og:image`, and best icon (`apple-touch-icon` / `icon` / `shortcut icon` / `/favicon.ico`) copied & sanitized into Cloud Storage.
   - Automatic fallback letter tile if site has no icon or fetch fails; explicit Retry button on error state; offline banner + pending queue notice.
6. **Personal Library, Instant Search & Bulk Actions (`/library`)**
   - Instant client-side search across title, domain, description, and tags (`/` shortcut focuses search).
   - Filter pills by category, tag, status (`Ready`, `Fetching`, `Error`), and visibility (`Private`, `Public`).
   - Multi-select checkboxes + floating bulk action bar: Add to Collection, Add Tag, Toggle Visibility, Delete (with Undo toast).
7. **Collections & Public Shareable Collection Pages (`/collections`, `/c/[slug]`)**
   - Create, rename, describe, categorize, and delete collections; assign/remove links.
   - Private by default; explicit **Publish / Unpublish** flow with unique shareable slug (`/c/[slug]`), syncing member link visibility cleanly.
   - Public collection page (`/c/[slug]`): dynamic SEO `generateMetadata`, generated OpenGraph social image (`/c/[slug]/opengraph-image`), curator display name, link grid/list, and **"Save to my library"** button (creates user-owned collection copy + deduplicated links + increments `saveCount`).
8. **Universal Screen States & Accessibility**
   - Every view implements Skeleton Loading, Empty (with primary CTA), Error (with Retry), and Offline banner states.
   - Full keyboard navigation, visible focus rings, WCAG AA contrast in light & dark mode, `prefers-reduced-motion` support.

### v1.1 (Post-Launch Roadmap — Explicitly Out of MVP Scope)

1. **Browser Extension & Bookmarklet**: 1-click save from Chrome/Firefox toolbar with active tab URL + selection note.
2. **HTML Netscape Bookmarks Import / Export**: Bulk import from Chrome/Safari/Raindrop exports and JSON/CSV backup export.
3. **Collaborative Shared Collections**: Multi-editor permissions (`editors[]`) with invite links.
4. **Periodic Broken-Link & Metadata Refresh Cron**: Scheduled Cloud Run / Cloud Scheduler job to re-check dead links (`404`/`410`) and refresh stale icons.
5. **Custom Collection Cover Upload & Drag-and-Drop Card Reordering**: Manual link ordering within collections (with keyboard move up/down alternative).

---

## 2. Primary User Flows

1. **First-Time Discovery -> Save Flow**:
   Visitor lands on `/` -> browses Featured Collections Carousel and Trending/New rows -> clicks a Link Card -> Detail Drawer opens with Overview/Collections/Related tabs -> clicks `Save` -> prompted to sign in (Google or Email Link) -> upon auth, link saves into their Library and `saveCount` increments.
2. **Paste-Anywhere Capture Flow**:
   Signed-in user copies a URL and presses `Ctrl/Cmd+V` anywhere on Shelfmark (or presses `N` to open Add URL modal) -> URL is normalized and checked for duplicates -> if duplicate, highlights existing card with "Already in your library" toast + jump action -> if new, optimistic card appears immediately in `Fetching metadata...` state -> server `/api/links/ingest` validates, fetches metadata, stores icon in Firebase Storage, updates Firestore doc -> card hydrates smoothly with real logo, title, and description.
3. **Organize & Publish Collection Flow**:
   User opens `/library` -> searches or multi-selects 5 links -> clicks `Add to Collection` in bulk bar -> creates `"Design Systems Reference"` -> navigates to `/collections` -> opens collection -> toggles `Public` -> verifies share slug `design-systems-reference` -> copies share URL `/c/design-systems-reference`.
4. **Public Collection Save-to-Library Flow**:
   Another user opens `/c/design-systems-reference` -> sees SEO-rendered collection with curator, description, and cards -> clicks `Save to my library` -> server transaction clones collection to their private collections, copies non-duplicate links to their library, and increments collection `saveCount`.

---

## 3. Page & Route Map

| Route                              | Access                                            | Rendering                                      | Purpose                                                           |
| ---------------------------------- | ------------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------- |
| `/`                                | Public (+ personalized row when signed in)        | SSR (Admin SDK public data) + Client hydration | Storefront Home: Featured carousel, Trending, New, Your Recent    |
| `/explore`                         | Public                                            | SSR + Client filtering                         | Category & tag directory across all public links & collections    |
| `/c/[slug]`                        | Public (if `visibility == 'public'`)              | SSR + dynamic `generateMetadata` + OG image    | Public collection page with `"Save to my library"` and share      |
| `/c/[slug]/opengraph-image`        | Public                                            | Next.js Edge/Node OG Image route               | Dynamic crisp OG card preview for social sharing                  |
| `/l/[id]`                          | Public (if public) / Owner (if private)           | SSR (public) / Client (private)                | Dedicated permalink version of Link Detail view                   |
| `/library`                         | Authenticated (redirects/prompts sign-in if anon) | Client SDK (Firestore rules enforced)          | Personal link library, instant search, filters, bulk actions      |
| `/collections`                     | Authenticated                                     | Client SDK (Firestore rules enforced)          | Manage personal private & public collections                      |
| `/collections/[id]`                | Owner (or public redirect)                        | Client SDK                                     | Edit collection metadata, manage links, publish/unpublish         |
| `/signin`                          | Public                                            | Client Auth                                    | Google OAuth + Email Link sign-in & callback handler              |
| `/settings`                        | Authenticated                                     | Client SDK                                     | Profile display name, theme preference, account summary           |
| `/api/links/ingest`                | Authenticated + App Check                         | Server Route Handler                           | SSRF-safe metadata fetch + Storage icon upload + Firestore update |
| `/api/links/[id]/refresh`          | Authenticated Owner + App Check                   | Server Route Handler                           | Manual re-fetch of metadata/icon with rate limit                  |
| `/api/collections/[id]/visibility` | Authenticated Owner + App Check                   | Server Route Handler                           | Atomic slug uniqueness claim + link visibility sync               |
| `/api/saves`                       | Authenticated + App Check                         | Server Route Handler                           | Save/unsave public link or clone public collection to library     |
| `/api/health`                      | Public                                            | Server Route Handler                           | Health probe returning build/emulator readiness                   |

---

## 4. Technical & Product Risks & Mitigations

| Risk                                                                                                                 | Severity | Mitigation                                                                                                                                                                                                      |
| -------------------------------------------------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **SSRF via pasted URLs or redirects** (cloud metadata `169.254.169.254`, localhost, DNS rebinding, IPv4-mapped IPv6) | Critical | Custom DNS-resolving fetch agent verifying every resolved IP against private/reserved CIDR ranges before socket connection on every redirect hop; manual redirect loop (max 4); 5s timeout; 1MB byte cap.       |
| **Malicious SVG icon XSS**                                                                                           | High     | Sanitize SVGs strictly (reject/strip `<script>`, `foreignObject`, `on*`, `javascript:`) or fallback to letter tile; validate binary image magic bytes; lock `storage.rules` against client writes to `icons/`.  |
| **Leaking private links or user PII via public queries**                                                             | Critical | Strict `users/{uid}` owner-only rule; non-PII `ownerDisplayName` denormalized on public collections; `links` rule requires `visibility == 'public'` or `ownerId == uid`; personal notes kept private.           |
| **Abuse / Fetch Endpoint Exhaustion**                                                                                | High     | Auth required + App Check verification + Firestore transactional per-user sliding-window rate limit (e.g., 20 fetches / min, 200 / day) in server-only `rateLimits/{uid}`.                                      |
| **Large client bundles / poor mobile Lighthouse**                                                                    | Medium   | Server Components for public shells; code-split drawers/dialogs; strict icon subset from `lucide-react`; `next/font/google` Inter with `display: swap`; reserved image/tile dimensions to guarantee CLS < 0.05. |
| **Offline / flaky network mid-paste**                                                                                | Medium   | Detect `navigator.onLine` + Firestore offline persistence; optimistic card displays "Offline — queued for metadata fetch" with one-click retry when online.                                                     |
