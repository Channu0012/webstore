'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Bookmark,
  Check,
  ExternalLink,
  FolderKanban,
  Globe,
  Lock,
  Pencil,
  RotateCw,
  Share2,
  Tag,
  Trash2,
} from 'lucide-react';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { useAuth } from '@/components/providers/auth-provider';
import { LinkLogoTile } from '@/components/links/link-logo-tile';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { getFirebaseClient } from '@/lib/firebase/client';
import { refreshLinkMetadata } from '@/lib/firebase/link-capture';
import {
  CATEGORIES,
  CATEGORY_MAP,
  type CategoryId,
  type CollectionRecord,
  type LinkRecord,
  type LinkVisibility,
} from '@/types/shelfmark';
import { formatCompactCount } from '@/lib/utils';

interface LinkDetailViewProps {
  link: LinkRecord;
  collections: CollectionRecord[];
  relatedLinks: LinkRecord[];
  ownerCollections?: CollectionRecord[];
  isSaved: boolean;
  saving?: boolean;
  onToggleSave: (link: LinkRecord) => void;
  onSelectRelated?: (link: LinkRecord) => void;
  onLinkUpdated?: (updated: LinkRecord) => void;
  onLinkDeleted?: (deletedId: string) => void;
  showPermalink?: boolean;
}

export function LinkDetailView({
  link,
  collections,
  relatedLinks,
  ownerCollections = [],
  isSaved,
  saving = false,
  onToggleSave,
  onSelectRelated,
  onLinkUpdated,
  onLinkDeleted,
  showPermalink = false,
}: LinkDetailViewProps) {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const isOwner = Boolean(user && user.uid === link.ownerId);
  const catLabel = CATEGORY_MAP[link.category]?.label ?? 'General';

  const [title, setTitle] = useState(link.title);
  const [description, setDescription] = useState(link.description);
  const [category, setCategory] = useState<CategoryId>(link.category);
  const [visibility, setVisibility] = useState<LinkVisibility>(link.visibility);
  const [tagsText, setTagsText] = useState(link.tags.join(', '));
  const [selectedCols, setSelectedCols] = useState<string[]>(link.collectionIds);
  const [privateNote, setPrivateNote] = useState('');
  const [loadingNote, setLoadingNote] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const lastSyncedKeyRef = useRef(`${link.id}:${link.updatedAt}`);

  useEffect(() => {
    const nextKey = `${link.id}:${link.updatedAt}`;
    if (lastSyncedKeyRef.current === nextKey) return;
    lastSyncedKeyRef.current = nextKey;
    setTitle(link.title);
    setDescription(link.description);
    setCategory(link.category);
    setVisibility(link.visibility);
    setTagsText(link.tags.join(', '));
    setSelectedCols(link.collectionIds);
  }, [link]);

  useEffect(() => {
    if (!user || !isOwner) {
      setPrivateNote('');
      return;
    }
    let active = true;
    setLoadingNote(true);
    const { db } = getFirebaseClient();
    getDoc(doc(db, 'users', user.uid, 'linkNotes', link.id))
      .then((snap) => {
        if (!active) return;
        setPrivateNote(
          snap.exists() && typeof snap.data()?.note === 'string' ? snap.data()!.note : '',
        );
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingNote(false);
      });
    return () => {
      active = false;
    };
  }, [user, isOwner, link.id]);

  const handleShare = async () => {
    const shareUrl =
      typeof window !== 'undefined' ? `${window.location.origin}/l/${link.id}` : link.url;
    try {
      await navigator.clipboard.writeText(shareUrl);
      pushToast({ title: 'Link copied to clipboard', variant: 'success' });
    } catch {
      pushToast({ title: 'Could not copy link', description: shareUrl, variant: 'error' });
    }
  };

  const handleSaveChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isOwner) return;
    const cleanTitle = title.trim().slice(0, 200);
    const cleanDescription = description.trim().slice(0, 600);
    const cleanTags = Array.from(
      new Set(
        tagsText
          .split(',')
          .map((t) => t.trim().toLowerCase().slice(0, 32))
          .filter(Boolean),
      ),
    ).slice(0, 10);
    const cleanCols = selectedCols.slice(0, 20);

    setSavingEdit(true);
    try {
      const { db } = getFirebaseClient();
      await updateDoc(doc(db, 'links', link.id), {
        title: cleanTitle,
        description: cleanDescription,
        category,
        visibility,
        tags: cleanTags,
        collectionIds: cleanCols,
        updatedAt: serverTimestamp(),
      });

      const noteRef = doc(db, 'users', user.uid, 'linkNotes', link.id);
      const trimmedNote = privateNote.trim().slice(0, 1000);
      if (trimmedNote) {
        await setDoc(noteRef, {
          note: trimmedNote,
          updatedAt: serverTimestamp(),
        });
      } else {
        await deleteDoc(noteRef).catch(() => {});
      }

      onLinkUpdated?.({
        ...link,
        title: cleanTitle,
        description: cleanDescription,
        category,
        visibility,
        tags: cleanTags,
        collectionIds: cleanCols,
        updatedAt: new Date().toISOString(),
      });
      pushToast({ title: 'Link details saved', variant: 'success' });
    } catch (err: unknown) {
      pushToast({
        title: 'Could not save changes',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRefresh = async () => {
    if (!isOwner) return;
    setRefreshing(true);
    try {
      const updated = await refreshLinkMetadata(link.id, link.normalizedUrl || link.url);
      if (updated) {
        onLinkUpdated?.(updated);
      }
      pushToast({ title: 'Metadata refreshed', variant: 'success' });
    } catch (err: unknown) {
      pushToast({
        title: 'Refresh failed',
        description: err instanceof Error ? err.message : 'Could not fetch site metadata.',
        variant: 'error',
      });
    } finally {
      setRefreshing(false);
    }
  };

  const handleDelete = async () => {
    if (!isOwner) return;
    setDeleting(true);
    try {
      const { db } = getFirebaseClient();
      await deleteDoc(doc(db, 'links', link.id));
      pushToast({ title: 'Link deleted', variant: 'success' });
      onLinkDeleted?.(link.id);
    } catch (err: unknown) {
      pushToast({
        title: 'Could not delete link',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setDeleting(false);
    }
  };

  const toggleCollectionMember = (colId: string) => {
    setSelectedCols((prev) =>
      prev.includes(colId) ? prev.filter((id) => id !== colId) : [...prev, colId].slice(0, 20),
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <LinkLogoTile
          iconUrl={link.iconUrl}
          domain={link.domain}
          title={link.title}
          fallbackColor={link.fallbackColor}
          size="lg"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-sm bg-subtle px-2 py-0.5 text-[12px] font-medium text-secondary-text">
              {catLabel}
            </span>
            {link.visibility === 'private' ? (
              <span className="inline-flex items-center gap-1 rounded-sm bg-subtle px-2 py-0.5 text-[12px] font-medium text-secondary-text">
                <Lock className="h-3 w-3" aria-hidden="true" />
                Private
              </span>
            ) : null}
            <span className="text-[12px] font-medium text-muted-text tabular-nums">
              {formatCompactCount(link.saveCount)} saves
            </span>
          </div>
          <h2 className="mt-2 text-[20px] leading-7 font-bold tracking-[-0.015em] text-primary-text">
            {link.title || link.domain}
          </h2>
          <p className="mt-0.5 text-[13px] font-medium text-secondary-text">{link.domain}</p>
        </div>
      </div>

      {/* Primary Action Row */}
      <div className="flex flex-wrap items-center gap-2.5">
        <Button
          variant={isSaved ? 'soft' : 'primary'}
          size="md"
          loading={saving}
          onClick={() => onToggleSave(link)}
          aria-pressed={isSaved}
          className="rounded-full px-5"
        >
          {isSaved ? (
            <>
              <Check className="h-4 w-4" aria-hidden="true" />
              Saved
            </>
          ) : (
            <>
              <Bookmark className="h-4 w-4" aria-hidden="true" />
              Save to library
            </>
          )}
        </Button>

        <a
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="pressable inline-flex h-10 items-center gap-2 rounded-full border border-control-border bg-surface px-4 text-[14px] font-medium text-primary-text hover:bg-subtle"
        >
          Visit site
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
        </a>

        <Button
          variant="ghost"
          size="md"
          onClick={handleShare}
          aria-label="Share link"
          className="rounded-full"
        >
          <Share2 className="h-4 w-4" aria-hidden="true" />
          Share
        </Button>

        {showPermalink ? (
          <Link
            href={`/l/${link.id}`}
            className="ml-auto text-[13px] font-medium text-accent hover:underline"
          >
            Open page
          </Link>
        ) : null}
      </div>

      {/* Tabs */}
      <Tabs defaultValue="overview" className="w-full">
        <TabsList className="w-full overflow-x-auto">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="collections">Collections ({collections.length})</TabsTrigger>
          <TabsTrigger value="related">Related ({relatedLinks.length})</TabsTrigger>
          {isOwner ? (
            <TabsTrigger value="manage" className="inline-flex items-center gap-1.5">
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              Edit
            </TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <p className="text-[15px] leading-6 text-primary-text">
            {link.description || `Saved from ${link.domain}.`}
          </p>

          {link.ogImageUrl ? (
            <div className="overflow-hidden rounded-md border border-hairline bg-canvas">
              <img
                src={link.ogImageUrl}
                alt={`Social preview for ${link.title || link.domain}`}
                referrerPolicy="no-referrer"
                decoding="async"
                onError={(e) => {
                  const box = e.currentTarget.parentElement;
                  if (box) box.style.display = 'none';
                }}
                className="max-h-52 w-full object-cover"
              />
            </div>
          ) : null}

          <div className="rounded-md border border-hairline bg-canvas p-3.5 text-[13px]">
            <div className="flex items-start gap-2 text-secondary-text">
              <Globe className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-all">{link.normalizedUrl || link.url}</span>
            </div>
          </div>

          {link.tags.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <Tag className="mr-1 h-3.5 w-3.5 text-muted-text" aria-hidden="true" />
              {link.tags.map((tag) => (
                <Link
                  key={tag}
                  href={`/explore?q=${encodeURIComponent(tag)}`}
                  className="rounded-sm bg-subtle px-2.5 py-1 text-[12px] font-medium text-secondary-text hover:text-primary-text"
                >
                  {tag}
                </Link>
              ))}
            </div>
          ) : null}
        </TabsContent>

        <TabsContent value="collections">
          {collections.length === 0 ? (
            <div className="rounded-md border border-hairline bg-canvas p-6 text-center text-[14px] text-secondary-text">
              <FolderKanban className="mx-auto mb-2 h-6 w-6 text-muted-text" aria-hidden="true" />
              Not listed in any visible collection yet.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {collections.map((col) => (
                <li key={col.id}>
                  <Link
                    href={col.visibility === 'public' ? `/c/${col.slug}` : `/collections/${col.id}`}
                    className="flex items-center justify-between gap-3 rounded-md border border-hairline bg-canvas p-3.5 hover:border-control-border"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-semibold text-primary-text">
                        {col.title}
                      </p>
                      <p className="mt-0.5 truncate text-[12px] text-secondary-text">
                        by {col.ownerDisplayName} · {col.linkCount} links
                      </p>
                    </div>
                    <span className="shrink-0 text-[13px] font-medium text-accent">Open</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="related">
          {relatedLinks.length === 0 ? (
            <div className="rounded-md border border-hairline bg-canvas p-6 text-center text-[14px] text-secondary-text">
              No related links available yet.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {relatedLinks.map((rel) => (
                <li key={rel.id}>
                  {onSelectRelated ? (
                    <button
                      type="button"
                      onClick={() => onSelectRelated(rel)}
                      className="flex w-full cursor-pointer items-center gap-3 rounded-md border border-hairline bg-canvas p-3 text-left hover:border-control-border"
                    >
                      <LinkLogoTile
                        iconUrl={rel.iconUrl}
                        domain={rel.domain}
                        title={rel.title}
                        fallbackColor={rel.fallbackColor}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14px] font-semibold text-primary-text">
                          {rel.title || rel.domain}
                        </p>
                        <p className="truncate text-[12px] text-secondary-text">{rel.domain}</p>
                      </div>
                    </button>
                  ) : (
                    <Link
                      href={`/l/${rel.id}`}
                      className="flex items-center gap-3 rounded-md border border-hairline bg-canvas p-3 hover:border-control-border"
                    >
                      <LinkLogoTile
                        iconUrl={rel.iconUrl}
                        domain={rel.domain}
                        title={rel.title}
                        fallbackColor={rel.fallbackColor}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14px] font-semibold text-primary-text">
                          {rel.title || rel.domain}
                        </p>
                        <p className="truncate text-[12px] text-secondary-text">{rel.domain}</p>
                      </div>
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        {isOwner ? (
          <TabsContent value="manage" className="space-y-4">
            <form onSubmit={handleSaveChanges} className="space-y-4">
              <div>
                <label
                  htmlFor="edit-link-title"
                  className="block text-[13px] font-medium text-primary-text"
                >
                  Title
                </label>
                <input
                  id="edit-link-title"
                  type="text"
                  maxLength={200}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1 h-10 w-full rounded-md border border-control-border bg-surface px-3 text-[16px] sm:text-[14px]"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-link-description"
                  className="block text-[13px] font-medium text-primary-text"
                >
                  Description
                </label>
                <textarea
                  id="edit-link-description"
                  rows={3}
                  maxLength={600}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1 w-full rounded-md border border-control-border bg-surface p-3 text-[16px] sm:text-[14px]"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="edit-link-category"
                    className="block text-[13px] font-medium text-primary-text"
                  >
                    Category
                  </label>
                  <select
                    id="edit-link-category"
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

                <div>
                  <label
                    htmlFor="edit-link-visibility"
                    className="block text-[13px] font-medium text-primary-text"
                  >
                    Visibility
                  </label>
                  <select
                    id="edit-link-visibility"
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value as LinkVisibility)}
                    className="mt-1 h-10 w-full rounded-md border border-control-border bg-surface px-3 text-[16px] sm:text-[14px]"
                  >
                    <option value="private">Private (only you)</option>
                    <option value="public">Public (discoverable)</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="edit-link-tags"
                  className="block text-[13px] font-medium text-primary-text"
                >
                  Tags
                </label>
                <input
                  id="edit-link-tags"
                  type="text"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="react, tools, docs"
                  className="mt-1 h-10 w-full rounded-md border border-control-border bg-surface px-3 text-[16px] sm:text-[14px]"
                />
              </div>

              {ownerCollections.length > 0 ? (
                <div>
                  <p className="text-[13px] font-medium text-primary-text">Collections</p>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {ownerCollections.map((col) => {
                      const active = selectedCols.includes(col.id);
                      return (
                        <button
                          key={col.id}
                          type="button"
                          onClick={() => toggleCollectionMember(col.id)}
                          aria-pressed={active}
                          className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium ${
                            active
                              ? 'border-accent bg-accent-soft text-accent-soft-text'
                              : 'border-hairline bg-canvas text-secondary-text'
                          }`}
                        >
                          {active ? <Check className="h-3 w-3" aria-hidden="true" /> : null}
                          {col.title}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div>
                <label
                  htmlFor="edit-link-private-note"
                  className="flex items-center gap-1.5 text-[13px] font-medium text-primary-text"
                >
                  <Lock className="h-3.5 w-3.5 text-muted-text" aria-hidden="true" />
                  Private personal note
                </label>
                <textarea
                  id="edit-link-private-note"
                  rows={2}
                  maxLength={1000}
                  disabled={loadingNote}
                  value={privateNote}
                  onChange={(e) => setPrivateNote(e.target.value)}
                  placeholder={
                    loadingNote ? 'Loading private note...' : 'Notes visible only to you...'
                  }
                  className="mt-1 w-full rounded-md border border-control-border bg-surface p-3 text-[16px] sm:text-[14px]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-4">
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={refreshing}
                    onClick={handleRefresh}
                  >
                    <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Refresh metadata
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    loading={deleting}
                    onClick={handleDelete}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Delete
                  </Button>
                </div>

                <Button type="submit" variant="primary" size="md" loading={savingEdit}>
                  Save changes
                </Button>
              </div>
            </form>
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
  );
}
