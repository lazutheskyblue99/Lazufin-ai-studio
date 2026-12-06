import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FilePlus2,
  FileSpreadsheet,
  RefreshCw,
  Unlink,
  X,
} from 'lucide-react';
import {
  requestSheetsAccessToken,
  subscribeAccessTokenState,
} from '../lib/firebase';
import {
  createFamilySpreadsheet,
  executeSheetsSync,
  fetchSpreadsheetMeta,
  formatIsoToDDMMYYYY,
  getLinkedSheetConfig,
  GoogleSheetsAuthError,
  parseSpreadsheetId,
  planSheetsSync,
  saveLinkedSheetConfig,
  SheetsSyncPlan,
  SpreadsheetMeta,
} from '../lib/googleSheetsService';
import { FamilyWorkspace, formatIDR, TransactionRecord } from '../types/finance';

interface GoogleSheetsSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  family: FamilyWorkspace;
  isOwner: boolean;
  transactions: TransactionRecord[];
  selectedMonth: string;
  defaultScope: 'month' | 'all';
  onSynced?: (message: string) => void;
}

export const GoogleSheetsSyncModal: React.FC<GoogleSheetsSyncModalProps> = ({
  isOpen,
  onClose,
  family,
  isOwner,
  transactions,
  selectedMonth,
  defaultScope,
  onSynced,
}) => {
  const [hasToken, setHasToken] = useState(false);
  const [authorizing, setAuthorizing] = useState(false);

  const initialLinked = getLinkedSheetConfig(family);
  const [activeSheetId, setActiveSheetId] = useState(initialLinked.googleSheetId);
  const [activeSheetName, setActiveSheetName] = useState(initialLinked.googleSheetName);
  const [activeSheetTab, setActiveSheetTab] = useState(initialLinked.googleSheetTab);
  const [isChangingSheet, setIsChangingSheet] = useState(!initialLinked.googleSheetId);

  const [sheetUrlInput, setSheetUrlInput] = useState(
    initialLinked.googleSheetId
      ? `https://docs.google.com/spreadsheets/d/${initialLinked.googleSheetId}/edit`
      : ''
  );
  const [metaResult, setMetaResult] = useState<SpreadsheetMeta | null>(null);
  const [selectedTabInput, setSelectedTabInput] = useState(initialLinked.googleSheetTab);
  const [loadingMeta, setLoadingMeta] = useState(false);
  const [creatingSheet, setCreatingSheet] = useState(false);

  const [syncScope, setSyncScope] = useState<'month' | 'all'>(defaultScope);
  const [planning, setPlanning] = useState(false);
  const [syncPlan, setSyncPlan] = useState<SheetsSyncPlan | null>(null);
  const [executing, setExecuting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    return subscribeAccessTokenState(setHasToken);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const cfg = getLinkedSheetConfig(family);
    setSyncScope(defaultScope);
    setErrorMsg(null);
    setSuccessMsg(null);
    setSyncPlan(null);
    setMetaResult(null);
    setActiveSheetId(cfg.googleSheetId);
    setActiveSheetName(cfg.googleSheetName);
    setActiveSheetTab(cfg.googleSheetTab);
    setIsChangingSheet(!cfg.googleSheetId);
    setSheetUrlInput(
      cfg.googleSheetId
        ? `https://docs.google.com/spreadsheets/d/${cfg.googleSheetId}/edit`
        : ''
    );
    setSelectedTabInput(cfg.googleSheetTab);
  }, [isOpen, defaultScope, family]);

  const scopedTransactions = useMemo(() => {
    if (syncScope === 'all') return transactions;
    return transactions.filter((t) => t.date.startsWith(selectedMonth));
  }, [transactions, syncScope, selectedMonth]);

  if (!isOpen) return null;

  const handleAuthorizeGoogle = async () => {
    setErrorMsg(null);
    setAuthorizing(true);
    try {
      await requestSheetsAccessToken(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungkan izin Google Sheets.';
      if (!msg.includes('popup-closed-by-user')) {
        setErrorMsg(msg);
      }
    } finally {
      setAuthorizing(false);
    }
  };

  const handleInspectSheet = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const parsedId = parseSpreadsheetId(sheetUrlInput);
    if (!parsedId) {
      setErrorMsg(
        'Link atau ID Google Sheets tidak valid. Tempel link lengkap dari address bar browser.'
      );
      return;
    }

    setLoadingMeta(true);
    try {
      const meta = await fetchSpreadsheetMeta(parsedId);
      setMetaResult(meta);
      const preferredTab =
        meta.tabs.find((t) => t.title === activeSheetTab)?.title ??
        meta.tabs[0]?.title ??
        '';
      setSelectedTabInput(preferredTab);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca metadata spreadsheet.');
    } finally {
      setLoadingMeta(false);
    }
  };

  const handleSaveSheetSelection = async () => {
    if (!metaResult || !selectedTabInput) return;
    setErrorMsg(null);
    try {
      await saveLinkedSheetConfig(family.id, isOwner, {
        googleSheetId: metaResult.spreadsheetId,
        googleSheetName: metaResult.title,
        googleSheetTab: selectedTabInput,
      });
      setActiveSheetId(metaResult.spreadsheetId);
      setActiveSheetName(metaResult.title);
      setActiveSheetTab(selectedTabInput);
      setIsChangingSheet(false);
      setMetaResult(null);
      setSyncPlan(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan spreadsheet.');
    }
  };

  const handleCreateNewSheet = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setCreatingSheet(true);
    try {
      const created = await createFamilySpreadsheet(family.name);
      await saveLinkedSheetConfig(family.id, isOwner, {
        googleSheetId: created.spreadsheetId,
        googleSheetName: created.title,
        googleSheetTab: created.sheetTab,
      });
      setActiveSheetId(created.spreadsheetId);
      setActiveSheetName(created.title);
      setActiveSheetTab(created.sheetTab);
      setSheetUrlInput(`https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`);
      setIsChangingSheet(false);
      setMetaResult(null);
      setSyncPlan(null);
      setSuccessMsg(`Spreadsheet "${created.title}" berhasil dibuat. Klik Periksa Perubahan Data untuk sinkronisasi.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat spreadsheet baru.');
    } finally {
      setCreatingSheet(false);
    }
  };

  const handleUnlinkSheet = async () => {
    setErrorMsg(null);
    try {
      await saveLinkedSheetConfig(family.id, isOwner, {
        googleSheetId: '',
        googleSheetName: '',
        googleSheetTab: '',
      });
      setActiveSheetId('');
      setActiveSheetName('');
      setActiveSheetTab('');
      setSheetUrlInput('');
      setSyncPlan(null);
      setIsChangingSheet(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memutuskan tautan spreadsheet.');
    }
  };

  const handlePlanSync = async (overrideScope?: 'month' | 'all') => {
    const scopeToUse = overrideScope ?? syncScope;
    const txs =
      scopeToUse === 'all'
        ? transactions
        : transactions.filter((t) => t.date.startsWith(selectedMonth));

    if (!activeSheetId || !activeSheetTab) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setPlanning(true);
    try {
      const plan = await planSheetsSync({
        spreadsheetId: activeSheetId,
        sheetTab: activeSheetTab,
        transactions: txs,
      });
      setSyncPlan(plan);
    } catch (err) {
      if (err instanceof GoogleSheetsAuthError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal memeriksa isi Google Sheets.');
      }
      setSyncPlan(null);
    } finally {
      setPlanning(false);
    }
  };

  const handleConfirmExecute = async () => {
    if (!syncPlan) return;
    setErrorMsg(null);
    setExecuting(true);
    try {
      const result = await executeSheetsSync(syncPlan);
      const summaryText = `Google Sheets "${activeSheetName || 'Spreadsheet'}" diperbarui: ${result.appended} baris ditambahkan, ${result.updated} baris diperbarui.`;
      setSuccessMsg(summaryText);
      setSyncPlan(null);
      onSynced?.(summaryText);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui Google Sheets.');
    } finally {
      setExecuting(false);
    }
  };

  const previewItems = syncPlan
    ? [
        ...syncPlan.toUpdate.map((u) => ({ kind: 'Update' as const, tx: u.tx })),
        ...syncPlan.toAppend.map((a) => ({ kind: 'Tambah' as const, tx: a.tx })),
      ]
    : [];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-6 space-y-5 my-8">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-emerald-50 text-emerald-700 shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Sinkron ke Google Sheets
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Perbarui baris transaksi dari LAZUFin ke Google Sheets dengan format tanggal DD/MM/YYYY.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 px-3.5 py-2.5 rounded-lg text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 px-3.5 py-2.5 rounded-lg text-xs flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Step 1: Google Sheets OAuth Connection Gate */}
        {!hasToken ? (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-3">
            <p className="text-sm font-medium text-slate-900">
              Hubungkan Izin Google Sheets
            </p>
            <p className="text-xs text-slate-600 leading-relaxed">
              Untuk membaca dan memperbarui file Google Sheets Anda, izinkan akses Google Sheets pada
              sesi browser ini.
            </p>
            <button
              type="button"
              onClick={handleAuthorizeGoogle}
              disabled={authorizing}
              className="gsi-material-button"
            >
              <div className="gsi-material-button-state" />
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style={{ display: 'block' }}>
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">
                  {authorizing ? 'Menghubungkan...' : 'Masuk & Izinkan Google Sheets'}
                </span>
              </div>
            </button>
          </div>
        ) : isChangingSheet || !activeSheetId ? (
          /* Step 2: Select Existing Spreadsheet or Create New */
          <div className="space-y-4">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800">
                  Opsi 1: Tautkan Spreadsheet yang Sudah Ada
                </span>
                {activeSheetId && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsChangingSheet(false);
                      setMetaResult(null);
                    }}
                    className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    Kembali
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-500">
                Tempel link Google Sheets Anda (misalnya spreadsheet hasil Google Form selama ini).
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={sheetUrlInput}
                  onChange={(e) => setSheetUrlInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                />
                <button
                  type="button"
                  onClick={handleInspectSheet}
                  disabled={loadingMeta || !sheetUrlInput.trim()}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {loadingMeta ? 'Memeriksa...' : 'Periksa Link'}
                </button>
              </div>

              {metaResult && (
                <div className="pt-3 border-t border-slate-200 space-y-3">
                  <div className="text-xs">
                    <span className="text-slate-500">Judul File: </span>
                    <span className="font-semibold text-slate-900">{metaResult.title}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="text-xs font-medium text-slate-700">Pilih Tab Worksheet:</label>
                    <select
                      value={selectedTabInput}
                      onChange={(e) => setSelectedTabInput(e.target.value)}
                      className="flex-1 min-w-[180px] px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    >
                      {metaResult.tabs.map((tab) => (
                        <option key={tab.sheetId} value={tab.title}>
                          {tab.title}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleSaveSheetSelection}
                      className="px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Gunakan Tab Ini
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-slate-800">
                  Opsi 2: Buat Google Sheets Baru Otomatis
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Membuat file baru &ldquo;LAZUFin - {family.name}&rdquo; lengkap dengan kolom standar.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCreateNewSheet}
                disabled={creatingSheet}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                {creatingSheet ? 'Membuat...' : 'Buat Spreadsheet Baru'}
              </button>
            </div>
          </div>
        ) : (
          /* Step 3: Connected Spreadsheet & Explicit Confirmation Preview */
          <div className="space-y-4">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-900 truncate">
                    {activeSheetName || 'Google Spreadsheet'}
                  </span>
                  <span className="text-xs font-mono text-slate-500">· Tab: {activeSheetTab}</span>
                </div>
                <a
                  href={`https://docs.google.com/spreadsheets/d/${activeSheetId}/edit`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-emerald-700 hover:underline mt-1"
                >
                  Buka di Google Sheets
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setIsChangingSheet(true);
                    setSyncPlan(null);
                  }}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  Ganti File
                </button>
                {isOwner && (
                  <button
                    type="button"
                    onClick={handleUnlinkSheet}
                    title="Putuskan tautan"
                    className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Scope Selector + Scan Button */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setSyncScope('month');
                    setSyncPlan(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    syncScope === 'month'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Khusus {selectedMonth} ({transactions.filter((t) => t.date.startsWith(selectedMonth)).length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSyncScope('all');
                    setSyncPlan(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    syncScope === 'all'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Semua Bulan ({transactions.length})
                </button>
              </div>

              <button
                type="button"
                onClick={() => handlePlanSync()}
                disabled={planning || scopedTransactions.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${planning ? 'animate-spin' : ''}`} />
                {planning ? 'Memeriksa...' : 'Periksa Perubahan Data'}
              </button>
            </div>

            {/* Confirmation Dialog Content after Read-Only Scan */}
            {syncPlan && (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="grid grid-cols-3 divide-x divide-slate-200 bg-slate-50 border-b border-slate-200 text-center">
                  <div className="p-3">
                    <p className="text-[11px] text-slate-500">Baris Baru</p>
                    <p className="text-base font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
                      {syncPlan.toAppend.length}
                    </p>
                  </div>
                  <div className="p-3">
                    <p className="text-[11px] text-slate-500">Diperbarui</p>
                    <p className="text-base font-bold font-mono tabular-nums text-amber-700 mt-0.5">
                      {syncPlan.toUpdate.length}
                    </p>
                  </div>
                  <div className="p-3">
                    <p className="text-[11px] text-slate-500">Sudah Sinkron</p>
                    <p className="text-base font-bold font-mono tabular-nums text-slate-700 mt-0.5">
                      {syncPlan.unchangedCount}
                    </p>
                  </div>
                </div>

                {previewItems.length === 0 ? (
                  <div className="p-4 text-xs text-slate-600 text-center">
                    Semua transaksi pada cakupan ini sudah sinkron dengan tab &ldquo;{syncPlan.sheetTab}&rdquo;.
                  </div>
                ) : (
                  <>
                    <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
                      {previewItems.slice(0, 50).map((item) => (
                        <div
                          key={`${item.kind}-${item.tx.id}`}
                          className="px-4 py-2 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`font-semibold shrink-0 ${
                                item.kind === 'Tambah' ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {item.kind}
                            </span>
                            <span className="font-mono tabular-nums text-slate-500 shrink-0">
                              {formatIsoToDDMMYYYY(item.tx.date)}
                            </span>
                            <span className="text-slate-700 truncate">
                              {item.tx.category} · {item.tx.description}
                            </span>
                          </div>
                          <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                            {formatIDR(item.tx.amount)}
                          </span>
                        </div>
                      ))}
                      {previewItems.length > 50 && (
                        <div className="px-4 py-2 text-xs text-slate-500 text-center">
                          +{previewItems.length - 50} baris lainnya
                        </div>
                      )}
                    </div>

                    <div className="p-4 bg-amber-50 border-t border-amber-200 space-y-3">
                      <p className="text-xs text-amber-950 leading-relaxed">
                        <strong>Konfirmasi Update Spreadsheet:</strong> Sebanyak{' '}
                        <strong>{syncPlan.toAppend.length}</strong> transaksi baru akan ditambahkan dan{' '}
                        <strong>{syncPlan.toUpdate.length}</strong> baris akan diperbarui ke tab{' '}
                        <strong>{syncPlan.sheetTab}</strong> di file{' '}
                        <strong>{activeSheetName || 'Google Sheets'}</strong>.
                      </p>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setSyncPlan(null)}
                          disabled={executing}
                          className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          onClick={handleConfirmExecute}
                          disabled={executing}
                          className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {executing ? 'Memperbarui...' : 'Konfirmasi & Update Google Sheets'}
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end pt-1 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
