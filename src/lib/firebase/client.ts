'use client';

import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, GoogleAuthProvider, type Auth } from 'firebase/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  initializeFirestore,
  memoryLocalCache,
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
import {
  getFirebaseClientConfig,
  getMissingClientConfigKeys,
  isFirebaseEmulatorMode,
} from '@/lib/firebase/config';

const USE_EMULATORS = isFirebaseEmulatorMode();

interface ClientSingletons {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  storage: FirebaseStorage;
  appCheck: AppCheck | null;
  emulatorsConnected: boolean;
}

const globalClients = globalThis as unknown as { __shelfmarkFirebase?: ClientSingletons };

function createFirestoreClient(app: FirebaseApp, isBrowser: boolean): Firestore {
  if (!isBrowser) {
    try {
      return initializeFirestore(app, { localCache: memoryLocalCache() });
    } catch {
      return getFirestore(app);
    }
  }

  try {
    return initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch {
    // Fallback for restricted storage environments (e.g. Safari Private Mode or already initialized)
    try {
      return initializeFirestore(app, { localCache: memoryLocalCache() });
    } catch {
      return getFirestore(app);
    }
  }
}

function initClientFirebase(): ClientSingletons {
  const isBrowser = typeof window !== 'undefined';

  if (isBrowser && globalClients.__shelfmarkFirebase) {
    return globalClients.__shelfmarkFirebase;
  }

  const firebaseConfig = getFirebaseClientConfig();
  if (isBrowser && !USE_EMULATORS) {
    const missingKeys = getMissingClientConfigKeys();
    if (missingKeys.length > 0) {
      console.error(
        `[Shelfmark] Missing production Firebase client env vars: ${missingKeys.join(', ')}`,
      );
    }
  }

  const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const db = createFirestoreClient(app, isBrowser);
  const storage = getStorage(app);

  if (!isBrowser) {
    return {
      app,
      auth,
      db,
      storage,
      appCheck: null,
      emulatorsConnected: false,
    };
  }

  auth.useDeviceLanguage();

  if (USE_EMULATORS) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    connectStorageEmulator(storage, '127.0.0.1', 9199);
  }

  let appCheck: AppCheck | null = null;
  const recaptchaKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;
  const debugTokenEnv = process.env.NEXT_PUBLIC_APPCHECK_DEBUG_TOKEN;

  if (recaptchaKey && !USE_EMULATORS) {
    if (debugTokenEnv === 'true') {
      (self as unknown as Record<string, unknown>).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
    } else if (debugTokenEnv && debugTokenEnv !== 'false') {
      (self as unknown as Record<string, unknown>).FIREBASE_APPCHECK_DEBUG_TOKEN = debugTokenEnv;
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

export async function getAuthAndAppCheckHeaders(options?: {
  forceRefresh?: boolean;
}): Promise<Record<string, string>> {
  const { auth, appCheck } = initClientFirebase();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication required.');
  }
  const idToken = await user.getIdToken(Boolean(options?.forceRefresh));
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
