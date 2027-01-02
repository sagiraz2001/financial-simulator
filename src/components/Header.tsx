import React, { useState, useRef, useEffect } from 'react';
import {
  Building2,
  TrendingUp,
  Scale,
  FileSpreadsheet,
  FileText,
  Printer,
  RotateCcw,
  BookmarkPlus,
  FolderOpen,
  Trash2,
  Loader2,
  ChevronDown,
  Download,
  Calculator,
  Cloud,
  CloudOff,
  LogOut,
  Check,
  RefreshCw,
} from 'lucide-react';
import { ActiveTab, SavedScenario } from '../types/simulator';
import { AuthUser } from '../hooks/useAuth';
import { CloudSyncStatus } from '../lib/firestoreSync';
import { SegmentedControl } from './SegmentedControl';

interface HeaderProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  showRealValues: boolean;
  onToggleRealValues: (real: boolean) => void;
  annualInflation: number;
  scenarios: SavedScenario[];
  activeScenarioId: string | null;
  activeScenarioName: string | null;
  isActiveScenarioDirty: boolean;
  onSaveScenario: (name: string) => void;
  onUpdateActiveScenario: () => void;
  onLoadScenario: (id: string) => void;
  onDeleteScenario: (id: string) => void;
  onReset: () => void;
  onExportExcel: () => Promise<void>;
  onExportPdf: () => Promise<void>;
  onPrintPdf: () => void;
  isExportingExcel: boolean;
  isExportingPdf: boolean;
  user: AuthUser | null;
  authLoading: boolean;
  isSigningIn: boolean;
  isFirebaseConfigured: boolean;
  syncStatus: CloudSyncStatus;
  syncError: string | null;
  onRetrySync: () => void;
  onSignInGoogle: () => void;
  onSignOut: () => void;
}

const GoogleIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.29v3.1A12 12 0 0 0 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.29a12 12 0 0 0 0 10.8l3.99-3.1Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.6l3.99 3.1C6.23 6.86 8.88 4.75 12 4.75Z"
    />
  </svg>
);

function getUserInitials(user: AuthUser): string {
  const source = (user.displayName || user.email || 'U').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onTabChange,
  showRealValues,
  onToggleRealValues,
  annualInflation,
  scenarios,
  activeScenarioId,
  activeScenarioName,
  isActiveScenarioDirty,
  onSaveScenario,
  onUpdateActiveScenario,
  onLoadScenario,
  onDeleteScenario,
  onReset,
  onExportExcel,
  onExportPdf,
  onPrintPdf,
  isExportingExcel,
  isExportingPdf,
  user,
  authLoading,
  isSigningIn,
  isFirebaseConfigured,
  syncStatus,
  syncError,
  onRetrySync,
  onSignInGoogle,
  onSignOut,
}) => {
  const [scenarioMenuOpen, setScenarioMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [newScenarioName, setNewScenarioName] = useState('');
  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [saveMorph, setSaveMorph] = useState(false);
  const [updateMorph, setUpdateMorph] = useState(false);
  const [exportMorph, setExportMorph] = useState(false);

  const scenarioRef = useRef<HTMLDivElement>(null);
  const mobileScenarioStripRef = useRef<HTMLButtonElement>(null);
  const exportRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setAvatarLoadError(false);
  }, [user?.photoURL]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      const inScenario =
        (scenarioRef.current && scenarioRef.current.contains(target)) ||
        (mobileScenarioStripRef.current && mobileScenarioStripRef.current.contains(target));
      if (!inScenario) {
        setScenarioMenuOpen(false);
      }
      if (exportRef.current && !exportRef.current.contains(target)) {
        setExportMenuOpen(false);
      }
      if (userRef.current && !userRef.current.contains(target)) {
        setUserMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setScenarioMenuOpen(false);
        setExportMenuOpen(false);
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newScenarioName.trim()) return;
    onSaveScenario(newScenarioName);
    setNewScenarioName('');
    setSaveMorph(true);
    window.setTimeout(() => setSaveMorph(false), 1200);
  };

  const tabs: { id: ActiveTab; label: string; shortLabel: string; icon: React.ReactNode }[] = [
    {
      id: 'realEstate',
      label: 'נדל"ן ומשכנתא',
      shortLabel: 'נדל"ן',
      icon: <Building2 className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'investment',
      label: 'שוק ההון',
      shortLabel: 'שוק ההון',
      icon: <TrendingUp className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'comparison',
      label: 'השוואה ראש-בראש',
      shortLabel: 'השוואה',
      icon: <Scale className="w-4 h-4 shrink-0" />,
    },
  ];

  const isExporting = isExportingExcel || isExportingPdf;

  const syncMeta = (() => {
    switch (syncStatus) {
      case 'loading':
        return {
          label: 'טוען נתונים...',
          dotClass: 'bg-amber-400 animate-pulse',
          badgeClass: 'bg-amber-50 text-amber-700 border-amber-200/80',
          icon: <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600 shrink-0" />,
        };
      case 'saving':
        return {
          label: 'שומר...',
          dotClass: 'bg-amber-400 animate-pulse',
          badgeClass: 'bg-amber-50 text-amber-700 border-amber-200/80',
          icon: <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600 shrink-0" />,
        };
      case 'error':
        return {
          label: 'שגיאת סנכרון (שמור מקומית)',
          dotClass: 'bg-rose-500',
          badgeClass: 'bg-rose-50 text-rose-700 border-rose-200/80',
          icon: <CloudOff className="w-3.5 h-3.5 text-rose-600 shrink-0" />,
        };
      case 'local':
        return {
          label: 'שמור מקומית',
          dotClass: 'bg-slate-400',
          badgeClass: 'bg-slate-50 text-slate-600 border-slate-200/80',
          icon: <Cloud className="w-3.5 h-3.5 text-slate-400 shrink-0" />,
        };
      case 'synced':
      default:
        return {
          label: 'מסונכרן לענן',
          dotClass: 'bg-emerald-500',
          badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
          icon: <Cloud className="w-3.5 h-3.5 text-emerald-600 shrink-0" />,
        };
    }
  })();

  return (
    <header
      className={`no-print sticky top-0 z-30 bg-white/85 backdrop-blur-md border-b transition-[border-color,box-shadow] duration-200 ${
        isScrolled
          ? 'border-slate-200/90 shadow-[0_4px_16px_rgba(15,23,42,0.06)]'
          : 'border-slate-200/70'
      }`}
    >
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8">
        <div className="relative h-16 flex items-center justify-between gap-1.5 min-[390px]:gap-2 lg:gap-3">
          {/* Right: Brand */}
          <div className="flex items-center gap-1.5 min-[390px]:gap-2 min-w-0 shrink-0">
            <div className="w-7 h-7 min-[390px]:w-8 min-[390px]:h-8 sm:w-9 sm:h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Calculator className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-[11px] min-[390px]:text-xs sm:text-sm lg:text-base font-extrabold text-slate-900 tracking-tight whitespace-nowrap">
                סימולטור פיננסי
              </h1>
            </div>
          </div>

          {/* Center: Clean Sliding Pill Tabs (Desktop) */}
          <nav aria-label="ניווט ראשי" className="hidden md:block shrink-0">
            <SegmentedControl
              ariaLabel="ניווט ראשי"
              value={activeTab}
              onChange={onTabChange}
              trackRoundedClass="rounded-full"
              pillRoundedClass="rounded-full"
              buttonClassName="px-2.5 lg:px-3 py-1.5 text-xs"
              options={tabs.map((tab) => ({
                value: tab.id,
                label: (
                  <>
                    {tab.icon}
                    <span>{tab.label}</span>
                  </>
                ),
              }))}
            />
          </nav>

          {/* Left: Global Nominal/Real Toggle + Active Scenario Pill + Scenarios + Export + Google Auth */}
          <div className="flex items-center gap-1 min-[390px]:gap-1.5 shrink-0">
            {/* Global Nominal / Real Purchasing Power Toggle (Desktop) */}
            <div className="hidden xl:block shrink-0">
              <SegmentedControl<'nominal' | 'real'>
                ariaLabel="מצב תצוגת ערכים"
                size="xs"
                value={showRealValues ? 'real' : 'nominal'}
                onChange={(val) => onToggleRealValues(val === 'real')}
                buttonClassName="px-2 py-1 text-[11px]"
                options={[
                  { value: 'nominal', label: 'נומינלי' },
                  { value: 'real', label: 'ריאלי 2026' },
                ]}
              />
            </div>

            {/* Dropdown 1: Active Scenario Pill + Scenarios Menu */}
            <div className="sm:relative flex items-center gap-1.5 shrink-0" ref={scenarioRef}>
              {/* Desktop Active Scenario Status Pill */}
              <button
                type="button"
                onClick={() => {
                  setScenarioMenuOpen((o) => !o);
                  setExportMenuOpen(false);
                  setUserMenuOpen(false);
                }}
                title={
                  activeScenarioName
                    ? `תרחיש פעיל: ${activeScenarioName}${isActiveScenarioDirty ? ' (שונה)' : ''}`
                    : 'ללא תרחיש טעון — לחץ לטעינה או שמירה'
                }
                className={`group hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold cursor-pointer active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 transition-all whitespace-nowrap ${
                  activeScenarioName
                    ? 'bg-indigo-50/80 text-indigo-800 border-indigo-200/80 hover:bg-indigo-100/70 hover:border-indigo-300'
                    : 'bg-slate-50 text-slate-500 border-slate-200/80 hover:bg-slate-100/80 hover:border-slate-300 hover:text-slate-700'
                }`}
              >
                <span className="truncate max-w-[130px] lg:max-w-[180px]">
                  {activeScenarioName ? `תרחיש פעיל: ${activeScenarioName}` : 'ללא תרחיש טעון'}
                </span>
                {activeScenarioName && isActiveScenarioDirty && (
                  <span className="animate-modal-card px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-bold shrink-0">
                    (שונה)
                  </span>
                )}
              </button>

              <button
                type="button"
                aria-expanded={scenarioMenuOpen}
                aria-haspopup="menu"
                onClick={() => {
                  setScenarioMenuOpen((o) => !o);
                  setExportMenuOpen(false);
                  setUserMenuOpen(false);
                }}
                className="inline-flex items-center gap-1 px-1.5 min-[390px]:px-2 sm:px-2.5 py-1.5 sm:py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 hover:border-slate-300 border border-slate-200 rounded-xl cursor-pointer active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 transition-all whitespace-nowrap"
              >
                <FolderOpen className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span className="hidden sm:inline">תרחישים</span>
                <ChevronDown
                  className={`w-3 h-3 text-slate-400 shrink-0 transition-transform duration-150 ${
                    scenarioMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {scenarioMenuOpen && (
                <div className="animate-dropdown-in origin-top-left absolute left-0 right-0 top-full mt-1 sm:top-full sm:right-auto sm:left-0 sm:mt-2 sm:w-84 bg-white rounded-2xl border border-slate-200 shadow-xl p-3.5 z-50 space-y-3">
                  <form onSubmit={handleSave} className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-slate-700 block">
                        שמור תרחיש חדש
                      </label>
                      {user && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                          <Cloud className="w-3 h-3" />
                          <span>ענן</span>
                        </span>
                      )}
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        placeholder='למשל: "מערבא שמרני"'
                        value={newScenarioName}
                        onChange={(e) => setNewScenarioName(e.target.value)}
                        className="flex-1 text-base sm:text-xs px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-400 transition-all"
                      />
                      <button
                        type="submit"
                        disabled={!newScenarioName.trim() && !saveMorph}
                        className={`inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-white rounded-xl cursor-pointer active:scale-[0.97] transition-all whitespace-nowrap ${
                          saveMorph
                            ? 'bg-emerald-600'
                            : 'bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40'
                        }`}
                      >
                        {saveMorph ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <BookmarkPlus className="w-3.5 h-3.5" />
                        )}
                        <span>{saveMorph ? 'נשמר' : 'שמור'}</span>
                      </button>
                    </div>
                  </form>

                  {activeScenarioId && (isActiveScenarioDirty || updateMorph) && (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateActiveScenario();
                        setUpdateMorph(true);
                        window.setTimeout(() => setUpdateMorph(false), 1200);
                      }}
                      className={`w-full flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold border rounded-xl cursor-pointer active:scale-[0.97] transition-all ${
                        updateMorph
                          ? 'text-emerald-900 bg-emerald-50 border-emerald-200'
                          : 'text-amber-900 bg-amber-50 hover:bg-amber-100 border-amber-200/80'
                      }`}
                    >
                      {updateMorph ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {updateMorph
                          ? 'התרחיש עודכן!'
                          : `עדכן תרחיש פעיל ("${activeScenarioName}")`}
                      </span>
                    </button>
                  )}

                  <div className="border-t border-slate-100 pt-2.5">
                    <div className="text-[11px] font-bold text-slate-500 mb-1.5">
                      טעינת תרחיש קיים ({scenarios.length})
                    </div>
                    {scenarios.length === 0 ? (
                      <p className="text-xs text-slate-400 py-2.5 text-center leading-relaxed">
                        עדיין אין תרחישים שמורים — שמור את המצב הנוכחי כדי לטעון אותו בהמשך
                      </p>
                    ) : (
                      <div className="max-h-52 overflow-y-auto space-y-1.5">
                        {scenarios.map((s) => {
                          const isCurrent = s.id === activeScenarioId;
                          return (
                            <div
                              key={s.id}
                              className={`flex items-center justify-between gap-2 p-2 rounded-xl border transition-colors ${
                                isCurrent
                                  ? 'bg-indigo-50/70 border-indigo-200/80'
                                  : 'border-transparent hover:bg-slate-50'
                              }`}
                            >
                              <div className="text-right flex-1 min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-xs font-semibold text-slate-800 truncate">
                                    {s.name}
                                  </span>
                                  {isCurrent && (
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-bold shrink-0">
                                      <Check className="w-2.5 h-2.5" />
                                      פעיל
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {new Date(s.savedAt).toLocaleDateString('he-IL')}
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onLoadScenario(s.id);
                                    setScenarioMenuOpen(false);
                                  }}
                                  className="px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg cursor-pointer transition-colors"
                                >
                                  טען
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteScenario(s.id)}
                                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer transition-colors"
                                  title="מחק תרחיש"
                                  aria-label={`מחק תרחיש ${s.name}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="border-t border-slate-100 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setScenarioMenuOpen(false);
                        onReset();
                      }}
                      className="w-full flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-slate-600 hover:text-rose-700 hover:bg-rose-50/70 rounded-xl cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40 transition-all"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>איפוס לברירת מחדל</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Dropdown 2: Export Report */}
            <div className="relative shrink-0" ref={exportRef}>
              <button
                type="button"
                disabled={isExporting}
                aria-expanded={exportMenuOpen}
                aria-haspopup="menu"
                onClick={() => {
                  setExportMenuOpen((o) => !o);
                  setScenarioMenuOpen(false);
                  setUserMenuOpen(false);
                }}
                className={`inline-flex items-center gap-1 px-1.5 min-[390px]:px-2 sm:px-3 py-1.5 sm:py-2 text-[11px] min-[390px]:text-xs font-semibold text-white rounded-xl shadow-xs cursor-pointer active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 transition-all disabled:opacity-60 whitespace-nowrap ${
                  exportMorph ? 'bg-emerald-600' : 'bg-indigo-600 hover:bg-indigo-700'
                }`}
              >
                {isExporting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : exportMorph ? (
                  <Check className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Download className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{exportMorph ? 'הורד!' : 'ייצוא דוח'}</span>
                <ChevronDown
                  className={`w-3 h-3 text-indigo-200 shrink-0 transition-transform duration-150 ${
                    exportMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {exportMenuOpen && (
                <div className="animate-dropdown-in origin-top-left absolute left-0 mt-2 w-64 max-w-[calc(100vw-24px)] bg-white rounded-2xl border border-slate-200 shadow-xl p-1.5 z-50 space-y-0.5">
                  <button
                    type="button"
                    onClick={async () => {
                      setExportMenuOpen(false);
                      await onExportExcel();
                      setExportMorph(true);
                      window.setTimeout(() => setExportMorph(false), 1200);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 text-right text-xs font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 rounded-xl cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 transition-all"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div>
                      <div className="font-bold">ייצוא ל-Excel (.xlsx)</div>
                      <div className="text-[11px] text-slate-400">4 גיליונות RTL מפורטים</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setExportMenuOpen(false);
                      await onExportPdf();
                      setExportMorph(true);
                      window.setTimeout(() => setExportMorph(false), 1200);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 text-right text-xs font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-800 rounded-xl cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 transition-all"
                  >
                    <FileText className="w-4 h-4 text-indigo-600 shrink-0" />
                    <div>
                      <div className="font-bold">ייצוא דוח PDF</div>
                      <div className="text-[11px] text-slate-400">3 עמודי A4 מעוצבים עם גרפים</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      onPrintPdf();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 text-right text-xs font-medium text-slate-700 hover:bg-slate-50 rounded-xl cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 transition-all"
                  >
                    <Printer className="w-4 h-4 text-slate-500 shrink-0" />
                    <div>
                      <div className="font-bold">הדפסה / PDF וקטורי</div>
                      <div className="text-[11px] text-slate-400">שמירה ישירה מהדפדפן</div>
                    </div>
                  </button>
                </div>
              )}
            </div>

            {/* Auth Control: Google Sign-In / Signed-In Avatar + Sync Dropdown */}
            <div className="relative shrink-0" ref={userRef}>
              {authLoading && isFirebaseConfigured ? (
                <div
                  aria-label="טוען פרטי חשבון"
                  className="inline-flex items-center gap-1.5 px-2 py-1.5 rounded-full border border-slate-200/80 bg-slate-50"
                >
                  <span className="w-6 h-6 rounded-full bg-slate-200 animate-pulse" />
                  <span className="hidden sm:inline w-12 h-3 rounded bg-slate-200 animate-pulse" />
                </div>
              ) : user ? (
                <>
                  <button
                    type="button"
                    aria-label="תפריט חשבון וסנכרון"
                    aria-expanded={userMenuOpen}
                    aria-haspopup="menu"
                    onClick={() => {
                      setUserMenuOpen((o) => !o);
                      setScenarioMenuOpen(false);
                      setExportMenuOpen(false);
                    }}
                    className="inline-flex items-center gap-1.5 pl-2 pr-1.5 py-1 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 hover:border-slate-300 border border-slate-200 rounded-full cursor-pointer active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 transition-all whitespace-nowrap"
                  >
                    <span className="relative inline-flex shrink-0">
                      {user.photoURL && !avatarLoadError ? (
                        <img
                          src={user.photoURL}
                          alt={user.displayName || 'משתמש'}
                          referrerPolicy="no-referrer"
                          onError={() => setAvatarLoadError(true)}
                          className="w-7 h-7 rounded-full object-cover border border-slate-200"
                        />
                      ) : (
                        <span className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 border border-indigo-200/80 flex items-center justify-center text-[11px] font-bold">
                          {getUserInitials(user)}
                        </span>
                      )}
                      <span
                        title={syncMeta.label}
                        className={`absolute -bottom-0.5 -left-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white ${syncMeta.dotClass}`}
                      />
                    </span>
                    <span
                      className={`hidden 2xl:inline text-[11px] font-semibold max-w-[95px] truncate ${
                        syncStatus === 'error' ? 'text-rose-600' : 'text-slate-700'
                      }`}
                    >
                      {syncStatus === 'loading'
                        ? 'טוען...'
                        : syncStatus === 'saving'
                          ? 'שומר...'
                          : syncStatus === 'error'
                            ? 'שגיאת סנכרון'
                            : 'מסונכרן'}
                    </span>
                    <ChevronDown
                      className={`w-3 h-3 text-slate-400 shrink-0 transition-transform duration-150 ${
                        userMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {userMenuOpen && (
                    <div
                      role="menu"
                      className="animate-dropdown-in origin-top-left absolute left-0 mt-2 w-64 max-w-[calc(100vw-24px)] bg-white rounded-2xl border border-slate-200 shadow-xl p-3 z-50 space-y-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {user.photoURL && !avatarLoadError ? (
                          <img
                            src={user.photoURL}
                            alt={user.displayName || 'משתמש'}
                            referrerPolicy="no-referrer"
                            onError={() => setAvatarLoadError(true)}
                            className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <span className="w-9 h-9 rounded-full bg-indigo-100 text-indigo-700 border border-indigo-200/80 flex items-center justify-center text-xs font-bold shrink-0">
                            {getUserInitials(user)}
                          </span>
                        )}
                        <div className="min-w-0 text-right flex-1">
                          <div className="text-xs font-bold text-slate-900 truncate">
                            {user.displayName || 'משתמש Google'}
                          </div>
                          {user.email && (
                            <div
                              dir="ltr"
                              className="text-[11px] text-slate-500 truncate text-right"
                            >
                              {user.email}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div
                          className={`flex items-start gap-2 px-2.5 py-2 rounded-xl border text-[11px] font-semibold ${syncMeta.badgeClass}`}
                        >
                          <span className="mt-0.5">{syncMeta.icon}</span>
                          <span className="leading-snug">
                            {syncStatus === 'error' && syncError ? syncError : syncMeta.label}
                          </span>
                        </div>
                        {syncStatus === 'error' && (
                          <button
                            type="button"
                            onClick={() => {
                              onRetrySync();
                            }}
                            className="w-full flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-xl cursor-pointer active:scale-[0.97] transition-all"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>נסה לסנכרן שוב</span>
                          </button>
                        )}
                      </div>

                      <div className="border-t border-slate-100 pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            setUserMenuOpen(false);
                            onSignOut();
                          }}
                          className="w-full flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-slate-600 hover:text-rose-700 hover:bg-rose-50/70 rounded-xl cursor-pointer active:scale-[0.97] transition-all"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>התנתק</span>
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  disabled={!isFirebaseConfigured || authLoading || isSigningIn}
                  onClick={onSignInGoogle}
                  title={
                    !isFirebaseConfigured
                      ? 'סנכרון ענן מושבת (הגדרות Firebase לא הוזנו בסביבה זו)'
                      : 'התחבר עם Google לסנכרון תרחישים בין מכשירים'
                  }
                  className={`inline-flex items-center gap-1 min-[390px]:gap-1.5 px-1.5 min-[390px]:px-2 sm:px-2.5 py-1.5 sm:py-2 text-[11px] min-[390px]:text-xs font-semibold rounded-xl border transition-all whitespace-nowrap ${
                    !isFirebaseConfigured
                      ? 'text-slate-400 bg-slate-50 border-slate-200/80 opacity-65 cursor-not-allowed'
                      : 'text-slate-700 bg-white hover:bg-slate-50 hover:border-slate-300 border-slate-200 shadow-2xs cursor-pointer active:scale-[0.97] disabled:opacity-60'
                  }`}
                >
                  {isSigningIn ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600 shrink-0" />
                  ) : (
                    <GoogleIcon className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="hidden sm:inline">התחבר עם Google</span>
                  <span className="sm:hidden">התחבר</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Compact Sub-bar for Mobile Tabs + Global Nominal/Real Toggle on < xl */}
        <div className="xl:hidden pb-2.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
          <div className="md:hidden">
            <SegmentedControl
              ariaLabel="ניווט מובייל"
              fullWidth
              value={activeTab}
              onChange={onTabChange}
              buttonClassName="py-2 px-2 text-xs"
              options={tabs.map((tab) => ({
                value: tab.id,
                label: (
                  <>
                    {tab.icon}
                    <span>{tab.shortLabel}</span>
                  </>
                ),
              }))}
            />
          </div>

          <SegmentedControl<'nominal' | 'real'>
            ariaLabel="מצב תצוגת ערכים במובייל"
            fullWidth
            size="xs"
            className="sm:w-auto"
            value={showRealValues ? 'real' : 'nominal'}
            onChange={(val) => onToggleRealValues(val === 'real')}
            buttonClassName="px-3 py-1.5 text-[11px]"
            options={[
              { value: 'nominal', label: 'ערכים נומינליים' },
              { value: 'real', label: 'כוח קנייה 2026 (ריאלי)' },
            ]}
          />
        </div>

        {/* Mobile Active Scenario Status Strip (< 768px) */}
        <div className="md:hidden pb-2">
          <button
            ref={mobileScenarioStripRef}
            type="button"
            onClick={() => {
              setScenarioMenuOpen((o) => !o);
              setExportMenuOpen(false);
              setUserMenuOpen(false);
            }}
            className={`group w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl border text-[11px] font-semibold cursor-pointer active:scale-[0.98] transition-all ${
              activeScenarioName
                ? 'bg-indigo-50/80 text-indigo-900 border-indigo-200/80 hover:border-indigo-300'
                : 'bg-slate-50 text-slate-600 border-slate-200/80 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <FolderOpen className="w-3.5 h-3.5 shrink-0 text-indigo-600" />
              <span className="truncate">
                {activeScenarioName ? `תרחיש פעיל: ${activeScenarioName}` : 'ללא תרחיש טעון'}
              </span>
              {activeScenarioName && isActiveScenarioDirty && (
                <span className="animate-modal-card px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-bold shrink-0">
                  (שונה)
                </span>
              )}
            </div>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-700 shrink-0">
              <span>החלף / טען</span>
              <ChevronDown
                className={`w-3 h-3 transition-transform duration-150 group-hover:translate-y-0.5 ${
                  scenarioMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </span>
          </button>
        </div>

        {/* Subtle Active Real Purchasing Power Indicator */}
        {showRealValues && (
          <div className="pb-2 flex justify-center">
            <span className="inline-flex items-center px-3 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200/70 tabular-nums">
              מוצג בכוח הקנייה של 2026 (בניכוי {annualInflation}% אינפלציה שנתית)
            </span>
          </div>
        )}
      </div>
    </header>
  );
};
