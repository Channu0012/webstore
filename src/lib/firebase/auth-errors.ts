const AUTH_ERROR_MESSAGES: Record<string, string> = {
  'auth/popup-blocked':
    'Your browser blocked the sign-in pop-up. Allow pop-ups or continue with redirect sign-in.',
  'auth/popup-closed-by-user': 'Sign-in pop-up was closed before completing authentication.',
  'auth/cancelled-popup-request': 'Another sign-in prompt is already open.',
  'auth/unauthorized-domain':
    'This domain is not authorized for Firebase sign-in yet. Add this hostname under Authentication -> Settings -> Authorized domains in Firebase Console.',
  'auth/operation-not-allowed':
    'This sign-in provider or SMS country region is disabled in Firebase Console. Open Authentication -> Sign-in method (enable Google, Email/Password, and Phone) and Authentication -> Settings -> SMS region policy, then click Save.',
  'auth/invalid-email': 'Please enter a valid email address.',
  'auth/user-disabled': 'This account has been disabled. Contact support if this is unexpected.',
  'auth/user-not-found': 'No account matches those credentials.',
  'auth/wrong-password': 'Incorrect email or password.',
  'auth/invalid-credential':
    'Incorrect email or password. Please check your credentials and try again.',
  'auth/email-already-in-use': 'An account with this email already exists. Try signing in instead.',
  'auth/weak-password': 'Password must be at least 6 characters long.',
  'auth/account-exists-with-different-credential':
    'An account already exists for this email with a different sign-in method. Sign in with that method first.',
  'auth/expired-action-code': 'This sign-in link has expired. Request a new magic link below.',
  'auth/invalid-action-code':
    'This sign-in link is invalid or was already used. Request a fresh link below.',
  'auth/too-many-requests': 'Too many attempts in a short time. Wait a moment before trying again.',
  'auth/network-request-failed':
    'Network error contacting Firebase Auth. Check your connection and try again.',
  'auth/requires-recent-login':
    'For security, please sign out and sign back in before completing this action.',
  'auth/missing-email': 'Enter the email address associated with this sign-in link.',
  'auth/app-check-token-is-invalid':
    'App Check verification failed. Refresh the page and try again.',
  'auth/invalid-phone-number':
    'Enter a valid mobile number with country code (for example +91 9876543210 or +1 5551234567).',
  'auth/missing-phone-number': 'Enter your mobile number to receive a verification code.',
  'auth/invalid-verification-code':
    'That verification code is incorrect. Please double-check the 6-digit OTP and try again.',
  'auth/code-expired': 'That OTP code has expired. Request a fresh verification code.',
  'auth/captcha-check-failed':
    'Security verification failed. Refresh the page and request a new OTP code.',
  'auth/quota-exceeded':
    'SMS verification limit reached temporarily. Try Google or Email sign-in for now.',
  'auth/invalid-app-credential':
    'Phone reCAPTCHA verification failed. Refresh the page and ensure your domain (or localhost) is added under Firebase Authentication -> Settings -> Authorized domains.',
  'auth/billing-not-enabled':
    'Live SMS OTP requires Firebase Blaze SMS quota or configured test phone numbers under Authentication -> Sign-in method -> Phone.',
};

export function extractFirebaseAuthCode(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null;
  if ('code' in error && typeof (error as { code?: unknown }).code === 'string') {
    return (error as { code: string }).code;
  }
  if (error instanceof Error) {
    const match = error.message.match(/\((auth\/[a-z0-9-]+)\)/i);
    if (match?.[1]) return match[1].toLowerCase();
  }
  return null;
}

export function formatFirebaseAuthError(
  error: unknown,
  fallback = 'Authentication failed.',
): string {
  const code = extractFirebaseAuthCode(error);
  if (code && code in AUTH_ERROR_MESSAGES) {
    return AUTH_ERROR_MESSAGES[code] ?? fallback;
  }
  if (error instanceof Error && error.message) {
    // Strip noisy "Firebase: Error (auth/...)" wrapper when no specific map entry exists
    return error.message.replace(/^Firebase:\s*/i, '').trim() || fallback;
  }
  return fallback;
}
