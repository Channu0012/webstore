'use client';

import React from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { LinkDetailView } from '@/components/links/link-detail-view';
import type { CollectionRecord, LinkRecord } from '@/types/shelfmark';

interface LinkDetailDrawerProps {
  link: LinkRecord | null;
  onClose: () => void;
  allCollections: CollectionRecord[];
  allLinks: LinkRecord[];
  ownerCollections?: CollectionRecord[];
  isSaved: boolean;
  saving?: boolean;
  onToggleSave: (link: LinkRecord) => void;
  onSelectLink: (link: LinkRecord) => void;
  onLinkUpdated?: (updated: LinkRecord) => void;
  onLinkDeleted?: (deletedId: string) => void;
}

export function LinkDetailDrawer({
  link,
  onClose,
  allCollections,
  allLinks,
  ownerCollections,
  isSaved,
  saving = false,
  onToggleSave,
  onSelectLink,
  onLinkUpdated,
  onLinkDeleted,
}: LinkDetailDrawerProps) {
  const memberCollections = link
    ? allCollections.filter((c) => link.collectionIds.includes(c.id))
    : [];

  const relatedLinks = link
    ? allLinks
        .filter(
          (item) =>
            item.id !== link.id &&
            (item.category === link.category || item.tags.some((t) => link.tags.includes(t))),
        )
        .slice(0, 6)
    : [];

  return (
    <Dialog open={Boolean(link)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent variant="drawer-right" className="overflow-y-auto p-6">
        <DialogTitle className="sr-only">
          {link ? link.title || link.domain : 'Link details'}
        </DialogTitle>
        {link ? (
          <div className="pt-2">
            <LinkDetailView
              link={link}
              collections={memberCollections}
              relatedLinks={relatedLinks}
              ownerCollections={ownerCollections}
              isSaved={isSaved}
              saving={saving}
              onToggleSave={onToggleSave}
              onSelectRelated={onSelectLink}
              onLinkUpdated={onLinkUpdated}
              onLinkDeleted={(id) => {
                onLinkDeleted?.(id);
                onClose();
              }}
              showPermalink
            />
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
