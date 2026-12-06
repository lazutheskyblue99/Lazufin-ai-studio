import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ExternalLink,
  FileSpreadsheet,
  GripVertical,
  Plus,
  RotateCcw,
  Trash2,
  Users,
} from 'lucide-react';
import {
  CategoryBudget,
  CATEGORY_DESCRIPTIONS,
  DEFAULT_CATEGORIES,
  FamilyWorkspace,
  formatIDR,
  getCurrentMonthKey,
  INCOME_CATEGORIES,
  SAVINGS_CATEGORIES,
  splitFamilyCategories,
  TransactionRecord,
} from '../types/finance';
import { updateFamilySettings, upsertCategoryBudget } from '../lib/financeService';
import { getLinkedSheetConfig } from '../lib/googleSheetsService';
import { GoogleSheetsSyncModal } from './GoogleSheetsSyncModal';

interface FamilySettingsViewProps {
  family: FamilyWorkspace;
  budgets: CategoryBudget[];
  currentUserUid: string;
  transactions?: TransactionRecord[];
  selectedMonth?: string;
}

type CategoryGroupKey = 'expense' | 'savings' | 'income';

function arraysEqual(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((item, idx) => item === b[idx]);
}

function reorderArray<T>(list: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length
  ) {
    return list;
  }
  const next = [...list];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export const FamilySettingsView: React.FC<FamilySettingsViewProps> = ({
  family,
  budgets,
  currentUserUid,
  transactions = [],
  selectedMonth = getCurrentMonthKey(),
}) => {
  const isOwner = family.ownerId === currentUserUid;
  const linkedSheet = getLinkedSheetConfig(family);

  const [familyName, setFamilyName] = useState(family.name);
  const [monthlyBudget, setMonthlyBudget] = useState(String(family.monthlyBudget));
  const [newCategory, setNewCategory] = useState('');
  const [newWallet, setNewWallet] = useState('');
  const [newInviteEmail, setNewInviteEmail] = useState('');
  const [savingGeneral, setSavingGeneral] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [showSheetsModal, setShowSheetsModal] = useState(false);

  // Draft display orders for categories and wallets
  const [draftCategories, setDraftCategories] = useState<string[]>(family.categories);
  const [draftWallets, setDraftWallets] = useState<string[]>(family.wallets);
  const [savingCategoryOrder, setSavingCategoryOrder] = useState(false);
  const [savingWalletOrder, setSavingWalletOrder] = useState(false);

  // Drag-and-drop state
  const [draggedCategory, setDraggedCategory] = useState<{
    groupKey: CategoryGroupKey;
    index: number;
  } | null>(null);
  const [dragOverCategory, setDragOverCategory] = useState<{
    groupKey: CategoryGroupKey;
    index: number;
  } | null>(null);
  const [draggedWalletIndex, setDraggedWalletIndex] = useState<number | null>(null);
  const [dragOverWalletIndex, setDragOverWalletIndex] = useState<number | null>(null);

  // Local map for category budget edits
  const [budgetDrafts, setBudgetDrafts] = useState<Record<string, string>>({});
  const [savingBudgetCat, setSavingBudgetCat] = useState<string | null>(null);

  useEffect(() => {
    setFamilyName(family.name);
    setMonthlyBudget(String(family.monthlyBudget));
  }, [family.id, family.name, family.monthlyBudget]);

  useEffect(() => {
    setDraftCategories(family.categories);
  }, [family.categories]);

  useEffect(() => {
    setDraftWallets(family.wallets);
  }, [family.wallets]);

  const { savingsCategories, nonIncomeCategories } = useMemo(
    () => splitFamilyCategories(draftCategories),
    [draftCategories]
  );

  // Exact groups derived from draftCategories for reordering
  const editableCategoryGroups = useMemo(() => {
    const incomeSet = new Set(INCOME_CATEGORIES);
    const savingsSet = new Set(SAVINGS_CATEGORIES);

    const expense: string[] = [];
    const savings: string[] = [];
    const income: string[] = [];

    draftCategories.forEach((cat) => {
      if (incomeSet.has(cat)) {
        income.push(cat);
      } else if (savingsSet.has(cat)) {
        savings.push(cat);
      } else {
        expense.push(cat);
      }
    });

    return { expense, savings, income };
  }, [draftCategories]);

  const hasCategoryOrderChanges = useMemo(
    () => !arraysEqual(draftCategories, family.categories),
    [draftCategories, family.categories]
  );

  const hasWalletOrderChanges = useMemo(
    () => !arraysEqual(draftWallets, family.wallets),
    [draftWallets, family.wallets]
  );

  const showNotice = (msg: string) => {
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(null), 2500);
  };

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner) return;
    setSavingGeneral(true);
    try {
      await updateFamilySettings(family.id, {
        name: familyName.trim() || family.name,
        monthlyBudget: Number(monthlyBudget.replace(/[^0-9]/g, '')) || 0,
      });
      showNotice('Pengaturan umum keluarga berhasil disimpan.');
    } finally {
      setSavingGeneral(false);
    }
  };

  const handleReorderCategoryGroup = (
    groupKey: CategoryGroupKey,
    fromIndex: number,
    toIndex: number
  ) => {
    if (!isOwner) return;
    const { expense, savings, income } = editableCategoryGroups;
    const targetList =
      groupKey === 'expense' ? expense : groupKey === 'savings' ? savings : income;
    const reorderedGroup = reorderArray(targetList, fromIndex, toIndex);
    if (reorderedGroup === targetList) return;

    const nextCombined =
      groupKey === 'expense'
        ? [...reorderedGroup, ...savings, ...income]
        : groupKey === 'savings'
        ? [...expense, ...reorderedGroup, ...income]
        : [...expense, ...savings, ...reorderedGroup];

    setDraftCategories(nextCombined);
  };

  const handleSaveCategoryOrder = async () => {
    if (!isOwner || !hasCategoryOrderChanges) return;
    setSavingCategoryOrder(true);
    try {
      await updateFamilySettings(family.id, { categories: draftCategories });
      showNotice('Urutan tampilan kategori berhasil disimpan.');
    } finally {
      setSavingCategoryOrder(false);
    }
  };

  const handleCancelCategoryOrder = () => {
    setDraftCategories(family.categories);
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || !newCategory.trim()) return;
    const updated = Array.from(new Set([...draftCategories, newCategory.trim()])).slice(0, 20);
    await updateFamilySettings(family.id, { categories: updated });
    setNewCategory('');
    showNotice('Kategori ditambahkan.');
  };

  const handleRemoveCategory = async (cat: string) => {
    if (!isOwner || draftCategories.length <= 1) return;
    await updateFamilySettings(family.id, {
      categories: draftCategories.filter((c) => c !== cat),
    });
  };

  const handleApplyStandardCategories = async () => {
    if (!isOwner) return;
    await updateFamilySettings(family.id, { categories: DEFAULT_CATEGORIES });
    showNotice('12 kategori standar (9 Pengeluaran, 1 Tabungan, 2 Pemasukan) diterapkan.');
  };

  const handleReorderWallet = (fromIndex: number, toIndex: number) => {
    if (!isOwner) return;
    setDraftWallets((prev) => reorderArray(prev, fromIndex, toIndex));
  };

  const handleSaveWalletOrder = async () => {
    if (!isOwner || !hasWalletOrderChanges) return;
    setSavingWalletOrder(true);
    try {
      await updateFamilySettings(family.id, { wallets: draftWallets });
      showNotice('Urutan tampilan rekening berhasil disimpan.');
    } finally {
      setSavingWalletOrder(false);
    }
  };

  const handleCancelWalletOrder = () => {
    setDraftWallets(family.wallets);
  };

  const handleAddWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || !newWallet.trim()) return;
    const updated = Array.from(new Set([...draftWallets, newWallet.trim()])).slice(0, 12);
    await updateFamilySettings(family.id, { wallets: updated });
    setNewWallet('');
    showNotice('Rekening / dompet ditambahkan.');
  };

  const handleRemoveWallet = async (w: string) => {
    if (!isOwner || draftWallets.length <= 1) return;
    await updateFamilySettings(family.id, {
      wallets: draftWallets.filter((item) => item !== w),
    });
  };

  const handleAddInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || !newInviteEmail.trim()) return;
    const normalized = newInviteEmail.trim().toLowerCase();
    if (!normalized.includes('@')) return;
    const updated = Array.from(new Set([...family.invitedEmails, normalized])).slice(0, 10);
    await updateFamilySettings(family.id, { invitedEmails: updated });
    setNewInviteEmail('');
    showNotice('Email anggota keluarga diundang.');
  };

  const handleRemoveInvite = async (email: string) => {
    if (!isOwner) return;
    await updateFamilySettings(family.id, {
      invitedEmails: family.invitedEmails.filter((e) => e !== email),
    });
  };

  const handleSaveCategoryBudget = async (cat: string) => {
    const existing = budgets.find((b) => b.category === cat);
    const raw = budgetDrafts[cat] ?? String(existing?.monthlyLimit ?? 0);
    const limitVal = Number(raw.replace(/[^0-9]/g, '')) || 0;
    setSavingBudgetCat(cat);
    try {
      await upsertCategoryBudget(family.id, cat, limitVal, existing);
      showNotice(`Target anggaran ${cat} diperbarui.`);
    } finally {
      setSavingBudgetCat(null);
    }
  };

  const categoryGroupsMeta: Array<{
    key: CategoryGroupKey;
    title: string;
    items: string[];
  }> = [
    { key: 'expense', title: 'A. Pengeluaran', items: editableCategoryGroups.expense },
    { key: 'savings', title: 'B. Tabungan & Aset', items: editableCategoryGroups.savings },
    { key: 'income', title: 'C. Pemasukan', items: editableCategoryGroups.income },
  ];

  return (
    <div className="space-y-6">
      {savedNotice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 px-4 py-2.5 rounded-lg text-sm flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-700" />
          <span>{savedNotice}</span>
        </div>
      )}

      {!isOwner && (
        <div className="bg-slate-50 border border-slate-200 text-slate-700 px-4 py-3 rounded-lg text-sm">
          Anda tergabung sebagai anggota keluarga. Pengaturan struktur kategori, rekening, dan
          undangan hanya dapat diubah oleh pemilik buku kas.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* General Settings */}
        <form
          onSubmit={handleSaveGeneral}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900">Profil Buku Kas Keluarga</h2>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nama Buku Kas
            </label>
            <input
              type="text"
              value={familyName}
              onChange={(e) => setFamilyName(e.target.value)}
              disabled={!isOwner}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600 disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Target Maksimal Pengeluaran Bulanan (Rp)
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={monthlyBudget}
              onChange={(e) => setMonthlyBudget(e.target.value.replace(/[^0-9]/g, ''))}
              disabled={!isOwner}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600 disabled:opacity-60"
            />
            <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
              {formatIDR(Number(monthlyBudget) || 0)} / bulan
            </p>
          </div>
          {isOwner && (
            <button
              type="submit"
              disabled={savingGeneral}
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
            >
              {savingGeneral ? 'Menyimpan...' : 'Simpan Profil'}
            </button>
          )}
        </form>

        {/* Family Member Invites */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-700" />
            <h2 className="text-base font-semibold text-slate-900">
              Anggota Keluarga (Email Google)
            </h2>
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            Undang email Google pasangan atau anggota keluarga agar mereka bisa melihat dashboard dan
            mencatat pengeluaran lewat Link Input Cepat.
          </p>

          {isOwner && (
            <form onSubmit={handleAddInvite} className="flex gap-2">
              <input
                type="email"
                value={newInviteEmail}
                onChange={(e) => setNewInviteEmail(e.target.value)}
                placeholder="email.pasangan@gmail.com"
                className="flex-1 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
              />
              <button
                type="submit"
                disabled={!newInviteEmail.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Undang
              </button>
            </form>
          )}

          <div className="divide-y divide-slate-100 border-t border-slate-100">
            {family.invitedEmails.length === 0 ? (
              <p className="py-3 text-xs text-slate-500">
                Belum ada email anggota yang diundang.
              </p>
            ) : (
              family.invitedEmails.map((email) => (
                <div key={email} className="py-2.5 flex items-center justify-between text-sm">
                  <span className="text-slate-700 font-mono text-xs">{email}</span>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => handleRemoveInvite(email)}
                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      title="Hapus akses"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Category Budgets Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Target Anggaran per Kategori
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Atur batas bulanan masing-masing kategori untuk memantau selisih di Matriks Rekap
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="text-left px-6 py-2.5 border-r border-slate-200">Kategori</th>
                <th className="text-left px-6 py-2.5 border-r border-slate-200">
                  Batas Anggaran Bulanan (Rp)
                </th>
                <th className="w-32 px-6 py-2.5 text-center">Simpan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {nonIncomeCategories.map((cat) => {
                const existing = budgets.find((b) => b.category === cat);
                const val = budgetDrafts[cat] ?? String(existing?.monthlyLimit ?? 0);
                const isSavings = savingsCategories.includes(cat);
                return (
                  <tr key={cat} className="hover:bg-slate-50/70">
                    <td className="px-6 py-2.5 font-medium text-slate-800 border-r border-slate-100">
                      <span>{cat}</span>
                      {isSavings && (
                        <span className="ml-2 text-xs text-sky-700">· Tabungan & Aset</span>
                      )}
                    </td>
                    <td className="px-6 py-2 border-r border-slate-100">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={val}
                        onChange={(e) =>
                          setBudgetDrafts({
                            ...budgetDrafts,
                            [cat]: e.target.value.replace(/[^0-9]/g, ''),
                          })
                        }
                        className="w-48 px-3 py-1.5 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
                      />
                    </td>
                    <td className="px-6 py-2 text-center">
                      <button
                        type="button"
                        disabled={savingBudgetCat === cat}
                        onClick={() => handleSaveCategoryBudget(cat)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {savingBudgetCat === cat ? 'Menyimpan...' : 'Simpan'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Manage Categories & Wallets */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Daftar Kategori</h3>
              {isOwner && (
                <p className="text-xs text-slate-500 mt-0.5">
                  Geser atau klik panah untuk mengatur urutan tampilan kategori di formulir &amp; input cepat.
                </p>
              )}
            </div>
            {isOwner && (
              <button
                type="button"
                onClick={handleApplyStandardCategories}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Terapkan 12 Kategori Standar
              </button>
            )}
          </div>

          {isOwner && hasCategoryOrderChanges && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5">
              <span className="text-xs font-medium text-amber-900">
                Urutan kategori diubah. Simpan agar berlaku di semua formulir.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCancelCategoryOrder}
                  disabled={savingCategoryOrder}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleSaveCategoryOrder}
                  disabled={savingCategoryOrder}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                  {savingCategoryOrder ? 'Menyimpan...' : 'Simpan Urutan'}
                </button>
              </div>
            </div>
          )}

          {isOwner && (
            <form onSubmit={handleAddCategory} className="flex gap-2">
              <input
                type="text"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="Tambah kategori baru..."
                className="flex-1 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
              />
              <button
                type="submit"
                disabled={!newCategory.trim()}
                className="px-3.5 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
              >
                Tambah
              </button>
            </form>
          )}

          <div className="space-y-4">
            {categoryGroupsMeta.map((group) => (
              <div key={group.key}>
                <p className="text-xs font-semibold text-slate-500 mb-1.5">{group.title}</p>
                {group.items.length === 0 ? (
                  <p className="py-2 text-xs text-slate-400 border-t border-slate-100">
                    Belum ada kategori di kelompok ini.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border-t border-slate-100">
                    {group.items.map((cat, idx) => {
                      const isDragOver =
                        dragOverCategory?.groupKey === group.key &&
                        dragOverCategory?.index === idx &&
                        draggedCategory?.index !== idx;

                      return (
                        <div
                          key={cat}
                          draggable={isOwner && group.items.length > 1}
                          onDragStart={() => {
                            if (!isOwner || group.items.length <= 1) return;
                            setDraggedCategory({ groupKey: group.key, index: idx });
                          }}
                          onDragOver={(e) => {
                            if (!draggedCategory || draggedCategory.groupKey !== group.key) return;
                            e.preventDefault();
                            setDragOverCategory({ groupKey: group.key, index: idx });
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            if (draggedCategory && draggedCategory.groupKey === group.key) {
                              handleReorderCategoryGroup(group.key, draggedCategory.index, idx);
                            }
                            setDraggedCategory(null);
                            setDragOverCategory(null);
                          }}
                          onDragEnd={() => {
                            setDraggedCategory(null);
                            setDragOverCategory(null);
                          }}
                          className={`py-2 flex items-start justify-between gap-2 text-sm transition-colors ${
                            isDragOver ? 'bg-emerald-50/70 rounded-md px-1.5 -mx-1.5' : ''
                          }`}
                        >
                          <div className="flex items-start gap-2 min-w-0">
                            {isOwner && group.items.length > 1 && (
                              <span
                                className="mt-0.5 text-slate-300 hover:text-slate-500 cursor-grab active:cursor-grabbing shrink-0"
                                title="Geser untuk ubah urutan"
                              >
                                <GripVertical className="w-4 h-4" />
                              </span>
                            )}
                            <span className="mt-0.5 w-5 text-xs font-mono tabular-nums text-slate-400 shrink-0">
                              {idx + 1}.
                            </span>
                            <div className="min-w-0">
                              <span className="font-medium text-slate-800">{cat}</span>
                              {CATEGORY_DESCRIPTIONS[cat] && (
                                <p className="text-xs text-slate-500 mt-0.5">
                                  {CATEGORY_DESCRIPTIONS[cat]}
                                </p>
                              )}
                            </div>
                          </div>

                          {isOwner && (
                            <div className="flex items-center gap-0.5 shrink-0">
                              {group.items.length > 1 && (
                                <>
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() =>
                                      handleReorderCategoryGroup(group.key, idx, idx - 1)
                                    }
                                    aria-label={`Naikkan urutan ${cat}`}
                                    title="Naikkan urutan"
                                    className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                                  >
                                    <ArrowUp className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === group.items.length - 1}
                                    onClick={() =>
                                      handleReorderCategoryGroup(group.key, idx, idx + 1)
                                    }
                                    aria-label={`Turunkan urutan ${cat}`}
                                    title="Turunkan urutan"
                                    className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                                  >
                                    <ArrowDown className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                              {draftCategories.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveCategory(cat)}
                                  aria-label={`Hapus kategori ${cat}`}
                                  title="Hapus kategori"
                                  className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Daftar Rekening / Dompet</h3>
            {isOwner && (
              <p className="text-xs text-slate-500 mt-0.5">
                Geser atau klik panah untuk mengatur urutan rekening di formulir &amp; input cepat.
              </p>
            )}
          </div>

          {isOwner && hasWalletOrderChanges && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5">
              <span className="text-xs font-medium text-amber-900">
                Urutan rekening diubah. Simpan agar berlaku di semua formulir.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCancelWalletOrder}
                  disabled={savingWalletOrder}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleSaveWalletOrder}
                  disabled={savingWalletOrder}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                  {savingWalletOrder ? 'Menyimpan...' : 'Simpan Urutan'}
                </button>
              </div>
            </div>
          )}

          {isOwner && (
            <form onSubmit={handleAddWallet} className="flex gap-2">
              <input
                type="text"
                value={newWallet}
                onChange={(e) => setNewWallet(e.target.value)}
                placeholder="Tambah rekening (mis. SeaBank)..."
                className="flex-1 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
              />
              <button
                type="submit"
                disabled={!newWallet.trim()}
                className="px-3.5 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
              >
                Tambah
              </button>
            </form>
          )}

          <div className="divide-y divide-slate-100 border-t border-slate-100">
            {draftWallets.map((w, idx) => {
              const isDragOver =
                dragOverWalletIndex === idx && draggedWalletIndex !== idx;

              return (
                <div
                  key={w}
                  draggable={isOwner && draftWallets.length > 1}
                  onDragStart={() => {
                    if (!isOwner || draftWallets.length <= 1) return;
                    setDraggedWalletIndex(idx);
                  }}
                  onDragOver={(e) => {
                    if (draggedWalletIndex === null) return;
                    e.preventDefault();
                    setDragOverWalletIndex(idx);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (draggedWalletIndex !== null) {
                      handleReorderWallet(draggedWalletIndex, idx);
                    }
                    setDraggedWalletIndex(null);
                    setDragOverWalletIndex(null);
                  }}
                  onDragEnd={() => {
                    setDraggedWalletIndex(null);
                    setDragOverWalletIndex(null);
                  }}
                  className={`py-2 flex items-center justify-between gap-2 text-sm transition-colors ${
                    isDragOver ? 'bg-emerald-50/70 rounded-md px-1.5 -mx-1.5' : ''
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {isOwner && draftWallets.length > 1 && (
                      <span
                        className="text-slate-300 hover:text-slate-500 cursor-grab active:cursor-grabbing shrink-0"
                        title="Geser untuk ubah urutan"
                      >
                        <GripVertical className="w-4 h-4" />
                      </span>
                    )}
                    <span className="w-5 text-xs font-mono tabular-nums text-slate-400 shrink-0">
                      {idx + 1}.
                    </span>
                    <span className="font-medium text-slate-800 truncate">{w}</span>
                  </div>

                  {isOwner && (
                    <div className="flex items-center gap-0.5 shrink-0">
                      {draftWallets.length > 1 && (
                        <>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleReorderWallet(idx, idx - 1)}
                            aria-label={`Naikkan urutan ${w}`}
                            title="Naikkan urutan"
                            className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === draftWallets.length - 1}
                            onClick={() => handleReorderWallet(idx, idx + 1)}
                            aria-label={`Turunkan urutan ${w}`}
                            title="Turunkan urutan"
                            className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      {draftWallets.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveWallet(w)}
                          aria-label={`Hapus rekening ${w}`}
                          title="Hapus rekening"
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Google Sheets Sync Settings */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            <h3 className="text-sm font-semibold text-slate-900">
              Integrasi Google Sheets
            </h3>
          </div>
          {linkedSheet.googleSheetId ? (
            <div className="text-xs text-slate-600 space-y-1">
              <p>
                Terhubung ke{' '}
                <strong className="text-slate-900">
                  {linkedSheet.googleSheetName || 'Google Spreadsheet'}
                </strong>{' '}
                (Tab: <span className="font-mono">{linkedSheet.googleSheetTab || '-'}</span>)
              </p>
              <a
                href={`https://docs.google.com/spreadsheets/d/${linkedSheet.googleSheetId}/edit`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-emerald-700 hover:underline"
              >
                Buka Spreadsheet di Google Sheets
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              Belum ada Google Sheets yang ditautkan. Hubungkan file spreadsheet Anda agar data yang
              diinput di LAZUFin dapat langsung diperbarui ke Google Sheets.
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => setShowSheetsModal(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          {linkedSheet.googleSheetId ? 'Kelola & Update Google Sheets' : 'Hubungkan Google Sheets'}
        </button>
      </div>

      <GoogleSheetsSyncModal
        isOpen={showSheetsModal}
        onClose={() => setShowSheetsModal(false)}
        family={family}
        isOwner={isOwner}
        transactions={transactions}
        selectedMonth={selectedMonth}
        defaultScope="all"
        onSynced={(msg) => showNotice(msg)}
      />
    </div>
  );
};
