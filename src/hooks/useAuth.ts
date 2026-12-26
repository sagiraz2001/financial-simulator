import { useCallback, useEffect, useState } from 'react';
import {
  User,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import {
  auth,
  getFirebaseErrorCode,
  googleProvider,
  isFirebaseConfigured,
  mapFirebaseAuthError,
} from '../lib/firebase';

export interface AuthUser {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}

export interface UseAuthOptions {
  onError?: (message: string) => void;
  onSignedOut?: () => void;
}

function toAuthUser(user: User | null): AuthUser | null {
  if (!user) return null;
  return {
    uid: user.uid,
    displayName: user.displayName,
    email: user.email,
    photoURL: user.photoURL,
  };
}

/**
 * Localhost-only preview helper when Firebase env vars are absent, enabling visual QA
 * of the signed-in header UI via `?qaAuth=signed-in` without affecting production or real auth.
 */
function getLocalQaPreviewUser(): AuthUser | null {
  if (isFirebaseConfigured || typeof window === 'undefined') return null;
  const host = window.location.hostname;
  if (host !== 'localhost' && host !== '127.0.0.1') return null;
  const params = new URLSearchParams(window.location.search);
  if (params.get('qaAuth') === 'signed-in') {
    return {
      uid: 'local-qa-preview-user',
      displayName: 'שגיא רז',
      email: 'sagi.qa@gmail.com',
      photoURL: null,
    };
  }
  return null;
}

export function useAuth(options?: UseAuthOptions) {
  const qaPreviewUser = getLocalQaPreviewUser();
  const [user, setUser] = useState<AuthUser | null>(() => qaPreviewUser);
  const [authLoading, setAuthLoading] = useState<boolean>(
    () => isFirebaseConfigured && auth !== null
  );
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);

  const onError = options?.onError;
  const onSignedOut = options?.onSignedOut;

  useEffect(() => {
    if (!auth) {
      setAuthLoading(false);
      return;
    }

    let isMounted = true;

    // Handle redirect sign-in result (e.g., iPhone/Safari or blocked popup fallback)
    getRedirectResult(auth).catch((err) => {
      if (!isMounted) return;
      const msg = mapFirebaseAuthError(err);
      if (msg && onError) {
        onError(msg);
      }
    });

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (!isMounted) return;
      setUser(toAuthUser(firebaseUser));
      setAuthLoading(false);
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [onError]);

  /**
   * Calls signInWithPopup synchronously inside the click handler (no async work before it)
   * so Chrome, Edge, and Safari do not block the popup. Falls back to signInWithRedirect
   * automatically if the popup is blocked or cancelled by another popup request.
   */
  const signInWithGoogle = useCallback(() => {
    if (!auth || !googleProvider) {
      return;
    }
    setIsSigningIn(true);
    signInWithPopup(auth, googleProvider)
      .catch(async (err) => {
        const code = getFirebaseErrorCode(err);
        if (
          (code === 'auth/popup-blocked' || code === 'auth/cancelled-popup-request') &&
          auth &&
          googleProvider
        ) {
          try {
            await signInWithRedirect(auth, googleProvider);
            return;
          } catch (redirectErr) {
            const redirectMsg = mapFirebaseAuthError(redirectErr);
            if (redirectMsg && onError) onError(redirectMsg);
            return;
          }
        }
        const msg = mapFirebaseAuthError(err);
        if (msg && onError) {
          onError(msg);
        }
      })
      .finally(() => {
        setIsSigningIn(false);
      });
  }, [onError]);

  const signOut = useCallback(async () => {
    if (!auth) {
      setUser(null);
      onSignedOut?.();
      return;
    }
    try {
      await firebaseSignOut(auth);
      onSignedOut?.();
    } catch (err) {
      console.error('Error signing out:', err);
      onError?.('אירעה שגיאה בהתנתקות — נסה שוב');
    }
  }, [onError, onSignedOut]);

  return {
    user,
    authLoading,
    isSigningIn,
    isFirebaseConfigured,
    isQaPreviewAuth: qaPreviewUser !== null && user?.uid === qaPreviewUser.uid,
    signInWithGoogle,
    signOut,
  };
}
