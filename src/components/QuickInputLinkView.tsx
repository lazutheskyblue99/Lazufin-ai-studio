import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  MessageCircle,
  Smartphone,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  FamilyWorkspace,
  formatDateShort,
  formatIDR,
  getTodayISO,
  splitFamilyCategories,
  TransactionKind,
  TransactionType,
} from '../types/finance';
import { addTransaction } from '../lib/financeService';

interface QuickInputLinkViewProps {
  family: FamilyWorkspace;
  defaultMemberName: string;
  isStandaloneMode: boolean;
  onGoToDashboard?: () => void;
}

const NOMINAL_PRESETS = [25_000, 50_000, 100_000, 250_000];

export const QuickInputLinkView: React.FC<QuickInputLinkViewProps> = ({
  family,
  defaultMemberName,
  isStandaloneMode,
  onGoToDashboard,
}) => {
  const { expenseCategories, savingsCategories, incomeCategories } = splitFamilyCategories(
    family.categories
  );

  const [kind, setKind] = useState<TransactionKind>('daily');
  const [date, setDate] = useState(getTodayISO());
  const [category, setCategory] = useState(expenseCategories[0] ?? 'Makan & Minum');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [wallet, setWallet] = useState(family.wallets[0] ?? 'BCA');
  const [memberName, setMemberName] = useState(defaultMemberName);
  const [notes, setNotes] = useState('');
  const [showMoreOptions, setShowMoreOptions] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [lastSubmitted, setLastSubmitted] = useState<{
    description: string;
    amount: number;
    category: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const defaultBaseUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '';
  const [customBaseUrl, setCustomBaseUrl] = useState(defaultBaseUrl);
  const [editingBaseUrl, setEditingBaseUrl] = useState(false);

  const cleanBase = (customBaseUrl || defaultBaseUrl).trim().replace(/\/+$/, '');
  const shareUrl = cleanBase
    ? `${cleanBase}?mode=input&familyId=${encodeURIComponent(family.id)}`
    : '';

  const whatsappHref = shareUrl
    ? `https://wa.me/?text=${encodeURIComponent(
        `Link Input Cepat ${family.name}:\n${shareUrl}`
      )}`
    : '#';

  const handleCopyLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard errors if blocked
    }
  };

  const handleAddPreset = (preset: number) => {
    const current = Number(amount.replace(/[^0-9]/g, '')) || 0;
    setAmount(String(current + preset));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount.replace(/[^0-9]/g, ''));
    if (!description.trim() || numericAmount <= 0) return;

    setSubmitting(true);
    try {
      const txType: TransactionType = kind === 'income' ? 'income' : 'expense';
      await addTransaction({
        familyId: family.id,
        date,
        type: txType,
        kind,
        category,
        description: description.trim(),
        amount: numericAmount,
        wallet,
        memberName: memberName.trim() || defaultMemberName,
        source: 'quick_link',
        notes: notes.trim(),
      });
      setLastSubmitted({
        description: description.trim(),
        amount: numericAmount,
        category,
      });
      setDescription('');
      setAmount('');
      setNotes('');
    } finally {
      setSubmitting(false);
    }
  };

  const numericPreview = Number(amount.replace(/[^0-9]/g, '')) || 0;
  const isToday = date === getTodayISO();

  return (
    <div
      className={
        isStandaloneMode
          ? 'max-w-md mx-auto py-4 px-4'
          : 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-start'
      }
    >
      {/* Simple Mobile-First Quick Input Form */}
      <div className={isStandaloneMode ? '' : 'lg:col-span-6'}>
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Catat Cepat</h2>
              <p className="text-xs text-slate-500">{family.name}</p>
            </div>
            {isStandaloneMode && onGoToDashboard && (
              <button
                type="button"
                onClick={onGoToDashboard}
                className="text-xs font-medium text-emerald-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Dashboard →
              </button>
            )}
          </div>

          {lastSubmitted && (
            <div className="mt-4 p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <div className="text-xs text-emerald-950">
                <p className="font-semibold">Masuk ke Spreadsheet</p>
                <p className="text-emerald-800 mt-0.5 tabular-nums">
                  {lastSubmitted.description} · {lastSubmitted.category} ·{' '}
                  <span className="font-mono font-semibold">
                    {formatIDR(lastSubmitted.amount)}
                  </span>
                </p>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {/* 1. Jenis Transaksi */}
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'daily', label: 'Harian' },
                  { id: 'routine', label: 'Rutin' },
                  { id: 'income', label: 'Masuk' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setKind(item.id);
                    if (item.id === 'income') {
                      setCategory(incomeCategories[0] ?? 'Gaji Utama');
                    } else if (incomeCategories.includes(category)) {
                      setCategory(expenseCategories[0] ?? 'Makan & Minum');
                    }
                  }}
                  className={`min-h-[40px] px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    kind === item.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* 2. Nominal */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-700">Nominal (Rp)</label>
                {numericPreview > 0 && (
                  <span className="text-xs font-mono tabular-nums font-semibold text-emerald-700">
                    {formatIDR(numericPreview)}
                  </span>
                )}
              </div>
              <input
                type="text"
                inputMode="numeric"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="0"
                required
                className="w-full min-h-[52px] px-4 py-2.5 text-2xl font-mono tabular-nums font-bold bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
              />
              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                {NOMINAL_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleAddPreset(preset)}
                    className="min-h-[36px] px-3 py-1 text-xs font-mono tabular-nums text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                  >
                    +{preset / 1000}rb
                  </button>
                ))}
                {amount && (
                  <button
                    type="button"
                    onClick={() => setAmount('')}
                    className="min-h-[36px] px-2.5 text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    Hapus
                  </button>
                )}
              </div>
            </div>

            {/* 3. Keperluan */}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Keperluan
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Mis. Makan siang, isi bensin, token PLN"
                required
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
              />
            </div>

            {/* 4. Kategori & Rekening */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kategori
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
                >
                  {kind === 'income' ? (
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
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Rekening
                </label>
                <select
                  value={wallet}
                  onChange={(e) => setWallet(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
                >
                  {family.wallets.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 5. Collapsible Tanggal, Pencatat & Catatan */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowMoreOptions((v) => !v)}
                className="w-full flex items-center justify-between py-2 text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <span className="truncate">
                  {isToday ? 'Hari ini' : formatDateShort(date)} · {memberName || defaultMemberName}
                  {notes ? ` · ${notes}` : ''}
                </span>
                <span className="inline-flex items-center gap-1 text-slate-600 font-medium shrink-0 ml-2">
                  {showMoreOptions ? 'Tutup' : 'Ubah tanggal / catatan'}
                  {showMoreOptions ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </span>
              </button>

              {showMoreOptions && (
                <div className="mt-2 pt-3 border-t border-slate-100 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Tanggal
                      </label>
                      <input
                        type="date"
                        value={date}
                        onChange={(e) => setDate(e.target.value)}
                        required
                        className="w-full min-h-[42px] px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Dicatat Oleh
                      </label>
                      <input
                        type="text"
                        value={memberName}
                        onChange={(e) => setMemberName(e.target.value)}
                        required
                        className="w-full min-h-[42px] px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Catatan (Opsional)
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Catatan singkat..."
                      className="w-full min-h-[42px] px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
                    />
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting || !description.trim() || numericPreview <= 0}
              className="w-full min-h-[48px] py-3 px-5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 rounded-lg transition-colors cursor-pointer"
            >
              {submitting ? 'Menyimpan...' : 'Simpan Transaksi'}
            </button>
          </form>
        </div>
      </div>

      {/* Right Column: Buka Lewat HP (QR Code, WhatsApp, Salin Link) */}
      {!isStandaloneMode && (
        <div className="lg:col-span-6 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-start gap-3">
              <Smartphone className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Buka Link Input Cepat di HP
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  Scan QR code langsung dari kamera HP atau kirim link via WhatsApp agar Anda dan
                  pasangan bisa catat transaksi kapan saja.
                </p>
              </div>
            </div>

            {/* QR Code + Actions */}
            <div className="flex flex-col sm:flex-row items-center gap-5 pt-1">
              <div className="p-3 bg-white border border-slate-200 rounded-xl shrink-0">
                {shareUrl && <QRCodeSVG value={shareUrl} size={136} level="M" />}
              </div>

              <div className="flex-1 w-full space-y-2.5">
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Copy className="w-4 h-4" />
                  {copied ? 'Link Tersalin!' : 'Salin Link HP'}
                </button>

                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4" />
                  Kirim ke WhatsApp
                </a>

                <a
                  href={shareUrl}
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-4 h-4" />
                  Pratinjau Tampilan HP
                </a>
              </div>
            </div>

            {/* Link Preview & Optional Shared URL Override */}
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-600">Alamat Link Input HP</span>
                <button
                  type="button"
                  onClick={() => setEditingBaseUrl((v) => !v)}
                  className="text-xs text-emerald-700 hover:underline cursor-pointer"
                >
                  {editingBaseUrl ? 'Selesai' : 'Ganti URL Share'}
                </button>
              </div>

              {editingBaseUrl && (
                <input
                  type="url"
                  value={customBaseUrl}
                  onChange={(e) => setCustomBaseUrl(e.target.value)}
                  placeholder="Tempel link Share App URL Anda di sini"
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
                />
              )}

              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg font-mono text-[11px] text-slate-600 break-all">
                {shareUrl}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 text-xs text-slate-500 leading-relaxed space-y-1">
              <p className="font-medium text-slate-700">Tips akses cepat di HP:</p>
              <p>
                Setelah link dibuka di browser HP dan login Google, pilih{' '}
                <strong className="text-slate-700">Tambahkan ke Layar Utama</strong> (Add to Home
                Screen) agar muncul sebagai ikon aplikasi.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
