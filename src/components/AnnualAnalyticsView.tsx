import React, { useMemo, useState } from 'react';
import { BarChart3, ChevronLeft, ChevronRight, Layers } from 'lucide-react';
import {
  FamilyWorkspace,
  formatCompactIDR,
  formatIDR,
  INCOME_CATEGORIES,
  MONTH_SHORT_LABELS,
  TransactionRecord,
} from '../types/finance';

interface AnnualAnalyticsViewProps {
  family: FamilyWorkspace;
  transactions: TransactionRecord[];
  initialYear: number;
  onSelectMonth?: (monthKey: string) => void;
}

const CATEGORY_PALETTE = [
  '#059669', // emerald-600
  '#0284C7', // sky-600
  '#D97706', // amber-600
  '#7C3AED', // violet-600
  '#E11D48', // rose-600
  '#0D9488', // teal-600
  '#4F46E5', // indigo-600
  '#64748B', // slate-500 (Lainnya)
];

export const AnnualAnalyticsView: React.FC<AnnualAnalyticsViewProps> = ({
  family,
  transactions,
  initialYear,
  onSelectMonth,
}) => {
  const [selectedYear, setSelectedYear] = useState(initialYear);
  const [chartMode, setChartMode] = useState<'kind' | 'cashflow'>('kind');
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [hoveredCatMonthIdx, setHoveredCatMonthIdx] = useState<number | null>(null);

  const yearPrefix = String(selectedYear);

  const yearTransactions = useMemo(
    () => transactions.filter((t) => t.date.startsWith(`${yearPrefix}-`)),
    [transactions, yearPrefix]
  );

  // 12-month series for Pengeluaran per Bulan (Harian, Rutin, Income)
  const monthlySeries = useMemo(() => {
    const months = Array.from({ length: 12 }, (_, idx) => ({
      monthIndex: idx,
      monthKey: `${yearPrefix}-${String(idx + 1).padStart(2, '0')}`,
      label: MONTH_SHORT_LABELS[idx],
      daily: 0,
      routine: 0,
      income: 0,
      totalExpense: 0,
      count: 0,
    }));

    yearTransactions.forEach((t) => {
      const m = Number(t.date.slice(5, 7)) - 1;
      if (m < 0 || m > 11) return;
      if (t.type === 'income') {
        months[m].income += t.amount;
      } else {
        if (t.kind === 'routine') months[m].routine += t.amount;
        else months[m].daily += t.amount;
        months[m].totalExpense += t.amount;
      }
      months[m].count += 1;
    });

    const maxExpense = Math.max(100_000, ...months.map((m) => m.totalExpense));
    const maxCashflow = Math.max(
      100_000,
      ...months.map((m) => Math.max(m.income, m.totalExpense))
    );

    return { months, maxExpense, maxCashflow };
  }, [yearTransactions, yearPrefix]);

  const annualTotals = useMemo(() => {
    let income = 0;
    let daily = 0;
    let routine = 0;
    let activeMonths = 0;

    monthlySeries.months.forEach((m) => {
      income += m.income;
      daily += m.daily;
      routine += m.routine;
      if (m.totalExpense > 0) activeMonths += 1;
    });

    const totalExpense = daily + routine;
    const avgMonthlyExpense = activeMonths > 0 ? totalExpense / activeMonths : 0;

    return {
      income,
      daily,
      routine,
      totalExpense,
      net: income - totalExpense,
      avgMonthlyExpense,
      activeMonths,
    };
  }, [monthlySeries]);

  // Category breakdown across 12 months
  const categoryAnnualData = useMemo(() => {
    const catTotals = new Map<string, number>();
    const catByMonth = new Map<string, number[]>();

    yearTransactions.forEach((t) => {
      if (t.type !== 'expense') return;
      const m = Number(t.date.slice(5, 7)) - 1;
      if (m < 0 || m > 11) return;

      catTotals.set(t.category, (catTotals.get(t.category) ?? 0) + t.amount);
      const arr = catByMonth.get(t.category) ?? Array(12).fill(0);
      arr[m] += t.amount;
      catByMonth.set(t.category, arr);
    });

    // Sort categories by annual total desc
    const sortedCategories = Array.from(catTotals.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([cat]) => cat);

    // Ensure configured categories appear in dropdown even if 0 (excluding income)
    const incomeSet = new Set(INCOME_CATEGORIES);
    const allKnownCategories = Array.from(
      new Set([
        ...sortedCategories,
        ...family.categories.filter((c) => !incomeSet.has(c)),
      ])
    );

    // Top 7 categories + "Lainnya" bucket for stacked chart
    const topCats = sortedCategories.slice(0, 7);
    const otherCats = sortedCategories.slice(7);

    const stackedLegend: { name: string; color: string; total: number }[] = topCats.map(
      (cat, idx) => ({
        name: cat,
        color: CATEGORY_PALETTE[idx % (CATEGORY_PALETTE.length - 1)],
        total: catTotals.get(cat) ?? 0,
      })
    );

    if (otherCats.length > 0) {
      stackedLegend.push({
        name: 'Kategori Lainnya',
        color: CATEGORY_PALETTE[7],
        total: otherCats.reduce((acc, c) => acc + (catTotals.get(c) ?? 0), 0),
      });
    }

    const monthlyStacks = Array.from({ length: 12 }, (_, mIdx) => {
      const segments: { name: string; color: string; amount: number }[] = [];
      topCats.forEach((cat, idx) => {
        const amt = (catByMonth.get(cat) ?? [])[mIdx] ?? 0;
        if (amt > 0) {
          segments.push({
            name: cat,
            color: CATEGORY_PALETTE[idx % (CATEGORY_PALETTE.length - 1)],
            amount: amt,
          });
        }
      });
      if (otherCats.length > 0) {
        const otherAmt = otherCats.reduce(
          (acc, c) => acc + ((catByMonth.get(c) ?? [])[mIdx] ?? 0),
          0
        );
        if (otherAmt > 0) {
          segments.push({
            name: 'Kategori Lainnya',
            color: CATEGORY_PALETTE[7],
            amount: otherAmt,
          });
        }
      }
      const total = segments.reduce((acc, s) => acc + s.amount, 0);
      return { monthIndex: mIdx, label: MONTH_SHORT_LABELS[mIdx], segments, total };
    });

    const singleSeries =
      selectedCategory !== 'ALL'
        ? (catByMonth.get(selectedCategory) ?? Array(12).fill(0))
        : null;

    const maxChartVal =
      selectedCategory === 'ALL'
        ? Math.max(100_000, ...monthlyStacks.map((m) => m.total))
        : Math.max(50_000, ...(singleSeries ?? [0]));

    const matrixRows = sortedCategories.map((cat) => {
      const months = catByMonth.get(cat) ?? Array(12).fill(0);
      const total = catTotals.get(cat) ?? 0;
      return {
        category: cat,
        months,
        total,
        avg: total / 12,
      };
    });

    return {
      allKnownCategories,
      stackedLegend,
      monthlyStacks,
      singleSeries,
      maxChartVal,
      matrixRows,
    };
  }, [yearTransactions, family.categories, selectedCategory]);

  const activeMonthDetail =
    hoveredMonthIdx !== null ? monthlySeries.months[hoveredMonthIdx] : null;

  const activeCatMonthDetail =
    hoveredCatMonthIdx !== null ? categoryAnnualData.monthlyStacks[hoveredCatMonthIdx] : null;

  return (
    <div className="space-y-6">
      {/* Year Header Bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Laporan & Grafik Pengeluaran Tahunan ({selectedYear})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Rekap 12 bulan (Januari – Desember) pengeluaran keluarga dan distribusi per kategori
          </p>
        </div>

        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
          <button
            type="button"
            onClick={() => setSelectedYear((y) => y - 1)}
            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded cursor-pointer"
            title="Tahun sebelumnya"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-3 text-xs font-mono font-semibold text-slate-900 tabular-nums">
            Tahun {selectedYear}
          </span>
          <button
            type="button"
            onClick={() => setSelectedYear((y) => y + 1)}
            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded cursor-pointer"
            title="Tahun berikutnya"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 4 Annual KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500">Total Pemasukan {selectedYear}</span>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {formatIDR(annualTotals.income)}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            Selisih bersih: {annualTotals.net >= 0 ? '+' : ''}
            {formatCompactIDR(annualTotals.net)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500">Total Pengeluaran {selectedYear}</span>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatIDR(annualTotals.totalExpense)}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            Rata-rata: {formatCompactIDR(annualTotals.avgMonthlyExpense)} / bln aktif
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500">Total Belanja Harian</span>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatIDR(annualTotals.daily)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {annualTotals.totalExpense > 0
              ? `${Math.round((annualTotals.daily / annualTotals.totalExpense) * 100)}% dari total keluar`
              : '0% dari total keluar'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500">Total Tagihan Rutin</span>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatIDR(annualTotals.routine)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {annualTotals.totalExpense > 0
              ? `${Math.round((annualTotals.routine / annualTotals.totalExpense) * 100)}% dari total keluar`
              : '0% dari total keluar'}
          </p>
        </div>
      </div>

      {/* Chart 1: Pengeluaran per Bulan Selama Setahun */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <BarChart3 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Grafik Pengeluaran per Bulan ({selectedYear})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Arahkan kursor ke batang bulan untuk melihat detail, atau klik bulan untuk membuka
                rekap bulanan
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setChartMode('kind')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                chartMode === 'kind'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Harian + Rutin
            </button>
            <button
              type="button"
              onClick={() => setChartMode('cashflow')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                chartMode === 'cashflow'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pemasukan vs Keluar
            </button>
          </div>
        </div>

        {/* Hover Summary Strip */}
        <div className="min-h-[36px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-3 text-xs">
          {activeMonthDetail ? (
            <>
              <span className="font-semibold text-slate-900">
                {activeMonthDetail.label} {selectedYear}
              </span>
              <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums text-slate-700">
                <span>
                  Harian: <strong className="text-emerald-700">{formatIDR(activeMonthDetail.daily)}</strong>
                </span>
                <span>
                  Rutin: <strong className="text-amber-700">{formatIDR(activeMonthDetail.routine)}</strong>
                </span>
                <span>
                  Total Keluar: <strong className="text-slate-900">{formatIDR(activeMonthDetail.totalExpense)}</strong>
                </span>
                <span>
                  Pemasukan: <strong className="text-sky-700">{formatIDR(activeMonthDetail.income)}</strong>
                </span>
              </div>
            </>
          ) : (
            <span className="text-slate-500">
              Sorot salah satu bulan (Jan–Des) untuk melihat rincian angka per bulan.
            </span>
          )}
        </div>

        {/* 12-Month Bar Plot */}
        <div className="flex gap-3 items-end">
          {/* Y-axis labels */}
          <div className="hidden sm:flex flex-col justify-between h-60 pb-7 text-[11px] font-mono tabular-nums text-slate-400 text-right w-16 shrink-0">
            <span>
              {formatCompactIDR(
                chartMode === 'kind' ? monthlySeries.maxExpense : monthlySeries.maxCashflow
              )}
            </span>
            <span>
              {formatCompactIDR(
                (chartMode === 'kind' ? monthlySeries.maxExpense : monthlySeries.maxCashflow) * 0.5
              )}
            </span>
            <span>Rp 0</span>
          </div>

          {/* Bars */}
          <div className="flex-1 grid grid-cols-12 gap-1.5 sm:gap-3 items-end">
            {monthlySeries.months.map((m) => {
              const denom =
                chartMode === 'kind' ? monthlySeries.maxExpense : monthlySeries.maxCashflow;
              const isHovered = hoveredMonthIdx === m.monthIndex;

              return (
                <button
                  key={m.monthKey}
                  type="button"
                  onMouseEnter={() => setHoveredMonthIdx(m.monthIndex)}
                  onMouseLeave={() => setHoveredMonthIdx(null)}
                  onClick={() => onSelectMonth?.(m.monthKey)}
                  className="flex flex-col items-center group cursor-pointer focus:outline-none"
                >
                  <span className="text-[10px] font-mono tabular-nums text-slate-500 mb-1 h-4 truncate max-w-full">
                    {m.totalExpense > 0 ? formatCompactIDR(m.totalExpense).replace('Rp ', '') : ''}
                  </span>

                  <div
                    className={`w-full h-52 flex items-end justify-center gap-1 border-b border-slate-200 px-0.5 transition-colors ${
                      isHovered ? 'bg-slate-50/80' : ''
                    }`}
                  >
                    {chartMode === 'kind' ? (
                      <div className="w-full max-w-[34px] h-full flex flex-col justify-end">
                        <div
                          className="w-full bg-amber-500 rounded-t-[3px] transition-all"
                          style={{
                            height: `${
                              m.routine > 0 ? Math.max(3, (m.routine / denom) * 100) : 0
                            }%`,
                          }}
                        />
                        <div
                          className="w-full bg-emerald-600 transition-all"
                          style={{
                            height: `${
                              m.daily > 0 ? Math.max(3, (m.daily / denom) * 100) : 0
                            }%`,
                          }}
                        />
                      </div>
                    ) : (
                      <div className="w-full max-w-[38px] h-full flex items-end justify-center gap-1">
                        <div
                          className="flex-1 bg-sky-600 rounded-t-[2px] transition-all"
                          style={{
                            height: `${
                              m.income > 0 ? Math.max(3, (m.income / denom) * 100) : 0
                            }%`,
                          }}
                        />
                        <div
                          className="flex-1 bg-rose-600 rounded-t-[2px] transition-all"
                          style={{
                            height: `${
                              m.totalExpense > 0
                                ? Math.max(3, (m.totalExpense / denom) * 100)
                                : 0
                            }%`,
                          }}
                        />
                      </div>
                    )}
                  </div>

                  <span
                    className={`mt-2 text-xs font-medium ${
                      isHovered ? 'text-slate-900 font-semibold' : 'text-slate-600'
                    }`}
                  >
                    {m.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-5 pt-1 text-xs text-slate-600">
          {chartMode === 'kind' ? (
            <>
              <span className="inline-flex items-center gap-2">
                <span className="w-3 h-3 rounded-xs bg-emerald-600 inline-block" />
                Pengeluaran Harian
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="w-3 h-3 rounded-xs bg-amber-500 inline-block" />
                Tagihan Rutin
              </span>
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-2">
                <span className="w-3 h-3 rounded-xs bg-sky-600 inline-block" />
                Pemasukan
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="w-3 h-3 rounded-xs bg-rose-600 inline-block" />
                Total Pengeluaran
              </span>
            </>
          )}
        </div>
      </div>

      {/* Chart 2: Grafik Pos Pengeluaran Berdasarkan Kategori per Bulan Setahun */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <Layers className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Grafik Pos Pengeluaran per Kategori per Bulan ({selectedYear})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Pilih satu kategori untuk melihat tren khususnya selama 12 bulan, atau tampilkan
                semua pos kategori sekaligus
              </p>
            </div>
          </div>

          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
          >
            <option value="ALL">Semua Pos Kategori (Bertumpuk)</option>
            {categoryAnnualData.allKnownCategories.map((cat) => (
              <option key={cat} value={cat}>
                Fokus: {cat}
              </option>
            ))}
          </select>
        </div>

        {/* Interactive Category Filter Chips */}
        {categoryAnnualData.stackedLegend.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedCategory('ALL')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                selectedCategory === 'ALL'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Semua Kategori
            </button>
            {categoryAnnualData.stackedLegend.map((item) => {
              const isSelected = selectedCategory === item.name;
              const isOtherBucket = item.name === 'Kategori Lainnya';
              return (
                <button
                  key={item.name}
                  type="button"
                  disabled={isOtherBucket}
                  onClick={() => {
                    if (!isOtherBucket) {
                      setSelectedCategory(isSelected ? 'ALL' : item.name);
                    }
                  }}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    isOtherBucket ? 'cursor-default opacity-80' : 'cursor-pointer'
                  } ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span>{item.name}</span>
                  <span className="font-mono tabular-nums opacity-75">
                    {formatCompactIDR(item.total)}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Hover Strip for Category Chart */}
        <div className="min-h-[36px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs flex flex-wrap items-center justify-between gap-2">
          {hoveredCatMonthIdx !== null ? (
            selectedCategory === 'ALL' && activeCatMonthDetail ? (
              <>
                <span className="font-semibold text-slate-900">
                  {activeCatMonthDetail.label} {selectedYear} · Total{' '}
                  <span className="font-mono tabular-nums">
                    {formatIDR(activeCatMonthDetail.total)}
                  </span>
                </span>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-700">
                  {activeCatMonthDetail.segments.length === 0 ? (
                    <span className="text-slate-400">Tidak ada pengeluaran</span>
                  ) : (
                    activeCatMonthDetail.segments.map((seg) => (
                      <span key={seg.name} className="inline-flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-xs inline-block"
                          style={{ backgroundColor: seg.color }}
                        />
                        <span>{seg.name}:</span>
                        <strong className="font-mono tabular-nums">
                          {formatCompactIDR(seg.amount)}
                        </strong>
                      </span>
                    ))
                  )}
                </div>
              </>
            ) : (
              <span className="font-medium text-slate-900">
                {selectedCategory} · {MONTH_SHORT_LABELS[hoveredCatMonthIdx]} {selectedYear}:{' '}
                <strong className="font-mono tabular-nums text-emerald-700">
                  {formatIDR((categoryAnnualData.singleSeries ?? [])[hoveredCatMonthIdx] ?? 0)}
                </strong>
              </span>
            )
          ) : (
            <span className="text-slate-500">
              Sorot batang bulan untuk melihat rincian nominal masing-masing pos kategori.
            </span>
          )}
        </div>

        {/* 12-Month Category Bar Chart */}
        <div className="flex gap-3 items-end">
          <div className="hidden sm:flex flex-col justify-between h-60 pb-7 text-[11px] font-mono tabular-nums text-slate-400 text-right w-16 shrink-0">
            <span>{formatCompactIDR(categoryAnnualData.maxChartVal)}</span>
            <span>{formatCompactIDR(categoryAnnualData.maxChartVal * 0.5)}</span>
            <span>Rp 0</span>
          </div>

          <div className="flex-1 grid grid-cols-12 gap-1.5 sm:gap-3 items-end">
            {categoryAnnualData.monthlyStacks.map((m) => {
              const singleVal = categoryAnnualData.singleSeries?.[m.monthIndex] ?? 0;
              const isHovered = hoveredCatMonthIdx === m.monthIndex;

              return (
                <div
                  key={m.label}
                  onMouseEnter={() => setHoveredCatMonthIdx(m.monthIndex)}
                  onMouseLeave={() => setHoveredCatMonthIdx(null)}
                  className="flex flex-col items-center"
                >
                  <span className="text-[10px] font-mono tabular-nums text-slate-500 mb-1 h-4 truncate max-w-full">
                    {selectedCategory === 'ALL'
                      ? m.total > 0
                        ? formatCompactIDR(m.total).replace('Rp ', '')
                        : ''
                      : singleVal > 0
                      ? formatCompactIDR(singleVal).replace('Rp ', '')
                      : ''}
                  </span>

                  <div
                    className={`w-full h-52 flex items-end justify-center border-b border-slate-200 px-0.5 transition-colors ${
                      isHovered ? 'bg-slate-50/80' : ''
                    }`}
                  >
                    {selectedCategory === 'ALL' ? (
                      <div className="w-full max-w-[34px] h-full flex flex-col-reverse justify-start">
                        {m.segments.map((seg) => (
                          <div
                            key={seg.name}
                            style={{
                              height: `${Math.max(
                                2,
                                (seg.amount / categoryAnnualData.maxChartVal) * 100
                              )}%`,
                              backgroundColor: seg.color,
                            }}
                            className="w-full first:rounded-b-none last:rounded-t-[2px] border-t border-white/40"
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="w-full max-w-[34px] h-full flex items-end">
                        <div
                          className="w-full bg-emerald-600 rounded-t-[3px] transition-all"
                          style={{
                            height: `${
                              singleVal > 0
                                ? Math.max(3, (singleVal / categoryAnnualData.maxChartVal) * 100)
                                : 0
                            }%`,
                          }}
                        />
                      </div>
                    )}
                  </div>

                  <span
                    className={`mt-2 text-xs font-medium ${
                      isHovered ? 'text-slate-900 font-semibold' : 'text-slate-600'
                    }`}
                  >
                    {m.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Annual Category x Month Spreadsheet Pivot Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-base font-semibold text-slate-900">
            Tabel Matriks Kategori × 12 Bulan ({selectedYear})
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Rincian nominal pengeluaran per pos kategori dari Januari hingga Desember
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse min-w-[1120px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                <th className="text-left px-4 py-2.5 border-r border-slate-200 sticky left-0 bg-slate-50 z-10 min-w-[160px]">
                  Kategori
                </th>
                {MONTH_SHORT_LABELS.map((lbl) => (
                  <th
                    key={lbl}
                    className="text-right px-2.5 py-2.5 border-r border-slate-200 font-mono"
                  >
                    {lbl}
                  </th>
                ))}
                <th className="text-right px-3 py-2.5 border-r border-slate-200 bg-slate-100/70">
                  Total Setahun
                </th>
                <th className="text-right px-3 py-2.5 bg-slate-100/70">Rata-rata/Bln</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {categoryAnnualData.matrixRows.length === 0 ? (
                <tr>
                  <td colSpan={15} className="px-6 py-10 text-center text-sm text-slate-500">
                    Belum ada data pengeluaran untuk tahun {selectedYear}.
                  </td>
                </tr>
              ) : (
                categoryAnnualData.matrixRows.map((row) => (
                  <tr key={row.category} className="hover:bg-slate-50/80">
                    <td className="px-4 py-2.5 font-medium text-slate-900 border-r border-slate-200 sticky left-0 bg-white">
                      {row.category}
                    </td>
                    {row.months.map((val, mIdx) => (
                      <td
                        key={mIdx}
                        className="px-2.5 py-2.5 text-right font-mono tabular-nums text-slate-700 border-r border-slate-100"
                      >
                        {val > 0 ? formatCompactIDR(val).replace('Rp ', '') : '—'}
                      </td>
                    ))}
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 border-r border-slate-200 bg-slate-50/60">
                      {formatIDR(row.total)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600 bg-slate-50/60">
                      {formatCompactIDR(row.avg)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {categoryAnnualData.matrixRows.length > 0 && (
              <tfoot>
                <tr className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-900">
                  <td className="px-4 py-3 border-r border-slate-200 sticky left-0 bg-slate-50">
                    Total Pengeluaran
                  </td>
                  {monthlySeries.months.map((m) => (
                    <td
                      key={m.monthKey}
                      className="px-2.5 py-3 text-right font-mono tabular-nums border-r border-slate-200"
                    >
                      {m.totalExpense > 0
                        ? formatCompactIDR(m.totalExpense).replace('Rp ', '')
                        : '—'}
                    </td>
                  ))}
                  <td className="px-3 py-3 text-right font-mono tabular-nums border-r border-slate-200">
                    {formatIDR(annualTotals.totalExpense)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums">
                    {formatCompactIDR(annualTotals.totalExpense / 12)}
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
