'use client';

import React, { use, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Check, Copy, ExternalLink, Globe, Lock, Plus, Trash2 } from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { useAuth } from '@/components/providers/auth-provider';
import { LinkCard } from '@/components/links/link-card';
import { LinkDetailDrawer } from '@/components/links/link-detail-drawer';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { useSaves } from '@/hooks/use-saves';
import { getAuthAndAppCheckHeaders, getFirebaseClient } from '@/lib/firebase/client';
import { serializeCollection, serializeLink } from '@/lib/firebase/serializers';
import { slugify } from '@/lib/utils';
import {
  CATEGORIES,
  type CategoryId,
  type CollectionRecord,
  type LinkRecord,
} from '@/types/shelfmark';

export default function CollectionWorkspacePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { pushToast } = useToast();
  const { savedLinkIds, pendingKeys, toggleSave } = useSaves();

  const [col, setCol] = useState<CollectionRecord | null>(null);
  const [ownerLinks, setOwnerLinks] = useState<LinkRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeLink, setActiveLink] = useState<LinkRecord | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<CategoryId>('devtools');
  const [slugInput, setSlugInput] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);
  const [togglingVisibility, setTogglingVisibility] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    const { db } = getFirebaseClient();
    const unsubCol = onSnapshot(
      doc(db, 'collections', id),
      (snap) => {
        if (!snap.exists()) {
          setCol(null);
          setLoading(false);
          return;
        }
        const parsed = serializeCollection(snap.id, snap.data() ?? {});
        setCol(parsed);
        setTitle(parsed.title);
        setDescription(parsed.description);
        setCategory(parsed.category);
        setSlugInput(parsed.slug);
        setLoading(false);
      },
      () => setLoading(false),
    );

    const unsubLinks = onSnapshot(
      query(collection(db, 'links'), where('ownerId', '==', user.uid)),
      (snap) => {
        const sorted = snap.docs
          .map((d) => serializeLink(d.id, d.data() ?? {}))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setOwnerLinks(sorted);
      },
      () => {},
    );

    return () => {
      unsubCol();
      unsubLinks();
    };
  }, [id, user]);

  const memberLinks = useMemo(
    () => ownerLinks.filter((l) => l.collectionIds.includes(id)),
    [ownerLinks, id],
  );
  const availableLinks = useMemo(
    () => ownerLinks.filter((l) => !l.collectionIds.includes(id)),
    [ownerLinks, id],
  );

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!col || !user || col.ownerId !== user.uid) return;
    setSavingMeta(true);
    try {
      const { db } = getFirebaseClient();
      await updateDoc(doc(db, 'collections', col.id), {
        title: title.trim().slice(0, 100),
        description: description.trim().slice(0, 500),
        category,
        updatedAt: serverTimestamp(),
      });
      pushToast({ title: 'Collection updated', variant: 'success' });
    } catch (err: unknown) {
      pushToast({
        title: 'Save failed',
        description: err instanceof Error ? err.message : 'Could not update collection.',
        variant: 'error',
      });
    } finally {
      setSavingMeta(false);
    }
  };

  const handleToggleVisibility = async (nextVisibility: 'public' | 'private') => {
    if (!col) return;
    setTogglingVisibility(true);
    try {
      const headers = await getAuthAndAppCheckHeaders();
      const res = await fetch(`/api/collections/${encodeURIComponent(col.id)}/visibility`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          visibility: nextVisibility,
          slug: slugInput.trim() || undefined,
          syncLinks: true,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
        slug?: string;
      };
      if (!res.ok) {
        if (res.status === 503 && payload.code === 'ADMIN_CREDENTIALS_MISSING') {
          const { db } = getFirebaseClient();
          const finalSlug =
            slugInput.trim() && /^[a-z0-9-]{3,80}$/.test(slugInput.trim())
              ? slugInput.trim()
              : slugify(col.slug || col.title);
          const previewIcons = memberLinks
            .map((l) =>
              l.iconUrl && /^https?:\/\//i.test(l.iconUrl)
                ? l.iconUrl
                : l.domain
                  ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(l.domain)}&sz=128`
                  : null,
            )
            .filter((u): u is string => Boolean(u && u.length <= 1024))
            .slice(0, 4);
          await updateDoc(doc(db, 'collections', col.id), {
            visibility: nextVisibility,
            slug: finalSlug,
            previewIcons,
            updatedAt: serverTimestamp(),
          });
          const batch = writeBatch(db);
          for (const link of memberLinks) {
            batch.update(doc(db, 'links', link.id), {
              visibility: nextVisibility,
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
          payload.slug = finalSlug;
        } else {
          throw new Error(payload.error || 'Could not update visibility.');
        }
      }
      pushToast({
        title:
          nextVisibility === 'public' ? 'Collection published' : 'Collection switched to private',
        description: nextVisibility === 'public' && payload.slug ? `/c/${payload.slug}` : undefined,
        variant: 'success',
      });
    } catch (err: unknown) {
      pushToast({
        title: 'Visibility update failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setTogglingVisibility(false);
    }
  };

  const handleToggleLinkMembership = async (link: LinkRecord, include: boolean) => {
    if (!col) return;
    const { db } = getFirebaseClient();
    const nextIds = include
      ? Array.from(new Set([...link.collectionIds, col.id])).slice(0, 20)
      : link.collectionIds.filter((cid) => cid !== col.id);

    try {
      await updateDoc(doc(db, 'links', link.id), {
        collectionIds: nextIds,
        ...(include && col.visibility === 'public' ? { visibility: 'public' } : {}),
        updatedAt: serverTimestamp(),
      });
      const nextMembers = include
        ? [...memberLinks, link]
        : memberLinks.filter((m) => m.id !== link.id);
      const previewIcons = nextMembers
        .map((l) =>
          l.iconUrl && /^https?:\/\//i.test(l.iconUrl)
            ? l.iconUrl
            : l.domain
              ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(l.domain)}&sz=128`
              : null,
        )
        .filter((u): u is string => Boolean(u && u.length <= 1024))
        .slice(0, 4);
      await updateDoc(doc(db, 'collections', col.id), {
        linkCount: nextMembers.length,
        previewIcons,
        updatedAt: serverTimestamp(),
      });
    } catch (err: unknown) {
      pushToast({
        title: 'Could not update collection links',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleCopyShareUrl = async () => {
    if (!col) return;
    const shareUrl = `${window.location.origin}/c/${col.slug}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      pushToast({ title: 'Share link copied', description: shareUrl, variant: 'success' });
    } catch {
      pushToast({ title: 'Share URL', description: shareUrl });
    }
  };

  const handleDeleteCollection = async () => {
    if (!col || !user) return;
    setDeleting(true);
    try {
      if (col.visibility === 'public') {
        const headers = await getAuthAndAppCheckHeaders();
        await fetch(`/api/collections/${encodeURIComponent(col.id)}/visibility`, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ visibility: 'private', syncLinks: true }),
        });
      }
      const { db } = getFirebaseClient();
      const batch = writeBatch(db);
      for (const link of memberLinks) {
        batch.update(doc(db, 'links', link.id), {
          collectionIds: link.collectionIds.filter((cid) => cid !== col.id),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      await deleteDoc(doc(db, 'collections', col.id));
      pushToast({ title: 'Collection deleted', variant: 'success' });
      router.replace('/collections');
    } catch (err: unknown) {
      pushToast({
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
      setDeleting(false);
    }
  };

  if (authLoading || loading) {
    return <div className="h-56 animate-pulse rounded-lg bg-surface" />;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-120 py-12 text-center">
        <div className="rounded-lg border border-hairline bg-surface p-8">
          <Lock className="mx-auto h-8 w-8 text-accent" aria-hidden="true" />
          <h1 className="mt-4 text-[22px] font-semibold">Sign in to edit collections</h1>
          <Link
            href={`/signin?next=/collections/${encodeURIComponent(id)}`}
            className="mt-6 inline-flex h-11 items-center rounded-full bg-accent px-6 text-[14px] font-medium text-on-accent"
          >
            Sign in
          </Link>
        </div>
      </div>
    );
  }

  if (!col || col.ownerId !== user.uid) {
    return (
      <div className="rounded-lg border border-hairline bg-surface p-8 text-center">
        <h1 className="text-[20px] font-semibold">Collection not found</h1>
        <p className="mt-1 text-[14px] text-secondary-text">
          This collection does not exist or belongs to another account.
        </p>
        <Link
          href="/collections"
          className="mt-4 inline-flex h-10 items-center rounded-full bg-accent px-5 text-[14px] font-medium text-on-accent"
        >
          Back to My Collections
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/collections"
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-secondary-text hover:text-primary-text"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Collections
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {col.visibility === 'public' ? (
            <>
              <Button variant="secondary" size="sm" onClick={handleCopyShareUrl}>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Copy share URL
              </Button>
              <Link
                href={`/c/${col.slug}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-control-border bg-surface px-3 text-[13px] font-medium text-primary-text hover:bg-subtle"
              >
                View public page
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </>
          ) : null}
          <Button variant="danger" size="sm" loading={deleting} onClick={handleDeleteCollection}>
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Delete
          </Button>
        </div>
      </div>

      {/* Collection Details & Publish Controls */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.2fr_1fr]">
        <form
          onSubmit={handleSaveMeta}
          className="space-y-4 rounded-lg border border-hairline bg-surface p-6"
        >
          <h1 className="text-[20px] font-bold text-primary-text">Collection Details</h1>
          <div>
            <label htmlFor="ws-col-title" className="block text-[13px] font-medium">
              Title
            </label>
            <input
              id="ws-col-title"
              type="text"
              required
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 h-10 w-full rounded-md border border-control-border bg-surface px-3 text-[16px] sm:text-[14px]"
            />
          </div>
          <div>
            <label htmlFor="ws-col-desc" className="block text-[13px] font-medium">
              Description
            </label>
            <textarea
              id="ws-col-desc"
              rows={3}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 w-full rounded-md border border-control-border bg-surface p-3 text-[16px] sm:text-[14px]"
            />
          </div>
          <div>
            <label htmlFor="ws-col-cat" className="block text-[13px] font-medium">
              Category
            </label>
            <select
              id="ws-col-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value as CategoryId)}
              className="mt-1 h-10 w-full rounded-md border border-control-border bg-surface px-3 text-[16px] sm:text-[14px]"
            >
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end">
            <Button type="submit" variant="primary" loading={savingMeta}>
              <Check className="h-4 w-4" aria-hidden="true" />
              Save changes
            </Button>
          </div>
        </form>

        <section className="space-y-4 rounded-lg border border-hairline bg-surface p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-[18px] font-semibold text-primary-text">
              Sharing &amp; Visibility
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-subtle px-3 py-1 text-[12px] font-semibold text-primary-text">
              {col.visibility === 'public' ? (
                <>
                  <Globe className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  Public
                </>
              ) : (
                <>
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  Private
                </>
              )}
            </span>
          </div>

          <p className="text-[13px] text-secondary-text">
            Publishing assigns a unique shareable URL and syncs this collection&apos;s links to
            public visibility.
          </p>

          <div>
            <label htmlFor="ws-col-slug" className="block text-[13px] font-medium">
              Share slug
            </label>
            <div className="mt-1 flex items-center gap-2">
              <span className="text-[13px] text-muted-text">/c/</span>
              <input
                id="ws-col-slug"
                type="text"
                value={slugInput}
                onChange={(e) => setSlugInput(e.target.value.toLowerCase())}
                placeholder="my-curated-shelf"
                className="h-10 flex-1 rounded-md border border-control-border bg-surface px-3 text-[16px] sm:text-[14px]"
              />
            </div>
          </div>

          <div className="pt-2">
            {col.visibility === 'public' ? (
              <Button
                variant="secondary"
                loading={togglingVisibility}
                onClick={() => handleToggleVisibility('private')}
                className="w-full"
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                Unpublish (make private)
              </Button>
            ) : (
              <Button
                variant="primary"
                loading={togglingVisibility}
                onClick={() => handleToggleVisibility('public')}
                className="w-full"
              >
                <Globe className="h-4 w-4" aria-hidden="true" />
                Publish collection
              </Button>
            )}
          </div>
        </section>
      </div>

      {/* Links in this collection */}
      <section className="space-y-4">
        <h2 className="text-[20px] font-semibold text-primary-text">
          Links in collection ({memberLinks.length})
        </h2>
        {memberLinks.length === 0 ? (
          <div className="rounded-lg border border-hairline bg-surface p-8 text-center text-[14px] text-secondary-text">
            No links added yet. Add from your library below.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {memberLinks.map((link) => (
              <div key={link.id} className="space-y-2">
                <LinkCard
                  link={link}
                  isSaved={savedLinkIds.has(link.id)}
                  saving={pendingKeys.has(`link:${link.id}`)}
                  onOpenDetail={setActiveLink}
                  onToggleSave={(l) => toggleSave('link', l.id, l.title || l.domain)}
                />
                <button
                  type="button"
                  onClick={() => handleToggleLinkMembership(link, false)}
                  className="cursor-pointer text-[12px] font-medium text-status-danger-fg hover:underline"
                >
                  Remove from collection
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Add from library */}
      {availableLinks.length > 0 ? (
        <section className="space-y-3 rounded-lg border border-hairline bg-surface p-6">
          <h2 className="text-[16px] font-semibold text-primary-text">Add from your library</h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {availableLinks.slice(0, 12).map((link) => (
              <div
                key={link.id}
                className="flex items-center justify-between gap-3 rounded-md border border-hairline bg-canvas px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-primary-text">
                    {link.title || link.domain}
                  </p>
                  <p className="truncate text-[12px] text-secondary-text">{link.domain}</p>
                </div>
                <Button
                  variant="soft"
                  size="sm"
                  onClick={() => handleToggleLinkMembership(link, true)}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add
                </Button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <LinkDetailDrawer
        link={activeLink}
        onClose={() => setActiveLink(null)}
        allCollections={[col]}
        ownerCollections={[col]}
        allLinks={memberLinks}
        isSaved={activeLink ? savedLinkIds.has(activeLink.id) : false}
        saving={activeLink ? pendingKeys.has(`link:${activeLink.id}`) : false}
        onToggleSave={(l) => toggleSave('link', l.id, l.title || l.domain)}
        onSelectLink={setActiveLink}
        onLinkUpdated={setActiveLink}
      />
    </div>
  );
}
