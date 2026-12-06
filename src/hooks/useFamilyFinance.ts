import { useEffect, useState } from 'react';
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import {
  auth,
  clearCachedAccessToken,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  setCachedAccessToken,
} from '../lib/firebase';
import {
  ensureDefaultFamilyForUser,
  listAccessibleFamilies,
  setActiveFamilyPreference,
} from '../lib/financeService';
import {
  CategoryBudget,
  FamilyWorkspace,
  HistoryEntry,
  RoutineBill,
  TransactionRecord,
} from '../types/finance';

export function useFamilyFinance(requestedFamilyId: string | null) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);

  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [family, setFamily] = useState<FamilyWorkspace | null>(null);
  const [accessibleFamilies, setAccessibleFamilies] = useState<FamilyWorkspace[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [routines, setRoutines] = useState<RoutineBill[]>([]);
  const [budgets, setBudgets] = useState<CategoryBudget[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [dataLoading, setDataLoading] = useState(false);

  // 1. Auth State Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (!currentUser) {
        clearCachedAccessToken();
        setFamily(null);
        setAccessibleFamilies([]);
        setTransactions([]);
        setRoutines([]);
        setBudgets([]);
        setHistory([]);
      }
    });
    return unsubscribe;
  }, []);

  // 2. Initialize / Resolve Family Workspace once authenticated
  useEffect(() => {
    if (!authReady || !user) return;
    let cancelled = false;

    async function initWorkspace() {
      setWorkspaceLoading(true);
      try {
        const displayName = user!.displayName || user!.email?.split('@')[0] || 'Keluarga';
        const resolved = await ensureDefaultFamilyForUser(user!.uid, displayName, requestedFamilyId);
        const allFams = await listAccessibleFamilies(user!.uid, user!.email);
        if (!cancelled) {
          setFamily(resolved);
          setAccessibleFamilies(allFams);
        }
      } catch (err) {
        console.error('Failed to resolve workspace:', err);
      } finally {
        if (!cancelled) {
          setWorkspaceLoading(false);
        }
      }
    }

    void initWorkspace();
    return () => {
      cancelled = true;
    };
  }, [authReady, user?.uid, requestedFamilyId]);

  const familyId = family?.id ?? null;

  // 3. Live Firestore Subscriptions (strictly gated on authReady && user && familyId)
  useEffect(() => {
    if (!authReady || !user || !familyId) return;

    setDataLoading(true);
    let txLoaded = false;
    let rtLoaded = false;
    let bgLoaded = false;

    const markLoaded = () => {
      if (txLoaded && rtLoaded && bgLoaded) {
        setDataLoading(false);
      }
    };

    const famDocPath = `families/${familyId}`;
    const unsubFamily = onSnapshot(
      doc(db, 'families', familyId),
      (snapshot) => {
        if (snapshot.exists()) {
          setFamily({ id: snapshot.id, ...(snapshot.data() as Omit<FamilyWorkspace, 'id'>) });
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, famDocPath);
      }
    );

    const txPath = `families/${familyId}/transactions`;
    const txQuery = query(
      collection(db, 'families', familyId, 'transactions'),
      orderBy('date', 'desc'),
      limit(1000)
    );
    const unsubTx = onSnapshot(
      txQuery,
      (snapshot) => {
        const rows: TransactionRecord[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<TransactionRecord, 'id'>),
        }));
        // Secondary sort by createdAt desc for same-day entries
        rows.sort((a, b) => {
          if (a.date !== b.date) return b.date.localeCompare(a.date);
          const ta = a.createdAt?.toMillis?.() ?? 0;
          const tb = b.createdAt?.toMillis?.() ?? 0;
          return tb - ta;
        });
        setTransactions(rows);
        txLoaded = true;
        markLoaded();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, txPath);
      }
    );

    const rtPath = `families/${familyId}/routines`;
    const rtQuery = query(
      collection(db, 'families', familyId, 'routines'),
      orderBy('dueDay', 'asc'),
      limit(100)
    );
    const unsubRt = onSnapshot(
      rtQuery,
      (snapshot) => {
        const rows: RoutineBill[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<RoutineBill, 'id'>),
        }));
        setRoutines(rows);
        rtLoaded = true;
        markLoaded();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, rtPath);
      }
    );

    const bgPath = `families/${familyId}/budgets`;
    const bgQuery = query(collection(db, 'families', familyId, 'budgets'), limit(100));
    const unsubBg = onSnapshot(
      bgQuery,
      (snapshot) => {
        const rows: CategoryBudget[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CategoryBudget, 'id'>),
        }));
        setBudgets(rows);
        bgLoaded = true;
        markLoaded();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, bgPath);
      }
    );

    const histPath = `families/${familyId}/history`;
    const histQuery = query(
      collection(db, 'families', familyId, 'history'),
      orderBy('createdAt', 'desc'),
      limit(200)
    );
    const unsubHist = onSnapshot(
      histQuery,
      (snapshot) => {
        const rows: HistoryEntry[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<HistoryEntry, 'id'>),
        }));
        setHistory(rows);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, histPath);
      }
    );

    return () => {
      unsubFamily();
      unsubTx();
      unsubRt();
      unsubBg();
      unsubHist();
    };
  }, [authReady, user?.uid, familyId]);

  const handleSignIn = async () => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        setCachedAccessToken(credential.accessToken);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal masuk dengan Google.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError('Gagal masuk dengan akun Google. Pastikan popup tidak diblokir browser.');
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    clearCachedAccessToken();
    await signOut(auth);
  };

  const switchFamily = async (targetFamilyId: string) => {
    if (!user) return;
    const found = accessibleFamilies.find((f) => f.id === targetFamilyId);
    if (!found) return;
    setFamily(found);
    const displayName = user.displayName || user.email?.split('@')[0] || 'Keluarga';
    await setActiveFamilyPreference(user.uid, displayName, targetFamilyId);
  };

  return {
    authReady,
    user,
    authError,
    isSigningIn,
    workspaceLoading,
    dataLoading,
    family,
    accessibleFamilies,
    transactions,
    routines,
    budgets,
    history,
    handleSignIn,
    handleSignOut,
    switchFamily,
  };
}
