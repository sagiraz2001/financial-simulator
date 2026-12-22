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
} from 'lucide-react';
import { ActiveTab, SavedScenario } from '../types/simulator';

interface HeaderProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  showRealValues: boolean;
  onToggleRealValues: (real: boolean) => void;
  annualInflation: number;
  scenarios: SavedScenario[];
  activeScenarioName: string;
  onSaveScenario: (name: string) => void;
  onLoadScenario: (id: string) => void;
  onDeleteScenario: (id: string) => void;
  onReset: () => void;
  onExportExcel: () => Promise<void>;
  onExportPdf: () => Promise<void>;
  onPrintPdf: () => void;
  isExportingExcel: boolean;
  isExportingPdf: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onTabChange,
  showRealValues,
  onToggleRealValues,
  annualInflation,
  scenarios,
  activeScenarioName,
  onSaveScenario,
  onLoadScenario,
  onDeleteScenario,
  onReset,
  onExportExcel,
  onExportPdf,
  onPrintPdf,
  isExportingExcel,
  isExportingPdf,
}) => {
  const [scenarioMenuOpen, setScenarioMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [newScenarioName, setNewScenarioName] = useState('');

  const scenarioRef = useRef<HTMLDivElement>(null);
  const exportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (scenarioRef.current && !scenarioRef.current.contains(e.target as Node)) {
        setScenarioMenuOpen(false);
      }
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newScenarioName.trim()) return;
    onSaveScenario(newScenarioName);
    setNewScenarioName('');
  };

  const tabs: { id: ActiveTab; label: string; shortLabel: string; icon: React.ReactNode }[] = [
    {
      id: 'realEstate',
      label: 'נדל"ן ומשכנתא',
      shortLabel: 'נדל"ן',
      icon: <Building2 className="w-4 h-4" />,
    },
    {
      id: 'investment',
      label: 'שוק ההון',
      shortLabel: 'שוק ההון',
      icon: <TrendingUp className="w-4 h-4" />,
    },
    {
      id: 'comparison',
      label: 'השוואה ראש-בראש',
      shortLabel: 'השוואה',
      icon: <Scale className="w-4 h-4" />,
    },
  ];

  const isExporting = isExportingExcel || isExportingPdf;

  return (
    <header className="no-print sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6">
        <div className="h-16 flex items-center justify-between gap-2 sm:gap-3">
          {/* Right: Brand */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Calculator className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight truncate">
                סימולטור פיננסי
              </h1>
              <p className="text-[11px] text-slate-500 truncate hidden lg:block">
                דירה בהנחה מול שוק ההון • {activeScenarioName}
              </p>
            </div>
          </div>

          {/* Center: Clean Segmented Pill Tabs (Desktop) */}
          <nav
            aria-label="ניווט ראשי"
            className="hidden md:flex items-center gap-1 p-1 bg-slate-100/90 rounded-full border border-slate-200/60"
          >
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-full transition-all whitespace-nowrap ${
                    isActive
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Left: Global Nominal/Real Toggle (Desktop) + 2 Tidy Dropdowns */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Global Nominal / Real Purchasing Power Toggle (Desktop) */}
            <div
              className="hidden xl:inline-flex items-center p-0.5 bg-slate-100 rounded-xl border border-slate-200/70"
              role="group"
              aria-label="מצב תצוגת ערכים"
            >
              <button
                type="button"
                onClick={() => onToggleRealValues(false)}
                className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg transition-all whitespace-nowrap ${
                  !showRealValues ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600'
                }`}
              >
                נומינלי
              </button>
              <button
                type="button"
                onClick={() => onToggleRealValues(true)}
                className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg transition-all whitespace-nowrap ${
                  showRealValues ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600'
                }`}
              >
                כוח קנייה 2026
              </button>
            </div>

            {/* Dropdown 1: Scenarios */}
            <div className="relative" ref={scenarioRef}>
              <button
                type="button"
                onClick={() => {
                  setScenarioMenuOpen((o) => !o);
                  setExportMenuOpen(false);
                }}
                className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl transition-colors"
              >
                <FolderOpen className="w-3.5 h-3.5 text-slate-500" />
                <span>תרחישים</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {scenarioMenuOpen && (
                <div className="absolute left-0 mt-2 w-76 sm:w-80 bg-white rounded-2xl border border-slate-200 shadow-xl p-3.5 z-50 space-y-3">
                  <form onSubmit={handleSave} className="space-y-2">
                    <label className="text-xs font-bold text-slate-700 block">
                      שמירת תרחיש נוכחי
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        placeholder='למשל: "מערבא שמרני"'
                        value={newScenarioName}
                        onChange={(e) => setNewScenarioName(e.target.value)}
                        className="flex-1 text-xs px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
                      />
                      <button
                        type="submit"
                        disabled={!newScenarioName.trim()}
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 rounded-xl transition-colors"
                      >
                        <BookmarkPlus className="w-3.5 h-3.5" />
                        שמור
                      </button>
                    </div>
                  </form>

                  <div className="border-t border-slate-100 pt-2.5">
                    <div className="text-[11px] font-bold text-slate-500 mb-1.5">
                      תרחישים שמורים ({scenarios.length})
                    </div>
                    {scenarios.length === 0 ? (
                      <p className="text-xs text-slate-400 py-2 text-center">
                        עדיין לא נשמרו תרחישים
                      </p>
                    ) : (
                      <div className="max-h-48 overflow-y-auto space-y-1">
                        {scenarios.map((s) => (
                          <div
                            key={s.id}
                            className="flex items-center justify-between gap-2 p-2 rounded-xl hover:bg-slate-50 transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                onLoadScenario(s.id);
                                setScenarioMenuOpen(false);
                              }}
                              className="text-right flex-1 min-w-0"
                            >
                              <div className="text-xs font-semibold text-slate-800 truncate">
                                {s.name}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {new Date(s.savedAt).toLocaleDateString('he-IL')}
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteScenario(s.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                              title="מחק תרחיש"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="border-t border-slate-100 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        onReset();
                        setScenarioMenuOpen(false);
                      }}
                      className="w-full flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-slate-600 hover:text-rose-700 hover:bg-rose-50/70 rounded-xl transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>איפוס לברירת מחדל</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Dropdown 2: Export Report */}
            <div className="relative" ref={exportRef}>
              <button
                type="button"
                disabled={isExporting}
                onClick={() => {
                  setExportMenuOpen((o) => !o);
                  setScenarioMenuOpen(false);
                }}
                className="inline-flex items-center gap-1 px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-xs transition-colors disabled:opacity-60"
              >
                {isExporting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>ייצוא דוח</span>
                <ChevronDown className="w-3.5 h-3.5 text-indigo-200" />
              </button>

              {exportMenuOpen && (
                <div className="absolute left-0 mt-2 w-64 bg-white rounded-2xl border border-slate-200 shadow-xl p-1.5 z-50 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      onExportExcel();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 text-right text-xs font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 rounded-xl transition-colors"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div>
                      <div className="font-bold">ייצוא ל-Excel (.xlsx)</div>
                      <div className="text-[11px] text-slate-400">4 גיליונות RTL מפורטים</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      onExportPdf();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 text-right text-xs font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-800 rounded-xl transition-colors"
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
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 text-right text-xs font-medium text-slate-700 hover:bg-slate-50 rounded-xl transition-colors"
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
          </div>
        </div>

        {/* Compact Sub-bar for Mobile Tabs + Global Nominal/Real Toggle on < xl */}
        <div className="xl:hidden pb-2.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
          <div className="md:hidden grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange(tab.id)}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold rounded-lg transition-all ${
                    isActive ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.shortLabel}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl sm:w-auto">
            <button
              type="button"
              onClick={() => onToggleRealValues(false)}
              className={`px-3 py-1.5 text-[11px] font-semibold rounded-lg transition-all ${
                !showRealValues ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600'
              }`}
            >
              ערכים נומינליים
            </button>
            <button
              type="button"
              onClick={() => onToggleRealValues(true)}
              className={`px-3 py-1.5 text-[11px] font-semibold rounded-lg transition-all ${
                showRealValues ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600'
              }`}
            >
              כוח קנייה של היום (ריאלי)
            </button>
          </div>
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
