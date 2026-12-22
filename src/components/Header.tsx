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
  Calculator,
} from 'lucide-react';
import { ActiveTab, SavedScenario } from '../types/simulator';

interface HeaderProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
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
  const [pdfMenuOpen, setPdfMenuOpen] = useState(false);
  const [newScenarioName, setNewScenarioName] = useState('');

  const scenarioRef = useRef<HTMLDivElement>(null);
  const pdfRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (scenarioRef.current && !scenarioRef.current.contains(e.target as Node)) {
        setScenarioMenuOpen(false);
      }
      if (pdfRef.current && !pdfRef.current.contains(e.target as Node)) {
        setPdfMenuOpen(false);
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
      label: 'נדל"ן ומשכנתא (דירה בהנחה)',
      shortLabel: 'נדל"ן ומשכנתא',
      icon: <Building2 className="w-4 h-4" />,
    },
    {
      id: 'investment',
      label: 'חיסכון והשקעה (שוק ההון)',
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

  return (
    <header className="no-print sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-xs">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6">
        {/* Top bar */}
        <div className="py-3 flex flex-wrap items-center justify-between gap-3">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <Calculator className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight leading-tight">
                סימולטור החלטות פיננסיות | דירה בהנחה מול שוק ההון
              </h1>
              <p className="text-xs text-slate-500 hidden sm:block">
                תרחיש פעיל: <span className="font-semibold text-indigo-700">{activeScenarioName}</span>
              </p>
            </div>
          </div>

          {/* Action Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Scenarios Dropdown */}
            <div className="relative" ref={scenarioRef}>
              <button
                type="button"
                onClick={() => setScenarioMenuOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-xl transition-colors"
              >
                <FolderOpen className="w-4 h-4 text-slate-600" />
                <span>תרחישים ({scenarios.length})</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
              </button>

              {scenarioMenuOpen && (
                <div className="absolute left-0 mt-2 w-80 bg-white rounded-2xl border border-slate-200 shadow-xl p-3 z-50 space-y-3">
                  <form onSubmit={handleSave} className="space-y-2">
                    <label className="text-xs font-bold text-slate-700 block">
                      שמירת מצב נוכחי כתרחיש חדש
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        placeholder='למשל: "תרחיש שמרני"'
                        value={newScenarioName}
                        onChange={(e) => setNewScenarioName(e.target.value)}
                        className="flex-1 text-xs px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                      />
                      <button
                        type="submit"
                        disabled={!newScenarioName.trim()}
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 rounded-lg transition-colors"
                      >
                        <BookmarkPlus className="w-3.5 h-3.5" />
                        שמור
                      </button>
                    </div>
                  </form>

                  <div className="border-t border-slate-100 pt-2">
                    <div className="text-xs font-bold text-slate-600 mb-1.5">תרחישים שמורים</div>
                    {scenarios.length === 0 ? (
                      <p className="text-xs text-slate-400 py-2 text-center">
                        עדיין לא נשמרו תרחישים מותאמים אישית
                      </p>
                    ) : (
                      <div className="max-h-52 overflow-y-auto space-y-1">
                        {scenarios.map((s) => (
                          <div
                            key={s.id}
                            className="flex items-center justify-between gap-2 p-2 rounded-lg hover:bg-slate-50 border border-transparent hover:border-slate-200 transition-colors"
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
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors"
                              title="מחק תרחיש"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Reset Button */}
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors"
              title="איפוס לברירת מחדל"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden md:inline">איפוס לברירת מחדל</span>
            </button>

            {/* Export Excel */}
            <button
              type="button"
              onClick={onExportExcel}
              disabled={isExportingExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl transition-colors disabled:opacity-60"
            >
              {isExportingExcel ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              )}
              <span>ייצוא ל-Excel (.xlsx)</span>
            </button>

            {/* Export PDF Dropdown */}
            <div className="relative" ref={pdfRef}>
              <div className="inline-flex rounded-xl shadow-xs overflow-hidden">
                <button
                  type="button"
                  onClick={onExportPdf}
                  disabled={isExportingPdf}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors disabled:opacity-60"
                >
                  {isExportingPdf ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileText className="w-4 h-4" />
                  )}
                  <span>ייצוא דוח PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPdfMenuOpen((o) => !o)}
                  className="px-2 py-2 bg-indigo-700 hover:bg-indigo-800 text-white border-r border-indigo-500/50 transition-colors"
                  aria-label="אפשרויות PDF נוספות"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>

              {pdfMenuOpen && (
                <div className="absolute left-0 mt-2 w-64 bg-white rounded-xl border border-slate-200 shadow-xl p-1.5 z-50">
                  <button
                    type="button"
                    onClick={() => {
                      setPdfMenuOpen(false);
                      onExportPdf();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-right text-xs font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 rounded-lg transition-colors"
                  >
                    <FileText className="w-4 h-4 text-indigo-600 shrink-0" />
                    <div>
                      <div className="font-semibold">הורדת קובץ PDF (A4)</div>
                      <div className="text-[11px] text-slate-400">3 עמודים מעוצבים עם גרפים</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPdfMenuOpen(false);
                      onPrintPdf();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-right text-xs font-medium text-slate-700 hover:bg-slate-50 rounded-lg transition-colors"
                  >
                    <Printer className="w-4 h-4 text-slate-600 shrink-0" />
                    <div>
                      <div className="font-semibold">הדפסה / PDF וקטורי</div>
                      <div className="text-[11px] text-slate-400">שמירה מהדפדפן עם טקסט ניתן לבחירה</div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="flex items-center gap-1 -mb-px overflow-x-auto">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-semibold border-b-2 transition-all whitespace-nowrap ${
                  isActive
                    ? 'border-indigo-600 text-indigo-700 bg-indigo-50/40'
                    : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-50'
                }`}
              >
                {tab.icon}
                <span className="hidden sm:inline">{tab.label}</span>
                <span className="sm:hidden">{tab.shortLabel}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
};
