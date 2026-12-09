'use client';

import React from 'react';
import Link from 'next/link';
import { FolderKanban, Lock } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';

export default function CollectionsPage() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading collections">
        <div className="h-9 w-56 animate-pulse rounded-[var(--radius-md)] bg-[var(--bg-subtle)]" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-36 animate-pulse rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
            />
          ))}
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-[480px] py-12 text-center">
        <div className="rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8">
          <Lock className="mx-auto h-8 w-8 text-[var(--accent-primary)]" aria-hidden="true" />
          <h1 className="mt-4 text-[22px] font-semibold text-[var(--text-primary)]">
            Sign in to manage collections
          </h1>
          <p className="mt-2 text-[14px] text-[var(--text-secondary)]">
            Organize links into private shelves or publish collections with a shareable link.
          </p>
          <Link
            href="/signin?next=/collections"
            className="mt-6 inline-flex h-11 items-center rounded-[var(--radius-pill)] bg-[var(--accent-primary)] px-6 text-[14px] font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
          >
            Sign in to Shelfmark
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      <div>
        <h1 className="text-[28px] leading-9 font-bold tracking-[-0.02em]">My Collections</h1>
        <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
          Group saved links into private or public shareable shelves.
        </p>
      </div>

      <div className="rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-10 text-center">
        <FolderKanban className="mx-auto h-8 w-8 text-[var(--accent-primary)]" aria-hidden="true" />
        <h2 className="mt-3 text-[18px] font-semibold text-[var(--text-primary)]">
          Collections workspace
        </h2>
        <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
          Full collection creation, publishing, and public slug management arrive in Slice 5.
        </p>
      </div>
    </div>
  );
}
