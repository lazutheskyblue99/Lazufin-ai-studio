import type { Timestamp } from 'firebase/firestore';

export type TransactionType = 'expense' | 'income';
export type TransactionKind = 'daily' | 'routine' | 'income';
export type TransactionSource = 'web' | 'quick_link' | 'import' | 'routine_auto';

export interface FamilyWorkspace {
  id: string;
  name: string;
  ownerId: string;
  memberUids: string[];
  invitedEmails: string[];
  monthlyBudget: number;
  wallets: string[];
  categories: string[];
  googleSheetId?: string;
  googleSheetName?: string;
  googleSheetTab?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface TransactionRecord {
  id: string;
  familyId: string;
  date: string; // YYYY-MM-DD
  type: TransactionType;
  kind: TransactionKind;
  category: string;
  description: string;
  amount: number;
  wallet: string;
  memberName: string;
  routineId: string;
  source: TransactionSource;
  notes: string;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface RoutineBill {
  id: string;
  familyId: string;
  title: string;
  category: string;
  estimatedAmount: number;
  dueDay: number;
  wallet: string;
  isActive: boolean;
  lastPaidMonth: string; // YYYY-MM or ""
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CategoryBudget {
  id: string;
  familyId: string;
  category: string;
  monthlyLimit: number;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface UserPreference {
  uid: string;
  displayName: string;
  activeFamilyId: string;
  updatedAt?: Timestamp | null;
}

export type HistoryAction = 'create' | 'update' | 'delete' | 'import' | 'routine_pay';

export interface HistoryEntry {
  id: string;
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
  createdBy: string;
  createdAt?: Timestamp | null;
}

export const MONTH_SHORT_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

export const EXPENSE_CATEGORIES: string[] = [
  'Makan & Minum',
  'Transport & BBM',
  'Listrik & Air',
  'Internet & Pulsa',
  'Rumah Tangga',
  'Cicilan & KPR',
  'Kesehatan',
  'Sosial & Keluarga',
  'Hiburan & Lainnya',
];

export const SAVINGS_CATEGORIES: string[] = ['Tabungan & Investasi'];

export const INCOME_CATEGORIES: string[] = ['Gaji Utama', 'Pemasukan Tambahan'];

export const DEFAULT_CATEGORIES: string[] = [
  ...EXPENSE_CATEGORIES,
  ...SAVINGS_CATEGORIES,
  ...INCOME_CATEGORIES,
];

export const CATEGORY_DESCRIPTIONS: Record<string, string> = {
  'Makan & Minum':
    'Mencakup pembelian makanan jadi, jajan/kopi, serta bahan belanja dapur saat sesekali memasak',
  'Transport & BBM': 'Bensin, servis kendaraan, parkir, tol, ojek/taksi online',
  'Listrik & Air': 'Token/tagihan PLN dan PDAM',
  'Internet & Pulsa': 'WiFi rumah, paket data, dan pulsa',
  'Rumah Tangga': 'Sabun, deterjen, tisu, gas elpiji, perlengkapan rumah non-makanan',
  'Cicilan & KPR': 'Cicilan rumah, kendaraan, atau pinjaman lainnya',
  Kesehatan: 'Obat-obatan, periksa dokter, vitamin, atau iuran BPJS',
  'Sosial & Keluarga': 'Zakat, sedekah, kondangan, kado, atau bantuan untuk orang tua/keluarga',
  'Hiburan & Lainnya':
    'Jalan-jalan, langganan streaming, belanja pakaian, hobi, atau pengeluaran tak terduga',
  'Tabungan & Investasi':
    'Dana darurat, emas, reksa dana, saham, atau tabungan khusus agar terpisah dari pengeluaran konsumtif',
  'Gaji Utama': 'Gaji bulanan',
  'Pemasukan Tambahan': 'Bonus, THR, hasil usaha sampingan, atau keuntungan investasi',
};

export function splitFamilyCategories(categories: string[]) {
  const incomeSet = new Set(INCOME_CATEGORIES);
  const savingsSet = new Set(SAVINGS_CATEGORIES);

  const expenseCategories: string[] = [];
  const savingsCategories: string[] = [];
  const incomeCategories: string[] = [];

  categories.forEach((cat) => {
    if (incomeSet.has(cat)) {
      incomeCategories.push(cat);
    } else if (savingsSet.has(cat)) {
      savingsCategories.push(cat);
    } else {
      expenseCategories.push(cat);
    }
  });

  // Ensure standard income & savings options always exist if missing from a custom list
  if (savingsCategories.length === 0) {
    savingsCategories.push(...SAVINGS_CATEGORIES);
  }
  if (incomeCategories.length === 0) {
    incomeCategories.push(...INCOME_CATEGORIES);
  }

  return {
    expenseCategories,
    savingsCategories,
    incomeCategories,
    nonIncomeCategories: [...expenseCategories, ...savingsCategories],
  };
}

export const DEFAULT_WALLETS: string[] = [
  'BCA',
  'Mandiri',
  'GoPay',
  'OVO',
  'QRIS / Debit',
  'Tunai',
];

export function formatIDR(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(safe);
}

export function formatCompactIDR(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}Rp ${(abs / 1_000_000_000).toFixed(1)}M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp ${(abs / 1_000_000).toFixed(1)}Jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp ${Math.round(abs / 1_000)}rb`;
  }
  return formatIDR(amount);
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthKey(): string {
  return getTodayISO().slice(0, 7);
}

export function formatMonthLabel(monthKey: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  const [year, month] = monthKey.split('-').map(Number);
  const date = new Date(year, month - 1, 1);
  return new Intl.DateTimeFormat('id-ID', {
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function formatDateShort(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [year, month, day] = dateStr.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatTimestampID(ts?: Timestamp | null): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Baru saja';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(ts.toDate());
}

export function getDayNumber(dateStr: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return 1;
  return Number(dateStr.slice(8, 10));
}

export function getDaysInMonth(monthKey: string): number {
  const [year, month] = monthKey.split('-').map(Number);
  return new Date(year, month, 0).getDate();
}
