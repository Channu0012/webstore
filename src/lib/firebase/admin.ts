import { initializeApp, getApps, getApp, cert, type App } from 'firebase-admin/app';
import { getAuth, type Auth, type DecodedIdToken } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getStorage, type Storage } from 'firebase-admin/storage';
import { getAppCheck, type AppCheck } from 'firebase-admin/app-check';

const isEmulator =
  process.env.NEXT_PUBLIC_USE_EMULATORS === 'true' ||
  Boolean(process.env.FIRESTORE_EMULATOR_HOST) ||
  Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST);

function ensureEmulatorEnv() {
  if (!isEmulator) return;
  if (!process.env.FIRESTORE_EMULATOR_HOST) {
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
  }
  if (!process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
  }
  if (!process.env.FIREBASE_STORAGE_EMULATOR_HOST) {
    process.env.FIREBASE_STORAGE_EMULATOR_HOST = '127.0.0.1:9199';
  }
}

function getAdminApp(): App {
  if (getApps().length > 0) {
    return getApp();
  }
  ensureEmulatorEnv();

  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    'demo-shelfmark';
  const storageBucket =
    process.env.FIREBASE_STORAGE_BUCKET ||
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ||
    `${projectId}.firebasestorage.app`;

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;

  if (!isEmulator && clientEmail && privateKey) {
    return initializeApp({
      credential: cert({
        projectId,
        clientEmail,
        privateKey: privateKey.replace(/\\n/g, '\n'),
      }),
      storageBucket,
    });
  }

  return initializeApp({
    projectId,
    storageBucket,
  });
}

export function getAdminAuth(): Auth {
  return getAuth(getAdminApp());
}

export function getAdminDb(): Firestore {
  return getFirestore(getAdminApp());
}

export function getAdminStorage(): Storage {
  return getStorage(getAdminApp());
}

export function getAdminAppCheck(): AppCheck {
  return getAppCheck(getAdminApp());
}

export function isUsingEmulators(): boolean {
  return isEmulator;
}

export interface VerifiedAuthContext {
  uid: string;
  email: string | null;
  displayName: string;
  decoded: DecodedIdToken;
}

export class AuthVerificationError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.status = status;
  }
}

/**
 * Verifies the Firebase ID token from Authorization: Bearer <token> and enforces
 * Firebase App Check verification in production environments.
 */
export async function verifyRequestAuth(request: Request): Promise<VerifiedAuthContext> {
  const authHeader = request.headers.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new AuthVerificationError('Missing or invalid Authorization header.', 401);
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    throw new AuthVerificationError('Missing ID token.', 401);
  }

  let decoded: DecodedIdToken;
  try {
    decoded = await getAdminAuth().verifyIdToken(idToken);
  } catch {
    throw new AuthVerificationError('Invalid or expired session token.', 401);
  }

  // Enforce App Check in production when configured (skip remote verification on local emulator)
  const shouldVerifyAppCheck =
    !isEmulator &&
    Boolean(process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY) &&
    process.env.ENFORCE_APP_CHECK !== 'false';

  if (shouldVerifyAppCheck) {
    const appCheckToken = request.headers.get('x-firebase-appcheck');
    if (!appCheckToken) {
      throw new AuthVerificationError('Missing App Check token.', 401);
    }
    try {
      await getAdminAppCheck().verifyToken(appCheckToken);
    } catch {
      throw new AuthVerificationError('Invalid App Check token.', 401);
    }
  }

  const displayName =
    (typeof decoded.name === 'string' && decoded.name.trim()) ||
    (typeof decoded.email === 'string' && decoded.email.split('@')[0]) ||
    'Shelfmark Member';

  return {
    uid: decoded.uid,
    email: typeof decoded.email === 'string' ? decoded.email : null,
    displayName: displayName.slice(0, 80),
    decoded,
  };
}
