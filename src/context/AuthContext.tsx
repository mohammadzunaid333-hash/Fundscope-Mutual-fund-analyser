import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  applyAuthPersistence,
  auth,
  firebaseConfigError,
  googleProvider,
  isFirebaseConfigured,
  mapFirebaseAuthError,
} from '../services/firebase';
import { authApi, registerSessionExpiredHandler } from '../services/api';
import { UserProfile } from '../types/fundscope';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  loading: boolean;
  emailVerified: boolean;
  isConfigured: boolean;
  configError: string | null;
  sessionNotice: string | null;
  clearSessionNotice: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string, rememberMe: boolean) => Promise<void>;
  signUpWithEmail: (fullName: string, email: string, password: string) => Promise<void>;
  sendResetEmail: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  updateProfilePreferences: (updates: {
    full_name?: string;
    preferred_category?: string;
    risk_profile?: string;
  }) => Promise<UserProfile>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [emailVerified, setEmailVerified] = useState<boolean>(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const syncWithBackend = useCallback(async (user: User) => {
    const token = await user.getIdToken(true);
    const verifiedRes = await authApi.verify(token);
    setProfile(verifiedRes.user);
    setEmailVerified(verifiedRes.emailVerified);
  }, []);

  useEffect(() => {
    registerSessionExpiredHandler((reason) => {
      setSessionNotice(reason || 'Your session has expired. Please sign in again.');
      if (auth) {
        void signOut(auth);
      }
      setFirebaseUser(null);
      setProfile(null);
      setEmailVerified(false);
    });
    return () => registerSessionExpiredHandler(null);
  }, []);

  useEffect(() => {
    if (!auth || !isFirebaseConfigured) {
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setEmailVerified(false);
        setLoading(false);
        return;
      }

      try {
        await syncWithBackend(user);
      } catch (err) {
        console.error('[FundScope Auth] Failed to verify session with backend:', err);
        setProfile(null);
        setEmailVerified(user.emailVerified);
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [syncWithBackend]);

  const signInWithGoogle = async () => {
    if (!auth) throw new Error(firebaseConfigError || 'Firebase is not configured.');
    try {
      await applyAuthPersistence(true);
      const cred = await signInWithPopup(auth, googleProvider);
      await syncWithBackend(cred.user);
      setSessionNotice(null);
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err));
    }
  };

  const signInWithEmail = async (email: string, password: string, rememberMe: boolean) => {
    if (!auth) throw new Error(firebaseConfigError || 'Firebase is not configured.');
    try {
      await applyAuthPersistence(rememberMe);
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      await syncWithBackend(cred.user);
      setSessionNotice(null);
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err));
    }
  };

  const signUpWithEmail = async (fullName: string, email: string, password: string) => {
    if (!auth) throw new Error(firebaseConfigError || 'Firebase is not configured.');
    try {
      await applyAuthPersistence(true);
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: fullName.trim() });
      await sendEmailVerification(cred.user);
      await cred.user.reload();
      await syncWithBackend(cred.user);
      setSessionNotice(null);
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err));
    }
  };

  const sendResetEmail = async (email: string) => {
    if (!auth) throw new Error(firebaseConfigError || 'Firebase is not configured.');
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err));
    }
  };

  const resendVerificationEmail = async () => {
    if (!auth?.currentUser) throw new Error('No active user session to verify.');
    try {
      await sendEmailVerification(auth.currentUser);
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err));
    }
  };

  const refreshVerificationStatus = async (): Promise<boolean> => {
    if (!auth?.currentUser) return false;
    await auth.currentUser.reload();
    const updatedUser = auth.currentUser;
    setFirebaseUser(updatedUser);
    await syncWithBackend(updatedUser);
    return Boolean(updatedUser.emailVerified);
  };

  const updateProfilePreferences = async (updates: {
    full_name?: string;
    preferred_category?: string;
    risk_profile?: string;
  }) => {
    if (auth?.currentUser && updates.full_name) {
      await updateProfile(auth.currentUser, { displayName: updates.full_name.trim() });
    }
    const res = await authApi.updateProfile(updates);
    setProfile(res.user);
    return res.user;
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } catch {
      // Proceed with client sign-out even if token already expired
    }
    if (auth) {
      await signOut(auth);
    }
    setFirebaseUser(null);
    setProfile(null);
    setEmailVerified(false);
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        loading,
        emailVerified,
        isConfigured: isFirebaseConfigured,
        configError: firebaseConfigError,
        sessionNotice,
        clearSessionNotice: () => setSessionNotice(null),
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendResetEmail,
        resendVerificationEmail,
        refreshVerificationStatus,
        updateProfilePreferences,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
