'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { Lock } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { LinkDetailView } from '@/components/links/link-detail-view';
import { useSaves } from '@/hooks/use-saves';
import { getFirebaseClient } from '@/lib/firebase/client';
import { serializeCollection, serializeLink } from '@/lib/firebase/serializers';
import type { CollectionRecord, LinkRecord } from '@/types/shelfmark';

interface LinkDetailPageClientProps {
  link: LinkRecord;
  collections: CollectionRecord[];
  relatedLinks: LinkRecord[];
}

export function LinkDetailPageClient({
  link: initialLink,
  collections,
  relatedLinks,
}: LinkDetailPageClientProps) {
  const router = useRouter();
  const { user } = useAuth();
  const { savedLinkIds, pendingKeys, toggleSave } = useSaves();
  const [link, setLink] = useState(initialLink);
  const [ownerCollections, setOwnerCollections] = useState<CollectionRecord[]>([]);

  useEffect(() => {
    setLink(initialLink);
  }, [initialLink]);

  useEffect(() => {
    if (!user || user.uid !== link.ownerId) {
      setOwnerCollections([]);
      return;
    }
    const { db } = getFirebaseClient();
    getDocs(query(collection(db, 'collections'), where('ownerId', '==', user.uid)))
      .then((snap) => {
        setOwnerCollections(snap.docs.map((d) => serializeCollection(d.id, d.data() ?? {})));
      })
      .catch(() => {});
  }, [user, link.ownerId]);

  return (
    <div className="rounded-lg border border-hairline bg-surface p-6 sm:p-8">
      <LinkDetailView
        link={link}
        collections={collections}
        relatedLinks={relatedLinks}
        ownerCollections={ownerCollections}
        isSaved={savedLinkIds.has(link.id)}
        saving={pendingKeys.has(`link:${link.id}`)}
        onToggleSave={(l) => toggleSave('link', l.id, l.title || l.domain)}
        onLinkUpdated={setLink}
        onLinkDeleted={() => router.replace('/library')}
      />
    </div>
  );
}

export function PrivateLinkClientFallback({ id }: { id: string }) {
  const { user, loading: authLoading } = useAuth();
  const [state, setState] = useState<{
    status: 'loading' | 'found' | 'denied';
    link?: LinkRecord;
    collections?: CollectionRecord[];
  }>({ status: 'loading' });

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setState({ status: 'denied' });
      return;
    }
    let active = true;
    const { db } = getFirebaseClient();
    Promise.all([
      getDoc(doc(db, 'links', id)),
      getDocs(query(collection(db, 'collections'), where('ownerId', '==', user.uid))),
    ])
      .then(([linkSnap, colsSnap]) => {
        if (!active) return;
        if (!linkSnap.exists()) {
          setState({ status: 'denied' });
          return;
        }
        const link = serializeLink(linkSnap.id, linkSnap.data() ?? {});
        const allCols = colsSnap.docs.map((d) => serializeCollection(d.id, d.data() ?? {}));
        const memberCols = allCols.filter((c) => link.collectionIds.includes(c.id));
        setState({ status: 'found', link, collections: memberCols });
      })
      .catch(() => {
        if (active) setState({ status: 'denied' });
      });

    return () => {
      active = false;
    };
  }, [id, user, authLoading]);

  if (state.status === 'loading') {
    return (
      <div
        aria-busy="true"
        className="h-64 animate-pulse rounded-lg border border-hairline bg-surface"
      />
    );
  }

  if (state.status === 'found' && state.link) {
    return (
      <LinkDetailPageClient
        link={state.link}
        collections={state.collections ?? []}
        relatedLinks={[]}
      />
    );
  }

  return (
    <div className="rounded-lg border border-hairline bg-surface p-8 text-center">
      <Lock className="mx-auto h-8 w-8 text-accent" aria-hidden="true" />
      <h1 className="mt-4 text-[22px] font-semibold text-primary-text">
        Link not found or private
      </h1>
      <p className="mt-2 text-[14px] text-secondary-text">
        This bookmark may be private to its owner or no longer exists.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        {!user ? (
          <Link
            href={`/signin?next=/l/${encodeURIComponent(id)}`}
            className="inline-flex h-10 items-center rounded-full bg-accent px-5 text-[14px] font-medium text-on-accent"
          >
            Sign in
          </Link>
        ) : null}
        <Link
          href="/"
          className="inline-flex h-10 items-center rounded-full border border-control-border bg-surface px-5 text-[14px] font-medium text-primary-text"
        >
          Back to Discover
        </Link>
      </div>
    </div>
  );
}
