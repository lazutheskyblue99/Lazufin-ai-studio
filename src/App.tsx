import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  Link2,
  LogOut,
  Menu,
  Plus,
  Settings,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GoogleSignInGate } from './components/GoogleSignInGate';
import { OverviewDashboard } from './components/OverviewDashboard';
import { SpreadsheetLedger } from './components/SpreadsheetLedger';
import { RoutineExpensesView } from './components/RoutineExpensesView';
import { QuickInputLinkView } from './components/QuickInputLinkView';
import { FamilySettingsView } from './components/FamilySettingsView';
import { AnnualAnalyticsView } from './components/AnnualAnalyticsView';
import { RecordHistoryView } from './components/RecordHistoryView';
import { useFamilyFinance } from './hooks/useFamilyFinance';
import { formatMonthLabel, getCurrentMonthKey } from './types/finance';

type ActiveTab =
  | 'overview'
  | 'spreadsheet'
  | 'routines'
  | 'annual'
  | 'history'
  | 'quick_link'
  | 'settings';

function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function DashboardApp() {
  const urlParams = useMemo(() => {
    if (typeof window === 'undefined') return new URLSearchParams();
    return new URLSearchParams(window.location.search);
  }, []);

  const isQuickInputUrl = urlParams.get('mode') === 'input';
  const requestedFamilyId = urlParams.get('familyId');

  const [standaloneInputMode, setStandaloneInputMode] = useState(isQuickInputUrl);
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [spreadsheetCategoryFilter, setSpreadsheetCategoryFilter] = useState('');
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthKey());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const {
    authReady,
    user,
    authError,
    isSigningIn,
    workspaceLoading,
    dataLoading,
    family,
    accessibleFamilies,
    transactions,
    routines,
    budgets,
    history,
    handleSignIn,
    handleSignOut,
    switchFamily,
  } = useFamilyFinance(requestedFamilyId);

  if (!authReady || (user && (workspaceLoading || !family))) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-5 text-sm text-slate-600">
          Menyiapkan buku kas keluarga...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <GoogleSignInGate
        onSignIn={handleSignIn}
        isSigningIn={isSigningIn}
        authError={authError}
        isQuickInputMode={isQuickInputUrl}
      />
    );
  }

  if (!family) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-md w-full space-y-3">
          <h1 className="text-base font-semibold text-slate-900">Akses Buku Kas Tidak Ditemukan</h1>
          <p className="text-sm text-slate-600">
            Pastikan email Google Anda ({user.email}) sudah diundang oleh pemilik buku kas
            keluarga.
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg cursor-pointer"
          >
            Ganti Akun Google
          </button>
        </div>
      </div>
    );
  }

  const memberName = user.displayName || user.email?.split('@')[0] || 'Keluarga';

  // Standalone Quick Input Link Screen (?mode=input)
  if (standaloneInputMode) {
    return (
      <div className="min-h-screen bg-[#F8FAFC]">
        <header className="bg-white border-b border-slate-200 px-4 h-12 flex items-center justify-between gap-4">
          <span className="font-display text-sm font-bold text-slate-900 whitespace-nowrap shrink-0">
            LAZUFin
          </span>
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs text-slate-500 hidden sm:inline truncate max-w-[160px]">
              {memberName}
            </span>
            <button
              type="button"
              onClick={() => {
                setStandaloneInputMode(false);
                window.history.replaceState({}, '', window.location.pathname);
              }}
              className="px-3 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
            >
              Dashboard
            </button>
          </div>
        </header>
        <QuickInputLinkView
          family={family}
          defaultMemberName={memberName}
          isStandaloneMode={true}
          onGoToDashboard={() => {
            setStandaloneInputMode(false);
            window.history.replaceState({}, '', window.location.pathname);
          }}
        />
      </div>
    );
  }

  const navItems: { id: ActiveTab; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Ringkasan', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'spreadsheet', label: 'Spreadsheet Kas', icon: <FileSpreadsheet className="w-4 h-4" /> },
    { id: 'routines', label: 'Pengeluaran Rutin', icon: <CalendarClock className="w-4 h-4" /> },
    { id: 'annual', label: 'Grafik Tahunan', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'history', label: 'Histori Record', icon: <History className="w-4 h-4" /> },
    { id: 'quick_link', label: 'Link Input Cepat', icon: <Link2 className="w-4 h-4" /> },
    { id: 'settings', label: 'Pengaturan', icon: <Settings className="w-4 h-4" /> },
  ];

  const activeNavLabel = navItems.find((i) => i.id === activeTab)?.label ?? 'Ringkasan';

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            LAZUFin
          </span>
        </div>

        <div className="p-4 border-b border-slate-100">
          <label className="block text-[11px] font-medium text-slate-500 mb-1.5">
            Buku Kas Aktif
          </label>
          {accessibleFamilies.length > 1 ? (
            <select
              value={family.id}
              onChange={(e) => void switchFamily(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
            >
              {accessibleFamilies.map((fam) => (
                <option key={fam.id} value={fam.id}>
                  {fam.name}
                </option>
              ))}
            </select>
          ) : (
            <p className="text-sm font-semibold text-slate-900 truncate">{family.name}</p>
          )}
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id !== 'spreadsheet') setSpreadsheetCategoryFilter('');
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900 truncate">{memberName}</p>
            <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            title="Keluar"
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg shrink-0 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-64 max-w-[80vw] bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="font-display text-lg font-bold text-slate-900">LAZUFin</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg whitespace-nowrap cursor-pointer ${
                    activeTab === item.id
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>
            <div className="p-4 border-t border-slate-200 flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700 truncate">{memberName}</span>
              <button
                type="button"
                onClick={handleSignOut}
                className="text-xs text-rose-600 font-medium cursor-pointer"
              >
                Keluar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar Contract: 3 clean zones separated by gap-8 */}
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 md:px-8 flex items-center justify-between gap-4 md:gap-8">
          {/* Zone 1: Context / Breadcrumb */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 cursor-pointer"
              aria-label="Buka menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-sm md:text-base font-semibold text-slate-900 truncate">
              {family.name} <span className="text-slate-300 mx-1.5">/</span> {activeNavLabel}
            </h1>
          </div>

          {/* Zone 2: Month Selector */}
          <div className="hidden sm:flex items-center gap-1 bg-slate-100 p-1 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
              className="p-1 text-slate-600 hover:text-slate-900 hover:bg-white rounded cursor-pointer"
              title="Bulan sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2.5 text-xs font-medium text-slate-800 whitespace-nowrap min-w-[120px] text-center">
              {formatMonthLabel(selectedMonth)}
            </span>
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
              className="p-1 text-slate-600 hover:text-slate-900 hover:bg-white rounded cursor-pointer"
              title="Bulan berikutnya"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Zone 3: 1 Primary CTA */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('quick_link')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Catat Transaksi
            </button>
          </div>
        </header>

        {/* Mobile Month Bar */}
        <div className="sm:hidden bg-white border-b border-slate-200 px-4 py-2 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
            className="p-1 text-slate-600"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-medium text-slate-800">
            {formatMonthLabel(selectedMonth)}
          </span>
          <button
            type="button"
            onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
            className="p-1 text-slate-600"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <main className="flex-1 p-4 md:p-8 max-w-[1400px] w-full mx-auto">
          {dataLoading ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse"
                  />
                ))}
              </div>
              <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewDashboard
                  family={family}
                  selectedMonth={selectedMonth}
                  transactions={transactions}
                  routines={routines}
                  budgets={budgets}
                  memberName={memberName}
                  onOpenQuickInput={() => setActiveTab('quick_link')}
                  onOpenSpreadsheet={(catFilter) => {
                    setSpreadsheetCategoryFilter(catFilter ?? '');
                    setActiveTab('spreadsheet');
                  }}
                  onOpenRoutines={() => setActiveTab('routines')}
                  onOpenAnnual={() => setActiveTab('annual')}
                />
              )}

              {activeTab === 'spreadsheet' && (
                <SpreadsheetLedger
                  family={family}
                  selectedMonth={selectedMonth}
                  transactions={transactions}
                  defaultMemberName={memberName}
                  currentUserUid={user.uid}
                  initialCategoryFilter={spreadsheetCategoryFilter}
                />
              )}

              {activeTab === 'routines' && (
                <RoutineExpensesView
                  family={family}
                  selectedMonth={selectedMonth}
                  routines={routines}
                  memberName={memberName}
                />
              )}

              {activeTab === 'annual' && (
                <AnnualAnalyticsView
                  family={family}
                  transactions={transactions}
                  initialYear={Number(selectedMonth.slice(0, 4)) || new Date().getFullYear()}
                  onSelectMonth={(monthKey) => {
                    setSelectedMonth(monthKey);
                    setActiveTab('overview');
                  }}
                />
              )}

              {activeTab === 'history' && (
                <RecordHistoryView history={history} transactions={transactions} />
              )}

              {activeTab === 'quick_link' && (
                <QuickInputLinkView
                  family={family}
                  defaultMemberName={memberName}
                  isStandaloneMode={false}
                />
              )}

              {activeTab === 'settings' && (
                <FamilySettingsView
                  family={family}
                  budgets={budgets}
                  currentUserUid={user.uid}
                  transactions={transactions}
                  selectedMonth={selectedMonth}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <DashboardApp />
    </ErrorBoundary>
  );
}
