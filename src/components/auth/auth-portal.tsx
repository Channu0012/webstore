'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { ConfirmationResult } from 'firebase/auth';
import {
  ArrowRight,
  BookmarkCheck,
  CheckCircle2,
  Compass,
  Eye,
  EyeOff,
  FolderKanban,
  KeyRound,
  Lock,
  Mail,
  Smartphone,
} from 'lucide-react';
import { ShelfmarkLogo } from '@/components/brand/shelfmark-logo';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { resolveSafeNextPath } from '@/lib/firebase/config';
import { cn } from '@/lib/utils';

type AuthTab = 'password' | 'phone';
type AccountIntent = 'signin' | 'signup' | 'reset';

const COUNTRY_CODES = [
  { code: '+91', label: 'IN +91' },
  { code: '+1', label: 'US +1' },
  { code: '+44', label: 'UK +44' },
  { code: '+971', label: 'AE +971' },
  { code: '+65', label: 'SG +65' },
  { code: '+61', label: 'AU +61' },
  { code: '+49', label: 'DE +49' },
  { code: '+81', label: 'JP +81' },
] as const;

const VALUE_HIGHLIGHTS = [
  {
    icon: Compass,
    title: 'Curated Web Store',
    description: 'Browse AI tools, dev utilities, design systems, and research apps.',
  },
  {
    icon: BookmarkCheck,
    title: 'Instant Library Sync',
    description: 'Save web apps in one click with live metadata and logo previews.',
  },
  {
    icon: FolderKanban,
    title: 'Shareable Stacks',
    description:
      'Organize tools into private shelves or publish custom shareable collection pages.',
  },
] as const;

function AuthNextRedirect() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const safeNext = resolveSafeNextPath(searchParams.get('next'), '/');
  const { user, loading } = useAuth();

  useEffect(() => {
    if (!loading && user) {
      router.replace(safeNext);
    }
  }, [loading, user, router, safeNext]);

  return null;
}

export interface AuthPortalProps {
  /** When true (rendered on `/login` or `/signin`), redirects authenticated users to `?next=...` (or `/`). */
  isAuthRoute?: boolean;
}

export function AuthPortal({ isAuthRoute = false }: AuthPortalProps) {
  const {
    redirectError,
    clearRedirectError,
    signInWithGoogle,
    signInWithEmailPassword,
    signUpWithEmailPassword,
    sendPasswordReset,
    sendPhoneOtp,
    confirmPhoneOtp,
  } = useAuth();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<AuthTab>('password');
  const [intent, setIntent] = useState<AccountIntent>('signin');

  // Email / Password state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [resetSentTo, setResetSentTo] = useState<string | null>(null);

  // Mobile OTP state
  const [countryCode, setCountryCode] = useState<string>('+91');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [phoneConfirmation, setPhoneConfirmation] = useState<ConfirmationResult | null>(null);
  const [sentPhoneLabel, setSentPhoneLabel] = useState<string | null>(null);

  // Submission states
  const [submittingGoogle, setSubmittingGoogle] = useState(false);
  const [submittingForm, setSubmittingForm] = useState(false);
  const [showRedirectFallback, setShowRedirectFallback] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recaptchaRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (redirectError) {
      setErrorMsg(redirectError);
      clearRedirectError();
    }
  }, [redirectError, clearRedirectError]);

  const handleGoogleSignIn = async (preferRedirect = false) => {
    setErrorMsg(null);
    setShowRedirectFallback(false);
    setSubmittingGoogle(true);
    try {
      await signInWithGoogle({ preferRedirect });
      if (!preferRedirect) {
        pushToast({ title: 'Welcome to Shelfmark', variant: 'success' });
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Google sign-in failed.';
      setErrorMsg(message);
      setShowRedirectFallback(true);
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

    setSubmittingForm(true);
    try {
      if (intent === 'signin') {
        if (password.length < 6) {
          setErrorMsg('Password must be at least 6 characters.');
          return;
        }
        await signInWithEmailPassword(trimmed, password);
        pushToast({ title: 'Signed in to Shelfmark', variant: 'success' });
      } else if (intent === 'signup') {
        if (password.length < 6) {
          setErrorMsg('Choose a password of at least 6 characters.');
          return;
        }
        await signUpWithEmailPassword(trimmed, password, displayName);
        pushToast({ title: 'Account created', variant: 'success' });
      } else if (intent === 'reset') {
        await sendPasswordReset(trimmed);
        setResetSentTo(trimmed);
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Could not complete email sign-in.';
      setErrorMsg(message);
    } finally {
      setSubmittingForm(false);
    }
  };

  const handlePhoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!phoneConfirmation) {
      const cleanInput = phoneDigits.trim().replace(/[\s()-]/g, '');
      const fullE164 = cleanInput.startsWith('+') ? cleanInput : `${countryCode}${cleanInput}`;
      if (!/^\+[1-9]\d{6,14}$/.test(fullE164)) {
        setErrorMsg('Enter a valid mobile number (7–15 digits).');
        return;
      }
      if (!recaptchaRef.current) {
        setErrorMsg('Verification widget unavailable. Refresh and try again.');
        return;
      }

      setSubmittingForm(true);
      try {
        const confirmation = await sendPhoneOtp(fullE164, recaptchaRef.current);
        setPhoneConfirmation(confirmation);
        setSentPhoneLabel(fullE164);
        pushToast({ title: 'OTP code sent', description: fullE164, variant: 'success' });
      } catch (err: unknown) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not send verification code.');
      } finally {
        setSubmittingForm(false);
      }
      return;
    }

    const cleanCode = otpCode.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setErrorMsg('Enter the 6-digit OTP code sent to your phone.');
      return;
    }

    setSubmittingForm(true);
    try {
      await confirmPhoneOtp(
        phoneConfirmation,
        cleanCode,
        intent === 'signup' ? displayName : undefined,
      );
      pushToast({ title: 'Mobile number verified', variant: 'success' });
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setSubmittingForm(false);
    }
  };

  return (
    <div className="min-h-dvh bg-canvas text-primary-text">
      {isAuthRoute ? (
        <Suspense fallback={null}>
          <AuthNextRedirect />
        </Suspense>
      ) : null}

      <div className="mx-auto flex min-h-dvh max-w-6xl flex-col justify-center px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
        <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
          {/* Brand Storytelling Column (Desktop Left / Mobile Below Form) */}
          <div className="order-2 space-y-6 lg:order-1 lg:col-span-6">
            <div className="hidden lg:block">
              <ShelfmarkLogo size={32} />
            </div>

            <div className="space-y-3">
              <p className="inline-flex items-center rounded-full border border-hairline bg-surface px-3 py-1 text-[12px] font-semibold tracking-wide text-accent uppercase">
                Member Web Store
              </p>
              <h2 className="text-[26px] leading-8 font-bold tracking-[-0.025em] text-primary-text sm:text-[34px] sm:leading-10">
                Every iconic web app, curated and one tap away.
              </h2>
              <p className="max-w-135 text-[14.5px] leading-6 text-secondary-text sm:text-[15.5px]">
                Sign in to unlock the full Shelfmark Web Store — explore hundreds of hand-picked AI
                tools, save your personal stack, and build shareable collections.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1">
              {VALUE_HIGHLIGHTS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="flex items-start gap-3.5 rounded-2xl border border-hairline bg-surface p-4"
                  >
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-text">
                      <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[14px] font-semibold text-primary-text">{item.title}</h3>
                      <p className="mt-0.5 text-[13px] leading-5 text-secondary-text">
                        {item.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Interactive Sign-In Card (Above the Fold on Mobile / Desktop Right) */}
          <div className="order-1 lg:order-2 lg:col-span-6">
            <div className="mx-auto w-full max-w-115 rounded-2xl border border-hairline bg-surface p-5 shadow-xs sm:p-8">
              <div className="mb-5">
                <ShelfmarkLogo size={28} />
                <h1 className="mt-4 text-[22px] leading-7.5 font-bold tracking-[-0.02em] text-primary-text sm:text-[25px] sm:leading-8">
                  {intent === 'signup'
                    ? 'Create your Shelfmark account'
                    : intent === 'reset'
                      ? 'Reset your password'
                      : 'Sign in to Shelfmark'}
                </h1>
                <p className="mt-1 text-[13.5px] leading-5 text-secondary-text sm:text-[14px]">
                  Continue with Google, email &amp; password, or mobile OTP to enter.
                </p>
              </div>

              {/* Sign in / Sign up Switcher */}
              {intent !== 'reset' && !resetSentTo ? (
                <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-hairline bg-canvas p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setIntent('signin');
                      setErrorMsg(null);
                    }}
                    aria-pressed={intent === 'signin'}
                    className={cn(
                      'h-9 cursor-pointer rounded-lg text-[13px] font-semibold transition-all',
                      intent === 'signin'
                        ? 'bg-surface text-primary-text shadow-xs'
                        : 'text-secondary-text hover:text-primary-text',
                    )}
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIntent('signup');
                      setErrorMsg(null);
                    }}
                    aria-pressed={intent === 'signup'}
                    className={cn(
                      'h-9 cursor-pointer rounded-lg text-[13px] font-semibold transition-all',
                      intent === 'signup'
                        ? 'bg-surface text-primary-text shadow-xs'
                        : 'text-secondary-text hover:text-primary-text',
                    )}
                  >
                    Sign up
                  </button>
                </div>
              ) : null}

              {errorMsg ? (
                <div
                  role="alert"
                  className="mb-5 rounded-xl border border-status-danger-fg bg-status-danger-bg px-4 py-3 text-[13px] font-medium text-status-danger-fg"
                >
                  <p>{errorMsg}</p>
                  {showRedirectFallback ? (
                    <button
                      type="button"
                      onClick={() => handleGoogleSignIn(true)}
                      className="mt-2 cursor-pointer text-[13px] font-semibold underline"
                    >
                      Try Google redirect sign-in instead
                    </button>
                  ) : null}
                </div>
              ) : null}

              {resetSentTo ? (
                <div className="rounded-xl border border-hairline bg-status-success-bg p-5">
                  <div className="flex items-start gap-3">
                    <CheckCircle2
                      className="mt-0.5 h-5 w-5 shrink-0 text-status-success-fg"
                      aria-hidden="true"
                    />
                    <div>
                      <h2 className="text-[15px] font-semibold text-status-success-fg">
                        Password reset sent
                      </h2>
                      <p className="mt-1 text-[13px] leading-5 text-primary-text">
                        Check <strong>{resetSentTo}</strong> for instructions to reset your
                        password.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setResetSentTo(null);
                          setIntent('signin');
                          setTab('password');
                        }}
                        className="mt-3 cursor-pointer text-[13px] font-medium text-accent hover:underline"
                      >
                        Back to password sign-in
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  {/* Method 1: Continue with Google */}
                  <Button
                    variant="secondary"
                    size="lg"
                    onClick={() => handleGoogleSignIn(false)}
                    loading={submittingGoogle}
                    className="w-full rounded-xl font-semibold"
                  >
                    <svg className="h-4.5 w-4.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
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

                  <div className="relative flex items-center py-0.5">
                    <div className="h-px flex-1 bg-hairline" />
                    <span className="px-3 text-[12px] font-medium text-muted-text">
                      or continue with
                    </span>
                    <div className="h-px flex-1 bg-hairline" />
                  </div>

                  {/* Method Switcher: Password | Mobile OTP */}
                  <div
                    role="tablist"
                    aria-label="Sign-in method"
                    className="grid grid-cols-2 gap-1 rounded-xl border border-hairline bg-canvas p-1"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={tab === 'password'}
                      onClick={() => {
                        setTab('password');
                        setErrorMsg(null);
                      }}
                      className={cn(
                        'flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 text-[13px] font-medium transition-colors',
                        tab === 'password'
                          ? 'bg-surface text-primary-text shadow-xs'
                          : 'text-secondary-text hover:text-primary-text',
                      )}
                    >
                      <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Password</span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={tab === 'phone'}
                      onClick={() => {
                        setTab('phone');
                        setErrorMsg(null);
                      }}
                      className={cn(
                        'flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 text-[13px] font-medium transition-colors',
                        tab === 'phone'
                          ? 'bg-surface text-primary-text shadow-xs'
                          : 'text-secondary-text hover:text-primary-text',
                      )}
                    >
                      <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Mobile</span>
                    </button>
                  </div>

                  {tab === 'phone' ? (
                    <form onSubmit={handlePhoneSubmit} className="space-y-4">
                      {intent === 'signup' && !phoneConfirmation ? (
                        <div>
                          <label
                            htmlFor="phone-name"
                            className="block text-[13px] font-medium text-primary-text"
                          >
                            Display name
                          </label>
                          <input
                            id="phone-name"
                            type="text"
                            maxLength={80}
                            autoComplete="name"
                            value={displayName}
                            onChange={(e) => setDisplayName(e.target.value)}
                            placeholder="Alex Rivera"
                            className="mt-1.5 h-11 w-full rounded-lg border border-control-border bg-surface px-3.5 text-[16px] text-primary-text placeholder:text-muted-text focus:border-accent focus:outline-none sm:text-[14px]"
                          />
                        </div>
                      ) : null}

                      {!phoneConfirmation ? (
                        <div>
                          <label
                            htmlFor="signin-phone"
                            className="block text-[13px] font-medium text-primary-text"
                          >
                            Mobile number
                          </label>
                          <div className="mt-1.5 flex min-w-0 gap-2">
                            <select
                              aria-label="Country code"
                              value={countryCode}
                              onChange={(e) => setCountryCode(e.target.value)}
                              className="h-11 shrink-0 rounded-lg border border-control-border bg-surface px-2 text-[13.5px] font-medium text-primary-text focus:border-accent focus:outline-none"
                            >
                              {COUNTRY_CODES.map((c) => (
                                <option key={c.code} value={c.code}>
                                  {c.label}
                                </option>
                              ))}
                            </select>
                            <div className="relative min-w-0 flex-1">
                              <Smartphone
                                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-text"
                                aria-hidden="true"
                              />
                              <input
                                id="signin-phone"
                                type="tel"
                                inputMode="tel"
                                autoComplete="tel-national"
                                required
                                value={phoneDigits}
                                onChange={(e) => setPhoneDigits(e.target.value)}
                                placeholder="98765 43210"
                                className="h-11 w-full rounded-lg border border-control-border bg-surface pr-3.5 pl-10 text-[16px] text-primary-text placeholder:text-muted-text focus:border-accent focus:outline-none sm:text-[14px]"
                              />
                            </div>
                          </div>
                          <p className="mt-1.5 text-[12px] text-muted-text">
                            We will text you a 6-digit one-time verification code.
                          </p>
                        </div>
                      ) : (
                        <div>
                          <div className="flex items-center justify-between">
                            <label
                              htmlFor="signin-otp"
                              className="block text-[13px] font-medium text-primary-text"
                            >
                              6-digit OTP code
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                setPhoneConfirmation(null);
                                setOtpCode('');
                                setErrorMsg(null);
                              }}
                              className="cursor-pointer text-[12px] font-medium text-accent hover:underline"
                            >
                              Change number
                            </button>
                          </div>
                          <p className="mt-0.5 text-[12px] text-secondary-text">
                            Sent to <span className="font-semibold">{sentPhoneLabel}</span>
                          </p>
                          <input
                            id="signin-otp"
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            required
                            maxLength={6}
                            value={otpCode}
                            onChange={(e) =>
                              setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                            }
                            placeholder="123456"
                            className="mt-2 h-12 w-full rounded-lg border border-control-border bg-surface px-4 text-center font-mono text-[18px] font-semibold tracking-[0.35em] text-primary-text placeholder:text-muted-text focus:border-accent focus:outline-none"
                          />
                        </div>
                      )}

                      <div ref={recaptchaRef} id="shelfmark-recaptcha-container" />

                      <Button
                        type="submit"
                        variant="primary"
                        size="lg"
                        loading={submittingForm}
                        className="w-full rounded-xl"
                      >
                        <span>
                          {phoneConfirmation
                            ? intent === 'signup'
                              ? 'Verify & create account'
                              : 'Verify & sign in'
                            : 'Send OTP code'}
                        </span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </form>
                  ) : (
                    <form onSubmit={handleEmailSubmit} className="space-y-4">
                      {intent === 'signup' ? (
                        <div>
                          <label
                            htmlFor="signin-name"
                            className="block text-[13px] font-medium text-primary-text"
                          >
                            Display name
                          </label>
                          <input
                            id="signin-name"
                            type="text"
                            maxLength={80}
                            autoComplete="name"
                            value={displayName}
                            onChange={(e) => setDisplayName(e.target.value)}
                            placeholder="Alex Rivera"
                            className="mt-1.5 h-11 w-full rounded-lg border border-control-border bg-surface px-3.5 text-[16px] text-primary-text placeholder:text-muted-text focus:border-accent focus:outline-none sm:text-[14px]"
                          />
                        </div>
                      ) : null}

                      <div>
                        <label
                          htmlFor="signin-email"
                          className="block text-[13px] font-medium text-primary-text"
                        >
                          Email address
                        </label>
                        <div className="relative mt-1.5">
                          <Mail
                            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-text"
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
                            className="h-11 w-full rounded-lg border border-control-border bg-surface pr-3.5 pl-10 text-[16px] text-primary-text placeholder:text-muted-text focus:border-accent focus:outline-none sm:text-[14px]"
                          />
                        </div>
                      </div>

                      {intent === 'signin' || intent === 'signup' ? (
                        <div>
                          <div className="flex items-center justify-between">
                            <label
                              htmlFor="signin-password"
                              className="block text-[13px] font-medium text-primary-text"
                            >
                              Password
                            </label>
                            {intent === 'signin' ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setIntent('reset');
                                  setErrorMsg(null);
                                }}
                                className="cursor-pointer text-[12px] font-medium text-accent hover:underline"
                              >
                                Forgot password?
                              </button>
                            ) : null}
                          </div>
                          <div className="relative mt-1.5">
                            <input
                              id="signin-password"
                              type={showPassword ? 'text' : 'password'}
                              autoComplete={
                                intent === 'signup' ? 'new-password' : 'current-password'
                              }
                              required
                              minLength={6}
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              placeholder="At least 6 characters"
                              className="h-11 w-full rounded-lg border border-control-border bg-surface pr-11 pl-3.5 text-[16px] text-primary-text placeholder:text-muted-text focus:border-accent focus:outline-none sm:text-[14px]"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((v) => !v)}
                              aria-label="Toggle visibility"
                              aria-pressed={showPassword}
                              className="absolute top-1/2 right-2 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-text hover:bg-subtle hover:text-primary-text"
                            >
                              {showPassword ? (
                                <EyeOff className="h-4 w-4" aria-hidden="true" />
                              ) : (
                                <Eye className="h-4 w-4" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        </div>
                      ) : null}

                      <Button
                        type="submit"
                        variant="primary"
                        size="lg"
                        loading={submittingForm}
                        className="w-full rounded-xl"
                      >
                        <span>
                          {intent === 'signin'
                            ? 'Sign in'
                            : intent === 'signup'
                              ? 'Create account'
                              : 'Send reset email'}
                        </span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Button>

                      {intent === 'signin' ? (
                        <p className="text-center text-[13px] text-secondary-text">
                          New to Shelfmark?{' '}
                          <button
                            type="button"
                            onClick={() => {
                              setIntent('signup');
                              setErrorMsg(null);
                            }}
                            className="cursor-pointer font-semibold text-accent hover:underline"
                          >
                            Create an account
                          </button>
                        </p>
                      ) : (
                        <p className="text-center text-[13px] text-secondary-text">
                          Already have an account?{' '}
                          <button
                            type="button"
                            onClick={() => {
                              setIntent('signin');
                              setErrorMsg(null);
                            }}
                            className="cursor-pointer font-semibold text-accent hover:underline"
                          >
                            Sign in
                          </button>
                        </p>
                      )}
                    </form>
                  )}
                </div>
              )}

              <div className="mt-6 flex items-center gap-2 border-t border-hairline pt-4 text-[12px] text-muted-text">
                <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Protected by Firebase Authentication &amp; App Check.</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
