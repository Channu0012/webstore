import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { normalizeUrl, makeLinkDocId } from '../src/lib/url/normalize';
import { pickFallbackColor, type CategoryId } from '../src/types/shelfmark';

function loadEnvLocalIfUnset() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvLocalIfUnset();

// Safety guard: seed script must ONLY run against local Firebase Emulators
if (!process.env.FIRESTORE_EMULATOR_HOST) {
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
}
if (!process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
}
if (!process.env.FIREBASE_STORAGE_EMULATOR_HOST) {
  process.env.FIREBASE_STORAGE_EMULATOR_HOST = '127.0.0.1:9199';
}

const PROJECT_ID =
  process.env.SEED_PROJECT_ID ||
  process.env.FIREBASE_PROJECT_ID ||
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
  'demo-shelfmark';
const BUCKET =
  process.env.SEED_STORAGE_BUCKET ||
  process.env.FIREBASE_STORAGE_BUCKET ||
  `${PROJECT_ID}.firebasestorage.app`;

function createMonogramSvg(letter: string, bg: string): string {
  const safeLetter = letter.replace(/[^A-Z0-9]/gi, '').slice(0, 1) || 'S';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" fill="none"><rect width="64" height="64" rx="14" fill="${bg}"/><text x="32" y="41" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="28" font-weight="700" fill="#FFFFFF">${safeLetter}</text></svg>`;
}

interface SeedLinkInput {
  url: string;
  title: string;
  description: string;
  category: CategoryId;
  tags: string[];
  ownerId: string;
  visibility: 'public' | 'private';
  collectionIds: string[];
  saveCount: number;
  iconBg: string;
  iconChar: string;
  ageHours: number;
}

export async function runSeed() {
  if (getApps().length === 0) {
    initializeApp({ projectId: PROJECT_ID, storageBucket: BUCKET });
  }

  const auth = getAuth();
  const db = getFirestore();
  const bucket = getStorage().bucket(BUCKET);

  const nowMs = Date.now();

  const users = [
    { uid: 'seed_alice', email: 'alice@shelfmark.dev', displayName: 'Alice Lin' },
    { uid: 'seed_marcus', email: 'marcus@shelfmark.dev', displayName: 'Marcus Vance' },
  ];

  for (const u of users) {
    try {
      await auth.getUser(u.uid);
    } catch {
      await auth.createUser({
        uid: u.uid,
        email: u.email,
        displayName: u.displayName,
        emailVerified: true,
      });
    }
    await db.doc(`users/${u.uid}`).set({
      uid: u.uid,
      displayName: u.displayName,
      handle: u.uid === 'seed_alice' ? 'alice-lin' : 'marcus-vance',
      email: u.email,
      photoURL: null,
      themePreference: 'system',
      createdAt: Timestamp.fromMillis(nowMs - 86_400_000 * 10),
      updatedAt: Timestamp.fromMillis(nowMs - 3_600_000),
    });
  }

  const seedLinks: SeedLinkInput[] = [
    {
      url: 'https://nextjs.org/docs',
      title: 'Next.js Documentation — App Router & Server Components',
      description:
        'Official guide to React Server Components, streaming layouts, route handlers, and metadata APIs.',
      category: 'devtools',
      tags: ['nextjs', 'react', 'ssr'],
      ownerId: 'seed_alice',
      visibility: 'public',
      collectionIds: ['col_frontend_eng'],
      saveCount: 142,
      iconBg: '#111827',
      iconChar: 'N',
      ageHours: 72,
    },
    {
      url: 'https://tailwindcss.com/docs',
      title: 'Tailwind CSS — Utility-First Design System Guide',
      description:
        'Complete CSS utility reference, @theme design tokens, responsive variants, and dark mode configuration.',
      category: 'design',
      tags: ['css', 'tailwind', 'tokens'],
      ownerId: 'seed_alice',
      visibility: 'public',
      collectionIds: ['col_frontend_eng', 'col_design_systems'],
      saveCount: 128,
      iconBg: '#0369A1',
      iconChar: 'T',
      ageHours: 64,
    },
    {
      url: 'https://www.radix-ui.com/primitives',
      title: 'Radix Primitives — Accessible Unstyled UI Components',
      description:
        'WAI-ARIA compliant dialogs, dropdown menus, tabs, and popovers with full keyboard navigation.',
      category: 'design',
      tags: ['a11y', 'radix', 'components'],
      ownerId: 'seed_alice',
      visibility: 'public',
      collectionIds: ['col_frontend_eng', 'col_design_systems'],
      saveCount: 114,
      iconBg: '#334155',
      iconChar: 'R',
      ageHours: 48,
    },
    {
      url: 'https://lucide.dev/icons',
      title: 'Lucide Icons — Clean Open-Source SVG Icon Set',
      description:
        'Over 1,500 crisp, consistent 24px stroke icons built for modern React and web interfaces.',
      category: 'design',
      tags: ['icons', 'svg', 'ui'],
      ownerId: 'seed_alice',
      visibility: 'public',
      collectionIds: ['col_design_systems'],
      saveCount: 96,
      iconBg: '#9A3412',
      iconChar: 'L',
      ageHours: 36,
    },
    {
      url: 'https://firebase.google.com/docs/app-hosting',
      title: 'Firebase App Hosting — Full-Stack Next.js Deployment',
      description:
        'Managed build and Cloud Run deployment pipeline tailored for App Router applications.',
      category: 'devtools',
      tags: ['firebase', 'hosting', 'cloud'],
      ownerId: 'seed_marcus',
      visibility: 'public',
      collectionIds: ['col_cloud_backend'],
      saveCount: 89,
      iconBg: '#B45309',
      iconChar: 'F',
      ageHours: 30,
    },
    {
      url: 'https://playwright.dev/docs/intro',
      title: 'Playwright — End-to-End Browser Testing & Visual Checks',
      description:
        'Reliable multi-viewport automation across Chromium, Firefox, and WebKit with trace viewer.',
      category: 'devtools',
      tags: ['testing', 'e2e', 'automation'],
      ownerId: 'seed_marcus',
      visibility: 'public',
      collectionIds: ['col_frontend_eng'],
      saveCount: 84,
      iconBg: '#047857',
      iconChar: 'P',
      ageHours: 24,
    },
    {
      url: 'https://vitest.dev/guide',
      title: 'Vitest — Blazing Fast Unit & Rules Test Runner',
      description:
        'Native TypeScript ESM test runner ideal for fast domain logic and Firebase emulator assertions.',
      category: 'devtools',
      tags: ['vitest', 'testing', 'typescript'],
      ownerId: 'seed_marcus',
      visibility: 'public',
      collectionIds: ['col_frontend_eng'],
      saveCount: 73,
      iconBg: '#0E6B63',
      iconChar: 'V',
      ageHours: 18,
    },
    {
      url: 'https://developer.mozilla.org/en-US/docs/Web/Accessibility',
      title: 'MDN Web Accessibility — WCAG & ARIA Reference',
      description:
        'Authoritative guide to semantic HTML, keyboard focus management, and contrast compliance.',
      category: 'docs',
      tags: ['wcag', 'aria', 'standards'],
      ownerId: 'seed_alice',
      visibility: 'public',
      collectionIds: ['col_design_systems'],
      saveCount: 118,
      iconBg: '#1E40AF',
      iconChar: 'M',
      ageHours: 12,
    },
    {
      url: 'https://docs.anthropic.com/en/docs/build-with-claude/overview',
      title: 'Anthropic Developer Docs — Structured Tool Use & Evals',
      description:
        'Prompt engineering guidelines, structured outputs, and systematic evaluation patterns.',
      category: 'ai',
      tags: ['llm', 'evals', 'api'],
      ownerId: 'seed_marcus',
      visibility: 'public',
      collectionIds: ['col_ai_stack'],
      saveCount: 91,
      iconBg: '#86198F',
      iconChar: 'A',
      ageHours: 8,
    },
    {
      url: 'https://ai.google.dev/gemini-api/docs',
      title: 'Gemini API Documentation — Multimodal & Long Context',
      description:
        'Guides for tool calling, structured JSON responses, and grounded generation workflows.',
      category: 'ai',
      tags: ['gemini', 'ai', 'sdk'],
      ownerId: 'seed_marcus',
      visibility: 'public',
      collectionIds: ['col_ai_stack'],
      saveCount: 79,
      iconBg: '#4338CA',
      iconChar: 'G',
      ageHours: 5,
    },
    {
      url: 'https://linear.app/method',
      title: 'The Linear Method — Principles for Calm Software Speed',
      description:
        'Practical product craft lessons on keyboard shortcuts, clarity, and momentum in issue tracking.',
      category: 'productivity',
      tags: ['product', 'craft', 'shortcuts'],
      ownerId: 'seed_alice',
      visibility: 'public',
      collectionIds: ['col_design_systems'],
      saveCount: 105,
      iconBg: '#334155',
      iconChar: 'L',
      ageHours: 3,
    },
    {
      url: 'https://web.dev/articles/cls',
      title: 'web.dev — Optimizing Cumulative Layout Shift & Core Web Vitals',
      description:
        'Concrete engineering checklists for mobile Lighthouse scores above 95 and zero layout shift.',
      category: 'docs',
      tags: ['performance', 'lighthouse', 'cwv'],
      ownerId: 'seed_alice',
      visibility: 'public',
      collectionIds: ['col_frontend_eng'],
      saveCount: 67,
      iconBg: '#0F766E',
      iconChar: 'W',
      ageHours: 1,
    },
    {
      url: 'https://internal.acme.example/q4-roadmap',
      title: 'Private Q4 Infrastructure Migration Notes',
      description: 'Internal private checklist that must never appear in public directory queries.',
      category: 'productivity',
      tags: ['private', 'roadmap'],
      ownerId: 'seed_alice',
      visibility: 'private',
      collectionIds: ['col_private_q4'],
      saveCount: 0,
      iconBg: '#334155',
      iconChar: 'Q',
      ageHours: 2,
    },
  ];

  const collectionPreviews: Record<string, string[]> = {
    col_frontend_eng: [],
    col_design_systems: [],
    col_ai_stack: [],
    col_cloud_backend: [],
    col_private_q4: [],
  };
  const collectionCounts: Record<string, number> = {
    col_frontend_eng: 0,
    col_design_systems: 0,
    col_ai_stack: 0,
    col_cloud_backend: 0,
    col_private_q4: 0,
  };

  for (const item of seedLinks) {
    const { normalizedUrl, domain } = normalizeUrl(item.url);
    const urlHash = crypto.createHash('sha256').update(normalizedUrl).digest('hex');
    const docId = makeLinkDocId(item.ownerId, urlHash);
    const objectPath = `icons/seed-${urlHash.slice(0, 12)}.svg`;
    const svg = createMonogramSvg(item.iconChar, item.iconBg);

    await bucket.file(objectPath).save(Buffer.from(svg, 'utf8'), {
      contentType: 'image/svg+xml',
      resumable: false,
    });

    const storageHost = process.env.FIREBASE_STORAGE_EMULATOR_HOST || '127.0.0.1:9199';
    const iconUrl = `http://${storageHost}/v0/b/${BUCKET}/o/${encodeURIComponent(objectPath)}?alt=media`;
    const createdTs = Timestamp.fromMillis(nowMs - item.ageHours * 3_600_000);

    await db.doc(`links/${docId}`).set({
      ownerId: item.ownerId,
      url: item.url,
      normalizedUrl,
      urlHash,
      domain,
      title: item.title,
      description: item.description,
      iconUrl,
      iconStoragePath: objectPath,
      ogImageUrl: null,
      fallbackColor: pickFallbackColor(domain),
      status: 'ready',
      fetchError: null,
      visibility: item.visibility,
      category: item.category,
      collectionIds: item.collectionIds,
      tags: item.tags,
      saveCount: item.saveCount,
      createdAt: createdTs,
      updatedAt: createdTs,
      fetchedAt: createdTs,
    });

    for (const cid of item.collectionIds) {
      collectionCounts[cid] = (collectionCounts[cid] ?? 0) + 1;
      const list = collectionPreviews[cid];
      if (list && list.length < 4) {
        list.push(iconUrl);
      }
    }
  }

  const collections = [
    {
      id: 'col_frontend_eng',
      ownerId: 'seed_alice',
      ownerDisplayName: 'Alice Lin',
      title: 'Modern Frontend Engineering',
      description:
        'Battle-tested frameworks, accessible primitives, and automated testing stacks for shipping fast web apps.',
      slug: 'modern-frontend-engineering',
      visibility: 'public',
      featured: true,
      category: 'devtools',
      coverColor: '#0E6B63',
      tags: ['frontend', 'nextjs', 'testing'],
      saveCount: 245,
    },
    {
      id: 'col_design_systems',
      ownerId: 'seed_alice',
      ownerDisplayName: 'Alice Lin',
      title: 'Design Systems & WCAG Craft',
      description:
        'Color tokens, accessible UI primitives, clean iconography, and product craft handbooks.',
      slug: 'design-systems-wcag-craft',
      visibility: 'public',
      featured: true,
      category: 'design',
      coverColor: '#1E40AF',
      tags: ['design-systems', 'a11y', 'typography'],
      saveCount: 192,
    },
    {
      id: 'col_ai_stack',
      ownerId: 'seed_marcus',
      ownerDisplayName: 'Marcus Vance',
      title: 'AI Engineering & Evals',
      description:
        'Reference documentation for structured tool calling, context management, and evals.',
      slug: 'ai-engineering-evals',
      visibility: 'public',
      featured: false,
      category: 'ai',
      coverColor: '#4338CA',
      tags: ['ai', 'llm', 'evals'],
      saveCount: 118,
    },
    {
      id: 'col_cloud_backend',
      ownerId: 'seed_marcus',
      ownerDisplayName: 'Marcus Vance',
      title: 'Firebase & Cloud Infrastructure',
      description: 'App Hosting, security rules verification, and server deployment essentials.',
      slug: 'firebase-cloud-infrastructure',
      visibility: 'public',
      featured: false,
      category: 'devtools',
      coverColor: '#0F766E',
      tags: ['firebase', 'cloud', 'infra'],
      saveCount: 94,
    },
    {
      id: 'col_private_q4',
      ownerId: 'seed_alice',
      ownerDisplayName: 'Alice Lin',
      title: 'Q4 Private Research',
      description: 'Private internal notes and unreleased infrastructure experiments.',
      slug: 'q4-private-research',
      visibility: 'private',
      featured: false,
      category: 'productivity',
      coverColor: '#334155',
      tags: ['private'],
      saveCount: 0,
    },
  ];

  for (const col of collections) {
    const ts = Timestamp.fromMillis(nowMs - 3_600_000);
    await db.doc(`collections/${col.id}`).set({
      ...col,
      linkCount: collectionCounts[col.id] ?? 0,
      previewIcons: collectionPreviews[col.id] ?? [],
      createdAt: ts,
      updatedAt: ts,
    });
    if (col.visibility === 'public') {
      await db.doc(`collectionSlugs/${col.slug}`).set({
        collectionId: col.id,
        ownerId: col.ownerId,
        updatedAt: ts,
      });
    }
  }

  console.log(
    `Seeded ${users.length} users, ${collections.length} collections, and ${seedLinks.length} links into emulator project "${PROJECT_ID}".`,
  );
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]).endsWith('seed-emulator.ts');
if (isDirectRun) {
  runSeed()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
