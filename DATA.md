# Data Model & Security Rules — Shelfmark

All domain entities live in Cloud Firestore. Binary link icons live in Cloud Storage for Firebase.

---

## 1. Firestore Collections Schema

### 1.1 `users/{uid}` (Strictly Owner-Only)

Private account profile and user preferences. Never publicly readable.

| Field             | Type             | Constraints                            | Notes                                    |
| ----------------- | ---------------- | -------------------------------------- | ---------------------------------------- |
| `uid`             | `string`         | `== docId`, immutable                  | Firebase Auth UID                        |
| `displayName`     | `string`         | `1..80` chars                          | User's display name                      |
| `handle`          | `string \| null` | `null` or `3..30` `[a-z0-9-]`          | Optional handle                          |
| `email`           | `string`         | `3..254` chars                         | Owner-only; never exposed on public docs |
| `photoURL`        | `string \| null` | `null` or `<= 1024` chars (`https://`) | Avatar URL                               |
| `themePreference` | `string`         | `'system' \| 'light' \| 'dark'`        | Synced UI preference                     |
| `createdAt`       | `timestamp`      | immutable                              | Server/creation timestamp                |
| `updatedAt`       | `timestamp`      | timestamp                              | Last update                              |

### 1.2 `links/{linkId}` (Owner-Only when Private; Public Read when `visibility == 'public'`)

Deterministic document ID: `${ownerId}_${urlHash16}` (first 16 hex chars of SHA-256 of `normalizedUrl`), guaranteeing zero duplicate URLs per user.

| Field             | Type                | Constraints                         | Notes                                                                              |
| ----------------- | ------------------- | ----------------------------------- | ---------------------------------------------------------------------------------- |
| `ownerId`         | `string`            | `== request.auth.uid`, immutable    | Owner UID                                                                          |
| `url`             | `string`            | `1..2048` chars, `http(s)://`       | Original submitted URL                                                             |
| `normalizedUrl`   | `string`            | `1..2048` chars, `http(s)://`       | Canonical URL (tracking params stripped, lowercased host)                          |
| `urlHash`         | `string`            | `64` hex chars                      | Full SHA-256 of `normalizedUrl`                                                    |
| `domain`          | `string`            | `1..253` chars                      | Hostname without leading `www.`                                                    |
| `title`           | `string`            | `0..200` chars                      | Extracted title (initial optimistic = domain)                                      |
| `description`     | `string`            | `0..600` chars                      | Extracted meta description                                                         |
| `iconUrl`         | `string \| null`    | `null` or `<= 1024` chars           | Cached Firebase Storage URL                                                        |
| `iconStoragePath` | `string \| null`    | `null` or `<= 256` chars            | Storage object path `icons/...`                                                    |
| `ogImageUrl`      | `string \| null`    | `null` or `<= 2048` chars           | Extracted `og:image` URL                                                           |
| `fallbackColor`   | `string`            | `7` chars (`#RRGGBB`)               | Deterministic WCAG-checked tile color                                              |
| `status`          | `string`            | `'pending' \| 'ready' \| 'error'`   | Background metadata job status                                                     |
| `fetchError`      | `string \| null`    | `null` or `<= 300` chars            | Human-readable fetch error when `status == 'error'`                                |
| `visibility`      | `string`            | `'private' \| 'public'`             | `'private'` by default; `'public'` if published or in a public collection          |
| `category`        | `string`            | `1..40` chars                       | `'devtools' \| 'design' \| 'ai' \| 'docs' \| 'productivity' \| 'media' \| 'other'` |
| `collectionIds`   | `list<string>`      | max `20` items, each `1..128` chars | Membership in owner's collections                                                  |
| `tags`            | `list<string>`      | max `10` items, each `1..32` chars  | Normalized lowercase tags                                                          |
| `saveCount`       | `int`               | `>= 0`                              | Community saves count (server-maintained after creation)                           |
| `createdAt`       | `timestamp`         | immutable                           | Creation timestamp                                                                 |
| `updatedAt`       | `timestamp`         | timestamp                           | Last modification                                                                  |
| `fetchedAt`       | `timestamp \| null` | timestamp or null                   | Last successful metadata fetch                                                     |

_Note on private notes_: Any future personal private notes belong in `users/{uid}/linkNotes/{linkId}` (strictly owner-only) so public links never risk exposing private notes.

### 1.3 `collections/{collectionId}` (Owner-Only when Private; Public Read when `visibility == 'public'`)

| Field              | Type           | Constraints                                | Notes                                                    |
| ------------------ | -------------- | ------------------------------------------ | -------------------------------------------------------- |
| `ownerId`          | `string`       | `== request.auth.uid`, immutable           | Curator UID                                              |
| `ownerDisplayName` | `string`       | `1..80` chars                              | Publicly safe curator name (no email)                    |
| `title`            | `string`       | `1..100` chars                             | Collection name                                          |
| `description`      | `string`       | `0..500` chars                             | Collection description                                   |
| `slug`             | `string`       | `3..80` chars, `^[a-z0-9-]+$`              | Unique URL slug for `/c/[slug]`                          |
| `visibility`       | `string`       | `'private' \| 'public'`                    | Private by default                                       |
| `featured`         | `bool`         | Client MUST create `false` & cannot mutate | Only Admin SDK / operator can promote to featured        |
| `category`         | `string`       | `1..40` chars                              | Primary category                                         |
| `coverColor`       | `string`       | `7` chars (`#RRGGBB`)                      | Card/header tint color                                   |
| `tags`             | `list<string>` | max `10` items, each `1..32` chars         | Collection tags                                          |
| `linkCount`        | `int`          | `0..500`                                   | Cached item count                                        |
| `saveCount`        | `int`          | `>= 0`                                     | Community saves count (server-maintained after creation) |
| `previewIcons`     | `list<string>` | max `4` items, each `<= 1024` chars        | Up to 4 icon URLs for carousel/collection card preview   |
| `createdAt`        | `timestamp`    | immutable                                  | Creation timestamp                                       |
| `updatedAt`        | `timestamp`    | timestamp                                  | Last update                                              |

### 1.4 `saves/{saveId}` (Strictly Owner-Only)

Tracks links and collections a user has saved from public discovery/collections to their own library. Deterministic ID: `${userId}_${targetType}_${targetId}`.

| Field           | Type             | Constraints                      | Notes                                   |
| --------------- | ---------------- | -------------------------------- | --------------------------------------- |
| `userId`        | `string`         | `== request.auth.uid`, immutable | Saver UID                               |
| `targetType`    | `string`         | `'link' \| 'collection'`         | What was saved                          |
| `targetId`      | `string`         | `1..128` chars, immutable        | Source public doc ID                    |
| `targetOwnerId` | `string`         | `1..128` chars, immutable        | Source owner UID                        |
| `copiedDocId`   | `string \| null` | `null` or `1..128` chars         | Resulting user-owned link/collection ID |
| `createdAt`     | `timestamp`      | immutable                        | Save timestamp                          |

### 1.5 `collectionSlugs/{slug}` (Public Read, Server-Only Writes)

- `allow read: if true; allow write: if false;`
- Atomically reserves unique public collection slugs inside `/api/collections/[id]/visibility` (and releases them on unpublish/delete/account deletion).

### 1.6 `rateLimits/{uid}` (Server-Only)

- Denied to all client reads and writes (`allow read, write: if false;`).
- Accessed strictly by Firebase Admin SDK inside `/api/links/ingest` and `/api/links/[id]/refresh` to enforce sliding-window rate limits.

---

## 2. Cloud Storage Layout (`storage.rules`)

- `icons/{iconHash}.{ext}`: Written **only** by Admin SDK after SSRF-safe download, magic-byte validation, and SVG sanitization. Client reads (`get`) allowed; client writes and directory `list` denied (`allow get: if true; allow list, write: if false;`).

---

## 3. Required Composite Indexes (`firestore.indexes.json`)

1. `links`: `visibility` ASC, `saveCount` DESC (Home "Trending" row)
2. `links`: `visibility` ASC, `createdAt` DESC (Home "New" row)
3. `links`: `visibility` ASC, `category` ASC, `saveCount` DESC (Category explore)
4. `links`: `ownerId` ASC, `createdAt` DESC (User's recent & personal library)
5. `links`: `collectionIds` ARRAY_CONTAINS, `visibility` ASC, `createdAt` DESC (Public collection links)
6. `links`: `collectionIds` ARRAY_CONTAINS, `ownerId` ASC, `createdAt` DESC (Owner collection workspace)
7. `collections`: `visibility` ASC, `saveCount` DESC (Home & Explore public collections)
8. `collections`: `visibility` ASC, `featured` ASC, `saveCount` DESC (Featured carousel)
9. `collections`: `visibility` ASC, `slug` ASC (Public slug lookup)
10. `collections`: `ownerId` ASC, `updatedAt` DESC (My collections list)
11. `saves`: `userId` ASC, `createdAt` DESC (User's saved bookmarks)
12. `saves`: `userId` ASC, `targetType` ASC, `createdAt` DESC (Filtered saved bookmarks)
