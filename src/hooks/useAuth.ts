import { useCallback, useEffect, useRef, useState } from 'react';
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

  const onErrorRef = useRef(options?.onError);
  onErrorRef.current = options?.onError;
  const onSignedOutRef = useRef(options?.onSignedOut);
  onSignedOutRef.current = options?.onSignedOut;
  const isSigningInRef = useRef(false);

  useEffect(() => {
    if (!auth) {
      setAuthLoading(false);
      return;
    }

    let isMounted = true;
    let authStateResolved = false;
    let redirectResolved = false;

    const finishLoadingIfReady = () => {
      if (isMounted && authStateResolved && redirectResolved) {
        setAuthLoading(false);
      }
    };

    // Handle redirect sign-in result (e.g., iPhone/Safari or blocked popup fallback)
    getRedirectResult(auth)
      .catch((err) => {
        if (!isMounted) return;
        const msg = mapFirebaseAuthError(err);
        if (msg) {
          onErrorRef.current?.(msg);
        }
      })
      .finally(() => {
        redirectResolved = true;
        finishLoadingIfReady();
      });

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (!isMounted) return;
      setUser(toAuthUser(firebaseUser));
      authStateResolved = true;
      finishLoadingIfReady();
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  /**
   * Calls signInWithPopup synchronously inside the click handler (no async work before it)
   * so Chrome, Edge, and Safari do not block the popup. Falls back to signInWithRedirect
   * ONLY on popup-blocked or unsupported popup environment (never on cancelled-popup-request).
   */
  const signInWithGoogle = useCallback(() => {
    if (!auth || !googleProvider || isSigningInRef.current) {
      return;
    }
    isSigningInRef.current = true;
    setIsSigningIn(true);
    signInWithPopup(auth, googleProvider)
      .catch(async (err) => {
        const code = getFirebaseErrorCode(err);
        if (
          (code === 'auth/popup-blocked' ||
            code === 'auth/operation-not-supported-in-this-environment') &&
          auth &&
          googleProvider
        ) {
          try {
            await signInWithRedirect(auth, googleProvider);
            return;
          } catch (redirectErr) {
            const redirectMsg = mapFirebaseAuthError(redirectErr);
            if (redirectMsg) onErrorRef.current?.(redirectMsg);
            return;
          }
        }
        const msg = mapFirebaseAuthError(err);
        if (msg) {
          onErrorRef.current?.(msg);
        }
      })
      .finally(() => {
        isSigningInRef.current = false;
        setIsSigningIn(false);
      });
  }, []);

  const signOut = useCallback(async () => {
    if (!auth) {
      setUser(null);
      onSignedOutRef.current?.();
      return;
    }
    try {
      await firebaseSignOut(auth);
      onSignedOutRef.current?.();
    } catch (err) {
      console.error('Error signing out:', err);
      onErrorRef.current?.('אירעה שגיאה בהתנתקות — נסה שוב');
    }
  }, []);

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
