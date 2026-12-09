'use client';

import React from 'react';
import Link from 'next/link';
import { Bookmark, Lock } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';

export default function LibraryPage() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading library">
        <div className="h-9 w-56 animate-pulse rounded-[var(--radius-md)] bg-[var(--bg-subtle)]" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-44 animate-pulse rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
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
            Sign in to view your library
          </h1>
          <p className="mt-2 text-[14px] text-[var(--text-secondary)]">
            Your private bookmarks, tags, and collections sync securely across devices.
          </p>
          <Link
            href="/signin?next=/library"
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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-9 font-bold tracking-[-0.02em]">My Library</h1>
          <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
            Signed in as {user.displayName || user.email}
          </p>
        </div>
      </div>

      <div className="rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-10 text-center">
        <Bookmark className="mx-auto h-8 w-8 text-[var(--accent-primary)]" aria-hidden="true" />
        <h2 className="mt-3 text-[18px] font-semibold text-[var(--text-primary)]">
          Personal Library ready
        </h2>
        <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
          Full paste-anywhere ingestion, instant search, and bulk management arrive in Slices 3
          &amp; 4.
        </p>
      </div>
    </div>
  );
}
