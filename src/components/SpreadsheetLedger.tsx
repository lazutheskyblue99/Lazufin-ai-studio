import React, { useMemo, useState } from 'react';
import {
  Check,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { GoogleSheetsSyncModal } from './GoogleSheetsSyncModal';
import { getLinkedSheetConfig } from '../lib/googleSheetsService';
import {
  FamilyWorkspace,
  formatDateShort,
  formatIDR,
  getTodayISO,
  splitFamilyCategories,
  TransactionKind,
  TransactionRecord,
  TransactionType,
} from '../types/finance';
import {
  addTransaction,
  batchImportTransactions,
  deleteTransactionRow,
  updateTransactionRow,
} from '../lib/financeService';

interface SpreadsheetLedgerProps {
  family: FamilyWorkspace;
  selectedMonth: string;
  transactions: TransactionRecord[];
  defaultMemberName: string;
  currentUserUid: string;
  initialCategoryFilter?: string;
}

const SOURCE_LABELS: Record<string, string> = {
  web: 'Web',
  quick_link: 'Link Cepat',
  import: 'Impor CSV',
  routine_auto: 'Tagihan Rutin',
};

function parseImportDateToISO(rawDate: string): string | null {
  const cleaned = rawDate.trim();
  if (!cleaned) return null;

  // Primary format: DD/MM/YYYY or D/M/YYYY (also supports DD-MM-YYYY)
  const dmyMatch = cleaned.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const check = new Date(year, month - 1, day);
      if (
        check.getFullYear() === year &&
        check.getMonth() === month - 1 &&
        check.getDate() === day
      ) {
        return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      }
    }
    return null;
  }

  // Fallback format: YYYY-MM-DD or YYYY/MM/DD
  const ymdMatch = cleaned.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]);
    const day = Number(ymdMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const check = new Date(year, month - 1, day);
      if (
        check.getFullYear() === year &&
        check.getMonth() === month - 1 &&
        check.getDate() === day
      ) {
        return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      }
    }
    return null;
  }

  return null;
}

export const SpreadsheetLedger: React.FC<SpreadsheetLedgerProps> = ({
  family,
  selectedMonth,
  transactions,
  defaultMemberName,
  currentUserUid,
  initialCategoryFilter = '',
}) => {
  const isOwner = family.ownerId === currentUserUid;
  const linkedSheet = getLinkedSheetConfig(family);
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'daily' | 'routine' | 'income'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>(initialCategoryFilter);
  const [walletFilter, setWalletFilter] = useState<string>('');
  const [showAllMonths, setShowAllMonths] = useState(false);

  const { expenseCategories, savingsCategories, incomeCategories } = splitFamilyCategories(
    family.categories
  );

  // Quick inline top-row form (like Google Sheets header entry row)
  const [newDate, setNewDate] = useState(getTodayISO());
  const [newKind, setNewKind] = useState<TransactionKind>('daily');
  const [newCategory, setNewCategory] = useState(expenseCategories[0] ?? 'Makan & Minum');
  const [newDescription, setNewDescription] = useState('');
  const [newWallet, setNewWallet] = useState(family.wallets[0] ?? 'BCA');
  const [newMember, setNewMember] = useState(defaultMemberName);
  const [newAmount, setNewAmount] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [addingRow, setAddingRow] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    date: string;
    kind: TransactionKind;
    category: string;
    description: string;
    wallet: string;
    memberName: string;
    amount: string;
    notes: string;
  } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete confirmation state (no window.confirm)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Paste CSV / TSV import modal
  const [showImportModal, setShowImportModal] = useState(false);
  const [importText, setImportText] = useState('');
  const [importing, setImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);

  // Google Sheets sync modal
  const [showSheetsModal, setShowSheetsModal] = useState(false);
  const [sheetsStatus, setSheetsStatus] = useState<string | null>(null);
  const [pendingSheetsReminder, setPendingSheetsReminder] = useState(false);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((row) => {
      if (!showAllMonths && !row.date.startsWith(selectedMonth)) return false;
      if (kindFilter !== 'all' && row.kind !== kindFilter) return false;
      if (categoryFilter && row.category !== categoryFilter) return false;
      if (walletFilter && row.wallet !== walletFilter) return false;
      if (q) {
        const hay = `${row.description} ${row.category} ${row.wallet} ${row.memberName} ${row.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, selectedMonth, showAllMonths, kindFilter, categoryFilter, walletFilter, search]);

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    filteredRows.forEach((r) => {
      if (r.type === 'income') income += r.amount;
      else expense += r.amount;
    });
    return { income, expense, net: income - expense };
  }, [filteredRows]);

  const handleAddInlineRow = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(newAmount.replace(/[^0-9]/g, ''));
    if (!newDescription.trim() || numericAmount <= 0) return;

    setAddingRow(true);
    try {
      const txType: TransactionType = newKind === 'income' ? 'income' : 'expense';
      await addTransaction({
        familyId: family.id,
        date: newDate,
        type: txType,
        kind: newKind,
        category: newCategory,
        description: newDescription.trim(),
        amount: numericAmount,
        wallet: newWallet,
        memberName: newMember.trim() || defaultMemberName,
        source: 'web',
        notes: newNotes.trim(),
      });
      setNewDescription('');
      setNewAmount('');
      setNewNotes('');
      if (linkedSheet.googleSheetId) {
        setPendingSheetsReminder(true);
      }
    } finally {
      setAddingRow(false);
    }
  };

  const startEdit = (row: TransactionRecord) => {
    setEditingId(row.id);
    setConfirmDeleteId(null);
    setEditDraft({
      date: row.date,
      kind: row.kind,
      category: row.category,
      description: row.description,
      wallet: row.wallet,
      memberName: row.memberName,
      amount: String(row.amount),
      notes: row.notes,
    });
  };

  const handleSaveEdit = async () => {
    if (!editingId || !editDraft) return;
    const amt = Number(editDraft.amount.replace(/[^0-9]/g, ''));
    if (!editDraft.description.trim() || amt <= 0) return;

    const previousRow = transactions.find((r) => r.id === editingId);
    setSavingEdit(true);
    try {
      await updateTransactionRow(
        family.id,
        editingId,
        {
          date: editDraft.date,
          type: editDraft.kind === 'income' ? 'income' : 'expense',
          kind: editDraft.kind,
          category: editDraft.category,
          description: editDraft.description.trim(),
          wallet: editDraft.wallet,
          memberName: editDraft.memberName.trim() || defaultMemberName,
          amount: amt,
          notes: editDraft.notes.trim(),
        },
        previousRow,
        defaultMemberName
      );
      setEditingId(null);
      setEditDraft(null);
      if (linkedSheet.googleSheetId) {
        setPendingSheetsReminder(true);
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (txId: string) => {
    const deletedRow = transactions.find((r) => r.id === txId);
    await deleteTransactionRow(family.id, txId, deletedRow, defaultMemberName);
    setConfirmDeleteId(null);
  };

  const handleExportCSV = () => {
    const header = [
      'Tanggal',
      'Jenis',
      'Kategori',
      'Deskripsi',
      'Rekening',
      'Anggota',
      'Sumber',
      'Nominal',
      'Catatan',
    ];
    const escapeCell = (val: string | number) => {
      const s = String(val ?? '');
      if (s.includes(',') || s.includes('"') || s.includes('\n')) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };
    const lines = [
      header.join(','),
      ...filteredRows.map((r) =>
        [
          r.date,
          r.kind === 'income' ? 'Pemasukan' : r.kind === 'routine' ? 'Rutin' : 'Harian',
          r.category,
          r.description,
          r.wallet,
          r.memberName,
          SOURCE_LABELS[r.source] || r.source,
          r.amount,
          r.notes,
        ]
          .map(escapeCell)
          .join(',')
      ),
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kaskeluarga-${showAllMonths ? 'semua' : selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportSubmit = async () => {
    const lines = importText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const parsed: {
      date: string;
      type: TransactionType;
      kind: TransactionKind;
      category: string;
      description: string;
      amount: number;
      wallet: string;
      memberName: string;
      notes: string;
    }[] = [];

    lines.forEach((line, index) => {
      const cols = line.includes('\t') ? line.split('\t') : line.split(',');
      if (cols.length < 3) return;
      const firstLower = cols[0].toLowerCase();
      if (index === 0 && (firstLower.includes('tanggal') || firstLower.includes('date'))) {
        return; // skip header row
      }
      // Flexible format: Tanggal (DD/MM/YYYY) | Kategori | Deskripsi | Nominal | [Jenis] | [Rekening]
      const rawDate = cols[0].trim();
      const dateMatch = parseImportDateToISO(rawDate);
      if (!dateMatch) return;
      const cat = cols[1]?.trim() || expenseCategories[0] || 'Makan & Minum';
      const desc = cols[2]?.trim() || 'Transaksi Impor';
      const amtRaw = Number((cols[3] ?? '0').replace(/[^0-9]/g, ''));
      if (amtRaw <= 0) return;
      const rawKind = (cols[4] ?? '').trim().toLowerCase();
      const kind: TransactionKind = rawKind.includes('masuk') || rawKind.includes('income')
        ? 'income'
        : rawKind.includes('rutin')
        ? 'routine'
        : 'daily';
      const wallet = cols[5]?.trim() || family.wallets[0] || 'BCA';

      parsed.push({
        date: dateMatch,
        type: kind === 'income' ? 'income' : 'expense',
        kind,
        category: cat,
        description: desc,
        amount: amtRaw,
        wallet,
        memberName: defaultMemberName,
        notes: cols[6]?.trim() || '',
      });
    });

    if (parsed.length === 0) {
      setImportStatus(
        'Format tidak terbaca. Pastikan kolom: Tanggal (DD/MM/YYYY), Kategori, Deskripsi, Nominal.'
      );
      return;
    }

    setImporting(true);
    setImportStatus(null);
    try {
      const count = await batchImportTransactions(family.id, parsed);
      setImportText('');
      setShowImportModal(false);
      setImportStatus(`${count} baris berhasil diimpor.`);
      if (linkedSheet.googleSheetId) {
        setPendingSheetsReminder(true);
      }
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Spreadsheet Toolbar & Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Segmented Filter Control */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'daily', label: 'Harian' },
                { id: 'routine', label: 'Rutin' },
                { id: 'income', label: 'Pemasukan' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setKindFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  kindFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAllMonths((v) => !v)}
              className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showAllMonths
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {showAllMonths ? 'Menampilkan Semua Bulan' : `Khusus ${selectedMonth}`}
            </button>
            <button
              type="button"
              onClick={() => {
                setImportStatus(null);
                setShowImportModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Impor Spreadsheet
            </button>
            <button
              type="button"
              onClick={() => setShowSheetsModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {linkedSheet.googleSheetId ? 'Update Google Sheets' : 'Hubungkan Google Sheets'}
            </button>
            <button
              type="button"
              onClick={handleExportCSV}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Ekspor CSV
            </button>
          </div>
        </div>

        {/* Search + Dropdowns */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari keperluan, catatan, anggota..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
          >
            <option value="">Semua Kategori</option>
            <optgroup label="Pengeluaran">
              {expenseCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </optgroup>
            <optgroup label="Tabungan & Aset">
              {savingsCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </optgroup>
            <optgroup label="Pemasukan">
              {incomeCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </optgroup>
          </select>

          <select
            value={walletFilter}
            onChange={(e) => setWalletFilter(e.target.value)}
            className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
          >
            <option value="">Semua Rekening / Dompet</option>
            {family.wallets.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>

          <div className="flex items-center justify-between px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs">
            <span className="text-slate-500">Total Terfilter ({filteredRows.length})</span>
            <span
              className={`font-mono tabular-nums font-semibold ${
                totals.net >= 0 ? 'text-emerald-700' : 'text-rose-600'
              }`}
            >
              {totals.net >= 0 ? '+' : ''}
              {formatIDR(totals.net)}
            </span>
          </div>
        </div>
      </div>

      {importStatus && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 px-4 py-2.5 rounded-lg text-sm flex items-center justify-between">
          <span>{importStatus}</span>
          <button
            type="button"
            onClick={() => setImportStatus(null)}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {sheetsStatus && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 px-4 py-2.5 rounded-lg text-sm flex items-center justify-between">
          <span>{sheetsStatus}</span>
          <button
            type="button"
            onClick={() => setSheetsStatus(null)}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {pendingSheetsReminder && linkedSheet.googleSheetId && (
        <div className="bg-amber-50 border border-amber-200 text-amber-950 px-4 py-2.5 rounded-lg text-xs flex flex-wrap items-center justify-between gap-2">
          <span>
            Perubahan transaksi tersimpan di kas. Ingin perbarui ke Google Sheets &ldquo;
            {linkedSheet.googleSheetName || 'Spreadsheet'}&rdquo;?
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPendingSheetsReminder(false)}
              className="px-2.5 py-1 text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Nanti
            </button>
            <button
              type="button"
              onClick={() => {
                setPendingSheetsReminder(false);
                setShowSheetsModal(true);
              }}
              className="px-3 py-1.5 font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer whitespace-nowrap"
            >
              Review &amp; Update Sheets
            </button>
          </div>
        </div>
      )}

      {/* Spreadsheet Grid */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[980px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="w-10 px-3 py-2.5 text-center border-r border-slate-200 font-mono">#</th>
                <th className="w-32 px-3 py-2.5 text-left border-r border-slate-200">Tanggal</th>
                <th className="w-28 px-3 py-2.5 text-left border-r border-slate-200">Jenis</th>
                <th className="w-40 px-3 py-2.5 text-left border-r border-slate-200">Kategori</th>
                <th className="px-3 py-2.5 text-left border-r border-slate-200">Deskripsi</th>
                <th className="w-32 px-3 py-2.5 text-left border-r border-slate-200">Rekening</th>
                <th className="w-28 px-3 py-2.5 text-left border-r border-slate-200">Anggota</th>
                <th className="w-36 px-3 py-2.5 text-right border-r border-slate-200">Nominal</th>
                <th className="w-24 px-3 py-2.5 text-left border-r border-slate-200">Sumber</th>
                <th className="w-24 px-3 py-2.5 text-center">Aksi</th>
              </tr>
            </thead>

            {/* Quick Inline Entry Row (Row 0 - Spreadsheet Add Bar) */}
            <tbody>
              <tr className="bg-emerald-50/40 border-b border-slate-200">
                <td className="px-3 py-2 text-center text-xs font-mono text-emerald-700 border-r border-slate-200">
                  +
                </td>
                <td className="px-2 py-1.5 border-r border-slate-200">
                  <input
                    type="date"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-200 rounded focus:outline-none focus:border-emerald-600"
                  />
                </td>
                <td className="px-2 py-1.5 border-r border-slate-200">
                  <select
                    value={newKind}
                    onChange={(e) => {
                      const nextKind = e.target.value as TransactionKind;
                      setNewKind(nextKind);
                      if (nextKind === 'income') {
                        setNewCategory(incomeCategories[0] ?? 'Gaji Utama');
                      } else if (incomeCategories.includes(newCategory)) {
                        setNewCategory(expenseCategories[0] ?? 'Makan & Minum');
                      }
                    }}
                    className="w-full px-2 py-1 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:border-emerald-600"
                  >
                    <option value="daily">Harian</option>
                    <option value="routine">Rutin</option>
                    <option value="income">Pemasukan</option>
                  </select>
                </td>
                <td className="px-2 py-1.5 border-r border-slate-200">
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="w-full px-2 py-1 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:border-emerald-600"
                  >
                    {newKind === 'income' ? (
                      <optgroup label="Pemasukan">
                        {incomeCategories.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </optgroup>
                    ) : (
                      <>
                        <optgroup label="Pengeluaran">
                          {expenseCategories.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Tabungan & Aset">
                          {savingsCategories.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </optgroup>
                      </>
                    )}
                  </select>
                </td>
                <td className="px-2 py-1.5 border-r border-slate-200">
                  <input
                    type="text"
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        void handleAddInlineRow(e);
                      }
                    }}
                    placeholder="Ketik keperluan lalu Enter..."
                    className="w-full px-2 py-1 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:border-emerald-600"
                  />
                </td>
                <td className="px-2 py-1.5 border-r border-slate-200">
                  <select
                    value={newWallet}
                    onChange={(e) => setNewWallet(e.target.value)}
                    className="w-full px-2 py-1 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:border-emerald-600"
                  >
                    {family.wallets.map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-2 py-1.5 border-r border-slate-200">
                  <input
                    type="text"
                    value={newMember}
                    onChange={(e) => setNewMember(e.target.value)}
                    placeholder="Nama"
                    className="w-full px-2 py-1 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:border-emerald-600"
                  />
                </td>
                <td className="px-2 py-1.5 border-r border-slate-200">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={newAmount}
                    onChange={(e) => setNewAmount(e.target.value.replace(/[^0-9]/g, ''))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        void handleAddInlineRow(e);
                      }
                    }}
                    placeholder="Nominal Rp"
                    className="w-full px-2 py-1 text-xs font-mono tabular-nums text-right bg-white border border-slate-200 rounded focus:outline-none focus:border-emerald-600"
                  />
                </td>
                <td className="px-3 py-1.5 text-xs text-slate-400 border-r border-slate-200">
                  Baris Baru
                </td>
                <td className="px-2 py-1.5 text-center">
                  <button
                    type="button"
                    disabled={addingRow || !newDescription.trim() || !newAmount}
                    onClick={handleAddInlineRow}
                    className="inline-flex items-center justify-center gap-1 w-full px-2.5 py-1 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 rounded transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah
                  </button>
                </td>
              </tr>

              {/* Existing Spreadsheet Rows */}
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-6 py-12 text-center text-sm text-slate-500">
                    Tidak ada baris transaksi yang sesuai filter. Gunakan baris hijau di atas atau
                    Link Input Cepat untuk menambah data.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row, idx) => {
                  const isEditing = editingId === row.id && editDraft !== null;
                  const isConfirmingDelete = confirmDeleteId === row.id;

                  if (isEditing && editDraft) {
                    return (
                      <tr key={row.id} className="bg-amber-50/40 border-b border-slate-200">
                        <td className="px-3 py-2 text-center text-xs font-mono tabular-nums text-slate-400 border-r border-slate-100">
                          {idx + 1}
                        </td>
                        <td className="px-2 py-1.5 border-r border-slate-100">
                          <input
                            type="date"
                            value={editDraft.date}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, date: e.target.value })
                            }
                            className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                          />
                        </td>
                        <td className="px-2 py-1.5 border-r border-slate-100">
                          <select
                            value={editDraft.kind}
                            onChange={(e) => {
                              const nextKind = e.target.value as TransactionKind;
                              const nextCat =
                                nextKind === 'income'
                                  ? incomeCategories[0] ?? 'Gaji Utama'
                                  : incomeCategories.includes(editDraft.category)
                                  ? expenseCategories[0] ?? 'Makan & Minum'
                                  : editDraft.category;
                              setEditDraft({
                                ...editDraft,
                                kind: nextKind,
                                category: nextCat,
                              });
                            }}
                            className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded"
                          >
                            <option value="daily">Harian</option>
                            <option value="routine">Rutin</option>
                            <option value="income">Pemasukan</option>
                          </select>
                        </td>
                        <td className="px-2 py-1.5 border-r border-slate-100">
                          <select
                            value={editDraft.category}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, category: e.target.value })
                            }
                            className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded"
                          >
                            {editDraft.kind === 'income' ? (
                              <optgroup label="Pemasukan">
                                {incomeCategories.map((cat) => (
                                  <option key={cat} value={cat}>
                                    {cat}
                                  </option>
                                ))}
                              </optgroup>
                            ) : (
                              <>
                                <optgroup label="Pengeluaran">
                                  {expenseCategories.map((cat) => (
                                    <option key={cat} value={cat}>
                                      {cat}
                                    </option>
                                  ))}
                                </optgroup>
                                <optgroup label="Tabungan & Aset">
                                  {savingsCategories.map((cat) => (
                                    <option key={cat} value={cat}>
                                      {cat}
                                    </option>
                                  ))}
                                </optgroup>
                              </>
                            )}
                          </select>
                        </td>
                        <td className="px-2 py-1.5 border-r border-slate-100">
                          <input
                            type="text"
                            value={editDraft.description}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, description: e.target.value })
                            }
                            className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded"
                          />
                        </td>
                        <td className="px-2 py-1.5 border-r border-slate-100">
                          <select
                            value={editDraft.wallet}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, wallet: e.target.value })
                            }
                            className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded"
                          >
                            {family.wallets.map((w) => (
                              <option key={w} value={w}>
                                {w}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-1.5 border-r border-slate-100">
                          <input
                            type="text"
                            value={editDraft.memberName}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, memberName: e.target.value })
                            }
                            className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded"
                          />
                        </td>
                        <td className="px-2 py-1.5 border-r border-slate-100">
                          <input
                            type="text"
                            inputMode="numeric"
                            value={editDraft.amount}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                amount: e.target.value.replace(/[^0-9]/g, ''),
                              })
                            }
                            className="w-full px-2 py-1 text-xs font-mono tabular-nums text-right bg-white border border-slate-300 rounded"
                          />
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-500 border-r border-slate-100">
                          {SOURCE_LABELS[row.source] || row.source}
                        </td>
                        <td className="px-2 py-1.5 text-center">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={savingEdit}
                              onClick={handleSaveEdit}
                              title="Simpan"
                              className="p-1.5 text-emerald-700 hover:bg-emerald-100 rounded cursor-pointer"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(null);
                                setEditDraft(null);
                              }}
                              title="Batal"
                              className="p-1.5 text-slate-500 hover:bg-slate-200 rounded cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  }

                  return (
                    <tr
                      key={row.id}
                      onDoubleClick={() => startEdit(row)}
                      className="border-b border-slate-100 hover:bg-slate-50/90 transition-colors"
                    >
                      <td className="px-3 py-2.5 text-center text-xs font-mono tabular-nums text-slate-400 border-r border-slate-100">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums text-xs text-slate-700 border-r border-slate-100 whitespace-nowrap">
                        {formatDateShort(row.date)}
                      </td>
                      <td className="px-3 py-2.5 text-xs font-medium border-r border-slate-100 whitespace-nowrap">
                        <span
                          className={
                            row.kind === 'income'
                              ? 'text-emerald-700'
                              : row.kind === 'routine'
                              ? 'text-amber-700'
                              : 'text-slate-700'
                          }
                        >
                          {row.kind === 'income'
                            ? 'Pemasukan'
                            : row.kind === 'routine'
                            ? 'Rutin'
                            : 'Harian'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-700 border-r border-slate-100">
                        {row.category}
                      </td>
                      <td className="px-3 py-2.5 text-slate-900 border-r border-slate-100">
                        <div className="font-medium">{row.description}</div>
                        {row.notes && (
                          <div className="text-xs text-slate-500 mt-0.5 truncate max-w-xs">
                            {row.notes}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-600 border-r border-slate-100 whitespace-nowrap">
                        {row.wallet}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-600 border-r border-slate-100 whitespace-nowrap">
                        {row.memberName}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-mono tabular-nums font-semibold border-r border-slate-100 whitespace-nowrap ${
                          row.type === 'income' ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {row.type === 'income' ? '+' : ''}
                        {formatIDR(row.amount)}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-500 border-r border-slate-100 whitespace-nowrap">
                        {SOURCE_LABELS[row.source] || row.source}
                      </td>
                      <td className="px-2 py-2 text-center whitespace-nowrap">
                        {isConfirmingDelete ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDelete(row.id)}
                              className="px-2 py-1 text-[11px] font-medium text-white bg-rose-600 hover:bg-rose-700 rounded cursor-pointer"
                            >
                              Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-1.5 py-1 text-[11px] text-slate-600 hover:bg-slate-200 rounded cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEdit(row)}
                              title="Edit baris"
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(row.id)}
                              title="Hapus baris"
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>

            {filteredRows.length > 0 && (
              <tfoot>
                <tr className="bg-slate-50 border-t border-slate-200 text-xs font-semibold text-slate-700">
                  <td colSpan={7} className="px-4 py-3 text-right border-r border-slate-200">
                    Pemasukan: <span className="font-mono tabular-nums text-emerald-700">{formatIDR(totals.income)}</span>
                    <span className="mx-2 text-slate-300">|</span>
                    Pengeluaran: <span className="font-mono tabular-nums text-rose-600">{formatIDR(totals.expense)}</span>
                    <span className="mx-2 text-slate-300">|</span>
                    Selisih:
                  </td>
                  <td
                    className={`px-3 py-3 text-right font-mono tabular-nums text-sm border-r border-slate-200 ${
                      totals.net >= 0 ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {totals.net >= 0 ? '+' : ''}
                    {formatIDR(totals.net)}
                  </td>
                  <td colSpan={2} className="px-3 py-3 text-slate-400 font-normal">
                    Klik 2x baris untuk edit
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Import CSV / Paste from Google Sheets Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Impor dari Google Sheets / CSV
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Salin baris dari Google Sheets lalu tempel di bawah (pisahkan dengan Tab atau Koma).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs font-mono text-slate-600">
              Format kolom: Tanggal (DD/MM/YYYY), Kategori, Deskripsi, Nominal, [Harian/Rutin/Masuk], [Rekening]
              <br />
              Contoh: 05/12/2026, Makan &amp; Minum, Makan &amp; bahan masak, 125000, Harian, BCA
            </div>

            <textarea
              rows={7}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="Tempel baris dari spreadsheet Anda di sini..."
              className="w-full p-3 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
            />

            {importStatus && (
              <p className="text-xs text-rose-600">{importStatus}</p>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={importing || !importText.trim()}
                onClick={handleImportSubmit}
                className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 rounded-lg cursor-pointer"
              >
                {importing ? 'Mengimpor...' : 'Impor Baris ke Kas'}
              </button>
            </div>
          </div>
        </div>
      )}

      <GoogleSheetsSyncModal
        isOpen={showSheetsModal}
        onClose={() => setShowSheetsModal(false)}
        family={family}
        isOwner={isOwner}
        transactions={transactions}
        selectedMonth={selectedMonth}
        defaultScope={showAllMonths ? 'all' : 'month'}
        onSynced={(msg) => {
          setSheetsStatus(msg);
          setPendingSheetsReminder(false);
        }}
      />
    </div>
  );
};
