import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  browserLocalPersistence,
  browserSessionPersistence,
  GoogleAuthProvider,
  getAuth,
  setPersistence,
} from 'firebase/auth';
import appletConfig from '../../firebase-applet-config.json';

interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

function resolveFirebaseConfig(): { config: FirebaseWebConfig | null; error: string | null } {
  const env = (import.meta as any)?.env as Record<string, string | undefined> | undefined;
  const raw: Partial<FirebaseWebConfig> = {
    apiKey: env?.VITE_FIREBASE_API_KEY || appletConfig?.apiKey,
    authDomain: env?.VITE_FIREBASE_AUTH_DOMAIN || appletConfig?.authDomain,
    projectId: env?.VITE_FIREBASE_PROJECT_ID || appletConfig?.projectId,
    appId: env?.VITE_FIREBASE_APP_ID || appletConfig?.appId,
    storageBucket: appletConfig?.storageBucket,
    messagingSenderId: appletConfig?.messagingSenderId,
  };

  if (
    !raw.apiKey ||
    !raw.authDomain ||
    !raw.projectId ||
    raw.projectId === 'remixed-project-id'
  ) {
    return {
      config: null,
      error:
        'Firebase Authentication is not configured. Add firebase-applet-config.json or VITE_FIREBASE_* environment variables.',
    };
  }

  return { config: raw as FirebaseWebConfig, error: null };
}

const resolved = resolveFirebaseConfig();

export const isFirebaseConfigured = Boolean(resolved.config);
export const firebaseConfigError = resolved.error;

let firebaseApp: FirebaseApp | null = null;
let firebaseAuth: Auth | null = null;

if (resolved.config) {
  firebaseApp = getApps().length > 0 ? getApps()[0] : initializeApp(resolved.config);
  firebaseAuth = getAuth(firebaseApp);
}

export const auth = firebaseAuth;
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function applyAuthPersistence(rememberMe: boolean): Promise<void> {
  if (!firebaseAuth) return;
  await setPersistence(
    firebaseAuth,
    rememberMe ? browserLocalPersistence : browserSessionPersistence
  );
}

export async function getFreshIdToken(forceRefresh = false): Promise<string | null> {
  if (!firebaseAuth || !firebaseAuth.currentUser) return null;
  try {
    return await firebaseAuth.currentUser.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}

export function mapFirebaseAuthError(err: unknown): string {
  const code = (err as any)?.code as string | undefined;
  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-not-found':
      return 'No FundScope account was found for that email address.';
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in or resetting your password.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters with uppercase, numbers, and symbols.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Please wait a few minutes before trying again.';
    case 'auth/network-request-failed':
      return 'Network error communicating with authentication servers. Check your connection and retry.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completion.';
    case 'auth/popup-blocked':
      return 'Browser blocked the Google sign-in popup. Allow popups for this site and try again.';
    case 'auth/operation-not-allowed':
      return 'This sign-in provider is not yet enabled in your Firebase Console Authentication settings.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized in Firebase Console -> Authentication -> Settings -> Authorized domains.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact an administrator for assistance.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  }
}
