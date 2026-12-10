import fs from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { after, before, beforeEach, describe, it } from 'node:test';

const PROJECT_ID = 'demo-shelfmark';
const VALID_HASH = 'a'.repeat(64);
const NOW = Timestamp.fromDate(new Date('2026-12-08T12:00:00Z'));

let testEnv: RulesTestEnvironment;

function makeValidUser(uid: string) {
  return {
    uid,
    displayName: 'Alice Lin',
    handle: 'alice-lin',
    email: 'alice@example.com',
    photoURL: null,
    themePreference: 'system',
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function makeValidPendingLink(ownerId: string, visibility: 'private' | 'public' = 'private') {
  return {
    ownerId,
    url: 'https://linear.app/changelog',
    normalizedUrl: 'https://linear.app/changelog',
    urlHash: VALID_HASH,
    domain: 'linear.app',
    title: 'linear.app',
    description: '',
    iconUrl: null,
    iconStoragePath: null,
    ogImageUrl: null,
    fallbackColor: '#0E6B63',
    status: 'pending',
    fetchError: null,
    visibility,
    category: 'devtools',
    collectionIds: [],
    tags: ['issue-tracker'],
    saveCount: 0,
    createdAt: NOW,
    updatedAt: NOW,
    fetchedAt: null,
  };
}

function makeValidCollection(ownerId: string, visibility: 'private' | 'public' = 'private') {
  return {
    ownerId,
    ownerDisplayName: 'Alice Lin',
    title: 'Developer Tools',
    description: 'Clean tools for daily engineering.',
    slug: 'developer-tools',
    visibility,
    featured: false,
    category: 'devtools',
    coverColor: '#0E6B63',
    tags: ['dev', 'tools'],
    linkCount: 0,
    saveCount: 0,
    previewIcons: [],
    createdAt: NOW,
    updatedAt: NOW,
  };
}

describe('Firestore Security Rules', () => {
  before(async () => {
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        rules,
        host: '127.0.0.1',
        port: 8080,
      },
    });
  });

  after(async () => {
    await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
  });

  describe('users/{uid} & private linkNotes', () => {
    it('allows owner to create, read, update, and delete their own user doc', async () => {
      const alice = testEnv.authenticatedContext('alice').firestore();
      const ref = doc(alice, 'users/alice');
      await assertSucceeds(setDoc(ref, makeValidUser('alice')));
      await assertSucceeds(getDoc(ref));
      await assertSucceeds(
        updateDoc(ref, {
          displayName: 'Alice Updated',
          themePreference: 'dark',
          updatedAt: serverTimestamp(),
        }),
      );
      await assertSucceeds(deleteDoc(ref));
    });

    it('denies unauthenticated or other users from reading or writing users/{uid}', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'users/alice'), makeValidUser('alice'));
      });

      const anon = testEnv.unauthenticatedContext().firestore();
      const bob = testEnv.authenticatedContext('bob').firestore();

      await assertFails(getDoc(doc(anon, 'users/alice')));
      await assertFails(getDoc(doc(bob, 'users/alice')));
      await assertFails(setDoc(doc(bob, 'users/alice'), makeValidUser('alice')));
      await assertFails(updateDoc(doc(bob, 'users/alice'), { displayName: 'Hacked' }));
      await assertFails(deleteDoc(doc(bob, 'users/alice')));
    });

    it('enforces user field validation and size limits', async () => {
      const alice = testEnv.authenticatedContext('alice').firestore();
      await assertFails(
        setDoc(doc(alice, 'users/alice'), {
          ...makeValidUser('alice'),
          displayName: 'x'.repeat(81),
        }),
      );
      await assertFails(
        setDoc(doc(alice, 'users/alice'), {
          ...makeValidUser('alice'),
          themePreference: 'neon',
        }),
      );
      await assertFails(
        setDoc(doc(alice, 'users/alice'), {
          ...makeValidUser('alice'),
          unexpectedField: true,
        }),
      );
    });

    it('keeps users/{uid}/linkNotes strictly owner-only with 1000 char cap', async () => {
      const alice = testEnv.authenticatedContext('alice').firestore();
      const bob = testEnv.authenticatedContext('bob').firestore();
      const noteRef = doc(alice, 'users/alice/linkNotes/link1');

      await assertSucceeds(setDoc(noteRef, { note: 'Personal review', updatedAt: NOW }));
      await assertFails(getDoc(doc(bob, 'users/alice/linkNotes/link1')));
      await assertFails(
        setDoc(doc(alice, 'users/alice/linkNotes/link2'), {
          note: 'a'.repeat(1001),
          updatedAt: NOW,
        }),
      );
    });
  });

  describe('links/{linkId}', () => {
    it('allows owner to create pending link and edit allowed fields, while denying private reads by others', async () => {
      const alice = testEnv.authenticatedContext('alice').firestore();
      const bob = testEnv.authenticatedContext('bob').firestore();
      const anon = testEnv.unauthenticatedContext().firestore();

      const linkRef = doc(alice, 'links/alice_1');
      await assertSucceeds(getDoc(doc(alice, 'links/alice_nonexistent')));
      await assertFails(getDoc(doc(bob, 'links/alice_nonexistent')));
      await assertSucceeds(setDoc(linkRef, makeValidPendingLink('alice', 'private')));
      await assertSucceeds(getDoc(linkRef));
      await assertFails(getDoc(doc(bob, 'links/alice_1')));
      await assertFails(getDoc(doc(anon, 'links/alice_1')));

      await assertSucceeds(
        updateDoc(linkRef, {
          title: 'Linear Changelog',
          tags: ['devtools', 'product'],
          updatedAt: serverTimestamp(),
        }),
      );
      await assertFails(updateDoc(doc(bob, 'links/alice_1'), { title: 'Hijacked' }));
      await assertFails(deleteDoc(doc(bob, 'links/alice_1')));
    });

    it('allows anyone to read public links and query with visibility == public filter, but denies unfiltered list', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'links/pub1'), makeValidPendingLink('alice', 'public'));
        await setDoc(doc(ctx.firestore(), 'links/priv1'), makeValidPendingLink('alice', 'private'));
      });

      const anon = testEnv.unauthenticatedContext().firestore();
      await assertSucceeds(getDoc(doc(anon, 'links/pub1')));
      await assertFails(getDoc(doc(anon, 'links/priv1')));

      await assertSucceeds(
        getDocs(query(collection(anon, 'links'), where('visibility', '==', 'public'))),
      );
      await assertFails(getDocs(collection(anon, 'links')));

      const alice = testEnv.authenticatedContext('alice').firestore();
      await assertSucceeds(
        getDocs(query(collection(alice, 'links'), where('ownerId', '==', 'alice'))),
      );
      await assertFails(getDocs(query(collection(alice, 'links'), where('ownerId', '==', 'bob'))));
    });

    it('blocks spoofed server-only fields, invalid URLs, and oversized tag/collection arrays on links', async () => {
      const alice = testEnv.authenticatedContext('alice').firestore();

      // Cannot squat on another user's deterministic doc ID prefix
      await assertFails(setDoc(doc(alice, 'links/bob_squat'), makeValidPendingLink('alice')));

      // Cannot spoof iconUrl or status='ready' or saveCount>0 on create
      await assertFails(
        setDoc(doc(alice, 'links/alice_bad_icon'), {
          ...makeValidPendingLink('alice'),
          iconUrl: 'https://evil.example/pixel.png',
        }),
      );
      await assertFails(
        setDoc(doc(alice, 'links/alice_bad_status'), {
          ...makeValidPendingLink('alice'),
          status: 'ready',
        }),
      );
      await assertFails(
        setDoc(doc(alice, 'links/alice_bad_count'), {
          ...makeValidPendingLink('alice'),
          saveCount: 99,
        }),
      );

      // Cannot submit javascript: URL
      await assertFails(
        setDoc(doc(alice, 'links/alice_bad_scheme'), {
          ...makeValidPendingLink('alice'),
          url: 'javascript:alert(1)',
        }),
      );

      // Cannot exceed 10 tags or sneak non-string or empty string into tags
      await assertFails(
        setDoc(doc(alice, 'links/alice_bad_tags_len'), {
          ...makeValidPendingLink('alice'),
          tags: Array.from({ length: 11 }, (_, i) => `tag${i}`),
        }),
      );
      await assertFails(
        setDoc(doc(alice, 'links/alice_bad_tag_type'), {
          ...makeValidPendingLink('alice'),
          tags: ['t0', 't1', 't2', 't3', 't4', 't5', 't6', 42],
        }),
      );
      await assertFails(
        setDoc(doc(alice, 'links/alice_bad_tag_empty'), {
          ...makeValidPendingLink('alice'),
          tags: ['ok', ''],
        }),
      );
      await assertFails(
        setDoc(doc(alice, 'links/alice_bad_tag_long'), {
          ...makeValidPendingLink('alice'),
          tags: ['ok', 'x'.repeat(33)],
        }),
      );
      await assertFails(
        setDoc(doc(alice, 'links/alice_bad_col_type'), {
          ...makeValidPendingLink('alice'),
          collectionIds: [...Array.from({ length: 15 }, (_, i) => `c${i}`), 99],
        }),
      );

      // Updating with max 20 collectionIds and 10 tags succeeds within rules budget
      await assertSucceeds(setDoc(doc(alice, 'links/alice_ok'), makeValidPendingLink('alice')));
      await assertSucceeds(
        updateDoc(doc(alice, 'links/alice_ok'), {
          collectionIds: Array.from({ length: 20 }, (_, i) => `col_${i}`),
          tags: Array.from({ length: 10 }, (_, i) => `tag_${i}`),
          updatedAt: serverTimestamp(),
        }),
      );

      // Cannot mutate immutable fields, destination URL, or saveCount on update
      await assertFails(updateDoc(doc(alice, 'links/alice_ok'), { saveCount: 10 }));
      await assertFails(updateDoc(doc(alice, 'links/alice_ok'), { ownerId: 'bob' }));
      await assertFails(
        updateDoc(doc(alice, 'links/alice_ok'), { url: 'https://phishing.example/login' }),
      );
      await assertFails(
        updateDoc(doc(alice, 'links/alice_ok'), {
          normalizedUrl: 'https://phishing.example/login',
        }),
      );
      await assertFails(
        updateDoc(doc(alice, 'links/alice_ok'), { iconUrl: 'https://evil.example/a.png' }),
      );
    });
  });

  describe('collections/{collectionId}', () => {
    it('enforces private vs public read and blocks self-promoting featured or saveCount', async () => {
      const alice = testEnv.authenticatedContext('alice').firestore();
      const bob = testEnv.authenticatedContext('bob').firestore();
      const anon = testEnv.unauthenticatedContext().firestore();

      await assertSucceeds(
        setDoc(doc(alice, 'collections/col_priv'), makeValidCollection('alice', 'private')),
      );
      await assertFails(getDoc(doc(anon, 'collections/col_priv')));
      await assertFails(getDoc(doc(bob, 'collections/col_priv')));

      await assertSucceeds(
        setDoc(doc(alice, 'collections/col_pub'), makeValidCollection('alice', 'public')),
      );
      await assertSucceeds(getDoc(doc(anon, 'collections/col_pub')));
      await assertSucceeds(
        getDocs(query(collection(anon, 'collections'), where('visibility', '==', 'public'))),
      );
      await assertFails(getDocs(collection(anon, 'collections')));

      // Featured and saveCount protections
      await assertFails(
        setDoc(doc(alice, 'collections/col_feat'), {
          ...makeValidCollection('alice', 'public'),
          featured: true,
        }),
      );
      await assertFails(updateDoc(doc(alice, 'collections/col_pub'), { featured: true }));
      await assertFails(updateDoc(doc(alice, 'collections/col_pub'), { saveCount: 5 }));

      // Invalid slug format
      await assertFails(
        setDoc(doc(alice, 'collections/col_bad_slug'), {
          ...makeValidCollection('alice', 'public'),
          slug: 'Bad Slug!',
        }),
      );
    });
  });

  describe('saves/{saveId}', () => {
    it('allows owner create with deterministic saveId and owner read/delete, denies update and other users', async () => {
      const alice = testEnv.authenticatedContext('alice').firestore();
      const bob = testEnv.authenticatedContext('bob').firestore();

      const saveDoc = {
        userId: 'alice',
        targetType: 'link',
        targetId: 'pub1',
        targetOwnerId: 'bob',
        copiedDocId: 'alice_hash1',
        createdAt: NOW,
      };

      await assertSucceeds(setDoc(doc(alice, 'saves/alice_link_pub1'), saveDoc));
      await assertFails(setDoc(doc(alice, 'saves/wrong_id'), saveDoc));
      await assertSucceeds(getDoc(doc(alice, 'saves/alice_link_pub1')));
      await assertFails(getDoc(doc(bob, 'saves/alice_link_pub1')));
      await assertFails(updateDoc(doc(alice, 'saves/alice_link_pub1'), { targetId: 'pub2' }));
      await assertFails(deleteDoc(doc(bob, 'saves/alice_link_pub1')));
      await assertSucceeds(deleteDoc(doc(alice, 'saves/alice_link_pub1')));
    });
  });

  describe('collectionSlugs, rateLimits and unknown collections', () => {
    it('allows public reads of collectionSlugs while denying all client writes', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'collectionSlugs/frontend-eng'), {
          collectionId: 'col_frontend_eng',
          ownerId: 'alice',
          updatedAt: NOW,
        });
      });

      const anon = testEnv.unauthenticatedContext().firestore();
      const alice = testEnv.authenticatedContext('alice').firestore();
      await assertSucceeds(getDoc(doc(anon, 'collectionSlugs/frontend-eng')));
      await assertFails(
        setDoc(doc(alice, 'collectionSlugs/hijacked'), {
          collectionId: 'col_1',
          ownerId: 'alice',
          updatedAt: NOW,
        }),
      );
    });

    it('denies all client reads and writes to rateLimits, siteLogos, and arbitrary paths', async () => {
      const alice = testEnv.authenticatedContext('alice').firestore();
      await assertFails(getDoc(doc(alice, 'rateLimits/alice')));
      await assertFails(setDoc(doc(alice, 'rateLimits/alice'), { count: 0 }));
      await assertFails(getDoc(doc(alice, 'siteLogos/github.com')));
      await assertFails(
        setDoc(doc(alice, 'siteLogos/github.com'), { iconUrl: 'https://a.test/i.png' }),
      );
      await assertFails(getDoc(doc(alice, 'secrets/config')));
      await assertFails(setDoc(doc(alice, 'secrets/config'), { ok: true }));
    });
  });
});
