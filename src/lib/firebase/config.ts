export interface FirebaseClientPublicConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId?: string;
}

export function isFirebaseEmulatorMode(): boolean {
  return process.env.NEXT_PUBLIC_USE_EMULATORS === 'true';
}

export function getFirebaseClientConfig(): FirebaseClientPublicConfig {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY || 'demo-api-key';
  const authDomain =
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || 'demo-shelfmark.firebaseapp.com';
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'demo-shelfmark';
  const storageBucket =
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || `${projectId}.firebasestorage.app`;
  const messagingSenderId = process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '000000000000';
  const appId =
    process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '1:000000000000:web:0000000000000000000000';
  const measurementId = process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID;

  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket,
    messagingSenderId,
    appId,
    ...(measurementId ? { measurementId } : {}),
  };
}

export function getMissingClientConfigKeys(): string[] {
  const missing: string[] = [];
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const storageBucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  const messagingSenderId = process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID;
  const appId = process.env.NEXT_PUBLIC_FIREBASE_APP_ID;

  if (!apiKey || apiKey.startsWith('demo-')) missing.push('NEXT_PUBLIC_FIREBASE_API_KEY');
  if (!authDomain || authDomain.includes('demo-shelfmark')) {
    missing.push('NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN');
  }
  if (!projectId || projectId.startsWith('demo-')) missing.push('NEXT_PUBLIC_FIREBASE_PROJECT_ID');
  if (!storageBucket || storageBucket.includes('demo-shelfmark')) {
    missing.push('NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET');
  }
  if (!messagingSenderId || /^0+$/.test(messagingSenderId)) {
    missing.push('NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID');
  }
  if (!appId || appId.includes(':000000000000:')) missing.push('NEXT_PUBLIC_FIREBASE_APP_ID');

  return missing;
}

export function hasProductionFirebaseClientConfig(): boolean {
  return getMissingClientConfigKeys().length === 0;
}

export function resolveSafeNextPath(
  nextParam: string | null | undefined,
  fallback = '/library',
): string {
  if (!nextParam) return fallback;
  const trimmed = nextParam.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/\\') ||
    /[\u0000-\u001f\u007f\\]/.test(trimmed) ||
    /^\/(%2f|%5c)/i.test(trimmed)
  ) {
    return fallback;
  }
  try {
    const parsed = new URL(trimmed, 'http://localhost');
    if (parsed.origin !== 'http://localhost') {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}
