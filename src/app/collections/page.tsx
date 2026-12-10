'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FolderKanban, Globe, Lock, Plus } from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { PageSearchInput } from '@/components/ui/page-search-input';
import { useToast } from '@/components/ui/toast';
import { getFirebaseClient } from '@/lib/firebase/client';
import { serializeCollection } from '@/lib/firebase/serializers';
import {
  CATEGORIES,
  FALLBACK_TILE_COLORS,
  type CategoryId,
  type CollectionRecord,
} from '@/types/shelfmark';
import { formatCompactCount, slugify } from '@/lib/utils';

export default function CollectionsPage() {
  const router = useRouter();
  const { user, userProfile, loading: authLoading } = useAuth();
  const { pushToast } = useToast();

  const [collections, setCollections] = useState<CollectionRecord[]>([]);
  const [loadingCols, setLoadingCols] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const filteredCollections = useMemo(() => {
    const clean = searchQuery.trim().toLowerCase();
    if (!clean) return collections;
    return collections.filter(
      (col) =>
        col.title.toLowerCase().includes(clean) || col.description.toLowerCase().includes(clean),
    );
  }, [collections, searchQuery]);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<CategoryId>('devtools');
  const [coverColor, setCoverColor] = useState<string>(FALLBACK_TILE_COLORS[0]);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setCollections([]);
      setLoadingCols(false);
      return;
    }

    setLoadingCols(true);
    const { db } = getFirebaseClient();
    const q = query(collection(db, 'collections'), where('ownerId', '==', user.uid));

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const sorted = snap.docs
          .map((d) => serializeCollection(d.id, d.data() ?? {}))
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        setCollections(sorted);
        setLoadingCols(false);
      },
      () => {
        setLoadingCols(false);
      },
    );

    return () => unsubscribe();
  }, [user]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const cleanTitle = title.trim();
    if (!cleanTitle || cleanTitle.length > 100) {
      setCreateError('Title must be between 1 and 100 characters.');
      return;
    }

    setCreateError(null);
    setCreating(true);
    try {
      const { db } = getFirebaseClient();
      const colRef = doc(collection(db, 'collections'));
      const ownerDisplayName = (
        userProfile?.displayName ||
        user.displayName ||
        user.email?.split('@')[0] ||
        'Shelfmark Member'
      ).slice(0, 80);
      const uniqueSlug = `${slugify(cleanTitle).slice(0, 62)}-${colRef.id.slice(0, 6).toLowerCase()}`;

      await setDoc(colRef, {
        ownerId: user.uid,
        ownerDisplayName,
        title: cleanTitle,
        description: description.trim().slice(0, 500),
        slug: uniqueSlug,
        visibility: 'private',
        featured: false,
        category,
        coverColor,
        tags: [],
        linkCount: 0,
        saveCount: 0,
        previewIcons: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setCreateOpen(false);
      setTitle('');
      setDescription('');
      pushToast({ title: 'Collection created', variant: 'success' });
      router.push(`/collections/${colRef.id}`);
    } catch (err: unknown) {
      setCreateError(err instanceof Error ? err.message : 'Unable to create collection.');
    } finally {
      setCreating(false);
    }
  };

  if (authLoading || (user && loadingCols)) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading collections">
        <div className="h-9 w-56 animate-pulse rounded-md bg-subtle" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-36 animate-pulse rounded-lg border border-hairline bg-surface"
            />
          ))}
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-120 py-12 text-center">
        <div className="rounded-lg border border-hairline bg-surface p-8">
          <Lock className="mx-auto h-8 w-8 text-accent" aria-hidden="true" />
          <h1 className="mt-4 text-[22px] font-semibold text-primary-text">
            Sign in to manage collections
          </h1>
          <p className="mt-2 text-[14px] text-secondary-text">
            Organize links into private shelves or publish collections with a shareable link.
          </p>
          <Link
            href="/signin?next=/collections"
            className="mt-6 inline-flex h-11 items-center rounded-full bg-accent px-6 text-[14px] font-medium text-on-accent hover:bg-accent-hover"
          >
            Sign in to Shelfmark
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-9 font-bold tracking-[-0.02em]">My Collections</h1>
          <p className="mt-1 text-[14px] text-secondary-text">
            Group saved links into private shelves or publish them with a shareable URL.
          </p>
        </div>
        <Button
          variant="primary"
          size="md"
          onClick={() => setCreateOpen(true)}
          className="rounded-full"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New collection
        </Button>
      </div>

      {collections.length === 0 ? (
        <div className="rounded-lg border border-hairline bg-surface p-10 text-center">
          <FolderKanban className="mx-auto h-8 w-8 text-accent" aria-hidden="true" />
          <h2 className="mt-3 text-[18px] font-semibold text-primary-text">No collections yet</h2>
          <p className="mt-1 text-[14px] text-secondary-text">
            Create your first private or public shelf to organize links by project or topic.
          </p>
          <Button
            variant="primary"
            size="md"
            onClick={() => setCreateOpen(true)}
            className="mt-5 rounded-full"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create collection
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <PageSearchInput
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Filter your collections by title or description..."
            ariaLabel="Filter collections"
            clearAriaLabel="Clear collection filter"
            showShortcutHint
            className="max-w-md"
          />

          {filteredCollections.length === 0 ? (
            <div className="rounded-lg border border-hairline bg-surface p-8 text-center">
              <p className="text-[15px] font-semibold text-primary-text">No matching collections</p>
              <p className="mt-1 text-[13px] text-secondary-text">
                Try another keyword or clear your search filter.
              </p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setSearchQuery('')}
                className="mt-4 rounded-full"
              >
                Clear search
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredCollections.map((col) => (
                <Link
                  key={col.id}
                  href={`/collections/${col.id}`}
                  className="card-interactive flex flex-col justify-between rounded-lg border border-hairline bg-surface p-5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-subtle px-2.5 py-0.5 text-[12px] font-medium text-secondary-text">
                        {col.visibility === 'public' ? (
                          <>
                            <Globe className="h-3 w-3 text-accent" aria-hidden="true" />
                            Public
                          </>
                        ) : (
                          <>
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            Private
                          </>
                        )}
                      </span>
                    </div>
                    <h2 className="mt-3 text-[18px] font-semibold text-primary-text">
                      {col.title}
                    </h2>
                    <p className="mt-1 line-clamp-2 text-[14px] text-secondary-text">
                      {col.description || 'No description yet.'}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-hairline pt-3 text-[12px] font-medium text-muted-text tabular-nums">
                    <span>
                      {col.linkCount} link{col.linkCount === 1 ? '' : 's'} ·{' '}
                      {formatCompactCount(col.saveCount)} saves
                    </span>
                    <span className="text-accent">Manage</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogTitle>Create a collection</DialogTitle>
          <DialogDescription>
            Collections start private by default. You can publish any collection later to get a
            shareable `/c/slug` page.
          </DialogDescription>

          <form onSubmit={handleCreate} className="mt-4 space-y-4">
            {createError ? (
              <div
                role="alert"
                className="rounded-md border border-status-danger-fg bg-status-danger-bg px-3.5 py-2.5 text-[13px] text-status-danger-fg"
              >
                {createError}
              </div>
            ) : null}

            <div>
              <label
                htmlFor="col-title"
                className="block text-[13px] font-medium text-primary-text"
              >
                Title
              </label>
              <input
                id="col-title"
                type="text"
                required
                maxLength={100}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Design Systems Reference"
                className="mt-1.5 h-10 w-full rounded-md border border-control-border bg-surface px-3.5 text-[16px] sm:text-[14px]"
              />
            </div>

            <div>
              <label htmlFor="col-desc" className="block text-[13px] font-medium text-primary-text">
                Description
              </label>
              <textarea
                id="col-desc"
                rows={3}
                maxLength={500}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Curated components, tokens, and WCAG craft references."
                className="mt-1.5 w-full rounded-md border border-control-border bg-surface p-3 text-[16px] sm:text-[14px]"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="col-cat"
                  className="block text-[13px] font-medium text-primary-text"
                >
                  Category
                </label>
                <select
                  id="col-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as CategoryId)}
                  className="mt-1.5 h-10 w-full rounded-md border border-control-border bg-surface px-3 text-[16px] sm:text-[14px]"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <p className="text-[13px] font-medium text-primary-text">Cover tint</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {FALLBACK_TILE_COLORS.slice(0, 6).map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setCoverColor(hex)}
                      aria-label={`Select color ${hex}`}
                      style={{ backgroundColor: hex }}
                      className={`h-7 w-7 cursor-pointer rounded-full ${
                        coverColor === hex ? 'ring-2 ring-focus-ring ring-offset-2' : ''
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={creating}>
                Create collection
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
