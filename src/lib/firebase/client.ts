'use client';

import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, GoogleAuthProvider, type Auth } from 'firebase/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { getStorage, connectStorageEmulator, type FirebaseStorage } from 'firebase/storage';
import {
  initializeAppCheck,
  ReCaptchaV3Provider,
  CustomProvider,
  getToken as getAppCheckToken,
  type AppCheck,
} from 'firebase/app-check';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || 'demo-api-key',
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || 'demo-shelfmark.firebaseapp.com',
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'demo-shelfmark',
  storageBucket:
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || 'demo-shelfmark.firebasestorage.app',
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '000000000000',
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '1:000000000000:web:0000000000000000000000',
  ...(process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID
    ? { measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID }
    : {}),
};

const USE_EMULATORS = process.env.NEXT_PUBLIC_USE_EMULATORS === 'true';

interface ClientSingletons {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  storage: FirebaseStorage;
  appCheck: AppCheck | null;
  emulatorsConnected: boolean;
}

const globalClients = globalThis as unknown as { __shelfmarkFirebase?: ClientSingletons };

function initClientFirebase(): ClientSingletons {
  if (globalClients.__shelfmarkFirebase) {
    return globalClients.__shelfmarkFirebase;
  }

  const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  const auth = getAuth(app);

  let db: Firestore;
  try {
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch {
    db = getFirestore(app);
  }

  const storage = getStorage(app);

  if (typeof window !== 'undefined' && USE_EMULATORS) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    connectStorageEmulator(storage, '127.0.0.1', 9199);
  }

  let appCheck: AppCheck | null = null;
  if (typeof window !== 'undefined') {
    const recaptchaKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;

    if (recaptchaKey && !USE_EMULATORS) {
      if (process.env.NEXT_PUBLIC_APPCHECK_DEBUG_TOKEN === 'true') {
        (self as unknown as Record<string, unknown>).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
      }
      appCheck = initializeAppCheck(app, {
        provider: new ReCaptchaV3Provider(recaptchaKey),
        isTokenAutoRefreshEnabled: true,
      });
    } else if (USE_EMULATORS) {
      // Emulator-safe App Check provider without triggering external debug-token exchange
      appCheck = initializeAppCheck(app, {
        provider: new CustomProvider({
          getToken: async () => ({
            token: 'emulator-appcheck-token',
            expireTimeMillis: Date.now() + 60 * 60 * 1000,
          }),
        }),
        isTokenAutoRefreshEnabled: false,
      });
    }
  }

  const singletons: ClientSingletons = {
    app,
    auth,
    db,
    storage,
    appCheck,
    emulatorsConnected: USE_EMULATORS,
  };
  globalClients.__shelfmarkFirebase = singletons;
  return singletons;
}

export function getFirebaseClient() {
  return initClientFirebase();
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function getAuthAndAppCheckHeaders(): Promise<Record<string, string>> {
  const { auth, appCheck } = initClientFirebase();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication required.');
  }
  const idToken = await user.getIdToken();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${idToken}`,
  };

  if (appCheck) {
    try {
      const result = await getAppCheckToken(appCheck, false);
      if (result.token) {
        headers['X-Firebase-AppCheck'] = result.token;
      }
    } catch {
      // Allow server policy to decide if App Check token could not be refreshed
    }
  }

  return headers;
}
