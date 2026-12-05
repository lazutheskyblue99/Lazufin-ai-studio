import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  Plus,
  Sparkles,
  Wallet,
} from 'lucide-react';
import {
  CategoryBudget,
  FamilyWorkspace,
  formatCompactIDR,
  formatIDR,
  formatMonthLabel,
  getDayNumber,
  getDaysInMonth,
  INCOME_CATEGORIES,
  RoutineBill,
  SAVINGS_CATEGORIES,
  TransactionRecord,
} from '../types/finance';
import { seedStarterFamilySamples } from '../lib/financeService';

interface OverviewDashboardProps {
  family: FamilyWorkspace;
  selectedMonth: string;
  transactions: TransactionRecord[];
  routines: RoutineBill[];
  budgets: CategoryBudget[];
  memberName: string;
  onOpenQuickInput: () => void;
  onOpenSpreadsheet: (categoryFilter?: string) => void;
  onOpenRoutines: () => void;
  onOpenAnnual: () => void;
}

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  family,
  selectedMonth,
  transactions,
  routines,
  budgets,
  memberName,
  onOpenQuickInput,
  onOpenSpreadsheet,
  onOpenRoutines,
  onOpenAnnual,
}) => {
  const [seeding, setSeeding] = useState(false);

  const monthTransactions = useMemo(
    () => transactions.filter((t) => t.date.startsWith(selectedMonth)),
    [transactions, selectedMonth]
  );

  const summary = useMemo(() => {
    let income = 0;
    let dailyExpense = 0;
    let routineExpense = 0;

    monthTransactions.forEach((t) => {
      if (t.type === 'income') {
        income += t.amount;
      } else if (t.kind === 'routine') {
        routineExpense += t.amount;
      } else {
        dailyExpense += t.amount;
      }
    });

    const totalExpense = dailyExpense + routineExpense;
    const netCashflow = income - totalExpense;
    const budgetRemaining = family.monthlyBudget - totalExpense;
    const budgetUsagePct =
      family.monthlyBudget > 0 ? Math.min(100, Math.round((totalExpense / family.monthlyBudget) * 100)) : 0;

    const activeRoutines = routines.filter((r) => r.isActive);
    const unpaidRoutines = activeRoutines.filter((r) => r.lastPaidMonth !== selectedMonth);
    const estimatedUnpaid = unpaidRoutines.reduce((acc, r) => acc + r.estimatedAmount, 0);

    return {
      income,
      dailyExpense,
      routineExpense,
      totalExpense,
      netCashflow,
      budgetRemaining,
      budgetUsagePct,
      activeRoutinesCount: activeRoutines.length,
      unpaidRoutinesCount: unpaidRoutines.length,
      estimatedUnpaid,
    };
  }, [monthTransactions, family.monthlyBudget, routines, selectedMonth]);

  // Daily breakdown for 1..31 bar chart
  const dailySeries = useMemo(() => {
    const days = getDaysInMonth(selectedMonth);
    const buckets = Array.from({ length: days }, (_, idx) => ({
      day: idx + 1,
      daily: 0,
      routine: 0,
    }));

    monthTransactions.forEach((t) => {
      if (t.type !== 'expense') return;
      const d = getDayNumber(t.date);
      if (d >= 1 && d <= days) {
        if (t.kind === 'routine') {
          buckets[d - 1].routine += t.amount;
        } else {
          buckets[d - 1].daily += t.amount;
        }
      }
    });

    const maxVal = Math.max(100_000, ...buckets.map((b) => b.daily + b.routine));
    return { buckets, maxVal };
  }, [monthTransactions, selectedMonth]);

  // Pivot matrix by Category (Harian vs Rutin vs Total vs Anggaran)
  const categoryMatrix = useMemo(() => {
    const budgetMap = new Map<string, number>();
    budgets.forEach((b) => budgetMap.set(b.category, b.monthlyLimit));

    const map = new Map<
      string,
      { category: string; daily: number; routine: number; income: number; count: number; limit: number }
    >();

    const incomeSet = new Set(INCOME_CATEGORIES);

    family.categories
      .filter((cat) => !incomeSet.has(cat))
      .forEach((cat) => {
        map.set(cat, {
          category: cat,
          daily: 0,
          routine: 0,
          income: 0,
          count: 0,
          limit: budgetMap.get(cat) ?? 0,
        });
      });

    monthTransactions.forEach((t) => {
      if (t.type === 'income' || incomeSet.has(t.category)) return;
      const existing = map.get(t.category) ?? {
        category: t.category,
        daily: 0,
        routine: 0,
        income: 0,
        count: 0,
        limit: budgetMap.get(t.category) ?? 0,
      };
      if (t.kind === 'routine') {
        existing.routine += t.amount;
      } else {
        existing.daily += t.amount;
      }
      existing.count += 1;
      map.set(t.category, existing);
    });

    return Array.from(map.values())
      .filter((row) => row.daily > 0 || row.routine > 0 || row.limit > 0)
      .sort((a, b) => b.daily + b.routine - (a.daily + a.routine));
  }, [monthTransactions, budgets, family.categories]);

  // Wallet breakdown
  const walletBreakdown = useMemo(() => {
    const map = new Map<string, { wallet: string; out: number; inAmt: number }>();
    monthTransactions.forEach((t) => {
      const cur = map.get(t.wallet) ?? { wallet: t.wallet, out: 0, inAmt: 0 };
      if (t.type === 'income') cur.inAmt += t.amount;
      else cur.out += t.amount;
      map.set(t.wallet, cur);
    });
    return Array.from(map.values()).sort((a, b) => b.out - a.out);
  }, [monthTransactions]);

  const handleLoadStarter = async () => {
    setSeeding(true);
    try {
      await seedStarterFamilySamples(family.id, memberName);
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Empty starter banner when user has no data yet */}
      {transactions.length === 0 && routines.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Buku Kas Keluarga masih kosong
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Mulai catat transaksi pertama Anda, atau muat contoh data tagihan rutin & pengeluaran
              harian untuk melihat cara kerja tabel spreadsheet.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleLoadStarter}
              disabled={seeding}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              {seeding ? 'Memuat Contoh...' : 'Muat Contoh Data'}
            </button>
            <button
              type="button"
              onClick={onOpenQuickInput}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Catat Transaksi
            </button>
          </div>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Pemasukan Bulan Ini</span>
            <ArrowUpRight className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatIDR(summary.income)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            Arus kas bersih:{' '}
            <span
              className={`font-mono tabular-nums font-medium ${
                summary.netCashflow >= 0 ? 'text-emerald-700' : 'text-rose-600'
              }`}
            >
              {summary.netCashflow >= 0 ? '+' : ''}
              {formatCompactIDR(summary.netCashflow)}
            </span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Pengeluaran Harian</span>
            <ArrowDownRight className="w-4 h-4 text-rose-600" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatIDR(summary.dailyExpense)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {monthTransactions.filter((t) => t.type === 'expense' && t.kind === 'daily').length}{' '}
            catatan transaksi harian
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Pengeluaran Rutin</span>
            <CalendarClock className="w-4 h-4 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatIDR(summary.routineExpense)}
          </p>
          <button
            type="button"
            onClick={onOpenRoutines}
            className="mt-1.5 text-xs text-slate-600 hover:text-slate-900 underline-offset-2 hover:underline cursor-pointer tabular-nums"
          >
            {summary.unpaidRoutinesCount > 0
              ? `${summary.unpaidRoutinesCount} tagihan belum dibayar (${formatCompactIDR(
                  summary.estimatedUnpaid
                )})`
              : `${summary.activeRoutinesCount} tagihan rutin lunas`}
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Sisa Anggaran Bulanan</span>
            <Wallet className="w-4 h-4 text-slate-500" />
          </div>
          <p
            className={`mt-2 text-2xl font-bold font-mono tabular-nums ${
              summary.budgetRemaining >= 0 ? 'text-slate-900' : 'text-rose-600'
            }`}
          >
            {formatIDR(summary.budgetRemaining)}
          </p>
          <div className="mt-2 flex items-center gap-2">
            <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all ${
                  summary.budgetUsagePct >= 95
                    ? 'bg-rose-600'
                    : summary.budgetUsagePct >= 75
                    ? 'bg-amber-500'
                    : 'bg-emerald-600'
                }`}
                style={{ width: `${summary.budgetUsagePct}%` }}
              />
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-600">
              {summary.budgetUsagePct}%
            </span>
          </div>
        </div>
      </div>

      {/* Main Chart + Wallet Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Daily Expense Chart (1..31) */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Grafik Pengeluaran Harian — {formatMonthLabel(selectedMonth)}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Perbandingan belanja harian dan pembayaran tagihan rutin per tanggal
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
                Harian
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
                Rutin
              </span>
              <button
                type="button"
                onClick={onOpenAnnual}
                className="text-emerald-700 hover:text-emerald-800 font-medium hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Grafik 12 Bulan →
              </button>
            </div>
          </div>

          <div className="h-52 flex items-end gap-1 pt-4 border-b border-slate-200">
            {dailySeries.buckets.map((bucket) => {
              const total = bucket.daily + bucket.routine;
              const dailyPct = (bucket.daily / dailySeries.maxVal) * 100;
              const routinePct = (bucket.routine / dailySeries.maxVal) * 100;
              return (
                <div
                  key={bucket.day}
                  className="flex-1 h-full flex flex-col justify-end group relative"
                  title={`Tgl ${bucket.day}: Harian ${formatIDR(bucket.daily)} | Rutin ${formatIDR(
                    bucket.routine
                  )}`}
                >
                  {total > 0 && (
                    <div className="w-full flex flex-col justify-end h-full">
                      <div
                        className="w-full bg-amber-500/90 rounded-t-[2px] transition-opacity group-hover:opacity-80"
                        style={{ height: `${Math.max(routinePct, bucket.routine > 0 ? 2 : 0)}%` }}
                      />
                      <div
                        className="w-full bg-emerald-600 transition-opacity group-hover:opacity-80"
                        style={{ height: `${Math.max(dailyPct, bucket.daily > 0 ? 2 : 0)}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between pt-2 text-[11px] font-mono tabular-nums text-slate-400">
            <span>Tgl 1</span>
            <span>Tgl 10</span>
            <span>Tgl 20</span>
            <span>Tgl {dailySeries.buckets.length}</span>
          </div>
        </div>

        {/* Wallet / Rekening Breakdown */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900">Pengeluaran per Rekening</h2>
            <span className="text-xs text-slate-500 tabular-nums">
              {walletBreakdown.length} aktif
            </span>
          </div>

          {walletBreakdown.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-500 py-8">
              Belum ada transaksi pada bulan ini.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {walletBreakdown.map((w) => {
                const share =
                  summary.totalExpense > 0
                    ? Math.round((w.out / summary.totalExpense) * 100)
                    : 0;
                return (
                  <div key={w.wallet} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-slate-800">{w.wallet}</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {formatIDR(w.out)}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500">
                      <div className="w-2/3 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-slate-700"
                          style={{ width: `${Math.min(100, share)}%` }}
                        />
                      </div>
                      <span className="font-mono tabular-nums">{share}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Spreadsheet Pivot Matrix: Rekap Kategori */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Matriks Rekap Kategori (Gaya Spreadsheet)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Klik nama kategori untuk memfilter baris transaksi di Spreadsheet Kas
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenSpreadsheet()}
            className="text-xs font-medium text-emerald-700 hover:text-emerald-800 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Buka Spreadsheet Lengkap
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="text-left px-4 py-2.5 border-r border-slate-200 w-10 font-mono">#</th>
                <th className="text-left px-4 py-2.5 border-r border-slate-200">Kategori</th>
                <th className="text-right px-4 py-2.5 border-r border-slate-200">Harian</th>
                <th className="text-right px-4 py-2.5 border-r border-slate-200">Rutin</th>
                <th className="text-right px-4 py-2.5 border-r border-slate-200">Total Keluar</th>
                <th className="text-right px-4 py-2.5 border-r border-slate-200">Target Anggaran</th>
                <th className="text-right px-4 py-2.5">Sisa / Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {categoryMatrix.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">
                    Belum ada pengeluaran atau target kategori untuk {formatMonthLabel(selectedMonth)}.
                  </td>
                </tr>
              ) : (
                categoryMatrix.map((row, idx) => {
                  const totalOut = row.daily + row.routine;
                  const diff = row.limit > 0 ? row.limit - totalOut : null;
                  const isOver = diff !== null && diff < 0;
                  return (
                    <tr
                      key={row.category}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="px-4 py-2.5 text-xs font-mono tabular-nums text-slate-400 border-r border-slate-100">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-2.5 border-r border-slate-100">
                        <button
                          type="button"
                          onClick={() => onOpenSpreadsheet(row.category)}
                          className="font-medium text-slate-900 hover:text-emerald-700 hover:underline text-left cursor-pointer"
                        >
                          {row.category}
                        </button>
                        {SAVINGS_CATEGORIES.includes(row.category) && (
                          <span className="ml-2 text-xs text-sky-700">· Tabungan & Aset</span>
                        )}
                        <span className="ml-2 text-xs text-slate-400 tabular-nums">
                          {row.count}x
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 border-r border-slate-100">
                        {row.daily > 0 ? formatIDR(row.daily) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 border-r border-slate-100">
                        {row.routine > 0 ? formatIDR(row.routine) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 border-r border-slate-100">
                        {formatIDR(totalOut)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 border-r border-slate-100">
                        {row.limit > 0 ? formatIDR(row.limit) : 'Belum diatur'}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono tabular-nums font-medium ${
                          diff === null
                            ? 'text-slate-400'
                            : isOver
                            ? 'text-rose-600'
                            : 'text-emerald-700'
                        }`}
                      >
                        {diff === null
                          ? '—'
                          : isOver
                          ? `Lebih ${formatIDR(Math.abs(diff))}`
                          : `Sisa ${formatIDR(diff)}`}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {categoryMatrix.length > 0 && (
              <tfoot>
                <tr className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-900">
                  <td colSpan={2} className="px-4 py-2.5 border-r border-slate-200 text-xs uppercase tracking-wider text-slate-600">
                    Total {formatMonthLabel(selectedMonth)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums border-r border-slate-200">
                    {formatIDR(summary.dailyExpense)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums border-r border-slate-200">
                    {formatIDR(summary.routineExpense)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums border-r border-slate-200">
                    {formatIDR(summary.totalExpense)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums border-r border-slate-200">
                    {formatIDR(family.monthlyBudget)}
                  </td>
                  <td
                    className={`px-4 py-2.5 text-right font-mono tabular-nums ${
                      summary.budgetRemaining >= 0 ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {formatIDR(summary.budgetRemaining)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
};
