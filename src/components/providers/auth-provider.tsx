'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailLink,
  sendSignInLinkToEmail,
  isSignInWithEmailLink,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { getFirebaseClient, googleProvider } from '@/lib/firebase/client';
import type { ThemePreference } from '@/types/shelfmark';

export const EMAIL_LINK_STORAGE_KEY = 'shelfmark-email-for-signin';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  isOffline: boolean;
  signInWithGoogle: () => Promise<void>;
  sendEmailSignInLink: (email: string) => Promise<void>;
  completeEmailLinkSignIn: (email: string, url: string) => Promise<void>;
  checkIsEmailSignInLink: (url: string) => boolean;
  signOutUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function syncUserProfile(firebaseUser: User) {
  const { db } = getFirebaseClient();
  const ref = doc(db, 'users', firebaseUser.uid);
  const snap = await getDoc(ref);
  const displayName = (
    firebaseUser.displayName?.trim() ||
    firebaseUser.email?.split('@')[0] ||
    'Shelfmark Member'
  ).slice(0, 80);

  if (!snap.exists()) {
    const storedTheme =
      typeof window !== 'undefined' ? window.localStorage.getItem('shelfmark-theme') : null;
    const themePreference: ThemePreference =
      storedTheme === 'light' || storedTheme === 'dark' || storedTheme === 'system'
        ? storedTheme
        : 'system';

    await setDoc(ref, {
      uid: firebaseUser.uid,
      displayName,
      handle: null,
      email: firebaseUser.email ?? null,
      photoURL: firebaseUser.photoURL ?? null,
      themePreference,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    setIsOffline(typeof navigator !== 'undefined' ? !navigator.onLine : false);
    const goOffline = () => setIsOffline(true);
    const goOnline = () => setIsOffline(false);
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);

    const { auth } = getFirebaseClient();
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setLoading(false);
      if (nextUser) {
        try {
          await syncUserProfile(nextUser);
        } catch {
          // Non-fatal if offline; rules-validated profile sync retries next load
        }
      }
    });

    return () => {
      unsubscribe();
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const { auth } = getFirebaseClient();
    const result = await signInWithPopup(auth, googleProvider);
    await syncUserProfile(result.user);
  }, []);

  const sendEmailSignInLink = useCallback(async (email: string) => {
    const { auth } = getFirebaseClient();
    const origin =
      typeof window !== 'undefined'
        ? window.location.origin
        : process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    await sendSignInLinkToEmail(auth, email.trim(), {
      url: `${origin}/signin`,
      handleCodeInApp: true,
    });
    window.localStorage.setItem(EMAIL_LINK_STORAGE_KEY, email.trim());
  }, []);

  const completeEmailLinkSignIn = useCallback(async (email: string, url: string) => {
    const { auth } = getFirebaseClient();
    const cred = await signInWithEmailLink(auth, email.trim(), url);
    window.localStorage.removeItem(EMAIL_LINK_STORAGE_KEY);
    await syncUserProfile(cred.user);
  }, []);

  const checkIsEmailSignInLink = useCallback((url: string) => {
    const { auth } = getFirebaseClient();
    return isSignInWithEmailLink(auth, url);
  }, []);

  const signOutUser = useCallback(async () => {
    const { auth } = getFirebaseClient();
    await signOut(auth);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isOffline,
        signInWithGoogle,
        sendEmailSignInLink,
        completeEmailLinkSignIn,
        checkIsEmailSignInLink,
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
