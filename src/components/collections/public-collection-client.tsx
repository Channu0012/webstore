'use client';

import React, { useMemo, useState } from 'react';
import { Bookmark, Check, FolderKanban, Share2 } from 'lucide-react';
import { LinkCard } from '@/components/links/link-card';
import { LinkDetailDrawer } from '@/components/links/link-detail-drawer';
import { Button } from '@/components/ui/button';
import { PageSearchInput } from '@/components/ui/page-search-input';
import { useToast } from '@/components/ui/toast';
import { useSaves } from '@/hooks/use-saves';
import type { CollectionRecord, LinkRecord } from '@/types/shelfmark';
import { formatCompactCount } from '@/lib/utils';

interface PublicCollectionClientProps {
  collection: CollectionRecord;
  links: LinkRecord[];
}

export function PublicCollectionClient({ collection, links }: PublicCollectionClientProps) {
  const { pushToast } = useToast();
  const { savedLinkIds, savedCollectionIds, pendingKeys, toggleSave } = useSaves();
  const [selectedLink, setSelectedLink] = useState<LinkRecord | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const visibleLinks = useMemo(() => {
    const clean = searchQuery.trim().toLowerCase();
    if (!clean) return links;
    return links.filter(
      (item) =>
        item.title.toLowerCase().includes(clean) ||
        item.domain.toLowerCase().includes(clean) ||
        item.description.toLowerCase().includes(clean) ||
        item.tags.some((t) => t.toLowerCase().includes(clean)),
    );
  }, [links, searchQuery]);

  const isCollectionSaved = savedCollectionIds.has(collection.id);
  const savingCollection = pendingKeys.has(`collection:${collection.id}`);

  const handleCopyShare = async () => {
    const shareUrl = `${window.location.origin}/c/${collection.slug}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      pushToast({ title: 'Collection link copied', variant: 'success' });
    } catch {
      pushToast({ title: 'Share link', description: shareUrl });
    }
  };

  return (
    <>
      <header className="rounded-lg border border-hairline bg-surface p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <span className="inline-flex items-center rounded-full bg-accent-soft px-3 py-1 text-[12px] font-semibold text-accent-soft-text">
              Public collection
            </span>
            <h1 className="mt-3 text-[28px] leading-9 font-bold tracking-[-0.02em] text-primary-text">
              {collection.title}
            </h1>
            <p className="mt-2 max-w-180 text-[15px] leading-6 text-secondary-text">
              {collection.description}
            </p>
            <p className="mt-4 text-[13px] font-medium text-muted-text tabular-nums">
              Curated by {collection.ownerDisplayName} · {links.length} links ·{' '}
              {formatCompactCount(collection.saveCount)} saves
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={isCollectionSaved ? 'soft' : 'primary'}
              size="md"
              loading={savingCollection}
              onClick={() => toggleSave('collection', collection.id, collection.title)}
              className="rounded-full px-5"
            >
              {isCollectionSaved ? (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  Saved to library
                </>
              ) : (
                <>
                  <Bookmark className="h-4 w-4" aria-hidden="true" />
                  Save to my library
                </>
              )}
            </Button>
            <Button
              variant="secondary"
              size="md"
              onClick={handleCopyShare}
              className="rounded-full"
            >
              <Share2 className="h-4 w-4" aria-hidden="true" />
              Share
            </Button>
          </div>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageSearchInput
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder={`Search tools in ${collection.title}...`}
          ariaLabel="Search tools in collection"
          clearAriaLabel="Clear collection tool search"
          showShortcutHint
          className="w-full max-w-md"
        />
        {searchQuery.trim() ? (
          <p className="text-[13px] text-secondary-text">
            Showing {visibleLinks.length} of {links.length} tools
          </p>
        ) : null}
      </div>

      {visibleLinks.length === 0 ? (
        <div className="rounded-lg border border-hairline bg-surface p-10 text-center">
          <FolderKanban className="mx-auto h-7 w-7 text-accent" aria-hidden="true" />
          <h2 className="mt-3 text-[17px] font-semibold text-primary-text">
            No matching tools in this stack
          </h2>
          <p className="mt-1 text-[14px] text-secondary-text">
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
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {visibleLinks.map((link) => (
            <LinkCard
              key={link.id}
              link={link}
              variant="showcase"
              isSaved={savedLinkIds.has(link.id)}
              saving={pendingKeys.has(`link:${link.id}`)}
              onOpenDetail={setSelectedLink}
              onToggleSave={(l) => toggleSave('link', l.id, l.title || l.domain)}
            />
          ))}
        </div>
      )}

      {selectedLink ? (
        <LinkDetailDrawer
          link={selectedLink}
          onClose={() => setSelectedLink(null)}
          allCollections={[collection]}
          allLinks={links}
          isSaved={savedLinkIds.has(selectedLink.id)}
          saving={pendingKeys.has(`link:${selectedLink.id}`)}
          onToggleSave={(l) => toggleSave('link', l.id, l.title || l.domain)}
          onSelectLink={setSelectedLink}
        />
      ) : null}
    </>
  );
}
