import React, { useMemo, useState } from 'react';
import { CalendarClock, CheckCircle2, Clock, Plus, Trash2, X } from 'lucide-react';
import {
  FamilyWorkspace,
  formatIDR,
  formatMonthLabel,
  getTodayISO,
  RoutineBill,
  splitFamilyCategories,
} from '../types/finance';
import {
  addRoutineBill,
  deleteRoutineBill,
  payRoutineBillAndLog,
  updateRoutineBill,
} from '../lib/financeService';

interface RoutineExpensesViewProps {
  family: FamilyWorkspace;
  selectedMonth: string;
  routines: RoutineBill[];
  memberName: string;
}

export const RoutineExpensesView: React.FC<RoutineExpensesViewProps> = ({
  family,
  selectedMonth,
  routines,
  memberName,
}) => {
  const { expenseCategories, savingsCategories } = splitFamilyCategories(family.categories);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(
    expenseCategories.includes('Listrik & Air')
      ? 'Listrik & Air'
      : expenseCategories[0] ?? 'Rumah Tangga'
  );
  const [estimatedAmount, setEstimatedAmount] = useState('');
  const [dueDay, setDueDay] = useState('10');
  const [wallet, setWallet] = useState(family.wallets[0] ?? 'BCA');
  const [creating, setCreating] = useState(false);

  // Pay confirmation inline modal
  const [payingRoutine, setPayingRoutine] = useState<RoutineBill | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(getTodayISO());
  const [paying, setPaying] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const stats = useMemo(() => {
    const active = routines.filter((r) => r.isActive);
    const totalEstimated = active.reduce((acc, r) => acc + r.estimatedAmount, 0);
    const paid = active.filter((r) => r.lastPaidMonth === selectedMonth);
    const totalPaidEstimate = paid.reduce((acc, r) => acc + r.estimatedAmount, 0);
    return {
      activeCount: active.length,
      paidCount: paid.length,
      totalEstimated,
      totalPaidEstimate,
      remainingEstimate: Math.max(0, totalEstimated - totalPaidEstimate),
    };
  }, [routines, selectedMonth]);

  const handleCreateRoutine = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(estimatedAmount.replace(/[^0-9]/g, '')) || 0;
    if (!title.trim()) return;
    setCreating(true);
    try {
      await addRoutineBill({
        familyId: family.id,
        title: title.trim(),
        category,
        estimatedAmount: amt,
        dueDay: Number(dueDay) || 1,
        wallet,
      });
      setTitle('');
      setEstimatedAmount('');
    } finally {
      setCreating(false);
    }
  };

  const openPayDialog = (rt: RoutineBill) => {
    setPayingRoutine(rt);
    setPayAmount(String(rt.estimatedAmount || ''));
    setPayDate(getTodayISO());
  };

  const handleConfirmPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingRoutine) return;
    const amt = Number(payAmount.replace(/[^0-9]/g, ''));
    if (amt <= 0) return;

    setPaying(true);
    try {
      await payRoutineBillAndLog(payingRoutine, amt, payDate, memberName);
      setPayingRoutine(null);
    } finally {
      setPaying(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Routine Summary Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Estimasi Rutin Bulanan</span>
            <CalendarClock className="w-4 h-4 text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatIDR(stats.totalEstimated)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {stats.activeCount} pos tagihan aktif
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Status Bulan {formatMonthLabel(selectedMonth)}</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {stats.paidCount} / {stats.activeCount} Lunas
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            Terbayar: {formatIDR(stats.totalPaidEstimate)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Sisa Kewajiban Rutin</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatIDR(stats.remainingEstimate)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Klik Catat Bayar untuk otomatis masuk ke Spreadsheet Kas
          </p>
        </div>
      </div>

      {/* Add New Routine Bill Form */}
      <form
        onSubmit={handleCreateRoutine}
        className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
      >
        <h2 className="text-sm font-semibold text-slate-900">
          Tambah Pos Pengeluaran Rutin Bulanan
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Nama tagihan (mis. Listrik PLN)"
            required
            className="lg:col-span-2 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
          >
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
          </select>
          <input
            type="text"
            inputMode="numeric"
            value={estimatedAmount}
            onChange={(e) => setEstimatedAmount(e.target.value.replace(/[^0-9]/g, ''))}
            placeholder="Estimasi Rp"
            className="px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
          />
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              max={31}
              value={dueDay}
              onChange={(e) => setDueDay(e.target.value)}
              title="Tanggal jatuh tempo"
              className="w-20 px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
            />
            <select
              value={wallet}
              onChange={(e) => setWallet(e.target.value)}
              className="flex-1 px-2.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
            >
              {family.wallets.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={creating || !title.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Tambah Rutin
          </button>
        </div>
      </form>

      {/* Routine Bills Spreadsheet Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[820px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="w-16 px-4 py-2.5 text-center border-r border-slate-200">Tgl</th>
                <th className="px-4 py-2.5 text-left border-r border-slate-200">Tagihan Rutin</th>
                <th className="px-4 py-2.5 text-left border-r border-slate-200">Kategori</th>
                <th className="px-4 py-2.5 text-left border-r border-slate-200">Rekening</th>
                <th className="px-4 py-2.5 text-right border-r border-slate-200">Estimasi</th>
                <th className="px-4 py-2.5 text-left border-r border-slate-200">Status Bulan Ini</th>
                <th className="w-48 px-4 py-2.5 text-center">Tindakan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {routines.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-10 text-center text-sm text-slate-500">
                    Belum ada tagihan rutin terdaftar. Tambahkan tagihan bulanan seperti listrik,
                    internet, cicilan, atau SPP di atas.
                  </td>
                </tr>
              ) : (
                routines.map((rt) => {
                  const isPaid = rt.lastPaidMonth === selectedMonth;
                  return (
                    <tr
                      key={rt.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        !rt.isActive ? 'opacity-50' : ''
                      }`}
                    >
                      <td className="px-4 py-3 text-center font-mono tabular-nums text-xs text-slate-600 border-r border-slate-100">
                        Tgl {rt.dueDay}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900 border-r border-slate-100">
                        {rt.title}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 border-r border-slate-100">
                        {rt.category}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 border-r border-slate-100">
                        {rt.wallet}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 border-r border-slate-100">
                        {formatIDR(rt.estimatedAmount)}
                      </td>
                      <td className="px-4 py-3 border-r border-slate-100 text-xs font-medium">
                        {isPaid ? (
                          <span className="inline-flex items-center gap-1.5 text-emerald-700">
                            <CheckCircle2 className="w-4 h-4" />
                            Lunas ({selectedMonth})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-amber-700">
                            <Clock className="w-4 h-4" />
                            Belum Bayar
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {confirmDeleteId === rt.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                void deleteRoutineBill(family.id, rt.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2.5 py-1 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded cursor-pointer"
                            >
                              Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openPayDialog(rt)}
                              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                isPaid
                                  ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                  : 'bg-emerald-700 text-white hover:bg-emerald-800'
                              }`}
                            >
                              {isPaid ? 'Bayar Lagi' : 'Catat Bayar'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void updateRoutineBill(family.id, rt.id, { isActive: !rt.isActive })
                              }
                              className="text-xs text-slate-500 hover:text-slate-900 px-1.5 py-1 cursor-pointer"
                            >
                              {rt.isActive ? 'Nonaktif' : 'Aktifkan'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(rt.id)}
                              title="Hapus tagihan rutin"
                              className="p-1.5 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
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
          </table>
        </div>
      </div>

      {/* Confirm Routine Payment Modal */}
      {payingRoutine && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmPay}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Catat Pembayaran Tagihan Rutin
              </h3>
              <button
                type="button"
                onClick={() => setPayingRoutine(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              {payingRoutine.title} · {payingRoutine.category} · {payingRoutine.wallet}
            </p>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nominal Aktual Dibayar (Rp)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value.replace(/[^0-9]/g, ''))}
                required
                className="w-full px-3 py-2 text-base font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tanggal Pembayaran
              </label>
              <input
                type="date"
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setPayingRoutine(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={paying}
                className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 rounded-lg cursor-pointer"
              >
                {paying ? 'Menyimpan...' : 'Simpan & Tandai Lunas'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
