import { clearCachedAccessToken, requestSheetsAccessToken } from './firebase';
import { updateFamilySettings } from './financeService';
import { FamilyWorkspace, TransactionRecord } from '../types/finance';

export class GoogleSheetsAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GoogleSheetsAuthError';
  }
}

export interface SpreadsheetTabInfo {
  sheetId: number;
  title: string;
}

export interface SpreadsheetMeta {
  spreadsheetId: string;
  title: string;
  tabs: SpreadsheetTabInfo[];
}

export interface PlannedAppendItem {
  tx: TransactionRecord;
  rowValues: (string | number)[];
}

export interface PlannedUpdateItem {
  tx: TransactionRecord;
  sheetRowNumber: number; // 1-based row number in Google Sheets
  rowValues: (string | number)[];
}

export interface SheetsSyncPlan {
  spreadsheetId: string;
  sheetTab: string;
  needsHeader: boolean;
  headerRow: string[];
  toAppend: PlannedAppendItem[];
  toUpdate: PlannedUpdateItem[];
  unchangedCount: number;
  columnCount: number;
}

const STANDARD_HEADERS = [
  'ID',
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

const KIND_LABELS: Record<string, string> = {
  daily: 'Harian',
  routine: 'Rutin',
  income: 'Pemasukan',
};

const SOURCE_LABELS: Record<string, string> = {
  web: 'Web',
  quick_link: 'Link Cepat',
  import: 'Impor CSV',
  routine_auto: 'Tagihan Rutin',
};

export function parseSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{10,128})/);
  if (urlMatch) {
    return urlMatch[1];
  }

  if (/^[a-zA-Z0-9_-]{15,128}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

export function formatIsoToDDMMYYYY(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

export function parseSheetDateToIso(raw: unknown): string | null {
  const text = String(raw ?? '').trim();
  if (!text) return null;

  // Handle Google Form timestamps like "05/12/2026 14:30:00" or "05/12/2026"
  const datePart = text.split(/\s+/)[0];

  const dmy = datePart.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const ymd = datePart.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    const day = Number(ymd[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  return null;
}

function quoteSheetRange(tabTitle: string, cellRange: string): string {
  const escaped = tabTitle.replace(/'/g, "''");
  return `'${escaped}'!${cellRange}`;
}

function columnIndexToLetter(index0: number): string {
  let n = index0 + 1;
  let col = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    col = String.fromCharCode(65 + rem) + col;
    n = Math.floor((n - 1) / 26);
  }
  return col;
}

async function sheetsFetch<T>(url: string, init: RequestInit, token: string): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init.headers || {}),
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });

  if (res.status === 401) {
    clearCachedAccessToken();
    throw new GoogleSheetsAuthError(
      'Sesi izin Google Sheets telah berakhir. Silakan klik Hubungkan Google Sheets lagi.'
    );
  }

  if (!res.ok) {
    let detail = '';
    try {
      const errJson = (await res.json()) as { error?: { message?: string } };
      detail = errJson?.error?.message ?? '';
    } catch {
      // Ignore JSON parse failure
    }
    if (res.status === 403) {
      throw new Error(
        detail.includes('insufficient')
          ? 'Izin akses Google Sheets belum lengkap. Klik Hubungkan Google Sheets untuk menyetujui izin.'
          : 'Akun Google Anda tidak memiliki izin edit pada spreadsheet ini.'
      );
    }
    if (res.status === 404) {
      throw new Error('Spreadsheet atau nama tab tidak ditemukan. Periksa kembali link/ID spreadsheet.');
    }
    throw new Error(detail || `Gagal mengakses Google Sheets (HTTP ${res.status}).`);
  }

  return (await res.json()) as T;
}

export async function fetchSpreadsheetMeta(spreadsheetId: string): Promise<SpreadsheetMeta> {
  const token = await requestSheetsAccessToken();
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}?fields=spreadsheetId,properties.title,sheets.properties(sheetId,title)`;

  const data = await sheetsFetch<{
    spreadsheetId: string;
    properties?: { title?: string };
    sheets?: { properties?: { sheetId?: number; title?: string } }[];
  }>(url, { method: 'GET' }, token);

  const tabs: SpreadsheetTabInfo[] = (data.sheets ?? [])
    .map((s) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title ?? 'Sheet1',
    }))
    .filter((t) => Boolean(t.title));

  return {
    spreadsheetId: data.spreadsheetId || spreadsheetId,
    title: data.properties?.title || 'Spreadsheet Tanpa Judul',
    tabs,
  };
}

export async function createFamilySpreadsheet(
  familyName: string
): Promise<{ spreadsheetId: string; title: string; sheetTab: string }> {
  const token = await requestSheetsAccessToken();
  const sheetTitle = `LAZUFin - ${familyName}`.slice(0, 100);
  const initialTab = 'Catatan Kas';

  const created = await sheetsFetch<{
    spreadsheetId: string;
    properties?: { title?: string };
    sheets?: { properties?: { title?: string } }[];
  }>(
    'https://sheets.googleapis.com/v4/spreadsheets',
    {
      method: 'POST',
      body: JSON.stringify({
        properties: { title: sheetTitle },
        sheets: [{ properties: { title: initialTab } }],
      }),
    },
    token
  );

  const actualTab = created.sheets?.[0]?.properties?.title || initialTab;
  const headerRange = encodeURIComponent(quoteSheetRange(actualTab, 'A1:J1'));
  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      created.spreadsheetId
    )}/values/${headerRange}?valueInputOption=RAW`,
    {
      method: 'PUT',
      body: JSON.stringify({
        values: [STANDARD_HEADERS],
      }),
    },
    token
  );

  return {
    spreadsheetId: created.spreadsheetId,
    title: created.properties?.title || sheetTitle,
    sheetTab: actualTab,
  };
}

interface ColumnMapping {
  hasIdColumn: boolean;
  idCol: number;
  dateCol: number;
  kindCol: number;
  categoryCol: number;
  descriptionCol: number;
  walletCol: number;
  memberCol: number;
  sourceCol: number;
  amountCol: number;
  notesCol: number;
  totalCols: number;
}

function detectColumnMapping(headerRow: string[]): ColumnMapping {
  const normalized = headerRow.map((h) => String(h ?? '').trim().toLowerCase());

  const findCol = (keywords: string[]) =>
    normalized.findIndex((h) => keywords.some((kw) => h === kw || h.includes(kw)));

  const idCol = findCol(['id', 'tx_id', 'ref']);
  const dateCol = findCol(['tanggal', 'tgl', 'date', 'timestamp']);
  const kindCol = findCol(['jenis', 'tipe', 'kind', 'type']);
  const categoryCol = findCol(['kategori', 'category', 'pos']);
  const descriptionCol = findCol(['deskripsi', 'keperluan', 'keterangan', 'description', 'item']);
  const walletCol = findCol(['rekening', 'dompet', 'akun', 'wallet']);
  const memberCol = findCol(['anggota', 'member', 'oleh', 'nama']);
  const sourceCol = findCol(['sumber', 'source']);
  const amountCol = findCol(['nominal', 'jumlah', 'total', 'amount', 'harga']);
  const notesCol = findCol(['catatan', 'notes', 'ket']);

  // Check if this looks like an existing custom/Form sheet vs standard LAZUFin sheet
  if (dateCol !== -1 && (descriptionCol !== -1 || categoryCol !== -1) && amountCol !== -1) {
    return {
      hasIdColumn: idCol !== -1,
      idCol,
      dateCol,
      kindCol,
      categoryCol,
      descriptionCol,
      walletCol,
      memberCol,
      sourceCol,
      amountCol,
      notesCol,
      totalCols: Math.max(headerRow.length, 1),
    };
  }

  // Fallback to positional standard 10-column layout
  return {
    hasIdColumn: true,
    idCol: 0,
    dateCol: 1,
    kindCol: 2,
    categoryCol: 3,
    descriptionCol: 4,
    walletCol: 5,
    memberCol: 6,
    sourceCol: 7,
    amountCol: 8,
    notesCol: 9,
    totalCols: STANDARD_HEADERS.length,
  };
}

function buildStandardRow(tx: TransactionRecord): (string | number)[] {
  return [
    tx.id,
    formatIsoToDDMMYYYY(tx.date),
    KIND_LABELS[tx.kind] || tx.kind,
    tx.category,
    tx.description,
    tx.wallet,
    tx.memberName,
    SOURCE_LABELS[tx.source] || tx.source,
    tx.amount,
    tx.notes || '',
  ];
}

function buildMappedRow(
  tx: TransactionRecord,
  mapping: ColumnMapping,
  existingRow?: unknown[]
): (string | number)[] {
  const row: (string | number)[] = Array.from({ length: mapping.totalCols }, (_, idx) => {
    const existingVal = existingRow?.[idx];
    return existingVal !== undefined && existingVal !== null ? String(existingVal) : '';
  });

  if (mapping.idCol >= 0) row[mapping.idCol] = tx.id;
  if (mapping.dateCol >= 0) row[mapping.dateCol] = formatIsoToDDMMYYYY(tx.date);
  if (mapping.kindCol >= 0) row[mapping.kindCol] = KIND_LABELS[tx.kind] || tx.kind;
  if (mapping.categoryCol >= 0) row[mapping.categoryCol] = tx.category;
  if (mapping.descriptionCol >= 0) row[mapping.descriptionCol] = tx.description;
  if (mapping.walletCol >= 0) row[mapping.walletCol] = tx.wallet;
  if (mapping.memberCol >= 0) row[mapping.memberCol] = tx.memberName;
  if (mapping.sourceCol >= 0) row[mapping.sourceCol] = SOURCE_LABELS[tx.source] || tx.source;
  if (mapping.amountCol >= 0) row[mapping.amountCol] = tx.amount;
  if (mapping.notesCol >= 0) row[mapping.notesCol] = tx.notes || '';

  return row;
}

function rowsDifferForTrackedColumns(
  candidate: (string | number)[],
  existingRow: unknown[],
  mapping: ColumnMapping
): boolean {
  const colsToCompare = [
    mapping.idCol,
    mapping.dateCol,
    mapping.kindCol,
    mapping.categoryCol,
    mapping.descriptionCol,
    mapping.walletCol,
    mapping.memberCol,
    mapping.amountCol,
    mapping.notesCol,
  ].filter((c) => c >= 0);

  for (const colIdx of colsToCompare) {
    const nextVal = candidate[colIdx];
    const prevRaw = existingRow[colIdx];

    if (colIdx === mapping.amountCol) {
      const nextNum = Number(nextVal) || 0;
      const prevNum = Number(String(prevRaw ?? '').replace(/[^0-9-]/g, '')) || 0;
      if (nextNum !== prevNum) return true;
    } else if (colIdx === mapping.dateCol) {
      const nextIso = parseSheetDateToIso(nextVal);
      const prevIso = parseSheetDateToIso(prevRaw);
      if (nextIso && prevIso) {
        if (nextIso !== prevIso) return true;
      } else if (String(nextVal ?? '').trim() !== String(prevRaw ?? '').trim()) {
        return true;
      }
    } else {
      if (String(nextVal ?? '').trim() !== String(prevRaw ?? '').trim()) {
        return true;
      }
    }
  }

  return false;
}

function buildFallbackSignature(dateIso: string, description: string, amount: number): string {
  return `${dateIso}|${description.trim().toLowerCase()}|${Math.round(amount)}`;
}

export async function planSheetsSync(params: {
  spreadsheetId: string;
  sheetTab: string;
  transactions: TransactionRecord[];
}): Promise<SheetsSyncPlan> {
  const token = await requestSheetsAccessToken();
  const readRange = encodeURIComponent(quoteSheetRange(params.sheetTab, 'A1:Z2000'));
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    params.spreadsheetId
  )}/values/${readRange}`;

  const data = await sheetsFetch<{ values?: unknown[][] }>(url, { method: 'GET' }, token);
  const existingValues = data.values ?? [];

  // Sort chronologically (oldest -> newest) so new transactions append naturally at the bottom
  const sortedTxs = [...params.transactions].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    const ta = a.createdAt?.toMillis?.() ?? 0;
    const tb = b.createdAt?.toMillis?.() ?? 0;
    return ta - tb;
  });

  if (existingValues.length === 0) {
    return {
      spreadsheetId: params.spreadsheetId,
      sheetTab: params.sheetTab,
      needsHeader: true,
      headerRow: STANDARD_HEADERS,
      toAppend: sortedTxs.map((tx) => ({ tx, rowValues: buildStandardRow(tx) })),
      toUpdate: [],
      unchangedCount: 0,
      columnCount: STANDARD_HEADERS.length,
    };
  }

  const headerRow = existingValues[0].map((v) => String(v ?? ''));
  const mapping = detectColumnMapping(headerRow);

  const rowById = new Map<string, { rowNumber: number; values: unknown[] }>();
  const rowBySignature = new Map<string, { rowNumber: number; values: unknown[] }>();

  for (let i = 1; i < existingValues.length; i++) {
    const row = existingValues[i] ?? [];
    const sheetRowNumber = i + 1;
    const idVal = mapping.idCol >= 0 ? String(row[mapping.idCol] ?? '').trim() : '';
    if (idVal) {
      rowById.set(idVal, { rowNumber: sheetRowNumber, values: row });
    }

    const rowDateIso =
      mapping.dateCol >= 0 ? parseSheetDateToIso(row[mapping.dateCol]) : null;
    const rowDesc =
      mapping.descriptionCol >= 0 ? String(row[mapping.descriptionCol] ?? '').trim() : '';
    const rowAmt =
      mapping.amountCol >= 0
        ? Number(String(row[mapping.amountCol] ?? '').replace(/[^0-9-]/g, '')) || 0
        : 0;

    if (rowDateIso && rowDesc && rowAmt > 0) {
      const sig = buildFallbackSignature(rowDateIso, rowDesc, rowAmt);
      if (!rowBySignature.has(sig)) {
        rowBySignature.set(sig, { rowNumber: sheetRowNumber, values: row });
      }
    }
  }

  const toAppend: PlannedAppendItem[] = [];
  const toUpdate: PlannedUpdateItem[] = [];
  let unchangedCount = 0;

  sortedTxs.forEach((tx) => {
    const byId = rowById.get(tx.id);
    if (byId) {
      const nextRow = buildMappedRow(tx, mapping, byId.values);
      if (rowsDifferForTrackedColumns(nextRow, byId.values, mapping)) {
        toUpdate.push({
          tx,
          sheetRowNumber: byId.rowNumber,
          rowValues: nextRow,
        });
      } else {
        unchangedCount += 1;
      }
      return;
    }

    const sig = buildFallbackSignature(tx.date, tx.description, tx.amount);
    const bySig = rowBySignature.get(sig);
    if (bySig) {
      // Matched an existing row from Form/CSV without ID: leave unchanged unless ID column exists and is empty
      if (mapping.hasIdColumn && mapping.idCol >= 0 && !String(bySig.values[mapping.idCol] ?? '').trim()) {
        const nextRow = buildMappedRow(tx, mapping, bySig.values);
        toUpdate.push({
          tx,
          sheetRowNumber: bySig.rowNumber,
          rowValues: nextRow,
        });
      } else {
        unchangedCount += 1;
      }
      return;
    }

    toAppend.push({
      tx,
      rowValues: buildMappedRow(tx, mapping),
    });
  });

  return {
    spreadsheetId: params.spreadsheetId,
    sheetTab: params.sheetTab,
    needsHeader: false,
    headerRow,
    toAppend,
    toUpdate,
    unchangedCount,
    columnCount: mapping.totalCols,
  };
}

export async function executeSheetsSync(
  plan: SheetsSyncPlan
): Promise<{ appended: number; updated: number }> {
  const token = await requestSheetsAccessToken();
  const lastColLetter = columnIndexToLetter(Math.max(plan.columnCount - 1, 0));

  let appended = 0;
  let updated = 0;

  if (plan.toUpdate.length > 0) {
    const data = plan.toUpdate.map((item) => ({
      range: quoteSheetRange(
        plan.sheetTab,
        `A${item.sheetRowNumber}:${lastColLetter}${item.sheetRowNumber}`
      ),
      values: [item.rowValues],
    }));

    await sheetsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        plan.spreadsheetId
      )}/values:batchUpdate`,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'RAW',
          data,
        }),
      },
      token
    );
    updated = plan.toUpdate.length;
  }

  if (plan.toAppend.length > 0) {
    const rowsToWrite: (string | number)[][] = [];
    if (plan.needsHeader) {
      rowsToWrite.push(plan.headerRow);
    }
    plan.toAppend.forEach((item) => {
      rowsToWrite.push(item.rowValues);
    });

    const appendRange = encodeURIComponent(quoteSheetRange(plan.sheetTab, `A:${lastColLetter}`));
    await sheetsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        plan.spreadsheetId
      )}/values/${appendRange}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
      {
        method: 'POST',
        body: JSON.stringify({
          values: rowsToWrite,
        }),
      },
      token
    );
    appended = plan.toAppend.length;
  }

  return { appended, updated };
}

export interface LinkedSheetConfig {
  googleSheetId: string;
  googleSheetName: string;
  googleSheetTab: string;
}

const SHEET_CONFIG_STORAGE_PREFIX = 'lazufin_sheet_cfg_';

export function getLinkedSheetConfig(family: FamilyWorkspace): LinkedSheetConfig {
  if (family.googleSheetId) {
    return {
      googleSheetId: family.googleSheetId,
      googleSheetName: family.googleSheetName || '',
      googleSheetTab: family.googleSheetTab || '',
    };
  }
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(`${SHEET_CONFIG_STORAGE_PREFIX}${family.id}`);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<LinkedSheetConfig>;
        if (parsed.googleSheetId) {
          return {
            googleSheetId: parsed.googleSheetId,
            googleSheetName: parsed.googleSheetName || '',
            googleSheetTab: parsed.googleSheetTab || '',
          };
        }
      }
    } catch {
      // Ignore storage errors
    }
  }
  return { googleSheetId: '', googleSheetName: '', googleSheetTab: '' };
}

export async function saveLinkedSheetConfig(
  familyId: string,
  isOwner: boolean,
  config: LinkedSheetConfig
): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      if (config.googleSheetId) {
        window.localStorage.setItem(
          `${SHEET_CONFIG_STORAGE_PREFIX}${familyId}`,
          JSON.stringify(config)
        );
      } else {
        window.localStorage.removeItem(`${SHEET_CONFIG_STORAGE_PREFIX}${familyId}`);
      }
    } catch {
      // Ignore storage errors
    }
  }

  if (isOwner) {
    try {
      await updateFamilySettings(familyId, {
        googleSheetId: config.googleSheetId,
        googleSheetName: config.googleSheetName,
        googleSheetTab: config.googleSheetTab,
      });
    } catch (err) {
      // Keep local config active if remote rules reject optional fields
      console.warn('Could not persist sheet config to Firestore:', err);
    }
  }
}
