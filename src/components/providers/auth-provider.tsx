'use client';

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  signOut,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  type ConfirmationResult,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp,
  type Timestamp,
} from 'firebase/firestore';
import {
  getAuthAndAppCheckHeaders,
  getFirebaseClient,
  googleProvider,
} from '@/lib/firebase/client';
import { isFirebaseEmulatorMode } from '@/lib/firebase/config';
import { extractFirebaseAuthCode, formatFirebaseAuthError } from '@/lib/firebase/auth-errors';
import { THEME_SYNC_EVENT, useTheme } from '@/components/providers/theme-provider';
import type { ThemePreference, UserProfile } from '@/types/shelfmark';

interface ProfilePatch {
  displayName?: string;
  handle?: string | null;
  themePreference?: ThemePreference;
}

interface AuthContextValue {
  user: User | null;
  userProfile: UserProfile | null;
  loading: boolean;
  isOffline: boolean;
  redirectError: string | null;
  clearRedirectError: () => void;
  signInWithGoogle: (options?: { preferRedirect?: boolean }) => Promise<void>;
  signInWithEmailPassword: (email: string, password: string) => Promise<void>;
  signUpWithEmailPassword: (email: string, password: string, displayName?: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  sendPhoneOtp: (
    phoneNumber: string,
    recaptchaContainer: HTMLElement | string,
  ) => Promise<ConfirmationResult>;
  confirmPhoneOtp: (
    confirmation: ConfirmationResult,
    otpCode: string,
    displayName?: string,
  ) => Promise<void>;
  updateUserProfile: (patch: ProfilePatch) => Promise<void>;
  signOutUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function sanitizePhotoUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed.length > 1024 || !/^https?:\/\//i.test(trimmed)) return null;
  return trimmed;
}

function sanitizeEmail(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed.length < 3 || trimmed.length > 254) return null;
  return trimmed;
}

function deriveDisplayName(firebaseUser: User, explicitName?: string): string {
  return (
    explicitName?.trim() ||
    firebaseUser.displayName?.trim() ||
    firebaseUser.email?.split('@')[0] ||
    firebaseUser.phoneNumber ||
    'Shelfmark Member'
  ).slice(0, 80);
}

function toIsoString(value: unknown): string {
  if (value && typeof value === 'object' && 'toDate' in value) {
    return (value as Timestamp).toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

function serializeUserProfile(uid: string, data: Record<string, unknown>): UserProfile {
  const pref = data.themePreference;
  const themePreference: ThemePreference =
    pref === 'light' || pref === 'dark' || pref === 'system' ? pref : 'system';
  return {
    uid,
    displayName: String(data.displayName ?? 'Shelfmark Member'),
    handle: typeof data.handle === 'string' ? data.handle : null,
    email: typeof data.email === 'string' ? data.email : null,
    photoURL: typeof data.photoURL === 'string' ? data.photoURL : null,
    themePreference,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

async function syncUserProfileDoc(
  firebaseUser: User,
  applyLoadedPreference: (pref: ThemePreference) => void,
  explicitDisplayName?: string,
): Promise<UserProfile> {
  const { db } = getFirebaseClient();
  const ref = doc(db, 'users', firebaseUser.uid);
  const snap = await getDoc(ref);

  const authDisplayName = deriveDisplayName(firebaseUser, explicitDisplayName);
  const authEmail = sanitizeEmail(firebaseUser.email);
  const authPhoto = sanitizePhotoUrl(firebaseUser.photoURL);

  if (!snap.exists()) {
    const storedTheme =
      typeof window !== 'undefined' ? window.localStorage.getItem('shelfmark-theme') : null;
    const themePreference: ThemePreference =
      storedTheme === 'light' || storedTheme === 'dark' || storedTheme === 'system'
        ? storedTheme
        : 'light';

    const payload = {
      uid: firebaseUser.uid,
      displayName: authDisplayName,
      handle: null,
      email: authEmail,
      photoURL: authPhoto,
      themePreference,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return {
      uid: firebaseUser.uid,
      displayName: authDisplayName,
      handle: null,
      email: authEmail,
      photoURL: authPhoto,
      themePreference,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }

  const existing = serializeUserProfile(firebaseUser.uid, snap.data() ?? {});
  const updates: Record<string, unknown> = {};

  if (authEmail !== existing.email && authEmail !== null) {
    updates.email = authEmail;
  }
  if (authPhoto !== existing.photoURL && authPhoto !== null) {
    updates.photoURL = authPhoto;
  }
  if (existing.displayName === 'Shelfmark Member' && authDisplayName !== 'Shelfmark Member') {
    updates.displayName = authDisplayName;
  }

  if (Object.keys(updates).length > 0) {
    updates.updatedAt = serverTimestamp();
    await updateDoc(ref, updates);
  }

  applyLoadedPreference(existing.themePreference);

  return {
    ...existing,
    ...(typeof updates.email === 'string' ? { email: updates.email } : {}),
    ...(typeof updates.photoURL === 'string' ? { photoURL: updates.photoURL } : {}),
    ...(typeof updates.displayName === 'string' ? { displayName: updates.displayName } : {}),
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { applyLoadedPreference } = useTheme();
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [isOffline, setIsOffline] = useState(false);
  const [redirectError, setRedirectError] = useState<string | null>(null);
  const userRef = useRef<User | null>(null);
  const syncInFlightRef = useRef<Map<string, Promise<UserProfile>>>(new Map());
  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);

  const runProfileSync = useCallback(
    (firebaseUser: User, explicitDisplayName?: string) => {
      const existing = syncInFlightRef.current.get(firebaseUser.uid);
      if (existing && !explicitDisplayName) {
        return existing;
      }
      const promise = syncUserProfileDoc(firebaseUser, applyLoadedPreference, explicitDisplayName)
        .then((profile) => {
          setUserProfile(profile);
          return profile;
        })
        .finally(() => {
          if (syncInFlightRef.current.get(firebaseUser.uid) === promise) {
            syncInFlightRef.current.delete(firebaseUser.uid);
          }
        });
      syncInFlightRef.current.set(firebaseUser.uid, promise);
      return promise;
    },
    [applyLoadedPreference],
  );

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    setIsOffline(typeof navigator !== 'undefined' ? !navigator.onLine : false);
    const goOffline = () => setIsOffline(true);
    const goOnline = () => setIsOffline(false);
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);

    const { auth } = getFirebaseClient();

    // Complete pending Google OAuth redirect result if returning from redirect sign-in
    getRedirectResult(auth)
      .then(async (result) => {
        if (result?.user) {
          await runProfileSync(result.user);
        }
      })
      .catch((err: unknown) => {
        setRedirectError(formatFirebaseAuthError(err, 'Google redirect sign-in failed.'));
      });

    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setLoading(false);
      if (nextUser) {
        try {
          await runProfileSync(nextUser);
        } catch {
          // Non-fatal if offline; rules-validated profile sync retries next load
        }
      } else {
        setUserProfile(null);
      }
    });

    return () => {
      unsubscribe();
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, [runProfileSync]);

  // Persist user-triggered theme switches to Firestore users/{uid} when signed in
  useEffect(() => {
    const onThemeChanged = (event: Event) => {
      const nextTheme = (event as CustomEvent<ThemePreference>).detail;
      const currentUser = userRef.current;
      if (!currentUser || !nextTheme) return;
      const { db } = getFirebaseClient();
      updateDoc(doc(db, 'users', currentUser.uid), {
        themePreference: nextTheme,
        updatedAt: serverTimestamp(),
      })
        .then(() => {
          setUserProfile((prev) => (prev ? { ...prev, themePreference: nextTheme } : prev));
        })
        .catch(() => {
          // Ignore transient offline errors; localStorage retains preference
        });
    };
    window.addEventListener(THEME_SYNC_EVENT, onThemeChanged);
    return () => window.removeEventListener(THEME_SYNC_EVENT, onThemeChanged);
  }, []);

  const signInWithGoogle = useCallback(
    async (options?: { preferRedirect?: boolean }) => {
      const { auth } = getFirebaseClient();
      setRedirectError(null);
      try {
        if (options?.preferRedirect) {
          await signInWithRedirect(auth, googleProvider);
          return;
        }
        const result = await signInWithPopup(auth, googleProvider);
        await runProfileSync(result.user);
      } catch (err: unknown) {
        const code = extractFirebaseAuthCode(err);
        if (
          code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment'
        ) {
          await signInWithRedirect(auth, googleProvider);
          return;
        }
        throw new Error(formatFirebaseAuthError(err, 'Google sign-in failed.'));
      }
    },
    [runProfileSync],
  );

  const signInWithEmailPassword = useCallback(
    async (email: string, password: string) => {
      const { auth } = getFirebaseClient();
      try {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        await runProfileSync(cred.user);
      } catch (err: unknown) {
        throw new Error(formatFirebaseAuthError(err, 'Could not sign in with email and password.'));
      }
    },
    [runProfileSync],
  );

  const signUpWithEmailPassword = useCallback(
    async (email: string, password: string, displayName?: string) => {
      const { auth } = getFirebaseClient();
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        const cleanName = displayName?.trim().slice(0, 80);
        if (cleanName) {
          await updateProfile(cred.user, { displayName: cleanName });
        }
        // Best-effort verification email (do not block sign-up if emulator/network delays)
        sendEmailVerification(cred.user).catch(() => {});
        await runProfileSync(cred.user, cleanName);
      } catch (err: unknown) {
        throw new Error(formatFirebaseAuthError(err, 'Could not create account.'));
      }
    },
    [runProfileSync],
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    const { auth } = getFirebaseClient();
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err: unknown) {
      throw new Error(formatFirebaseAuthError(err, 'Could not send password reset email.'));
    }
  }, []);

  const sendPhoneOtp = useCallback(
    async (phoneNumber: string, recaptchaContainer: HTMLElement | string) => {
      const { auth } = getFirebaseClient();
      try {
        try {
          recaptchaVerifierRef.current?.clear();
        } catch {
          // Ignore cleanup errors on unmounted verifier
        }
        if (typeof recaptchaContainer !== 'string') {
          recaptchaContainer.innerHTML = '';
        }
        if (isFirebaseEmulatorMode()) {
          auth.settings.appVerificationDisabledForTesting = true;
        }
        const verifier = new RecaptchaVerifier(auth, recaptchaContainer, {
          size: 'invisible',
        });
        recaptchaVerifierRef.current = verifier;
        await verifier.render();
        return await signInWithPhoneNumber(auth, phoneNumber.trim(), verifier);
      } catch (err: unknown) {
        try {
          recaptchaVerifierRef.current?.clear();
        } catch {
          // Ignore cleanup errors
        }
        recaptchaVerifierRef.current = null;
        throw new Error(formatFirebaseAuthError(err, 'Could not send SMS verification code.'));
      }
    },
    [],
  );

  const confirmPhoneOtp = useCallback(
    async (confirmation: ConfirmationResult, otpCode: string, displayName?: string) => {
      try {
        const cred = await confirmation.confirm(otpCode.trim());
        const cleanName = displayName?.trim().slice(0, 80);
        if (cleanName && !cred.user.displayName) {
          await updateProfile(cred.user, { displayName: cleanName });
        }
        await runProfileSync(cred.user, cleanName);
      } catch (err: unknown) {
        throw new Error(formatFirebaseAuthError(err, 'Could not verify OTP code.'));
      }
    },
    [runProfileSync],
  );

  const updateUserProfile = useCallback(
    async (patch: ProfilePatch) => {
      const { auth, db } = getFirebaseClient();
      const currentUser = auth.currentUser;
      if (!currentUser) {
        throw new Error('You must be signed in to update your profile.');
      }

      const updates: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };

      if (patch.displayName !== undefined) {
        const cleanName = patch.displayName.trim();
        if (cleanName.length < 1 || cleanName.length > 80) {
          throw new Error('Display name must be between 1 and 80 characters.');
        }
        updates.displayName = cleanName;
        await updateProfile(currentUser, { displayName: cleanName });
      }

      if (patch.handle !== undefined) {
        const cleanHandle = patch.handle ? patch.handle.trim().toLowerCase() : null;
        if (cleanHandle !== null && !/^[a-z0-9-]{3,30}$/.test(cleanHandle)) {
          throw new Error(
            'Handle must be 3 to 30 characters using lowercase letters, numbers, or hyphens.',
          );
        }
        updates.handle = cleanHandle;
      }

      if (patch.themePreference !== undefined) {
        updates.themePreference = patch.themePreference;
        applyLoadedPreference(patch.themePreference);
      }

      const ref = doc(db, 'users', currentUser.uid);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await syncUserProfileDoc(
          currentUser,
          applyLoadedPreference,
          typeof updates.displayName === 'string' ? updates.displayName : undefined,
        );
      }
      await updateDoc(ref, updates);

      // Sync denormalized ownerDisplayName across owned collections when displayName changes
      if (typeof updates.displayName === 'string') {
        try {
          const headers = await getAuthAndAppCheckHeaders();
          await fetch('/api/profile', {
            method: 'PATCH',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify({ displayName: updates.displayName }),
          });
        } catch {
          // Non-fatal if offline; user profile doc itself is already updated
        }
      }

      const refreshed = await getDoc(ref);
      if (refreshed.exists()) {
        setUserProfile(serializeUserProfile(currentUser.uid, refreshed.data() ?? {}));
      }
    },
    [applyLoadedPreference],
  );

  const signOutUser = useCallback(async () => {
    const { auth } = getFirebaseClient();
    await signOut(auth);
    setUserProfile(null);
  }, []);

  const clearRedirectError = useCallback(() => setRedirectError(null), []);

  return (
    <AuthContext.Provider
      value={{
        user,
        userProfile,
        loading,
        isOffline,
        redirectError,
        clearRedirectError,
        signInWithGoogle,
        signInWithEmailPassword,
        signUpWithEmailPassword,
        sendPasswordReset,
        sendPhoneOtp,
        confirmPhoneOtp,
        updateUserProfile,
        signOutUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
