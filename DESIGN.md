# Design System — Shelfmark

Design philosophy: **Calm, dense-but-airy, trustworthy, catalog-grade precision.** Structural rhythm inspired by modern software/extension stores (persistent top search shell, scannable left category rail, featured collection showcase, horizontal discovery shelves, dense-but-clean 16:10/square icon cards, slide-over detail inspection), executed with Shelfmark's own distinct brand identity.

**Strict Bans**: No gradient blobs, no ubiquitous glassmorphism, no emoji as UI icons, no lorem ipsum, no floating hero shapes, no inconsistent border radii.

---

## 1. Color Tokens (WCAG AA Verified)

All color tokens are defined as CSS custom properties in `src/app/globals.css` (`:root` and `.dark`) and mapped into Tailwind theme utilities.

### Light Theme (`:root`)

| Token                        | Hex                      | Purpose                                                        | Contrast Verification                              |
| ---------------------------- | ------------------------ | -------------------------------------------------------------- | -------------------------------------------------- |
| `--bg-canvas`                | `#F7F8FA`                | App shell & page background                                    | Base surface                                       |
| `--bg-surface`               | `#FFFFFF`                | Cards, drawers, modals, top bar                                | Elevated surface                                   |
| `--bg-subtle`                | `#EEF1F4`                | Hover pills, rail active neutral, input bg                     | Subtle contrast layer                              |
| `--bg-scrim`                 | `rgba(17, 24, 39, 0.45)` | Modal/drawer backdrop                                          | Dim overlay                                        |
| `--text-primary`             | `#111827`                | Headings, card titles, primary copy                            | **17.74:1** on `#FFFFFF`, **16.69:1** on `#F7F8FA` |
| `--text-secondary`           | `#5B6472`                | Descriptions, domain names, timestamps                         | **5.98:1** on `#FFFFFF`, **5.63:1** on `#F7F8FA`   |
| `--text-muted`               | `#64748B`                | Subtle captions, kbd hints, disabled hints                     | **4.76:1** on `#FFFFFF`                            |
| `--accent-primary`           | `#0E6B63`                | Deep Spruce Teal: primary CTA, active tab, links               | **6.36:1** on `#FFFFFF`, **5.99:1** on `#F7F8FA`   |
| `--accent-hover`             | `#0C5C55`                | Primary CTA hover                                              | **7.84:1** on `#FFFFFF`                            |
| `--accent-soft`              | `#E6F4F2`                | Selected nav pill, tag highlight bg                            | Pairs with `--accent-text-on-soft`                 |
| `--accent-text-on-soft`      | `#0B544E`                | Text inside soft accent pill/badge                             | **7.77:1** on `#E6F4F2`                            |
| `--on-accent`                | `#FFFFFF`                | Text/icons on `--accent-primary`                               | **6.36:1** on `#0E6B63`                            |
| `--border-hairline`          | `#E2E6EC`                | Card borders, section dividers, rail border                    | Structural separation                              |
| `--border-control`           | `#6B7280`                | Input borders, checkbox borders (WCAG 1.4.11)                  | **4.83:1** on `#FFFFFF` (≥ 3.0:1 UI rule)          |
| `--focus-ring`               | `#0E6B63`                | 2px keyboard focus outline (`outline-offset: 2px`)             | **6.36:1** on `#FFFFFF`                            |
| `--status-success-fg` / `bg` | `#047857` / `#ECFDF5`    | Ready badge, saved toast                                       | **5.21:1**                                         |
| `--status-warning-fg` / `bg` | `#B45309` / `#FFFBEB`    | Pending/offline notice                                         | **4.84:1**                                         |
| `--status-danger-fg` / `bg`  | `#B42318` / `#FEF3F2`    | Error alert, destructive CTA (`#FFFFFF` on `#B42318` = 6.57:1) | **6.05:1**                                         |

### Dark Theme (`.dark`)

| Token                        | Hex                   | Purpose                                            | Contrast Verification                              |
| ---------------------------- | --------------------- | -------------------------------------------------- | -------------------------------------------------- |
| `--bg-canvas`                | `#0E1116`             | App shell & page background                        | Base surface                                       |
| `--bg-surface`               | `#161B22`             | Cards, drawers, modals, top bar                    | Elevated surface                                   |
| `--bg-subtle`                | `#1E2530`             | Hover pills, search input bg                       | Subtle contrast layer                              |
| `--bg-scrim`                 | `rgba(0, 0, 0, 0.65)` | Modal/drawer backdrop                              | Dim overlay                                        |
| `--text-primary`             | `#F3F4F6`             | Headings, card titles, primary copy                | **17.18:1** on `#0E1116`, **15.72:1** on `#161B22` |
| `--text-secondary`           | `#9CA3AF`             | Descriptions, domains, timestamps                  | **7.45:1** on `#0E1116`, **6.81:1** on `#161B22`   |
| `--text-muted`               | `#9CA3AF`             | Captions, kbd hints (never drop below 4.5:1)       | **6.81:1** on `#161B22`                            |
| `--accent-primary`           | `#2DD4BF`             | Luminous Teal primary CTA & links                  | **10.16:1** on `#0E1116`, **9.29:1** on `#161B22`  |
| `--accent-hover`             | `#5EEAD4`             | Primary CTA hover                                  | **11.69:1** on `#161B22`                           |
| `--accent-soft`              | `#123835`             | Selected nav pill, active badge bg                 | Pairs with `--accent-text-on-soft`                 |
| `--accent-text-on-soft`      | `#5EEAD4`             | Text inside soft accent pill                       | **8.64:1** on `#123835`                            |
| `--on-accent`                | `#091315`             | Text/icons on `--accent-primary`                   | **10.11:1** on `#2DD4BF`                           |
| `--border-hairline`          | `#2A313D`             | Card borders, section dividers                     | Structural separation                              |
| `--border-control`           | `#636E7B`             | Input borders, checkbox borders                    | **3.33:1** on `#161B22` (≥ 3.0:1 UI rule)          |
| `--focus-ring`               | `#2DD4BF`             | 2px keyboard focus outline (`outline-offset: 2px`) | **9.29:1** on `#161B22`                            |
| `--status-success-fg` / `bg` | `#34D399` / `#0D2B22` | Ready badge, saved toast                           | **9.00:1** on `#161B22`                            |
| `--status-warning-fg` / `bg` | `#FBBF24` / `#2E2208` | Pending/offline notice                             | **10.36:1** on `#161B22`                           |
| `--status-danger-fg` / `bg`  | `#F87171` / `#361619` | Error alert, destructive action                    | **6.25:1** on `#161B22`                            |

---

## 2. Spacing Scale (8pt Base Grid)

| Token        | Value              | Usage                                                              |
| ------------ | ------------------ | ------------------------------------------------------------------ |
| `--space-1`  | `4px` (`0.25rem`)  | Half-step micro gap: badge internal icon gap, tight metadata stack |
| `--space-2`  | `8px` (`0.5rem`)   | Base unit: chip gaps, button icon-text gap, compact inner padding  |
| `--space-3`  | `12px` (`0.75rem`) | Card internal vertical gap, input horizontal padding               |
| `--space-4`  | `16px` (`1rem`)    | Standard card padding, gutter on 375px mobile                      |
| `--space-6`  | `24px` (`1.5rem`)  | Section header spacing, card grid gaps on desktop, drawer padding  |
| `--space-8`  | `32px` (`2rem`)    | Major shelf vertical separation (`Trending` -> `New` -> `Recent`)  |
| `--space-12` | `48px` (`3rem`)    | Page vertical padding / empty state breathing room                 |
| `--space-16` | `64px` (`4rem`)    | Top bar height (`64px`), empty state vertical block                |

Layout dimensions:

- Top Bar height: `64px` (`--space-16`) sticky.
- Left Rail width (desktop ≥ 1024px): `240px` fixed.
- Main Content max width: `1360px` centered within remaining viewport, padding `24px` desktop / `16px` mobile.
- Link Card min-height / tile size: Logo tile `48×48px` on cards, `72×72px` in detail drawer/page.

---

## 3. Typography Scale (Single Font Family: Inter)

Loaded via `next/font/google` (`Inter`, weights `400, 500, 600, 700`, `display: 'swap'`). Numeric badges/stats apply `tabular-nums`.

| Role                 | Token            | Size / Line-Height          | Weight        | Tracking   | Usage                                                                                                 |
| -------------------- | ---------------- | --------------------------- | ------------- | ---------- | ----------------------------------------------------------------------------------------------------- |
| Page Title           | `--text-display` | `32px / 40px` (`2rem`)      | `700`         | `-0.02em`  | Collection header title, Hero collection banner title                                                 |
| Section Heading      | `--text-h2`      | `22px / 28px` (`1.375rem`)  | `600`         | `-0.015em` | Shelf headers ("Trending", "New", "Your recent")                                                      |
| Card Title / Subhead | `--text-h3`      | `16px / 22px` (`1rem`)      | `600`         | `-0.01em`  | Link Card title (1–2 line clamp), Drawer section label                                                |
| Body Default         | `--text-body`    | `15px / 22px` (`0.9375rem`) | `400`         | `0`        | Detail overview text, modal instructions                                                              |
| Body Compact         | `--text-sm`      | `14px / 20px` (`0.875rem`)  | `400` / `500` | `0`        | Card description (2-line clamp), rail nav items, search input (`16px` on mobile to prevent iOS zoom!) |
| Meta / Domain        | `--text-xs`      | `12px / 16px` (`0.75rem`)   | `500`         | `0.01em`   | Domain string (`linear.app`), tag chips, save counts                                                  |

_Note on mobile input sizing_: All `<input>` elements use `16px` font-size below `640px` (`text-base sm:text-sm`) to prevent mobile browser auto-zoom.

---

## 4. Border Radius & Elevation

Consistent 3-tier radius system:

- `--radius-sm`: `6px` — tags, kbd shortcuts, small checkboxes, inline pills.
- `--radius-md`: `10px` — logo tiles (`48×48`), dropdown items, input fields (non-pill), nav rail pills.
- `--radius-lg`: `14px` — link cards, featured carousel panels, modals, detail drawer corners.
- `--radius-pill`: `9999px` — top-bar global search input, filter chips, primary Save pill button.

Elevation (subtle border-first depth, zero heavy blur shadows):

- `--shadow-none`: `none` — flat surfaces separated by `--border-hairline` (`1px solid`).
- `--shadow-card-hover`: `0 4px 14px rgba(17, 24, 39, 0.06)` (light) / `0 6px 18px rgba(0, 0, 0, 0.35)` (dark).
- `--shadow-overlay`: `0 12px 32px rgba(17, 24, 39, 0.12)` (light) / `0 16px 40px rgba(0, 0, 0, 0.55)` (dark) — popovers, menus, drawers, dialogs, floating bulk action bar.

---

## 5. Motion Tokens & Rules

- Easing curves:
  - `--ease-out`: `cubic-bezier(0.23, 1, 0.32, 1)` (entering, hover elevation, drawer slide-in).
  - `--ease-in-out`: `cubic-bezier(0.77, 0, 0.175, 1)` (carousel translation).
- Durations:
  - `--duration-press`: `120ms` (`:active { transform: scale(0.97) }`).
  - `--duration-ui`: `180ms` (dropdowns, popovers, button state, card hover border/shadow).
  - `--duration-panel`: `240ms` (detail drawer slide-in/out from right, modals).
  - `--duration-carousel`: `320ms` (featured slide transition).
- **Keyboard actions** (`/` focus search, `N` modal if invoked via shortcut, list selection): instant state transition (`0ms`) or crisp opacity-only feedback so rapid workflows never lag.
- **Reduced Motion**: `@media (prefers-reduced-motion: reduce)` sets all transform/slide durations to `0.01ms`, disables carousel auto-advance, and keeps only gentle opacity transitions (`120ms`).
- **Touch hover gating**: `@media (hover: hover) and (pointer: fine)` wraps hover-lift transforms.

---

## 6. Component Inventory & State Matrix

Every interactive component specifies all 7 required states:

| Component                         | Default                                                                                                                                                              | Hover                                                      | Focus-Visible                                                               | Disabled                                                     | Loading                                                                                        | Error                                                                                                                                    | Empty                                                                            |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **Top Search Pill**               | `--bg-subtle` fill, `1px` `--border-hairline`, `/` hint badge                                                                                                        | Border shifts to `--border-control`                        | `2px` `--focus-ring` outline + `--bg-surface` fill                          | `opacity: 0.5`, `cursor-not-allowed`                         | Subtle inline spinner icon in right slot when querying                                         | Inline alert message if search service errors                                                                                            | Shows recent searches + clear query action when `0` matches                      |
| **Primary / Save Button**         | `--accent-primary` fill (`Save`) or `--accent-soft` fill (`Saved` + check)                                                                                           | `--accent-hover` fill                                      | `2px` `--focus-ring` + `2px` offset                                         | `opacity: 0.45`, non-clickable                               | Disabled + Lucide `Loader2` (`16px`) + `"Saving..."`                                           | Reverts optimistic toggle + destructive toast with Retry                                                                                 | N/A                                                                              |
| **Link Card**                     | `--bg-surface`, `1px` `--border-hairline`, `48×48` logo tile, 1-line title/domain, 2-line desc, ≤3 tags, Save button                                                 | Border darkens + `--shadow-card-hover` (pointer fine only) | `2px` `--focus-ring` on card link & action buttons                          | Dimmed (`opacity: 0.55`) during bulk deletion                | Skeleton card matching exact geometry (`48×48` rounded-md block + 3 text bars, zero CLS)       | Optimistic fetch failed: subtle amber/red status pill `"Metadata unavailable"` + inline `"Retry"` button + crisp letter tile             | Shelf empty state: icon + helpful guidance + primary `+ Add your first link` CTA |
| **Logo Tile (`48×48` / `72×72`)** | Cached Storage icon centered on neutral `--bg-subtle` frame with `8px` inner padding                                                                                 | Inherited from card                                        | N/A (decorative `alt=""` inside named card)                                 | Inherited                                                    | Shimmer rounded-md box (`--bg-subtle`)                                                         | On `img` `onError` or missing icon: deterministic color-checked monogram letter tile (first char of domain/title, WCAG AA text contrast) | Letter tile fallback                                                             |
| **Featured Carousel**             | Full-width 2-col card (`max-h 240px`), collection badge, title, curator, 3 preview logo tiles, Prev/Next + Pause buttons                                             | Pause auto-advance on hover; arrow buttons elevate         | Pause auto-advance on focus; `2px` `--focus-ring` on controls               | Prev/Next disabled at bounds if non-looping or wraps cleanly | Full-width skeleton block (`220px` height)                                                     | Inline fallback message with Reload button                                                                                               | Hides carousel cleanly or shows `"Explore curated collections"` banner           |
| **Detail Drawer / Page**          | Slide-over (`480px` desktop, full sheet mobile), `72×72` logo, title, domain, primary Save + Share + Open buttons, Radix Tabs (`Overview`, `Collections`, `Related`) | Tab items highlight `--bg-subtle`                          | Focus trapped inside Radix Dialog; Escape closes & returns focus to trigger | Action buttons disabled while mutation runs                  | Drawer skeleton matching header + 3 tab skeletons                                              | Inline alert banner with Retry / Back to Library                                                                                         | `"Not in any collection yet"` / `"No related links found"` inside tabs           |
| **Left Rail / Mobile Drawer**     | `240px` rail, icons (`18px`) + labels, active route `--accent-soft` fill + `--accent-text-on-soft`                                                                   | `--bg-subtle` fill                                         | `2px` `--focus-ring`                                                        | N/A                                                          | 6 compact skeleton nav rows                                                                    | Minimal fallback nav links                                                                                                               | `"No collections yet"` with `+ New` CTA                                          |
| **Add URL Modal (`N`)**           | Centered Radix Dialog, auto-focused URL input, collection selector, live duplicate check                                                                             | Input border darkens                                       | `2px` `--focus-ring`, focus trapped                                         | Submit disabled until non-empty URL                          | Optimistic close + card appears immediately (or inline loading if waiting for duplicate check) | Specific inline error (`aria-describedby`) for invalid scheme, SSRF-blocked local host, or rate limit                                    | Helper text: `"Paste any https:// URL or press Cmd/Ctrl+V anywhere"`             |
| **Bulk Action Bar**               | Fixed bottom pill (`--shadow-overlay`), `"X selected"`, Add to Collection, Add Tag, Visibility, Delete                                                               | Button subtle fills                                        | `2px` `--focus-ring`                                                        | Actions disabled during batch write                          | Spinner on active bulk button                                                                  | Partial failure toast reporting count + Retry                                                                                            | Hidden when `selectedCount === 0`                                                |
