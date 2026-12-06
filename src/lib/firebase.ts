import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
const firestoreDatabaseId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-ce7f9916-d241-4fb5-aac0-d28bcc13aded';
export const db = getFirestore(app, firestoreDatabaseId);
export const auth = getAuth(app);

export const WORKSPACE_SCOPES = ['https://www.googleapis.com/auth/spreadsheets'] as const;

export const googleProvider = new GoogleAuthProvider();
WORKSPACE_SCOPES.forEach((scope) => {
  googleProvider.addScope(scope);
});
googleProvider.setCustomParameters({ prompt: 'select_account' });

// In-memory cache ONLY (never stored in localStorage/sessionStorage)
let cachedWorkspaceAccessToken: string | null = null;
const tokenListeners = new Set<(hasToken: boolean) => void>();

export function setCachedAccessToken(token: string | null): void {
  cachedWorkspaceAccessToken = token;
  const ready = Boolean(token);
  tokenListeners.forEach((cb) => cb(ready));
}

export function getCachedAccessToken(): string | null {
  return cachedWorkspaceAccessToken;
}

export function clearCachedAccessToken(): void {
  setCachedAccessToken(null);
}

export function subscribeAccessTokenState(cb: (hasToken: boolean) => void): () => void {
  tokenListeners.add(cb);
  cb(Boolean(cachedWorkspaceAccessToken));
  return () => {
    tokenListeners.delete(cb);
  };
}

export async function requestSheetsAccessToken(forceRefresh = false): Promise<string> {
  if (cachedWorkspaceAccessToken && !forceRefresh) {
    return cachedWorkspaceAccessToken;
  }
  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error(
      'Izin akses Google Sheets belum didapatkan. Silakan pilih akun Google dan setujui izin spreadsheet.'
    );
  }
  setCachedAccessToken(credential.accessToken);
  return credential.accessToken;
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
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
