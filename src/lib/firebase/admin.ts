import {
  initializeApp,
  getApps,
  getApp,
  cert,
  type App,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getAuth, type Auth, type DecodedIdToken } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getStorage, type Storage } from 'firebase-admin/storage';
import { getAppCheck, type AppCheck } from 'firebase-admin/app-check';

const isEmulator =
  process.env.NEXT_PUBLIC_USE_EMULATORS === 'true' ||
  Boolean(process.env.FIRESTORE_EMULATOR_HOST) ||
  Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST) ||
  Boolean(process.env.FIREBASE_STORAGE_EMULATOR_HOST);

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

function parseServiceAccountFromEnv(): ServiceAccount | null {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson) as {
        project_id?: string;
        client_email?: string;
        private_key?: string;
        projectId?: string;
        clientEmail?: string;
        privateKey?: string;
      };
      const projectId = parsed.project_id || parsed.projectId;
      const clientEmail = parsed.client_email || parsed.clientEmail;
      const privateKey = parsed.private_key || parsed.privateKey;
      if (projectId && clientEmail && privateKey) {
        return {
          projectId,
          clientEmail,
          privateKey: privateKey.replace(/\\n/g, '\n'),
        };
      }
    } catch {
      console.error('[Shelfmark] Invalid FIREBASE_SERVICE_ACCOUNT_KEY JSON.');
    }
  }

  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;

  if (projectId && clientEmail && privateKey) {
    const cleanedKey = privateKey.replace(/^["']|["']$/g, '').replace(/\\n/g, '\n');
    return {
      projectId,
      clientEmail,
      privateKey: cleanedKey,
    };
  }

  return null;
}

export function getResolvedProjectId(): string {
  return (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    'demo-shelfmark'
  );
}

export function getResolvedStorageBucket(): string {
  const projectId = getResolvedProjectId();
  return (
    process.env.FIREBASE_STORAGE_BUCKET ||
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ||
    `${projectId}.firebasestorage.app`
  );
}

function getAdminApp(): App {
  if (getApps().length > 0) {
    return getApp();
  }
  ensureEmulatorEnv();

  const projectId = getResolvedProjectId();
  const storageBucket = getResolvedStorageBucket();
  const serviceAccount = !isEmulator ? parseServiceAccountFromEnv() : null;

  if (serviceAccount) {
    return initializeApp({
      credential: cert(serviceAccount),
      projectId: serviceAccount.projectId || projectId,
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

export function isAppCheckEnforced(): boolean {
  return (
    !isEmulator &&
    (Boolean(process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY) ||
      process.env.ENFORCE_APP_CHECK === 'true') &&
    process.env.ENFORCE_APP_CHECK !== 'false'
  );
}

export function hasAdminCredentials(): boolean {
  if (isEmulator) return true;
  if (parseServiceAccountFromEnv()) return true;
  return Boolean(
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
    process.env.K_SERVICE ||
    process.env.FIREBASE_APP_HOSTING ||
    process.env.CLOUD_RUN_JOB,
  );
}

export function getAdminHealthStatus() {
  const projectId = getResolvedProjectId();
  const storageBucket = getResolvedStorageBucket();
  const hasServiceAccount = Boolean(parseServiceAccountFromEnv());
  const hasAdc = Boolean(
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
    process.env.K_SERVICE ||
    process.env.FIREBASE_APP_HOSTING,
  );

  return {
    projectId,
    storageBucket,
    emulators: isEmulator,
    appCheckEnforced: isAppCheckEnforced(),
    hasAdminCredentials: isEmulator || hasServiceAccount || hasAdc,
    credentialsMode: isEmulator
      ? 'emulator'
      : hasServiceAccount
        ? 'service-account'
        : hasAdc
          ? 'adc'
          : 'web-client-only',
    configured: isEmulator || !projectId.startsWith('demo-'),
  };
}

export function buildStorageDownloadUrl(objectPath: string, downloadToken?: string): string {
  const bucket = getResolvedStorageBucket();
  const encodedPath = encodeURIComponent(objectPath);
  if (isEmulator) {
    const storageHost = process.env.FIREBASE_STORAGE_EMULATOR_HOST || '127.0.0.1:9199';
    return `http://${storageHost}/v0/b/${bucket}/o/${encodedPath}?alt=media`;
  }
  return downloadToken
    ? `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodedPath}?alt=media&token=${encodeURIComponent(downloadToken)}`
    : `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodedPath}?alt=media`;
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
export async function verifyRequestAuth(
  request: Request,
  options?: { checkRevoked?: boolean },
): Promise<VerifiedAuthContext> {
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
    const shouldCheckRevoked = Boolean(options?.checkRevoked && !isEmulator);
    decoded = await getAdminAuth().verifyIdToken(idToken, shouldCheckRevoked);
  } catch (err: unknown) {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    if (code === 'auth/id-token-revoked') {
      throw new AuthVerificationError('Session has been revoked. Please sign in again.', 401);
    }
    if (code === 'auth/user-disabled') {
      throw new AuthVerificationError('This account has been disabled.', 403);
    }
    throw new AuthVerificationError('Invalid or expired session token.', 401);
  }

  if (isAppCheckEnforced()) {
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
