import { FirebaseApp, FirebaseOptions, getApp, getApps, initializeApp } from 'firebase/app';
import { Auth, GoogleAuthProvider, getAuth } from 'firebase/auth';
import { Firestore, getFirestore } from 'firebase/firestore';

export interface FirebaseEnvSource {
  VITE_FIREBASE_API_KEY?: string;
  VITE_FIREBASE_AUTH_DOMAIN?: string;
  VITE_FIREBASE_PROJECT_ID?: string;
  VITE_FIREBASE_STORAGE_BUCKET?: string;
  VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  VITE_FIREBASE_APP_ID?: string;
}

export const REQUIRED_FIREBASE_ENV_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
] as const;

function readTrimmed(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Pure helper that parses the 6 required Vite Firebase env vars.
 * Returns null if any required key is missing or empty so the app never crashes in guest/test environments.
 */
export function getFirebaseConfigFromEnv(env: FirebaseEnvSource): FirebaseOptions | null {
  const apiKey = readTrimmed(env.VITE_FIREBASE_API_KEY);
  const authDomain = readTrimmed(env.VITE_FIREBASE_AUTH_DOMAIN);
  const projectId = readTrimmed(env.VITE_FIREBASE_PROJECT_ID);
  const storageBucket = readTrimmed(env.VITE_FIREBASE_STORAGE_BUCKET);
  const messagingSenderId = readTrimmed(env.VITE_FIREBASE_MESSAGING_SENDER_ID);
  const appId = readTrimmed(env.VITE_FIREBASE_APP_ID);

  if (!apiKey || !authDomain || !projectId || !storageBucket || !messagingSenderId || !appId) {
    return null;
  }

  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket,
    messagingSenderId,
    appId,
  };
}

/**
 * Extracts a Firebase error code (e.g. 'auth/unauthorized-domain' or 'permission-denied') if present.
 */
export function getFirebaseErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') {
    return error.code;
  }
  return '';
}

/**
 * Translates common Firebase Auth errors into clear, user-friendly Hebrew messages.
 * Returns null for user-cancelled popups so no intrusive error toast is displayed.
 */
export function mapFirebaseAuthError(error: unknown): string | null {
  const code = getFirebaseErrorCode(error);
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return null;
    case 'auth/unauthorized-domain':
      return 'הדומיין לא מאושר בהגדרות Firebase';
    case 'auth/operation-not-allowed':
      return 'התחברות עם Google אינה מופעלת בהגדרות Firebase';
    case 'auth/network-request-failed':
      return 'שגיאת רשת — בדוק את החיבור לאינטרנט ונסה שוב';
    case 'auth/too-many-requests':
      return 'בוצעו יותר מדי ניסיונות — נסה שוב בעוד מספר דקות';
    case 'auth/account-exists-with-different-credential':
      return 'החשבון כבר קיים עם שיטת התחברות אחרת';
    case 'auth/user-disabled':
      return 'חשבון המשתמש הושבת — פנה לתמיכה';
    case 'auth/user-token-expired':
      return 'פג תוקף ההתחברות — התחבר מחדש';
    case 'auth/web-storage-unsupported':
      return 'הדפדפן חוסם אחסון מקומי / עוגיות — אשר אחסון כדי להתחבר';
    case 'auth/operation-not-supported-in-this-environment':
      return 'סביבת הדפדפן אינה תומכת בחלון קופץ — מעביר להתחברות מלאה...';
    case 'auth/invalid-api-key':
      return 'מפתח Firebase אינו תקין — בדוק את הגדרות הסביבה';
    case 'auth/internal-error':
      return 'שגיאה פנימית בשרת ההתחברות — נסה שוב בעוד רגע';
    case 'auth/popup-blocked':
      return 'הדפדפן חסם את חלון ההתחברות — מעביר להתחברות מלאה...';
    default:
      return 'אירעה שגיאה בהתחברות עם Google — נסה שוב';
  }
}

/**
 * Translates Cloud Firestore errors into clear, user-friendly Hebrew messages.
 */
export function mapFirestoreError(error: unknown): string {
  const code = getFirebaseErrorCode(error).replace(/^firestore\//, '');
  switch (code) {
    case 'permission-denied':
      return 'אין הרשאת גישה לענן (permission-denied) — בדוק את כללי Firestore';
    case 'unauthenticated':
      return 'פג תוקף ההתחברות לענן — התחבר מחדש עם Google';
    case 'unavailable':
      return 'שירות הענן אינו זמין כרגע — הנתונים שמורים מקומית';
    case 'resource-exhausted':
      return 'חריגה ממכסת הכתיבות בענן — נסה שוב מאוחר יותר';
    case 'deadline-exceeded':
      return 'החיבור לענן ארך זמן רב מדי — בדוק חיבור לאינטרנט';
    case 'failed-precondition':
      return 'שגיאת תצורה במסד הנתונים בענן — פנה למנהל המערכת';
    default:
      return 'שגיאה בסנכרון מול הענן — הנתונים נשמרו מקומית';
  }
}

const rawEnv: FirebaseEnvSource =
  typeof import.meta !== 'undefined' && import.meta.env
    ? (import.meta.env as FirebaseEnvSource)
    : {};

export const firebaseConfig: FirebaseOptions | null = getFirebaseConfigFromEnv(rawEnv);
export const isFirebaseConfigured: boolean = firebaseConfig !== null;

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let googleProviderInstance: GoogleAuthProvider | null = null;

if (firebaseConfig) {
  try {
    appInstance = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    authInstance = getAuth(appInstance);
    dbInstance = getFirestore(appInstance);
    googleProviderInstance = new GoogleAuthProvider();
    googleProviderInstance.setCustomParameters({ prompt: 'select_account' });
  } catch (err) {
    console.warn('Firebase initialization skipped; falling back to local guest mode.', err);
    appInstance = null;
    authInstance = null;
    dbInstance = null;
    googleProviderInstance = null;
  }
}

export const firebaseApp: FirebaseApp | null = appInstance;
export const auth: Auth | null = authInstance;
export const db: Firestore | null = dbInstance;
export const googleProvider: GoogleAuthProvider | null = googleProviderInstance;
