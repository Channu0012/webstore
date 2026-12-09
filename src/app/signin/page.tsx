'use client';

import React, { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, CheckCircle2, Lock, Mail } from 'lucide-react';
import { ShelfmarkLogo } from '@/components/brand/shelfmark-logo';
import { EMAIL_LINK_STORAGE_KEY, useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';

export default function SignInPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get('next') || '/library';
  const safeNext = nextPath.startsWith('/') && !nextPath.startsWith('//') ? nextPath : '/library';

  const {
    user,
    loading,
    signInWithGoogle,
    sendEmailSignInLink,
    completeEmailLinkSignIn,
    checkIsEmailSignInLink,
  } = useAuth();
  const { pushToast } = useToast();

  const [email, setEmail] = useState('');
  const [linkSentTo, setLinkSentTo] = useState<string | null>(null);
  const [needsEmailConfirm, setNeedsEmailConfirm] = useState(false);
  const [submittingGoogle, setSubmittingGoogle] = useState(false);
  const [submittingEmail, setSubmittingEmail] = useState(false);
  const [completingLink, setCompletingLink] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && user) {
      router.replace(safeNext);
    }
  }, [loading, user, router, safeNext]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const currentUrl = window.location.href;
    if (!checkIsEmailSignInLink(currentUrl)) return;

    const storedEmail = window.localStorage.getItem(EMAIL_LINK_STORAGE_KEY);
    if (!storedEmail) {
      setNeedsEmailConfirm(true);
      return;
    }

    setCompletingLink(true);
    completeEmailLinkSignIn(storedEmail, currentUrl)
      .then(() => {
        pushToast({ title: 'Signed in to Shelfmark', variant: 'success' });
        router.replace(safeNext);
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : 'Sign-in link expired or invalid.';
        setErrorMsg(message);
        setCompletingLink(false);
      });
  }, [checkIsEmailSignInLink, completeEmailLinkSignIn, pushToast, router, safeNext]);

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setSubmittingGoogle(true);
    try {
      await signInWithGoogle();
      pushToast({ title: 'Welcome to Shelfmark', variant: 'success' });
      router.replace(safeNext);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Google sign-in failed.';
      setErrorMsg(message);
    } finally {
      setSubmittingGoogle(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setErrorMsg('Enter a valid email address.');
      return;
    }

    setSubmittingEmail(true);
    try {
      if (needsEmailConfirm && typeof window !== 'undefined') {
        await completeEmailLinkSignIn(trimmed, window.location.href);
        pushToast({ title: 'Signed in to Shelfmark', variant: 'success' });
        router.replace(safeNext);
      } else {
        await sendEmailSignInLink(trimmed);
        setLinkSentTo(trimmed);
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Could not complete email sign-in.';
      setErrorMsg(message);
    } finally {
      setSubmittingEmail(false);
    }
  };

  if (completingLink) {
    return (
      <div className="mx-auto max-w-[440px] py-12">
        <div className="rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center">
          <div className="mx-auto h-10 w-10 animate-pulse rounded-full bg-[var(--accent-soft)]" />
          <h1 className="mt-4 text-[20px] font-semibold">Verifying sign-in link...</h1>
          <p className="mt-2 text-[14px] text-[var(--text-secondary)]">
            Completing your passwordless session.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[440px] py-8 sm:py-12">
      <div className="rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 sm:p-8">
        <div className="mb-6">
          <ShelfmarkLogo size={30} />
          <h1 className="mt-4 text-[24px] leading-8 font-bold tracking-[-0.02em] text-[var(--text-primary)]">
            {needsEmailConfirm ? 'Confirm your email' : 'Sign in to Shelfmark'}
          </h1>
          <p className="mt-1.5 text-[14px] leading-5 text-[var(--text-secondary)]">
            {needsEmailConfirm
              ? 'Enter the email address that requested this magic link.'
              : 'Save links with cached logos, organize private shelves, and publish collections.'}
          </p>
        </div>

        {errorMsg ? (
          <div
            role="alert"
            className="mb-5 rounded-[var(--radius-md)] border border-[var(--status-danger-fg)] bg-[var(--status-danger-bg)] px-4 py-3 text-[13px] font-medium text-[var(--status-danger-fg)]"
          >
            {errorMsg}
          </div>
        ) : null}

        {linkSentTo ? (
          <div className="rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--status-success-bg)] p-5">
            <div className="flex items-start gap-3">
              <CheckCircle2
                className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-success-fg)]"
                aria-hidden="true"
              />
              <div>
                <h2 className="text-[15px] font-semibold text-[var(--status-success-fg)]">
                  Magic link sent
                </h2>
                <p className="mt-1 text-[13px] leading-5 text-[var(--text-primary)]">
                  We sent a passwordless sign-in link to <strong>{linkSentTo}</strong>. Open the
                  link in this browser to sign in.
                </p>
                <button
                  type="button"
                  onClick={() => setLinkSentTo(null)}
                  className="mt-3 cursor-pointer text-[13px] font-medium text-[var(--accent-primary)] hover:underline"
                >
                  Use a different email
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {!needsEmailConfirm ? (
              <>
                <Button
                  variant="secondary"
                  size="lg"
                  onClick={handleGoogleSignIn}
                  loading={submittingGoogle}
                  className="w-full rounded-[var(--radius-md)]"
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                  Continue with Google
                </Button>

                <div className="relative flex items-center py-1">
                  <div className="h-px flex-1 bg-[var(--border-hairline)]" />
                  <span className="px-3 text-[12px] font-medium text-[var(--text-muted)]">
                    or with email link
                  </span>
                  <div className="h-px flex-1 bg-[var(--border-hairline)]" />
                </div>
              </>
            ) : null}

            <form onSubmit={handleEmailSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="signin-email"
                  className="block text-[13px] font-medium text-[var(--text-primary)]"
                >
                  Email address
                </label>
                <div className="relative mt-1.5">
                  <Mail
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                  <input
                    id="signin-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="h-11 w-full rounded-[var(--radius-md)] border border-[var(--border-control)] bg-[var(--bg-surface)] pr-3.5 pl-10 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none sm:text-[14px]"
                  />
                </div>
              </div>
              <Button
                type="submit"
                variant="primary"
                size="lg"
                loading={submittingEmail}
                className="w-full rounded-[var(--radius-md)]"
              >
                <span>{needsEmailConfirm ? 'Complete sign in' : 'Send magic link'}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </form>
          </div>
        )}

        <div className="mt-6 flex items-center gap-2 border-t border-[var(--border-hairline)] pt-4 text-[12px] text-[var(--text-muted)]">
          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Passwordless Auth protected by Firebase Auth &amp; App Check.</span>
        </div>
      </div>
    </div>
  );
}
