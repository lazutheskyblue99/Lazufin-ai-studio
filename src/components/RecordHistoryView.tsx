import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  FileUp,
  History,
  Pencil,
  PlusCircle,
  Search,
  Trash2,
} from 'lucide-react';
import {
  formatDateShort,
  formatIDR,
  formatTimestampID,
  HistoryAction,
  HistoryEntry,
  TransactionRecord,
} from '../types/finance';

interface RecordHistoryViewProps {
  history: HistoryEntry[];
  transactions: TransactionRecord[];
}

const ACTION_META: Record<
  HistoryAction,
  { label: string; colorClass: string; icon: React.ReactNode }
> = {
  create: {
    label: 'Catat Baru',
    colorClass: 'text-emerald-700',
    icon: <PlusCircle className="w-3.5 h-3.5" />,
  },
  update: {
    label: 'Edit Data',
    colorClass: 'text-amber-700',
    icon: <Pencil className="w-3.5 h-3.5" />,
  },
  delete: {
    label: 'Hapus Data',
    colorClass: 'text-rose-600',
    icon: <Trash2 className="w-3.5 h-3.5" />,
  },
  import: {
    label: 'Impor CSV',
    colorClass: 'text-sky-700',
    icon: <FileUp className="w-3.5 h-3.5" />,
  },
  routine_pay: {
    label: 'Bayar Rutin',
    colorClass: 'text-violet-700',
    icon: <CalendarClock className="w-3.5 h-3.5" />,
  },
};

const SOURCE_LABELS: Record<string, string> = {
  web: 'Web',
  quick_link: 'Link Cepat',
  import: 'Impor CSV',
  routine_auto: 'Tagihan Rutin',
};

export const RecordHistoryView: React.FC<RecordHistoryViewProps> = ({
  history,
  transactions,
}) => {
  const [actionFilter, setActionFilter] = useState<'all' | HistoryAction>('all');
  const [search, setSearch] = useState('');

  const filteredHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return history.filter((item) => {
      if (actionFilter !== 'all' && item.action !== actionFilter) return false;
      if (q) {
        const hay = `${item.description} ${item.category} ${item.actorName} ${item.detail} ${item.wallet}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [history, actionFilter, search]);

  const counts = useMemo(() => {
    const c = { create: 0, update: 0, delete: 0, import: 0, routine_pay: 0 };
    history.forEach((h) => {
      if (h.action in c) c[h.action] += 1;
    });
    return c;
  }, [history]);

  return (
    <div className="space-y-6">
      {/* Summary Header */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Log Aktivitas</span>
            <History className="w-4 h-4 text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {history.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Tercatat permanen di buku kas
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500">Pencatatan Baru & Rutin</span>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {counts.create + counts.routine_pay}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {counts.create} input manual · {counts.routine_pay} bayar rutin
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500">Riwayat Edit & Hapus</span>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {counts.update + counts.delete}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {counts.update} perubahan · {counts.delete} penghapusan
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500">Total Record Transaksi Aktif</span>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {transactions.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Tersedia untuk analisis tahunan
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'all', label: 'Semua' },
              { id: 'create', label: 'Catat Baru' },
              { id: 'routine_pay', label: 'Bayar Rutin' },
              { id: 'update', label: 'Edit' },
              { id: 'delete', label: 'Hapus' },
              { id: 'import', label: 'Impor' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActionFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                actionFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari histori transaksi atau pelaku..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
          />
        </div>
      </div>

      {/* Audit History Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Histori Record & Perubahan Data
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Setiap penambahan, perubahan, impor, dan penghapusan transaksi terekam kronologis
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {filteredHistory.length} entri
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[920px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="w-40 px-4 py-2.5 text-left border-r border-slate-200">Waktu Catat</th>
                <th className="w-32 px-4 py-2.5 text-left border-r border-slate-200">Aktivitas</th>
                <th className="w-28 px-4 py-2.5 text-left border-r border-slate-200">Tgl Kas</th>
                <th className="w-36 px-4 py-2.5 text-left border-r border-slate-200">Kategori</th>
                <th className="px-4 py-2.5 text-left border-r border-slate-200">
                  Deskripsi & Rincian
                </th>
                <th className="w-32 px-4 py-2.5 text-right border-r border-slate-200">Nominal</th>
                <th className="w-28 px-4 py-2.5 text-left border-r border-slate-200">Sumber</th>
                <th className="w-32 px-4 py-2.5 text-left">Oleh</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredHistory.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-sm text-slate-500">
                    Belum ada histori aktivitas untuk filter ini. Setiap pencatatan baru, edit, atau
                    penghapusan transaksi akan muncul otomatis di sini.
                  </td>
                </tr>
              ) : (
                filteredHistory.map((item) => {
                  const meta = ACTION_META[item.action] ?? ACTION_META.create;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-500 border-r border-slate-100 whitespace-nowrap">
                        {formatTimestampID(item.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium border-r border-slate-100 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1.5 ${meta.colorClass}`}>
                          {meta.icon}
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-700 border-r border-slate-100 whitespace-nowrap">
                        {item.txDate ? formatDateShort(item.txDate) : '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 border-r border-slate-100">
                        {item.category}
                      </td>
                      <td className="px-4 py-3 border-r border-slate-100">
                        <div className="font-medium text-slate-900">{item.description}</div>
                        {item.detail && (
                          <div className="text-xs text-slate-500 mt-0.5">{item.detail}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 border-r border-slate-100 whitespace-nowrap">
                        {item.amount > 0 ? formatIDR(item.amount) : '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 border-r border-slate-100 whitespace-nowrap">
                        {SOURCE_LABELS[item.source] || item.source}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                        {item.actorName}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
