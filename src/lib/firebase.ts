import { initializeApp } from 'firebase/app';
import {
  AppCheck,
  getToken,
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
} from 'firebase/app-check';
import {
  AuthProvider,
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  getAdditionalUserInfo,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  linkWithCredential,
  OAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  User,
  UserCredential,
  verifyBeforeUpdateEmail,
} from 'firebase/auth';
import {
  doc,
  Firestore,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  buildOrPreserveFirestoreErrorInfo,
  classifySyncError,
} from '../services/firestoreRetryPolicy';
import { recordSyncDiagnostic } from '../services/syncDiagnostics';

const resolvedFirebaseConfig = {
  ...firebaseConfig,
  apiKey:
    (import.meta.env.VITE_FIREBASE_API_KEY || '').trim() ||
    firebaseConfig.apiKey,
};

const app = initializeApp(resolvedFirebaseConfig);

function createFirestoreClient(): Firestore {
  const dbId =
    resolvedFirebaseConfig.firestoreDatabaseId &&
    resolvedFirebaseConfig.firestoreDatabaseId !== '(default)'
      ? resolvedFirebaseConfig.firestoreDatabaseId
      : undefined;
  try {
    return initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
      },
      dbId
    );
  } catch {
    return dbId ? getFirestore(app, dbId) : getFirestore(app);
  }
}

export const db = createFirestoreClient();
export const auth = getAuth(app);
auth.useDeviceLanguage();

const recaptchaSiteKey = (
  import.meta.env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY ||
  resolvedFirebaseConfig.recaptchaSiteKey ||
  ''
).trim();

export const isAppCheckConfigured = Boolean(recaptchaSiteKey);
export let appCheck: AppCheck | null = null;

if (typeof window !== 'undefined' && recaptchaSiteKey) {
  appCheck = initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(recaptchaSiteKey),
    isTokenAutoRefreshEnabled: true,
  });
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  code?: string;
  operationType: OperationType;
  operationStage?: string;
  details?: string;
  path: string | null;
  authInfo: {
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  options?: { operationStage?: string; details?: string }
): never {
  const { errInfo, wasAlreadyWrapped } = buildOrPreserveFirestoreErrorInfo({
    error,
    fallbackOperationType: operationType,
    fallbackPath: path,
    fallbackOperationStage: options?.operationStage,
    fallbackDetails: options?.details,
    authInfo: {
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
    },
    extraUids: [auth.currentUser?.uid],
  });
  if (!wasAlreadyWrapped) {
    console.error('Firestore Error: ', JSON.stringify(errInfo));
    try {
      const classified = classifySyncError(error, {
        isOnline: typeof navigator === 'undefined' ? true : navigator.onLine,
      });
      recordSyncDiagnostic({
        source: 'FirestoreError',
        errorCode: errInfo.code ?? classified.code,
        errorCategory: classified.category,
        errorMessage: errInfo.error,
        operationType: errInfo.operationType,
        operationStage: errInfo.operationStage ?? 'unknown',
        ...(errInfo.details ? { details: errInfo.details } : {}),
        path: errInfo.path,
        isOnline: typeof navigator === 'undefined' ? true : navigator.onLine,
        emailVerified: errInfo.authInfo.emailVerified ?? null,
      });
    } catch {
      // Never let diagnostics interfere with error propagation
    }
  }
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(hasRetried = false): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      if (!hasRetried && typeof window !== 'undefined') {
        await new Promise((resolve) => window.setTimeout(resolve, 2000));
        return testConnection(true);
      }
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

const appleProvider = new OAuthProvider('apple.com');
appleProvider.addScope('email');
appleProvider.addScope('name');

export function isStandaloneIosPwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    nav.standalone === true;
  const isAppleDevice = /iPad|iPhone|iPod|Macintosh/i.test(nav.userAgent);
  return Boolean(isStandalone && isAppleDevice);
}

export class AuthActionError extends Error {
  code: string;
  email?: string;
  constructor(message: string, code = '', email?: string) {
    super(message);
    this.name = 'AuthActionError';
    this.code = code;
    this.email = email;
  }
}

export function formatFirebaseAuthError(
  error: unknown,
  providerLabel: 'Apple' | 'Google' | 'Email' = 'Google'
): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/operation-not-allowed':
      return providerLabel === 'Email'
        ? 'Email/Password sign-in is not turned on yet in Firebase Console -> Authentication -> Sign-in method. Enable it there for testers, or continue with Google.'
        : `${providerLabel} sign-in is not turned on for this Firebase project yet. Enable it in Firebase Console -> Authentication -> Sign-in method, or use Google/Email.`;
    case 'auth/unauthorized-domain': {
      const currentHost =
        typeof window !== 'undefined' && window.location.hostname
          ? `"${window.location.hostname}"`
          : 'this app domain';
      return `This app URL (${currentHost}) is not listed under Firebase Authorized Domains yet. Add ${currentHost} in Firebase Console -> Authentication -> Settings -> Authorized domains.`;
    }
    case 'auth/unauthorized-continue-uri':
    case 'auth/invalid-continue-uri':
    case 'auth/missing-continue-uri': {
      const currentHost =
        typeof window !== 'undefined' && window.location.hostname
          ? `"${window.location.hostname}"`
          : 'this app domain';
      return `The email verification link domain (${currentHost}) is not allowlisted in Firebase Authorized Domains. Add ${currentHost} in Firebase Console -> Authentication -> Settings -> Authorized domains, or sign in with Google.`;
    }
    case 'auth/popup-blocked':
    case 'auth/operation-not-supported-in-this-environment':
      return isStandaloneIosPwa()
        ? `iPhone/iPad Home Screen apps can block ${providerLabel} OAuth pop-ups. You can sign in directly with Email & Password below (no pop-up needed), or turn off "Block Pop-ups" in iPhone Settings -> Safari and retry.`
        : `Safari/your browser blocked the ${providerLabel} sign-in pop-up. Turn off "Block Pop-ups" for this site in Safari Settings (or use Email & Password below) and try again.`;
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return `${providerLabel} sign-in window was closed before finishing. Tap to try again, or use Email & Password sign-in below.`;
    case 'auth/account-exists-with-different-credential':
      return 'An account with this email already exists using a different sign-in method. Try signing in with Google or Email & Password.';
    case 'auth/account-not-found':
      return `No existing Terra Daily account was found for that ${providerLabel} email. Please create an account with Email & Password first, finish onboarding, and verify your email.`;
    case 'auth/provider-already-linked':
      return 'A password sign-in is already linked to this account. Use Update Password below instead.';
    case 'auth/credential-already-in-use':
      return 'That email credential is already linked to another account.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to Sign In to log in with your password, tap "Forgot password?", or use Sign In with Google.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Please choose a stronger password (at least 6 characters).';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return providerLabel === 'Email'
        ? 'No matching email and password found. Not registered yet? Tap "Create a New Account Instead" below — or check your password, tap "Forgot password?", or sign in with Google if you originally joined with Google.'
        : `${providerLabel} sign-in could not be verified. Check Firebase/OAuth configuration or sign in with Email & Password.`;
    case 'auth/internal-error':
      return `${providerLabel} sign-in hit a configuration error (check Firebase Authorized Domains and Google OAuth Consent Screen Test Users).`;
    case 'auth/too-many-requests':
      return 'Firebase temporarily rate-limited email requests for this account (wait ~60 seconds). Also check your Spam/Junk folder for an earlier link, or sign in with Google.';
    case 'auth/user-token-expired':
    case 'auth/invalid-user-token':
      return 'Your sign-in session expired. Please sign out and sign back in, then try again.';
    case 'auth/network-request-failed':
      return 'Network request failed while contacting Firebase Authentication. Check your connection and try again.';
    case 'auth/requires-recent-login':
      return 'For security, please log out and sign back in right before changing your email, password, or deleting your account (requires-recent-login).';
    default:
      return error instanceof Error
        ? error.message
        : `${providerLabel} sign-in failed or was cancelled.`;
  }
}

function toAuthError(
  error: unknown,
  providerLabel: 'Apple' | 'Google' | 'Email'
): AuthActionError {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  return new AuthActionError(formatFirebaseAuthError(error, providerLabel), code);
}

export interface SmartProviderSignInResult {
  credential: UserCredential;
  isNewUser: boolean;
}

let strictAuthCheckPromise: Promise<void> | null = null;

export async function waitForStrictAuthCheck(): Promise<void> {
  if (strictAuthCheckPromise) {
    await strictAuthCheckPromise.catch(() => {});
  }
}

async function signInWithSmartProvider(
  provider: AuthProvider,
  providerLabel: 'Apple' | 'Google',
  options?: { existingOnly?: boolean }
): Promise<SmartProviderSignInResult | null> {
  // Always use signInWithPopup directly from the user gesture.
  // Cross-origin signInWithRedirect against firebaseapp.com is blocked by Safari ITP
  // and iOS Home Screen standalone isolation, and loses session state on return.
  const existingOnly = Boolean(options?.existingOnly);
  let resolveGate: () => void = () => {};
  if (existingOnly) {
    strictAuthCheckPromise = new Promise<void>((resolve) => {
      resolveGate = resolve;
    });
  }

  try {
    const cred = await signInWithPopup(auth, provider);
    const additionalInfo = getAdditionalUserInfo(cred);
    const isNewUser = Boolean(additionalInfo?.isNewUser);

    if (existingOnly && isNewUser) {
      const attemptedEmail = cred.user.email || additionalInfo?.profile?.email;
      const cleanEmail =
        typeof attemptedEmail === 'string' ? attemptedEmail.trim() : '';
      await deleteUser(cred.user).catch(async () => {
        await signOut(auth).catch(() => {});
      });
      await signOut(auth).catch(() => {});
      const emailPart = cleanEmail ? ` (${cleanEmail})` : '';
      throw new AuthActionError(
        `No existing Terra Daily account was found for that ${providerLabel} email${emailPart}. Create your account with Email & Password first, complete onboarding, and verify your email so ${providerLabel} sign-in works next time.`,
        'auth/account-not-found',
        cleanEmail || undefined
      );
    }

    return { credential: cred, isNewUser };
  } catch (err) {
    if (err instanceof AuthActionError) {
      throw err;
    }
    throw toAuthError(err, providerLabel);
  } finally {
    if (existingOnly) {
      resolveGate();
      strictAuthCheckPromise = null;
    }
  }
}

export async function checkAuthRedirectResult(): Promise<UserCredential | null> {
  try {
    return await getRedirectResult(auth);
  } catch (err) {
    throw toAuthError(err, 'Google');
  }
}

export async function ensureFreshVerifiedToken(
  targetUser: User | null = auth.currentUser,
  options?: { forceRefresh?: boolean }
): Promise<boolean> {
  if (!targetUser) return false;
  if (!targetUser.emailVerified || options?.forceRefresh) {
    await targetUser.reload().catch(() => {});
  }
  if (!targetUser.emailVerified) return false;
  let needsRefresh = Boolean(options?.forceRefresh);
  if (!needsRefresh) {
    const tokenRes = await targetUser.getIdTokenResult(false).catch(() => null);
    const expiresAtMs = tokenRes?.expirationTime
      ? Date.parse(tokenRes.expirationTime)
      : 0;
    if (
      !tokenRes ||
      tokenRes.claims.email_verified !== true ||
      !expiresAtMs ||
      expiresAtMs - Date.now() < 60_000
    ) {
      needsRefresh = true;
    }
  }
  if (needsRefresh) {
    try {
      await targetUser.getIdToken(true);
    } catch {
      return false;
    }
    const refreshedRes = await targetUser.getIdTokenResult(false).catch(() => null);
    return refreshedRes?.claims.email_verified === true;
  }
  return true;
}

export async function signInWithGoogle(options?: { existingOnly?: boolean }) {
  return signInWithSmartProvider(googleProvider, 'Google', options);
}

export async function signInWithApple(options?: { existingOnly?: boolean }) {
  return signInWithSmartProvider(appleProvider, 'Apple', options);
}

export interface EmailSignUpResult {
  credential: UserCredential;
  verificationEmailSent: boolean;
  verificationError: string | null;
}

export async function signUpWithEmailAccount(params: {
  email: string;
  password: string;
  displayName?: string;
  skipVerificationEmail?: boolean;
}): Promise<EmailSignUpResult> {
  let cred: UserCredential;
  try {
    cred = await createUserWithEmailAndPassword(
      auth,
      params.email.trim(),
      params.password
    );
    const cleanName = params.displayName?.trim().slice(0, 64) || '';
    if (cleanName) {
      await updateProfile(cred.user, { displayName: cleanName });
    }
  } catch (err) {
    throw toAuthError(err, 'Email');
  }

  let verificationEmailSent = false;
  let verificationError: string | null = null;
  if (!params.skipVerificationEmail) {
    if (!cred.user.emailVerified) {
      try {
        await sendEmailVerification(cred.user);
        verificationEmailSent = true;
      } catch (sendErr) {
        verificationError = formatFirebaseAuthError(sendErr, 'Email');
      }
    } else {
      verificationEmailSent = true;
    }
  }

  return {
    credential: cred,
    verificationEmailSent,
    verificationError,
  };
}

export async function signInWithEmailAccount(params: {
  email: string;
  password: string;
}): Promise<UserCredential> {
  try {
    return await signInWithEmailAndPassword(
      auth,
      params.email.trim(),
      params.password
    );
  } catch (err) {
    throw toAuthError(err, 'Email');
  }
}

export async function updateAuthDisplayName(displayName: string): Promise<void> {
  if (!auth.currentUser) return;
  const cleanName = displayName.trim().slice(0, 64);
  await updateProfile(auth.currentUser, { displayName: cleanName || null });
}

export interface ResendVerificationResult {
  alreadyVerified: boolean;
  sentTo: string | null;
}

export async function resendVerificationEmail(): Promise<ResendVerificationResult> {
  if (!auth.currentUser) {
    throw new AuthActionError(
      'Please sign in first before requesting a verification email.',
      'auth/no-current-user'
    );
  }
  await auth.currentUser.reload().catch(() => {});
  if (auth.currentUser.emailVerified) {
    await auth.currentUser.getIdToken(true).catch(() => {});
    return {
      alreadyVerified: true,
      sentTo: auth.currentUser.email ?? null,
    };
  }
  try {
    await sendEmailVerification(auth.currentUser);
    return {
      alreadyVerified: false,
      sentTo: auth.currentUser.email ?? null,
    };
  } catch (err) {
    throw toAuthError(err, 'Email');
  }
}

export async function reloadCurrentUser(): Promise<boolean> {
  if (!auth.currentUser) return false;
  await auth.currentUser.reload();
  // Force-refresh JWT so updated email_verified claim reaches Firestore Rules immediately
  await auth.currentUser.getIdToken(true).catch(() => {});
  return Boolean(auth.currentUser.emailVerified);
}

export async function updateUserEmailWithVerification(
  newEmail: string
): Promise<void> {
  if (!auth.currentUser) {
    throw new AuthActionError(
      'Please sign in before updating your account email.',
      'auth/no-current-user'
    );
  }
  const cleanEmail = newEmail.trim();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new AuthActionError('Please enter a valid email address.', 'auth/invalid-email');
  }
  try {
    await verifyBeforeUpdateEmail(auth.currentUser, cleanEmail);
  } catch (err) {
    throw toAuthError(err, 'Email');
  }
}

export async function deleteCurrentAuthAccount(): Promise<void> {
  if (!auth.currentUser) return;
  try {
    await deleteUser(auth.currentUser);
  } catch (err) {
    throw toAuthError(err, 'Email');
  }
}

export function userHasPasswordProvider(
  targetUser: User | null = auth.currentUser
): boolean {
  if (!targetUser) return false;
  return targetUser.providerData.some((p) => p.providerId === 'password');
}

export function formatUserProviderLabel(
  targetUser: User | null | undefined
): string {
  if (!targetUser) return 'Local Device';
  const ids = new Set(targetUser.providerData.map((p) => p.providerId));
  const hasPassword = ids.has('password');
  if (ids.has('google.com')) {
    return hasPassword ? 'Google Account + Password' : 'Google Account';
  }
  if (ids.has('apple.com')) {
    return hasPassword ? 'Apple ID + Password' : 'Apple ID';
  }
  if (hasPassword) return 'Email & Password';
  return 'Cloud Account';
}

export async function setOrUpdateAccountPassword(
  newPassword: string
): Promise<'linked' | 'updated'> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new AuthActionError(
      'Please sign in first before creating or changing a password.',
      'auth/no-current-user'
    );
  }
  if (newPassword.length < 6) {
    throw new AuthActionError(
      'Password must be at least 6 characters.',
      'auth/weak-password'
    );
  }

  await currentUser.reload().catch(() => {});

  if (!userHasPasswordProvider(currentUser)) {
    const email = currentUser.email?.trim();
    if (!email) {
      throw new AuthActionError(
        'No email address is attached to this login yet. Update your account email above first before creating a password.',
        'auth/missing-email'
      );
    }
    try {
      const credential = EmailAuthProvider.credential(email, newPassword);
      await linkWithCredential(currentUser, credential);
      await currentUser.reload().catch(() => {});
      await currentUser.getIdToken(true).catch(() => {});
      return 'linked';
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/provider-already-linked') {
        try {
          await updatePassword(currentUser, newPassword);
          return 'updated';
        } catch (updateErr) {
          throw toAuthError(updateErr, 'Email');
        }
      }
      throw toAuthError(err, 'Email');
    }
  }

  try {
    await updatePassword(currentUser, newPassword);
    return 'updated';
  } catch (err) {
    throw toAuthError(err, 'Email');
  }
}

export async function requestPasswordReset(email: string): Promise<void> {
  try {
    await sendPasswordResetEmail(auth, email.trim());
  } catch (err) {
    throw toAuthError(err, 'Email');
  }
}

export async function signOutUser() {
  return signOut(auth);
}

export class SageAuthRequiredError extends Error {
  reason: 'signin' | 'unverified';
  constructor(reason: 'signin' | 'unverified', message: string) {
    super(message);
    this.name = 'SageAuthRequiredError';
    this.reason = reason;
  }
}

function withClientTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = window.setTimeout(() => reject(new Error('timeout')), timeoutMs);
    promise.then(
      (val) => {
        window.clearTimeout(id);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(id);
        reject(err);
      }
    );
  });
}

export async function getSageAuthHeaders(
  forceRefresh = false
): Promise<Record<string, string>> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new SageAuthRequiredError(
      'signin',
      'Please sign in to your Terra Daily account to use Sage AI.'
    );
  }

  let shouldForceRefresh = forceRefresh;
  if (!currentUser.emailVerified || forceRefresh) {
    await withClientTimeout(currentUser.reload(), 3200).catch(() => {});
    if (!currentUser.emailVerified) {
      throw new SageAuthRequiredError(
        'unverified',
        'Please verify your email address in Cloud Sync / Settings before using Sage AI.'
      );
    }
    shouldForceRefresh = true;
  }

  if (!shouldForceRefresh) {
    const tokenRes = await currentUser.getIdTokenResult(false).catch(() => null);
    const expiresAtMs = tokenRes?.expirationTime
      ? Date.parse(tokenRes.expirationTime)
      : 0;
    if (
      !tokenRes ||
      tokenRes.claims.email_verified !== true ||
      !expiresAtMs ||
      expiresAtMs - Date.now() < 60_000
    ) {
      shouldForceRefresh = true;
    }
  }

  const idToken = (
    await withClientTimeout(
      currentUser.getIdToken(shouldForceRefresh),
      4500
    ).catch(() => currentUser.getIdToken(false))
  ).trim();

  if (!idToken) {
    throw new SageAuthRequiredError(
      'signin',
      'Your sign-in session could not be read. Please sign in again to use Sage AI.'
    );
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${idToken}`,
  };

  if (appCheck) {
    try {
      const appCheckResult = await withClientTimeout(
        getToken(appCheck, shouldForceRefresh),
        2000
      );
      const cleanAppCheck = appCheckResult?.token?.trim();
      if (cleanAppCheck) {
        headers['X-Firebase-AppCheck'] = cleanAppCheck;
      }
    } catch {
      // Allow verified user calls if App Check token fetch fails transiently
    }
  }

  return headers;
}

export const firebaseProjectInfo = {
  projectId: firebaseConfig.projectId,
  authDomain: firebaseConfig.authDomain,
  databaseId: firebaseConfig.firestoreDatabaseId,
  appCheckConfigured: isAppCheckConfigured,
};
