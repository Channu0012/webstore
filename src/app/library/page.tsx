'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Bookmark,
  CheckSquare,
  Eye,
  EyeOff,
  FolderPlus,
  Lock,
  Plus,
  Square,
  Tag,
  Trash2,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { useAuth } from '@/components/providers/auth-provider';
import { LinkCard } from '@/components/links/link-card';
import { LinkDetailDrawer } from '@/components/links/link-detail-drawer';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { PageSearchInput } from '@/components/ui/page-search-input';
import { useToast } from '@/components/ui/toast';
import { useSaves } from '@/hooks/use-saves';
import { getAuthAndAppCheckHeaders, getFirebaseClient } from '@/lib/firebase/client';
import { refreshLinkMetadata } from '@/lib/firebase/link-capture';
import { mergeResolvedDomainLogos } from '@/lib/firebase/logo-cache-client';
import { serializeCollection, serializeLink } from '@/lib/firebase/serializers';
import {
  type CollectionRecord,
  type LinkRecord,
  type LinkStatus,
  type LinkVisibility,
} from '@/types/shelfmark';
import { cn } from '@/lib/utils';

function LibraryPageContent() {
  const searchParams = useSearchParams();
  const { user, loading: authLoading, isOffline } = useAuth();
  const { pushToast } = useToast();
  const { savedLinkIds, pendingKeys, toggleSave } = useSaves();

  const [links, setLinks] = useState<LinkRecord[]>([]);
  const [collections, setCollections] = useState<CollectionRecord[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState(searchParams.get('q') ?? '');
  const [statusFilter, setStatusFilter] = useState<LinkStatus | 'all'>('all');
  const [visibilityFilter, setVisibilityFilter] = useState<LinkVisibility | 'all'>('all');

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [pendingDeleteIds, setPendingDeleteIds] = useState<Set<string>>(new Set());
  const [activeLink, setActiveLink] = useState<LinkRecord | null>(null);

  const [bulkCollectionOpen, setBulkCollectionOpen] = useState(false);
  const [bulkTagOpen, setBulkTagOpen] = useState(false);
  const [bulkTagValue, setBulkTagValue] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);

  const deleteTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const backfilledIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setSearchQuery(searchParams.get('q') ?? '');
  }, [searchParams]);

  useEffect(() => {
    const timers = deleteTimersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  useEffect(() => {
    backfilledIdsRef.current.clear();
    if (!user) {
      setLinks([]);
      setCollections([]);
      setLoadingData(false);
      return;
    }

    setLoadingData(true);
    setDataError(null);
    const { db } = getFirebaseClient();

    const linksQuery = query(collection(db, 'links'), where('ownerId', '==', user.uid));
    const colsQuery = query(collection(db, 'collections'), where('ownerId', '==', user.uid));

    const unsubLinks = onSnapshot(
      linksQuery,
      (snap) => {
        const sorted = snap.docs
          .map((d) => serializeLink(d.id, d.data() ?? {}))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setLinks(sorted);
        setLoadingData(false);
      },
      (err) => {
        const msg = err.message || '';
        setDataError(
          msg.toLowerCase().includes('permission')
            ? 'Firestore permissions denied access. Publish firestore.rules in Firebase Console to enable your personal library.'
            : msg || 'Unable to load your library.',
        );
        setLoadingData(false);
      },
    );

    const unsubCols = onSnapshot(
      colsQuery,
      (snap) => {
        const sortedCols = snap.docs
          .map((d) => serializeCollection(d.id, d.data() ?? {}))
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        setCollections(sortedCols);
      },
      () => {},
    );

    return () => {
      unsubLinks();
      unsubCols();
    };
  }, [user]);

  // One-time automatic backfill for saved links that lack an iconUrl
  useEffect(() => {
    if (!user || isOffline || links.length === 0) return;

    const missing = links
      .filter(
        (link) =>
          !link.iconUrl && link.status !== 'error' && !backfilledIdsRef.current.has(link.id),
      )
      .slice(0, 25);

    if (missing.length === 0) return;
    for (const item of missing) {
      backfilledIdsRef.current.add(item.id);
    }

    let cancelled = false;
    void (async () => {
      try {
        const headers = await getAuthAndAppCheckHeaders();
        const res = await fetch('/api/links/backfill-logos', {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            links: missing.map((item) => ({
              id: item.id,
              url: item.normalizedUrl || item.url,
              domain: item.domain,
            })),
          }),
        });
        if (!res.ok || cancelled) return;
        const payload = (await res.json().catch(() => ({}))) as {
          logos?: Record<string, string>;
        };
        const resolvedMap = payload.logos ?? {};
        const resolvedEntries = Object.entries(resolvedMap);
        if (resolvedEntries.length === 0 || cancelled) return;

        const domainPairs: Array<{ domain: string; iconUrl: string }> = [];
        for (const item of missing) {
          const iconUrl = resolvedMap[item.id];
          if (iconUrl && item.domain) {
            domainPairs.push({ domain: item.domain, iconUrl });
          }
        }
        mergeResolvedDomainLogos(domainPairs);

        setLinks((prev) =>
          prev.map((item) => {
            const nextIcon = resolvedMap[item.id];
            return nextIcon && !item.iconUrl ? { ...item, iconUrl: nextIcon } : item;
          }),
        );
      } catch {
        // Non-fatal background logo backfill; LinkLogoTile still renders fallback avatars cleanly
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user, isOffline, links]);

  const visibleLinks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return links.filter((link) => {
      if (pendingDeleteIds.has(link.id)) return false;
      if (statusFilter !== 'all' && link.status !== statusFilter) return false;
      if (visibilityFilter !== 'all' && link.visibility !== visibilityFilter) return false;
      if (!q) return true;
      return (
        link.title.toLowerCase().includes(q) ||
        link.domain.toLowerCase().includes(q) ||
        link.description.toLowerCase().includes(q) ||
        link.url.toLowerCase().includes(q) ||
        link.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [links, pendingDeleteIds, statusFilter, visibilityFilter, searchQuery]);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleRetryFetch = async (link: LinkRecord) => {
    try {
      await refreshLinkMetadata(link.id, link.normalizedUrl || link.url);
      pushToast({ title: 'Metadata refreshed', variant: 'success' });
    } catch (err: unknown) {
      pushToast({
        title: 'Retry failed',
        description: err instanceof Error ? err.message : 'Unable to fetch site metadata.',
        variant: 'error',
      });
    }
  };

  const handleBulkVisibility = async (visibility: LinkVisibility) => {
    if (!user || selectedIds.size === 0) return;
    setBulkBusy(true);
    try {
      const { db } = getFirebaseClient();
      const batch = writeBatch(db);
      for (const id of selectedIds) {
        batch.update(doc(db, 'links', id), {
          visibility,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      pushToast({
        title: `Updated ${selectedIds.size} link${selectedIds.size === 1 ? '' : 's'} to ${visibility}`,
        variant: 'success',
      });
      setSelectedIds(new Set());
    } catch (err: unknown) {
      pushToast({
        title: 'Bulk update failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkAddToCollection = async (colId: string) => {
    if (!user || selectedIds.size === 0) return;
    setBulkBusy(true);
    try {
      const { db } = getFirebaseClient();
      const batch = writeBatch(db);
      for (const id of selectedIds) {
        const target = links.find((l) => l.id === id);
        if (!target) continue;
        if (target.collectionIds.includes(colId) || target.collectionIds.length >= 20) continue;
        batch.update(doc(db, 'links', id), {
          collectionIds: [...target.collectionIds, colId],
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      setBulkCollectionOpen(false);
      setSelectedIds(new Set());
      pushToast({ title: 'Added selected links to collection', variant: 'success' });
    } catch (err: unknown) {
      pushToast({
        title: 'Could not update collection membership',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkAddTag = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTag = bulkTagValue.trim().toLowerCase().slice(0, 32);
    if (!cleanTag || selectedIds.size === 0) return;
    setBulkBusy(true);
    try {
      const { db } = getFirebaseClient();
      const batch = writeBatch(db);
      for (const id of selectedIds) {
        const target = links.find((l) => l.id === id);
        if (!target) continue;
        if (target.tags.includes(cleanTag) || target.tags.length >= 10) continue;
        batch.update(doc(db, 'links', id), {
          tags: [...target.tags, cleanTag],
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      setBulkTagOpen(false);
      setBulkTagValue('');
      setSelectedIds(new Set());
      pushToast({ title: `Tagged with "${cleanTag}"`, variant: 'success' });
    } catch (err: unknown) {
      pushToast({
        title: 'Could not add tag',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkDeleteWithUndo = () => {
    if (selectedIds.size === 0) return;
    const idsToDelete = Array.from(selectedIds);
    setSelectedIds(new Set());
    setPendingDeleteIds((prev) => {
      const next = new Set(prev);
      for (const id of idsToDelete) next.add(id);
      return next;
    });

    const batchKey = `del-${Date.now()}`;
    const timer = setTimeout(async () => {
      deleteTimersRef.current.delete(batchKey);
      const { db } = getFirebaseClient();
      for (const id of idsToDelete) {
        await deleteDoc(doc(db, 'links', id)).catch(() => {});
      }
      setPendingDeleteIds((prev) => {
        const next = new Set(prev);
        for (const id of idsToDelete) next.delete(id);
        return next;
      });
    }, 4500);

    deleteTimersRef.current.set(batchKey, timer);

    pushToast({
      title: `Removed ${idsToDelete.length} link${idsToDelete.length === 1 ? '' : 's'}`,
      description: 'Undo before deletion commits.',
      actionLabel: 'Undo',
      onAction: () => {
        const pendingTimer = deleteTimersRef.current.get(batchKey);
        if (pendingTimer) {
          clearTimeout(pendingTimer);
          deleteTimersRef.current.delete(batchKey);
        }
        setPendingDeleteIds((prev) => {
          const next = new Set(prev);
          for (const id of idsToDelete) next.delete(id);
          return next;
        });
      },
    });
  };

  if (authLoading || (user && loadingData)) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading library">
        <div className="h-9 w-56 animate-pulse rounded-md bg-subtle" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-44 animate-pulse rounded-lg border border-hairline bg-surface"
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
            Sign in to view your library
          </h1>
          <p className="mt-2 text-[14px] text-secondary-text">
            Your private bookmarks, tags, and collections sync securely across devices.
          </p>
          <Link
            href="/signin?next=/library"
            className="mt-6 inline-flex h-11 items-center rounded-full bg-accent px-6 text-[14px] font-medium text-on-accent hover:bg-accent-hover"
          >
            Sign in to Shelfmark
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-20">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-9 font-bold tracking-[-0.02em]">My Library</h1>
          <p className="mt-1 text-[14px] text-secondary-text tabular-nums">
            {links.length} saved link{links.length === 1 ? '' : 's'} · Paste any URL anywhere or
            press <kbd className="rounded border border-hairline px-1.5 py-0.5 text-[11px]">N</kbd>
          </p>
        </div>

        <Button
          variant="primary"
          size="md"
          onClick={() => window.dispatchEvent(new CustomEvent('shelfmark:open-add-url'))}
          className="h-10 gap-1.5 rounded-full px-4 text-[13.5px] font-medium shadow-2xs"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add link
        </Button>
      </div>

      {/* Filter & Instant Search Bar */}
      <div className="space-y-3 rounded-lg border border-hairline bg-surface p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <PageSearchInput
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Filter your library by title, domain, or tag..."
            ariaLabel="Filter your library"
            clearAriaLabel="Clear library filter"
            showShortcutHint
            className="min-w-0 basis-full sm:min-w-55 sm:flex-1 sm:basis-auto"
          />

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as LinkStatus | 'all')}
            className="h-10 min-w-0 flex-1 rounded-md border border-hairline bg-surface px-3 text-[13px] font-medium text-primary-text sm:flex-none"
          >
            <option value="all">All statuses</option>
            <option value="ready">Ready</option>
            <option value="pending">Fetching</option>
            <option value="error">Needs retry</option>
          </select>

          <select
            aria-label="Filter by visibility"
            value={visibilityFilter}
            onChange={(e) => setVisibilityFilter(e.target.value as LinkVisibility | 'all')}
            className="h-10 min-w-0 flex-1 rounded-md border border-hairline bg-surface px-3 text-[13px] font-medium text-primary-text sm:flex-none"
          >
            <option value="all">All visibility</option>
            <option value="private">Private</option>
            <option value="public">Public</option>
          </select>
        </div>
      </div>

      {dataError ? (
        <div
          role="alert"
          className="rounded-lg border border-status-danger-fg bg-status-danger-bg p-6 text-[14px] text-status-danger-fg"
        >
          {dataError}
        </div>
      ) : visibleLinks.length === 0 ? (
        <div className="rounded-lg border border-hairline bg-surface p-10 text-center">
          <Bookmark className="mx-auto h-8 w-8 text-accent" aria-hidden="true" />
          <h2 className="mt-3 text-[18px] font-semibold text-primary-text">
            {links.length === 0 ? 'Your library is empty' : 'No matching links'}
          </h2>
          <p className="mt-1 text-[14px] text-secondary-text">
            {links.length === 0
              ? 'Paste any URL anywhere on Shelfmark, press N to add one, or save links from Discover.'
              : 'Try adjusting your search query or clearing the active filters.'}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            {links.length === 0 ? (
              <Button
                variant="primary"
                onClick={() => window.dispatchEvent(new CustomEvent('shelfmark:open-add-url'))}
                className="rounded-full"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add your first link
              </Button>
            ) : (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('all');
                  setVisibilityFilter('all');
                }}
                className="rounded-full"
              >
                Clear filters
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {visibleLinks.map((link) => {
            const isSelected = selectedIds.has(link.id);
            return (
              <div key={link.id} className="relative">
                <button
                  type="button"
                  onClick={() => toggleSelect(link.id)}
                  aria-label={
                    isSelected
                      ? `Deselect ${link.title || link.domain}`
                      : `Select ${link.title || link.domain}`
                  }
                  aria-pressed={isSelected}
                  className={cn(
                    'absolute top-3 right-3 z-10 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-sm border transition-colors',
                    isSelected
                      ? 'border-accent bg-accent text-on-accent'
                      : 'border-hairline bg-surface text-muted-text hover:border-control-border hover:text-primary-text',
                  )}
                >
                  {isSelected ? (
                    <CheckSquare className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Square className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
                <LinkCard
                  link={link}
                  isSaved={savedLinkIds.has(link.id)}
                  saving={pendingKeys.has(`link:${link.id}`)}
                  onOpenDetail={setActiveLink}
                  onToggleSave={(l) => toggleSave('link', l.id, l.title || l.domain)}
                  onRetryFetch={handleRetryFetch}
                  className={cn('pr-10', isSelected ? 'ring-2 ring-accent' : undefined)}
                />
              </div>
            );
          })}
        </div>
      )}

      {/* Floating Bulk Action Bar */}
      {selectedIds.size > 0 ? (
        <div
          role="region"
          aria-label="Bulk actions"
          className="fixed bottom-5 left-1/2 z-40 flex w-[calc(100%-24px)] max-w-170 -translate-x-1/2 flex-wrap items-center justify-between gap-2 rounded-lg border border-control-border bg-surface px-4 py-3 shadow-modal"
        >
          <div className="flex items-center gap-3">
            <span className="text-[13px] font-semibold text-primary-text tabular-nums">
              {selectedIds.size} selected
            </span>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="cursor-pointer text-[12px] font-medium text-secondary-text hover:underline"
            >
              Clear
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              disabled={bulkBusy}
              onClick={() => setBulkCollectionOpen(true)}
            >
              <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Collection
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={bulkBusy}
              onClick={() => setBulkTagOpen(true)}
            >
              <Tag className="h-3.5 w-3.5" aria-hidden="true" />
              Tag
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={bulkBusy}
              onClick={() => handleBulkVisibility('public')}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Public
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={bulkBusy}
              onClick={() => handleBulkVisibility('private')}
            >
              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              Private
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={bulkBusy}
              onClick={handleBulkDeleteWithUndo}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete
            </Button>
          </div>
        </div>
      ) : null}

      {activeLink ? (
        <LinkDetailDrawer
          link={activeLink}
          onClose={() => setActiveLink(null)}
          allCollections={collections}
          ownerCollections={collections}
          allLinks={links}
          isSaved={savedLinkIds.has(activeLink.id)}
          saving={pendingKeys.has(`link:${activeLink.id}`)}
          onToggleSave={(l) => toggleSave('link', l.id, l.title || l.domain)}
          onSelectLink={setActiveLink}
          onLinkUpdated={setActiveLink}
          onLinkDeleted={() => setActiveLink(null)}
        />
      ) : null}

      {/* Bulk Add to Collection Dialog */}
      <Dialog open={bulkCollectionOpen} onOpenChange={setBulkCollectionOpen}>
        <DialogContent>
          <DialogTitle>Add {selectedIds.size} links to collection</DialogTitle>
          <DialogDescription>Choose one of your collections below.</DialogDescription>
          <div className="mt-4 space-y-2">
            {collections.length === 0 ? (
              <p className="text-[14px] text-secondary-text">
                You do not have any collections yet.{' '}
                <Link href="/collections" className="font-semibold text-accent underline">
                  Create one first
                </Link>
                .
              </p>
            ) : (
              collections.map((col) => (
                <button
                  key={col.id}
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => handleBulkAddToCollection(col.id)}
                  className="flex w-full cursor-pointer items-center justify-between rounded-md border border-hairline bg-canvas px-4 py-3 text-left hover:border-control-border"
                >
                  <span className="font-medium text-primary-text">{col.title}</span>
                  <span className="text-[12px] text-muted-text">{col.visibility}</span>
                </button>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Bulk Add Tag Dialog */}
      <Dialog open={bulkTagOpen} onOpenChange={setBulkTagOpen}>
        <DialogContent>
          <DialogTitle>Add tag to {selectedIds.size} links</DialogTitle>
          <form onSubmit={handleBulkAddTag} className="mt-4 space-y-4">
            <input
              type="text"
              required
              maxLength={32}
              value={bulkTagValue}
              onChange={(e) => setBulkTagValue(e.target.value)}
              placeholder="e.g. design-system"
              className="h-10 w-full rounded-md border border-control-border bg-surface px-3.5 text-[16px] sm:text-[14px]"
            />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setBulkTagOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={bulkBusy}>
                Apply tag
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function LibraryPage() {
  return (
    <Suspense
      fallback={<div className="h-64 animate-pulse rounded-lg bg-surface" aria-busy="true" />}
    >
      <LibraryPageContent />
    </Suspense>
  );
}
