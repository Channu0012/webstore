'use client';

import React from 'react';
import Link from 'next/link';
import { Monitor, Moon, Sun, Lock } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { useTheme } from '@/components/providers/theme-provider';
import { cn } from '@/lib/utils';

export default function SettingsPage() {
  const { user, loading } = useAuth();
  const { preference, setPreference } = useTheme();

  if (loading) {
    return <div className="h-48 animate-pulse rounded-[var(--radius-lg)] bg-[var(--bg-surface)]" />;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-[480px] py-12 text-center">
        <div className="rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8">
          <Lock className="mx-auto h-8 w-8 text-[var(--accent-primary)]" aria-hidden="true" />
          <h1 className="mt-4 text-[22px] font-semibold">Sign in to access settings</h1>
          <Link
            href="/signin?next=/settings"
            className="mt-6 inline-flex h-11 items-center rounded-[var(--radius-pill)] bg-[var(--accent-primary)] px-6 text-[14px] font-medium text-[var(--on-accent)]"
          >
            Sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[680px] space-y-6 pb-12">
      <div>
        <h1 className="text-[28px] leading-9 font-bold tracking-[-0.02em]">Settings</h1>
        <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
          Manage your Shelfmark appearance and account preferences.
        </p>
      </div>

      <section className="rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
        <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">Account</h2>
        <dl className="mt-4 space-y-3 text-[14px]">
          <div className="flex justify-between gap-4 border-b border-[var(--border-hairline)] pb-3">
            <dt className="text-[var(--text-secondary)]">Display name</dt>
            <dd className="font-medium text-[var(--text-primary)]">
              {user.displayName || 'Shelfmark Member'}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-[var(--text-secondary)]">Email</dt>
            <dd className="font-medium text-[var(--text-primary)]">{user.email || '—'}</dd>
          </div>
        </dl>
      </section>

      <section className="rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
        <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">Appearance</h2>
        <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
          Choose how Shelfmark looks across your devices.
        </p>
        <div className="mt-4 grid grid-cols-3 gap-3">
          {(
            [
              { id: 'system', label: 'System', icon: Monitor },
              { id: 'light', label: 'Light', icon: Sun },
              { id: 'dark', label: 'Dark', icon: Moon },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = preference === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setPreference(item.id)}
                aria-pressed={active}
                className={cn(
                  'pressable flex cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-md)] border px-3 py-2.5 text-[14px] font-medium',
                  active
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text-on-soft)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]',
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
