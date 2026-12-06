import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  CategoryBudget,
  DEFAULT_CATEGORIES,
  DEFAULT_WALLETS,
  FamilyWorkspace,
  formatIDR,
  getCurrentMonthKey,
  getTodayISO,
  HistoryAction,
  RoutineBill,
  TransactionKind,
  TransactionRecord,
  TransactionSource,
  TransactionType,
} from '../types/finance';

function clampStr(value: string, maxLen: number, fallback = ''): string {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function clampOptionalStr(value: string, maxLen: number): string {
  return (value ?? '').trim().slice(0, maxLen);
}

function clampNumber(value: number, min: number, max = 1_000_000_000_000): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function generateId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function buildHistoryPayload(params: {
  familyId: string;
  action: HistoryAction;
  entityType: 'transaction' | 'routine';
  targetId: string;
  txDate: string;
  category: string;
  description: string;
  amount: number;
  wallet: string;
  source: TransactionSource;
  actorName: string;
  detail: string;
  uid: string;
}) {
  return {
    familyId: params.familyId,
    action: params.action,
    entityType: params.entityType,
    targetId: clampOptionalStr(params.targetId, 128),
    txDate: clampOptionalStr(params.txDate, 10),
    category: clampStr(params.category, 50, 'Lainnya'),
    description: clampStr(params.description, 200, 'Aktivitas Kas'),
    amount: clampNumber(params.amount, 0),
    wallet: clampOptionalStr(params.wallet, 40),
    source: params.source,
    actorName: clampStr(params.actorName, 60, 'Keluarga'),
    detail: clampOptionalStr(params.detail, 300),
    createdBy: params.uid,
    createdAt: serverTimestamp(),
  };
}

export async function ensureDefaultFamilyForUser(
  uid: string,
  displayName: string,
  requestedFamilyId?: string | null
): Promise<FamilyWorkspace | null> {
  // 1. If a specific familyId is requested (e.g. from a Quick Input Link), try fetching it first
  if (requestedFamilyId && /^[a-zA-Z0-9_-]{1,128}$/.test(requestedFamilyId)) {
    const famPath = `families/${requestedFamilyId}`;
    try {
      const snap = await getDoc(doc(db, 'families', requestedFamilyId));
      if (snap.exists()) {
        const data = snap.data() as Omit<FamilyWorkspace, 'id'>;
        return { id: snap.id, ...data };
      }
    } catch (error) {
      // If user is not authorized for the requested familyId, let caller handle cleanly or fall back
      console.warn('Cannot access requested familyId:', requestedFamilyId, error);
    }
  }

  // 2. Check user preference doc for activeFamilyId
  const userPath = `users/${uid}`;
  try {
    const userSnap = await getDoc(doc(db, 'users', uid));
    if (userSnap.exists()) {
      const pref = userSnap.data();
      if (pref.activeFamilyId) {
        try {
          const famSnap = await getDoc(doc(db, 'families', pref.activeFamilyId));
          if (famSnap.exists()) {
            const data = famSnap.data() as Omit<FamilyWorkspace, 'id'>;
            let categories = data.categories;
            if (
              data.ownerId === uid &&
              categories.includes('Pendidikan & Anak') &&
              !categories.includes('Tabungan & Investasi')
            ) {
              categories = DEFAULT_CATEGORIES;
              await updateDoc(doc(db, 'families', famSnap.id), {
                categories,
                updatedAt: serverTimestamp(),
              });
            }
            return { id: famSnap.id, ...data, categories };
          }
        } catch {
          // Proceed to query families
        }
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  // 3. Query families where user is in memberUids
  const familiesPath = 'families';
  try {
    const qMember = query(
      collection(db, familiesPath),
      where('memberUids', 'array-contains', uid),
      limit(10)
    );
    const memberSnap = await getDocs(qMember);
    if (!memberSnap.empty) {
      const first = memberSnap.docs[0];
      const data = first.data() as Omit<FamilyWorkspace, 'id'>;
      let categories = data.categories;
      if (
        data.ownerId === uid &&
        categories.includes('Pendidikan & Anak') &&
        !categories.includes('Tabungan & Investasi')
      ) {
        categories = DEFAULT_CATEGORIES;
        await updateDoc(doc(db, 'families', first.id), {
          categories,
          updatedAt: serverTimestamp(),
        });
      }
      await setDoc(doc(db, 'users', uid), {
        uid,
        displayName: clampStr(displayName, 60, 'Anggota Keluarga'),
        activeFamilyId: first.id,
        updatedAt: serverTimestamp(),
      });
      return { id: first.id, ...data, categories };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, familiesPath);
  }

  // 4. Query families where user's verified email is invited
  const email = auth.currentUser?.email?.toLowerCase();
  if (email) {
    try {
      const qInvited = query(
        collection(db, familiesPath),
        where('invitedEmails', 'array-contains', email),
        limit(10)
      );
      const invitedSnap = await getDocs(qInvited);
      if (!invitedSnap.empty) {
        const first = invitedSnap.docs[0];
        await setDoc(doc(db, 'users', uid), {
          uid,
          displayName: clampStr(displayName, 60, 'Anggota Keluarga'),
          activeFamilyId: first.id,
          updatedAt: serverTimestamp(),
        });
        return { id: first.id, ...(first.data() as Omit<FamilyWorkspace, 'id'>) };
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, familiesPath);
    }
  }

  // 5. Auto-create first default Family Workspace for new user
  const newFamilyId = generateId('fam');
  const familyName = clampStr(`Keuangan ${displayName.split(' ')[0] || 'Keluarga'}`, 80, 'Keuangan Keluarga');
  const familyPayload = {
    name: familyName,
    ownerId: uid,
    memberUids: [uid],
    invitedEmails: [] as string[],
    monthlyBudget: 10_000_000,
    wallets: DEFAULT_WALLETS,
    categories: DEFAULT_CATEGORIES,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'families', newFamilyId), familyPayload);
    batch.set(doc(db, 'users', uid), {
      uid,
      displayName: clampStr(displayName, 60, 'Anggota Keluarga'),
      activeFamilyId: newFamilyId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    return {
      id: newFamilyId,
      name: familyPayload.name,
      ownerId: uid,
      memberUids: [uid],
      invitedEmails: [],
      monthlyBudget: familyPayload.monthlyBudget,
      wallets: familyPayload.wallets,
      categories: familyPayload.categories,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `families/${newFamilyId}`);
  }
}

export async function listAccessibleFamilies(uid: string, email?: string | null): Promise<FamilyWorkspace[]> {
  const results = new Map<string, FamilyWorkspace>();
  try {
    const q1 = query(
      collection(db, 'families'),
      where('memberUids', 'array-contains', uid),
      limit(10)
    );
    const snap1 = await getDocs(q1);
    snap1.forEach((d) => results.set(d.id, { id: d.id, ...(d.data() as Omit<FamilyWorkspace, 'id'>) }));

    if (email) {
      const q2 = query(
        collection(db, 'families'),
        where('invitedEmails', 'array-contains', email.toLowerCase()),
        limit(10)
      );
      const snap2 = await getDocs(q2);
      snap2.forEach((d) => results.set(d.id, { id: d.id, ...(d.data() as Omit<FamilyWorkspace, 'id'>) }));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'families');
  }
  return Array.from(results.values());
}

export async function setActiveFamilyPreference(uid: string, displayName: string, familyId: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await setDoc(doc(db, 'users', uid), {
      uid,
      displayName: clampStr(displayName, 60, 'Anggota Keluarga'),
      activeFamilyId: familyId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateFamilySettings(
  familyId: string,
  updates: {
    name?: string;
    monthlyBudget?: number;
    wallets?: string[];
    categories?: string[];
    invitedEmails?: string[];
    googleSheetId?: string;
    googleSheetName?: string;
    googleSheetTab?: string;
  }
): Promise<void> {
  const path = `families/${familyId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.name !== undefined) {
    payload.name = clampStr(updates.name, 80, 'Keuangan Keluarga');
  }
  if (updates.monthlyBudget !== undefined) {
    payload.monthlyBudget = clampNumber(updates.monthlyBudget, 0);
  }
  if (updates.wallets !== undefined) {
    const cleaned = updates.wallets
      .map((w) => clampStr(w, 40))
      .filter(Boolean)
      .slice(0, 12);
    payload.wallets = cleaned.length > 0 ? cleaned : DEFAULT_WALLETS;
  }
  if (updates.categories !== undefined) {
    const cleaned = updates.categories
      .map((c) => clampStr(c, 50))
      .filter(Boolean)
      .slice(0, 20);
    payload.categories = cleaned.length > 0 ? cleaned : DEFAULT_CATEGORIES;
  }
  if (updates.invitedEmails !== undefined) {
    payload.invitedEmails = Array.from(
      new Set(
        updates.invitedEmails
          .map((e) => e.trim().toLowerCase())
          .filter((e) => e.length >= 3 && e.length <= 120 && e.includes('@'))
      )
    ).slice(0, 10);
  }
  if (updates.googleSheetId !== undefined) {
    payload.googleSheetId = clampOptionalStr(updates.googleSheetId, 128);
  }
  if (updates.googleSheetName !== undefined) {
    payload.googleSheetName = clampOptionalStr(updates.googleSheetName, 120);
  }
  if (updates.googleSheetTab !== undefined) {
    payload.googleSheetTab = clampOptionalStr(updates.googleSheetTab, 80);
  }

  try {
    await updateDoc(doc(db, 'families', familyId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface CreateTransactionInput {
  familyId: string;
  date: string;
  type: TransactionType;
  kind: TransactionKind;
  category: string;
  description: string;
  amount: number;
  wallet: string;
  memberName: string;
  routineId?: string;
  source: TransactionSource;
  notes?: string;
}

export async function addTransaction(input: CreateTransactionInput): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Pengguna belum login.');
  const txId = generateId('tx');
  const histId = generateId('his');
  const path = `families/${input.familyId}/transactions/${txId}`;

  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : getTodayISO();
  const safeAmount = clampNumber(input.amount, 1);
  const safeCategory = clampStr(input.category, 50, 'Lainnya');
  const safeDescription = clampStr(input.description, 160, 'Transaksi');
  const safeWallet = clampStr(input.wallet, 40, 'BCA');
  const safeMember = clampStr(input.memberName, 60, 'Keluarga');

  const payload = {
    familyId: input.familyId,
    date: safeDate,
    type: input.type,
    kind: input.kind,
    category: safeCategory,
    description: safeDescription,
    amount: safeAmount,
    wallet: safeWallet,
    memberName: safeMember,
    routineId: clampOptionalStr(input.routineId ?? '', 128),
    source: input.source,
    notes: clampOptionalStr(input.notes ?? '', 300),
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const historyPayload = buildHistoryPayload({
    familyId: input.familyId,
    action: 'create',
    entityType: 'transaction',
    targetId: txId,
    txDate: safeDate,
    category: safeCategory,
    description: safeDescription,
    amount: safeAmount,
    wallet: safeWallet,
    source: input.source,
    actorName: safeMember,
    detail: `${input.kind === 'income' ? 'Pemasukan' : input.kind === 'routine' ? 'Pengeluaran Rutin' : 'Pengeluaran Harian'} dicatat sebesar ${formatIDR(safeAmount)}`,
    uid,
  });

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'families', input.familyId, 'transactions', txId), payload);
    batch.set(doc(db, 'families', input.familyId, 'history', histId), historyPayload);
    await batch.commit();
    return txId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTransactionRow(
  familyId: string,
  txId: string,
  updates: Partial<{
    date: string;
    type: TransactionType;
    kind: TransactionKind;
    category: string;
    description: string;
    amount: number;
    wallet: string;
    memberName: string;
    routineId: string;
    notes: string;
  }>,
  previousRow?: TransactionRecord,
  actorName?: string
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Pengguna belum login.');
  const path = `families/${familyId}/transactions/${txId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.date !== undefined) {
    payload.date = /^\d{4}-\d{2}-\d{2}$/.test(updates.date) ? updates.date : getTodayISO();
  }
  if (updates.type !== undefined) payload.type = updates.type;
  if (updates.kind !== undefined) payload.kind = updates.kind;
  if (updates.category !== undefined) payload.category = clampStr(updates.category, 50, 'Lainnya');
  if (updates.description !== undefined) payload.description = clampStr(updates.description, 160, 'Transaksi');
  if (updates.amount !== undefined) payload.amount = clampNumber(updates.amount, 1);
  if (updates.wallet !== undefined) payload.wallet = clampStr(updates.wallet, 40, 'BCA');
  if (updates.memberName !== undefined) payload.memberName = clampStr(updates.memberName, 60, 'Keluarga');
  if (updates.routineId !== undefined) payload.routineId = clampOptionalStr(updates.routineId, 128);
  if (updates.notes !== undefined) payload.notes = clampOptionalStr(updates.notes, 300);

  const histId = generateId('his');
  const nextAmount = updates.amount !== undefined ? clampNumber(updates.amount, 1) : previousRow?.amount ?? 0;
  const changes: string[] = [];
  if (previousRow) {
    if (updates.amount !== undefined && nextAmount !== previousRow.amount) {
      changes.push(`Nominal ${formatIDR(previousRow.amount)} -> ${formatIDR(nextAmount)}`);
    }
    if (updates.category !== undefined && updates.category !== previousRow.category) {
      changes.push(`Kategori ${previousRow.category} -> ${updates.category}`);
    }
    if (updates.description !== undefined && updates.description.trim() !== previousRow.description) {
      changes.push(`Deskripsi diubah`);
    }
    if (updates.date !== undefined && updates.date !== previousRow.date) {
      changes.push(`Tanggal ${previousRow.date} -> ${updates.date}`);
    }
  }

  const historyPayload = buildHistoryPayload({
    familyId,
    action: 'update',
    entityType: 'transaction',
    targetId: txId,
    txDate: (payload.date as string | undefined) ?? previousRow?.date ?? getTodayISO(),
    category: (payload.category as string | undefined) ?? previousRow?.category ?? 'Lainnya',
    description: (payload.description as string | undefined) ?? previousRow?.description ?? 'Transaksi',
    amount: nextAmount,
    wallet: (payload.wallet as string | undefined) ?? previousRow?.wallet ?? 'BCA',
    source: 'web',
    actorName: actorName ?? auth.currentUser?.displayName ?? previousRow?.memberName ?? 'Keluarga',
    detail: changes.length > 0 ? changes.join(' · ') : 'Data transaksi diperbarui',
    uid,
  });

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'families', familyId, 'transactions', txId), payload);
    batch.set(doc(db, 'families', familyId, 'history', histId), historyPayload);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTransactionRow(
  familyId: string,
  txId: string,
  deletedRow?: TransactionRecord,
  actorName?: string
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Pengguna belum login.');
  const path = `families/${familyId}/transactions/${txId}`;
  const histId = generateId('his');

  const historyPayload = buildHistoryPayload({
    familyId,
    action: 'delete',
    entityType: 'transaction',
    targetId: txId,
    txDate: deletedRow?.date ?? getTodayISO(),
    category: deletedRow?.category ?? 'Lainnya',
    description: deletedRow?.description ?? 'Transaksi dihapus',
    amount: deletedRow?.amount ?? 0,
    wallet: deletedRow?.wallet ?? '',
    source: 'web',
    actorName: actorName ?? auth.currentUser?.displayName ?? deletedRow?.memberName ?? 'Keluarga',
    detail: deletedRow
      ? `Menghapus baris ${deletedRow.description} (${formatIDR(deletedRow.amount)})`
      : 'Menghapus catatan transaksi',
    uid,
  });

  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'families', familyId, 'transactions', txId));
    batch.set(doc(db, 'families', familyId, 'history', histId), historyPayload);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function batchImportTransactions(
  familyId: string,
  rows: Omit<CreateTransactionInput, 'familyId' | 'source'>[]
): Promise<number> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Pengguna belum login.');
  const limited = rows.slice(0, 100);
  if (limited.length === 0) return 0;

  let totalAmount = 0;
  const batch = writeBatch(db);
  limited.forEach((row) => {
    const txId = generateId('tx');
    const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(row.date) ? row.date : getTodayISO();
    const safeAmt = clampNumber(row.amount, 1);
    totalAmount += safeAmt;
    batch.set(doc(db, 'families', familyId, 'transactions', txId), {
      familyId,
      date: safeDate,
      type: row.type,
      kind: row.kind,
      category: clampStr(row.category, 50, 'Lainnya'),
      description: clampStr(row.description, 160, 'Impor Spreadsheet'),
      amount: safeAmt,
      wallet: clampStr(row.wallet, 40, 'BCA'),
      memberName: clampStr(row.memberName, 60, 'Keluarga'),
      routineId: '',
      source: 'import',
      notes: clampOptionalStr(row.notes ?? '', 300),
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  const histId = generateId('his');
  batch.set(
    doc(db, 'families', familyId, 'history', histId),
    buildHistoryPayload({
      familyId,
      action: 'import',
      entityType: 'transaction',
      targetId: histId,
      txDate: limited[0].date,
      category: 'Impor Spreadsheet',
      description: `Impor ${limited.length} baris transaksi`,
      amount: totalAmount,
      wallet: limited[0].wallet || 'BCA',
      source: 'import',
      actorName: limited[0].memberName || auth.currentUser?.displayName || 'Keluarga',
      detail: `${limited.length} baris diimpor sekaligus dari Spreadsheet / CSV`,
      uid,
    })
  );

  try {
    await batch.commit();
    return limited.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `families/${familyId}/transactions`);
  }
}

export async function addRoutineBill(input: {
  familyId: string;
  title: string;
  category: string;
  estimatedAmount: number;
  dueDay: number;
  wallet: string;
}): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Pengguna belum login.');
  const routineId = generateId('rt');
  const path = `families/${input.familyId}/routines/${routineId}`;

  try {
    await setDoc(doc(db, 'families', input.familyId, 'routines', routineId), {
      familyId: input.familyId,
      title: clampStr(input.title, 80, 'Tagihan Rutin'),
      category: clampStr(input.category, 50, 'Rumah Tangga'),
      estimatedAmount: clampNumber(input.estimatedAmount, 0),
      dueDay: Math.min(31, Math.max(1, Math.round(input.dueDay || 1))),
      wallet: clampStr(input.wallet, 40, 'BCA'),
      isActive: true,
      lastPaidMonth: '',
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return routineId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function payRoutineBillAndLog(
  routine: RoutineBill,
  actualAmount: number,
  date: string,
  memberName: string
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Pengguna belum login.');

  const txId = generateId('tx');
  const histId = generateId('his');
  const safeAmt = clampNumber(actualAmount, 1);
  const safeMember = clampStr(memberName, 60, 'Keluarga');
  const monthKey = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.slice(0, 7) : getCurrentMonthKey();

  const batch = writeBatch(db);
  batch.set(doc(db, 'families', routine.familyId, 'transactions', txId), {
    familyId: routine.familyId,
    date,
    type: 'expense',
    kind: 'routine',
    category: routine.category,
    description: `Rutin: ${routine.title}`,
    amount: safeAmt,
    wallet: routine.wallet,
    memberName: safeMember,
    routineId: routine.id,
    source: 'routine_auto',
    notes: `Pembayaran tagihan rutin tgl jatuh tempo ${routine.dueDay}`,
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'families', routine.familyId, 'routines', routine.id), {
    lastPaidMonth: monthKey,
    updatedAt: serverTimestamp(),
  });

  batch.set(
    doc(db, 'families', routine.familyId, 'history', histId),
    buildHistoryPayload({
      familyId: routine.familyId,
      action: 'routine_pay',
      entityType: 'routine',
      targetId: routine.id,
      txDate: date,
      category: routine.category,
      description: `Pelunasan Rutin: ${routine.title}`,
      amount: safeAmt,
      wallet: routine.wallet,
      source: 'routine_auto',
      actorName: safeMember,
      detail: `Tagihan rutin bulan ${monthKey} dibayar sebesar ${formatIDR(safeAmt)}`,
      uid,
    })
  );

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `families/${routine.familyId}/routines/${routine.id}`);
  }
}

export async function updateRoutineBill(
  familyId: string,
  routineId: string,
  updates: Partial<{
    title: string;
    category: string;
    estimatedAmount: number;
    dueDay: number;
    wallet: string;
    isActive: boolean;
    lastPaidMonth: string;
  }>
): Promise<void> {
  const path = `families/${familyId}/routines/${routineId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.title !== undefined) payload.title = clampStr(updates.title, 80, 'Tagihan');
  if (updates.category !== undefined) payload.category = clampStr(updates.category, 50, 'Rumah Tangga');
  if (updates.estimatedAmount !== undefined) payload.estimatedAmount = clampNumber(updates.estimatedAmount, 0);
  if (updates.dueDay !== undefined) payload.dueDay = Math.min(31, Math.max(1, Math.round(updates.dueDay)));
  if (updates.wallet !== undefined) payload.wallet = clampStr(updates.wallet, 40, 'BCA');
  if (updates.isActive !== undefined) payload.isActive = Boolean(updates.isActive);
  if (updates.lastPaidMonth !== undefined) payload.lastPaidMonth = clampOptionalStr(updates.lastPaidMonth, 7);

  try {
    await updateDoc(doc(db, 'families', familyId, 'routines', routineId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteRoutineBill(familyId: string, routineId: string): Promise<void> {
  const path = `families/${familyId}/routines/${routineId}`;
  try {
    await deleteDoc(doc(db, 'families', familyId, 'routines', routineId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function upsertCategoryBudget(
  familyId: string,
  category: string,
  monthlyLimit: number,
  existingBudget?: CategoryBudget
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Pengguna belum login.');
  const budgetId = existingBudget?.id ?? `bgt_${category.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40)}`;
  const path = `families/${familyId}/budgets/${budgetId}`;

  try {
    if (existingBudget) {
      await updateDoc(doc(db, 'families', familyId, 'budgets', budgetId), {
        category: clampStr(category, 50),
        monthlyLimit: clampNumber(monthlyLimit, 0),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'families', familyId, 'budgets', budgetId), {
        familyId,
        category: clampStr(category, 50),
        monthlyLimit: clampNumber(monthlyLimit, 0),
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function seedStarterFamilySamples(familyId: string, memberName: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Pengguna belum login.');

  const monthKey = getCurrentMonthKey();
  const today = getTodayISO();
  const day1 = `${monthKey}-01`;
  const day3 = `${monthKey}-03`;

  const batch = writeBatch(db);

  // 4 starter routine bills
  const starterRoutines = [
    { title: 'Listrik PLN Token / Pascabayar', category: 'Listrik & Air', estimatedAmount: 650000, dueDay: 10, wallet: 'BCA' },
    { title: 'Internet WiFi Rumah', category: 'Internet & Pulsa', estimatedAmount: 385000, dueDay: 15, wallet: 'BCA' },
    { title: 'Cicilan KPR / Kontrakan', category: 'Cicilan & KPR', estimatedAmount: 3500000, dueDay: 5, wallet: 'Mandiri' },
    { title: 'Setoran Dana Darurat & Emas', category: 'Tabungan & Investasi', estimatedAmount: 1500000, dueDay: 25, wallet: 'Mandiri' },
  ];

  starterRoutines.forEach((rt, idx) => {
    const rtId = generateId(`rt${idx}`);
    batch.set(doc(db, 'families', familyId, 'routines', rtId), {
      familyId,
      title: rt.title,
      category: rt.category,
      estimatedAmount: rt.estimatedAmount,
      dueDay: rt.dueDay,
      wallet: rt.wallet,
      isActive: true,
      lastPaidMonth: '',
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  // 4 starter transactions (1 income + 2 daily expenses + 1 savings/investment)
  const starterTx = [
    {
      date: day1,
      type: 'income' as const,
      kind: 'income' as const,
      category: 'Gaji Utama',
      description: 'Gaji Bulanan Keluarga',
      amount: 14500000,
      wallet: 'BCA',
      notes: 'Pemasukan utama bulan ini',
    },
    {
      date: day3,
      type: 'expense' as const,
      kind: 'daily' as const,
      category: 'Makan & Minum',
      description: 'Makan keluarga & belanja bahan dapur',
      amount: 345000,
      wallet: 'QRIS / Debit',
      notes: 'Makan & masak mingguan',
    },
    {
      date: today,
      type: 'expense' as const,
      kind: 'daily' as const,
      category: 'Transport & BBM',
      description: 'Isi bensin motor & mobil',
      amount: 150000,
      wallet: 'GoPay',
      notes: '',
    },
    {
      date: today,
      type: 'expense' as const,
      kind: 'routine' as const,
      category: 'Tabungan & Investasi',
      description: 'Sisihkan tabungan reksa dana bulanan',
      amount: 1000000,
      wallet: 'Mandiri',
      notes: 'Pos tabungan & investasi',
    },
  ];

  starterTx.forEach((tx, idx) => {
    const txId = generateId(`tx${idx}`);
    batch.set(doc(db, 'families', familyId, 'transactions', txId), {
      familyId,
      date: tx.date,
      type: tx.type,
      kind: tx.kind,
      category: tx.category,
      description: tx.description,
      amount: tx.amount,
      wallet: tx.wallet,
      memberName: clampStr(memberName, 60, 'Keluarga'),
      routineId: '',
      source: 'web',
      notes: tx.notes,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `families/${familyId}`);
  }
}
