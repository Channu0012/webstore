import React from 'react';
import Link from 'next/link';
import { ArrowLeft, Compass } from 'lucide-react';

export default function NotFoundPage() {
  return (
    <div className="mx-auto max-w-140 py-16 text-center">
      <div className="rounded-lg border border-hairline bg-surface p-8 sm:p-10">
        <p className="text-[12px] font-semibold tracking-[0.06em] text-accent uppercase">404</p>
        <h1 className="mt-2 text-[26px] font-bold tracking-[-0.02em] text-primary-text">
          Page not found
        </h1>
        <p className="mt-2 text-[14px] text-secondary-text">
          The bookmark, collection, or directory route you requested may have moved or been set to
          private.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            href="/"
            className="pressable inline-flex h-10 items-center gap-2 rounded-full bg-accent px-5 text-[14px] font-medium text-on-accent hover:bg-accent-hover"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Discover
          </Link>
          <Link
            href="/explore"
            className="pressable inline-flex h-10 items-center gap-2 rounded-full border border-control-border bg-surface px-5 text-[14px] font-medium text-primary-text hover:bg-subtle"
          >
            <Compass className="h-4 w-4 text-accent" aria-hidden="true" />
            Explore directory
          </Link>
        </div>
      </div>
    </div>
  );
}
