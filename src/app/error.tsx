'use client';

import React from 'react';
import Link from 'next/link';
import { AlertTriangle, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function GlobalErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto max-w-140 py-16 text-center">
      <div className="rounded-lg border border-hairline bg-surface p-8 sm:p-10">
        <AlertTriangle className="mx-auto h-8 w-8 text-status-warning-fg" aria-hidden="true" />
        <h1 className="mt-4 text-[24px] font-bold tracking-[-0.02em] text-primary-text">
          Something went wrong
        </h1>
        <p className="mt-2 text-[14px] text-secondary-text">
          An unexpected error occurred while rendering this view. Retry safely or return to the
          storefront.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button variant="primary" onClick={reset}>
            <RotateCw className="h-4 w-4" aria-hidden="true" />
            Try again
          </Button>
          <Link
            href="/"
            className="pressable inline-flex h-10 items-center rounded-full border border-control-border bg-surface px-5 text-[14px] font-medium text-primary-text hover:bg-subtle"
          >
            Back to Discover
          </Link>
        </div>
      </div>
    </div>
  );
}
