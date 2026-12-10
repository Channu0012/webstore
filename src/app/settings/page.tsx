'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, Lock, Monitor, Moon, ShieldCheck, Sun, Trash2, Type } from 'lucide-react';
import { deleteUser, sendEmailVerification } from 'firebase/auth';
import { collection, deleteDoc, doc, getDocs, query, where } from 'firebase/firestore';
import { useAuth } from '@/components/providers/auth-provider';
import { useTheme, type FontPreference } from '@/components/providers/theme-provider';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { formatFirebaseAuthError } from '@/lib/firebase/auth-errors';
import { getAuthAndAppCheckHeaders, getFirebaseClient } from '@/lib/firebase/client';
import { cn } from '@/lib/utils';

export default function SettingsPage() {
  const router = useRouter();
  const { user, userProfile, loading, updateUserProfile, signOutUser } = useAuth();
  const { preference, fontPreference, setPreference, setFontPreference } = useTheme();
  const { pushToast } = useToast();

  const [displayName, setDisplayName] = useState('');
  const [handle, setHandle] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [sendingVerify, setSendingVerify] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deletedRedirecting, setDeletedRedirecting] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const editedProfileRef = useRef(false);
  const lastUidRef = useRef<string | null>(null);

  useEffect(() => {
    const uid = user?.uid ?? null;
    if (lastUidRef.current !== uid) {
      lastUidRef.current = uid;
      editedProfileRef.current = false;
    }
    if (editedProfileRef.current) return;

    if (userProfile) {
      setDisplayName(userProfile.displayName);
      setHandle(userProfile.handle ?? '');
    } else if (user) {
      setDisplayName(user.displayName || user.email?.split('@')[0] || 'Shelfmark Member');
    }
  }, [userProfile, user]);

  if (loading || deletedRedirecting) {
    return <div className="h-48 animate-pulse rounded-lg bg-surface" />;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-120 py-12 text-center">
        <div className="rounded-lg border border-hairline bg-surface p-8">
          <Lock className="mx-auto h-8 w-8 text-accent" aria-hidden="true" />
          <h1 className="mt-4 text-[22px] font-semibold">Sign in to access settings</h1>
          <Link
            href="/signin?next=/settings"
            className="mt-6 inline-flex h-11 items-center rounded-full bg-accent px-6 text-[14px] font-medium text-on-accent"
          >
            Sign in
          </Link>
        </div>
      </div>
    );
  }

  const providers = user.providerData
    .map((p) => {
      if (p.providerId === 'google.com') return 'Google';
      if (p.providerId === 'password') return 'Email & Password';
      if (p.providerId === 'emailLink') return 'Email Magic Link';
      return p.providerId;
    })
    .filter((v, idx, arr) => arr.indexOf(v) === idx);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    const trimmedName = displayName.trim();
    const trimmedHandle = handle.trim().toLowerCase();

    if (trimmedName.length < 1 || trimmedName.length > 80) {
      setProfileError('Display name must be between 1 and 80 characters.');
      return;
    }
    if (trimmedHandle && !/^[a-z0-9-]{3,30}$/.test(trimmedHandle)) {
      setProfileError('Handle must be 3 to 30 lowercase letters, numbers, or hyphens.');
      return;
    }

    setSavingProfile(true);
    try {
      await updateUserProfile({
        displayName: trimmedName,
        handle: trimmedHandle || null,
      });
      editedProfileRef.current = false;
      pushToast({ title: 'Profile updated', variant: 'success' });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unable to save profile.';
      setProfileError(message);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleResendVerification = async () => {
    setSendingVerify(true);
    try {
      await sendEmailVerification(user);
      pushToast({
        title: 'Verification email sent',
        description: `Check ${user.email || 'your inbox'}.`,
        variant: 'success',
      });
    } catch (err: unknown) {
      pushToast({
        title: 'Could not send verification',
        description: err instanceof Error ? err.message : 'Try again shortly.',
        variant: 'error',
      });
    } finally {
      setSendingVerify(false);
    }
  };

  const handleThemeSelect = async (nextPref: 'system' | 'light' | 'dark') => {
    try {
      await updateUserProfile({ themePreference: nextPref });
    } catch {
      setPreference(nextPref);
    }
  };

  const handleDeleteAccount = async () => {
    if (user.email && confirmEmail.trim().toLowerCase() !== user.email.toLowerCase()) {
      pushToast({
        title: 'Confirmation email does not match',
        variant: 'error',
      });
      return;
    }

    setDeleting(true);
    try {
      const headers = await getAuthAndAppCheckHeaders({ forceRefresh: true });
      const res = await fetch('/api/account', {
        method: 'DELETE',
        headers,
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
      if (!res.ok) {
        if (res.status === 503 && payload.code === 'ADMIN_CREDENTIALS_MISSING') {
          const { db } = getFirebaseClient();
          const [linksSnap, colsSnap, savesSnap, notesSnap] = await Promise.all([
            getDocs(query(collection(db, 'links'), where('ownerId', '==', user.uid))),
            getDocs(query(collection(db, 'collections'), where('ownerId', '==', user.uid))),
            getDocs(query(collection(db, 'saves'), where('userId', '==', user.uid))),
            getDocs(collection(db, 'users', user.uid, 'linkNotes')),
          ]);
          await Promise.all([
            ...notesSnap.docs.map((d) => deleteDoc(d.ref)),
            ...savesSnap.docs.map((d) => deleteDoc(d.ref)),
            ...colsSnap.docs.map((d) => deleteDoc(d.ref)),
            ...linksSnap.docs.map((d) => deleteDoc(d.ref)),
            deleteDoc(doc(db, 'users', user.uid)),
          ]);
          await deleteUser(user);
        } else {
          throw new Error(payload.error || 'Could not delete account.');
        }
      } else {
        setDeletedRedirecting(true);
        await signOutUser();
      }
      setDeletedRedirecting(true);
      setDeleteDialogOpen(false);
      pushToast({ title: 'Account and saved data deleted', variant: 'success' });
      router.replace('/');
      if (typeof window !== 'undefined') {
        window.setTimeout(() => {
          if (window.location.pathname === '/settings') {
            window.location.replace('/');
          }
        }, 450);
      }
    } catch (err: unknown) {
      setDeletedRedirecting(false);
      pushToast({
        title: 'Account deletion failed',
        description: formatFirebaseAuthError(err, 'Please try again.'),
        variant: 'error',
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="max-w-170 space-y-6 pb-12">
      <div>
        <h1 className="text-[28px] leading-9 font-bold tracking-[-0.02em]">Settings</h1>
        <p className="mt-1 text-[14px] text-secondary-text">
          Manage your Shelfmark profile, synced preferences, and account security.
        </p>
      </div>

      <section className="rounded-lg border border-hairline bg-surface p-6">
        <h2 className="text-[16px] font-semibold text-primary-text">Profile</h2>
        <p className="mt-1 text-[13px] text-secondary-text">
          Your display name appears on public collections you publish.
        </p>

        <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
          {profileError ? (
            <div
              role="alert"
              className="rounded-md border border-status-danger-fg bg-status-danger-bg px-3.5 py-2.5 text-[13px] text-status-danger-fg"
            >
              {profileError}
            </div>
          ) : null}

          <div>
            <label
              htmlFor="settings-display-name"
              className="block text-[13px] font-medium text-primary-text"
            >
              Display name
            </label>
            <input
              id="settings-display-name"
              type="text"
              required
              maxLength={80}
              value={displayName}
              onChange={(e) => {
                editedProfileRef.current = true;
                setDisplayName(e.target.value);
              }}
              className="mt-1.5 h-10 w-full rounded-md border border-control-border bg-surface px-3.5 text-[16px] text-primary-text focus:border-accent focus:outline-none sm:text-[14px]"
            />
          </div>

          <div>
            <label
              htmlFor="settings-handle"
              className="block text-[13px] font-medium text-primary-text"
            >
              Handle <span className="font-normal text-muted-text">(optional)</span>
            </label>
            <input
              id="settings-handle"
              type="text"
              maxLength={30}
              value={handle}
              onChange={(e) => {
                editedProfileRef.current = true;
                setHandle(e.target.value);
              }}
              placeholder="alex-rivera"
              className="mt-1.5 h-10 w-full rounded-md border border-control-border bg-surface px-3.5 text-[16px] text-primary-text placeholder:text-muted-text focus:border-accent focus:outline-none sm:text-[14px]"
            />
            <p className="mt-1 text-[12px] text-muted-text">
              3 to 30 lowercase letters, numbers, or hyphens.
            </p>
          </div>

          <div className="flex justify-end">
            <Button type="submit" variant="primary" size="md" loading={savingProfile}>
              <Check className="h-4 w-4" aria-hidden="true" />
              Save profile
            </Button>
          </div>
        </form>
      </section>

      <section className="rounded-lg border border-hairline bg-surface p-6">
        <h2 className="text-[16px] font-semibold text-primary-text">Account &amp; Auth</h2>
        <dl className="mt-4 space-y-3 text-[14px]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
            <dt className="text-secondary-text">Email</dt>
            <dd className="flex flex-wrap items-center gap-2 font-medium break-all text-primary-text">
              <span>{user.email || '—'}</span>
              {user.email ? (
                user.emailVerified ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-status-success-bg px-2 py-0.5 text-[11px] font-semibold text-status-success-fg">
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    Verified
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={sendingVerify}
                    onClick={handleResendVerification}
                    className="cursor-pointer text-[12px] font-medium text-accent hover:underline disabled:opacity-50"
                  >
                    {sendingVerify ? 'Sending...' : 'Verify email'}
                  </button>
                )
              ) : null}
            </dd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
            <dt className="text-secondary-text">Sign-in methods</dt>
            <dd className="flex flex-wrap gap-1.5">
              {providers.length > 0 ? (
                providers.map((label) => (
                  <span
                    key={label}
                    className="rounded-sm bg-subtle px-2 py-0.5 text-[12px] font-medium text-primary-text"
                  >
                    {label}
                  </span>
                ))
              ) : (
                <span className="text-muted-text">Firebase Auth</span>
              )}
            </dd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="text-secondary-text">User ID</dt>
            <dd className="font-mono text-[12px] break-all text-muted-text">{user.uid}</dd>
          </div>
        </dl>
      </section>

      <section className="rounded-lg border border-hairline bg-surface p-6">
        <h2 className="text-[16px] font-semibold text-primary-text">Appearance &amp; Typography</h2>
        <p className="mt-1 text-[13px] text-secondary-text">
          Light mode is enabled by default for crisp reading. Customize your theme and text font
          here anytime.
        </p>

        <div className="mt-4 space-y-5">
          <div>
            <p className="mb-2 text-[12px] font-semibold tracking-[0.04em] text-muted-text uppercase">
              Theme
            </p>
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              {(
                [
                  { id: 'light', label: 'Light', icon: Sun },
                  { id: 'dark', label: 'Dark', icon: Moon },
                  { id: 'system', label: 'System', icon: Monitor },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = preference === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleThemeSelect(item.id)}
                    aria-pressed={active}
                    className={cn(
                      'pressable flex cursor-pointer items-center justify-center gap-1.5 rounded-md border px-2 py-2.5 text-[13px] font-medium sm:gap-2 sm:px-3 sm:text-[14px]',
                      active
                        ? 'border-accent bg-accent-soft text-accent-soft-text'
                        : 'border-hairline bg-canvas text-secondary-text hover:bg-subtle',
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-hairline pt-4">
            <p className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold tracking-[0.04em] text-muted-text uppercase">
              <Type className="h-3.5 w-3.5" aria-hidden="true" />
              Text Font
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {(
                [
                  {
                    id: 'sans' as FontPreference,
                    label: 'Editorial Sans',
                    sample: 'Clean geometric Inter',
                    fontFamily: 'var(--font-inter), ui-sans-serif, system-ui, sans-serif',
                  },
                  {
                    id: 'serif' as FontPreference,
                    label: 'Classic Serif',
                    sample: 'Warm readable Georgia',
                    fontFamily: 'Georgia, Cambria, serif',
                  },
                  {
                    id: 'mono' as FontPreference,
                    label: 'Developer Mono',
                    sample: 'Precision monospace',
                    fontFamily: 'ui-monospace, Menlo, Consolas, monospace',
                  },
                ] as const
              ).map((fontOpt) => {
                const active = fontPreference === fontOpt.id;
                return (
                  <button
                    key={fontOpt.id}
                    type="button"
                    onClick={() => setFontPreference(fontOpt.id)}
                    aria-pressed={active}
                    style={{ fontFamily: fontOpt.fontFamily }}
                    className={cn(
                      'pressable flex cursor-pointer flex-col items-start rounded-md border px-3.5 py-2.5 text-left',
                      active
                        ? 'border-accent bg-accent-soft text-accent-soft-text'
                        : 'border-hairline bg-canvas text-secondary-text hover:bg-subtle',
                    )}
                  >
                    <span className="text-[14px] font-semibold text-primary-text">
                      {fontOpt.label}
                    </span>
                    <span className="mt-0.5 text-[12px] text-muted-text">{fontOpt.sample}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-status-danger-fg/40 bg-surface p-6">
        <h2 className="text-[16px] font-semibold text-status-danger-fg">Danger zone</h2>
        <p className="mt-1 text-[13px] text-secondary-text">
          Permanently remove your Shelfmark account, personal links, collections, and saved items.
        </p>
        <div className="mt-4">
          <Button variant="danger" size="md" onClick={() => setDeleteDialogOpen(true)}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Delete account &amp; data
          </Button>
        </div>
      </section>

      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent>
          <DialogTitle>Delete your Shelfmark account?</DialogTitle>
          <DialogDescription>
            This permanently deletes your profile, saved links, collections, and public slugs. This
            action cannot be undone.
          </DialogDescription>
          <div className="mt-4 space-y-4">
            {user.email ? (
              <div>
                <label
                  htmlFor="confirm-delete-email"
                  className="block text-[13px] font-medium text-primary-text"
                >
                  Type <strong>{user.email}</strong> to confirm
                </label>
                <input
                  id="confirm-delete-email"
                  type="email"
                  value={confirmEmail}
                  onChange={(e) => setConfirmEmail(e.target.value)}
                  placeholder={user.email}
                  className="mt-1.5 h-10 w-full rounded-md border border-control-border bg-surface px-3 text-[16px] sm:text-[14px]"
                />
              </div>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setDeleteDialogOpen(false)}>
                Cancel
              </Button>
              <Button variant="danger" loading={deleting} onClick={handleDeleteAccount}>
                Permanently delete
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
