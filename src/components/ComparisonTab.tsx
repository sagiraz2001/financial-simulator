import React, { useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import { Trophy, Info, Sparkles, HelpCircle, CalendarSync } from 'lucide-react';
import { ComparisonMode, ComparisonSummary } from '../types/simulator';
import { formatCompactILS, formatILS, formatPercent } from '../utils/formatters';

interface ComparisonTabProps {
  mode: ComparisonMode;
  onModeChange: (mode: ComparisonMode) => void;
  comparison: ComparisonSummary;
  realEstateTotalYears: number;
  investmentHorizonYears: number;
  onSyncInvestmentHorizon: (years: number) => void;
}

type DetailView = 'table' | 'matrix';

export const ComparisonTab: React.FC<ComparisonTabProps> = ({
  mode,
  onModeChange,
  comparison,
  realEstateTotalYears,
  investmentHorizonYears,
  onSyncInvestmentHorizon,
}) => {
  const [detailView, setDetailView] = useState<DetailView>('table');
  const [showModeExplainer, setShowModeExplainer] = useState(false);

  const roundedReYears = Math.max(1, Math.round(realEstateTotalYears));
  const horizonMismatch = mode === 'custom' && roundedReYears !== investmentHorizonYears;

  const winnerLabel =
    comparison.winner === 'realEstate'
      ? 'עסקת הנדל"ן (דירה בהנחה) מנצחת'
      : comparison.winner === 'capitalMarket'
        ? 'ההשקעה בשוק ההון מנצחת'
        : 'תיקו פיננסי בין המסלולים';

  const comparisonRows = [
    {
      metric: 'סה"כ כסף שיצא מהכיס',
      re: formatILS(comparison.realEstateOutOfPocket),
      cm: formatILS(comparison.capitalMarketOutOfPocket),
    },
    {
      metric: 'שווי נטו ביד ביציאה',
      re: formatILS(comparison.realEstateExitValue),
      cm: formatILS(comparison.capitalMarketExitValue),
    },
    {
      metric: 'רווח נקי כולל אחרי מס',
      re: formatILS(comparison.realEstateNetProfit, true),
      cm: formatILS(comparison.capitalMarketNetProfit, true),
      highlight: true,
    },
    {
      metric: 'תשואה שנתית אפקטיבית (IRR)',
      re: formatPercent(comparison.realEstateIrr),
      cm: formatPercent(comparison.capitalMarketIrr),
    },
    {
      metric: 'מס משוער ביציאה',
      re: formatILS(comparison.realEstateTax),
      cm: formatILS(comparison.capitalMarketTax),
    },
    {
      metric: 'נזילות',
      re: 'נמוכה (חודשים)',
      cm: 'גבוהה (ימי עסקים)',
    },
    {
      metric: 'מאמץ ניהולי',
      re: 'בינוני–גבוה',
      cm: 'נמוך (אוטומטי)',
    },
  ];

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Mode Bar + Rich In-App Mode Explanation UI */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl w-full sm:w-auto">
            <button
              type="button"
              onClick={() => onModeChange('mirror')}
              className={`px-4 py-1.5 text-xs font-bold rounded-lg transition-all ${
                mode === 'mirror'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              השוואה הוגנת &quot;שקל מול שקל&quot;
            </button>
            <button
              type="button"
              onClick={() => onModeChange('custom')}
              className={`px-4 py-1.5 text-xs font-bold rounded-lg transition-all ${
                mode === 'custom'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              השוואה חופשית
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowModeExplainer((s) => !s)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-800 transition-colors"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>{showModeExplainer ? 'הסתר השוואת מצבים' : 'מה ההבדל בין שני המצבים?'}</span>
          </button>
        </div>

        {/* Active Mode Explanation Banner */}
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200/70 text-xs leading-relaxed">
          <Info className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-bold text-slate-900">
              {mode === 'mirror'
                ? 'מה נבדק כאן? עלות אלטרנטיבית זהה (שקל מול שקל)'
                : 'מה נבדק כאן? השוואה בין שתי תוכניות עצמאיות'}
            </div>
            <p className="text-slate-600">
              {mode === 'mirror'
                ? 'מתעלם מסכום ההפקדה החודשית שהזנת בטאב שוק ההון, ובמקום זאת משקיע במסלול שבחרת בדיוק את אותם הסכומים ובאותם תאריכים שיוצאים מהכיס לטובת הדירה (הון עצמי, מדד, גרייס והשלמת שכירות) — על אותו פרק זמן בדיוק.'
                : 'משווה ישירות בין עסקת הדירה (טאב 1) לבין תוכנית החיסכון האישית שבנית (טאב 2, כולל ההפקדה החודשית ומדרגות ההגדלה), גם אם סך ההשקעה או תקופת הזמן שונים.'}
            </p>
          </div>
        </div>

        {/* Optional 1-Click Horizon Sync Pill in Custom Mode */}
        {horizonMismatch && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            <span>
              תקופת עסקת הנדל&quot;ן היא כ-<strong>{roundedReYears} שנים</strong>, בעוד תוכנית שוק
              ההון מוגדרת ל-<strong>{investmentHorizonYears} שנים</strong>.
            </span>
            <button
              type="button"
              onClick={() => onSyncInvestmentHorizon(roundedReYears)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold transition-colors shrink-0"
            >
              <CalendarSync className="w-3.5 h-3.5" />
              <span>התאם את תקופת שוק ההון ל-{roundedReYears} שנים להשוואה אחידה</span>
            </button>
          </div>
        )}

        {/* Toggleable Side-by-Side Mode Explainer */}
        {showModeExplainer && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1 text-xs">
            <div className="p-3 rounded-xl border border-indigo-200/70 bg-indigo-50/40 space-y-1">
              <div className="font-bold text-indigo-900">השוואה הוגנת &quot;שקל מול שקל&quot;</div>
              <p className="text-slate-700 leading-relaxed">
                עונה על השאלה: <em>&quot;אם במקום לקנות את הדירה הייתי שם את אותו הכסף בדיוק בשוק ההון — איפה הייתי מרוויח יותר?&quot;</em>
              </p>
            </div>
            <div className="p-3 rounded-xl border border-emerald-200/70 bg-emerald-50/40 space-y-1">
              <div className="font-bold text-emerald-900">השוואה חופשית</div>
              <p className="text-slate-700 leading-relaxed">
                עונה על השאלה: <em>&quot;איך תוצאת עסקת הדירה שלי עומדת מול תוכנית החיסכון האישית שבניתי בטאב שוק ההון (כולל מדרגות ההפקדה)?&quot;</em>
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Calm Hero Winner Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-semibold">
            <Trophy className="w-3.5 h-3.5" />
            <span>שורה תחתונה</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            {winnerLabel}
          </h2>
          <p className="text-sm text-slate-600 tabular-nums">
            פער ברווח הנקי:{' '}
            <strong className="text-emerald-700">{formatILS(comparison.profitGap)}</strong>
            {' • '}
            נדל&quot;ן: <strong>{formatILS(comparison.realEstateNetProfit, true)}</strong>
            {' | '}
            שוק ההון: <strong>{formatILS(comparison.capitalMarketNetProfit, true)}</strong>
          </p>
        </div>

        {comparison.breakEvenStockReturn !== null && (
          <div className="bg-slate-50 border border-slate-200/80 rounded-xl px-4 py-3 text-xs sm:text-sm max-w-xs shrink-0">
            <div className="flex items-center gap-1.5 font-bold text-slate-800 mb-1">
              <Sparkles className="w-4 h-4 text-indigo-600" />
              <span>נקודת איזון</span>
            </div>
            <p className="text-slate-600 leading-relaxed tabular-nums">
              שוק ההון יצטרך תשואה שנתית של{' '}
              <strong className="text-indigo-700">
                {formatPercent(comparison.breakEvenStockReturn)}
              </strong>{' '}
              כדי להשתוות לדירה.
            </p>
          </div>
        )}
      </div>

      {/* Dual-Line Net Profit Over Time Chart with Real Hebrew Calendar Dates */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              רווח נקי מצטבר לאורך הזמן (אחרי מס)
            </h3>
            <p className="text-xs text-slate-500">
              השוואה חודשית של הרווח הנקי המשוער במימוש בכל נקודת זמן
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 text-indigo-700">
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" />
              נדל&quot;ן
            </span>
            <span className="inline-flex items-center gap-1.5 text-emerald-700">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              שוק ההון
            </span>
          </div>
        </div>

        <div className="h-72 sm:h-80 w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={comparison.timeline}
              margin={{ top: 10, right: 14, left: 6, bottom: 5 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey="dateLabel"
                tick={{ fontSize: 11, fill: '#64748B' }}
                minTickGap={34}
                axisLine={{ stroke: '#E2E8F0' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748B' }}
                tickFormatter={(v) => formatCompactILS(v)}
                width={60}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const d = payload[0].payload;
                  return (
                    <div
                      dir="rtl"
                      className="bg-white border border-slate-200 rounded-xl shadow-lg p-3 text-xs space-y-1 tabular-nums"
                    >
                      <div className="font-bold text-slate-900">{d.yearLabel}</div>
                      <div className="flex justify-between gap-4">
                        <span className="text-indigo-700">נדל&quot;ן (נטו):</span>
                        <span className="font-bold">
                          {formatILS(d.realEstateNetProfit, true)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-emerald-700">שוק ההון (נטו):</span>
                        <span className="font-bold">
                          {formatILS(d.capitalMarketNetProfit, true)}
                        </span>
                      </div>
                    </div>
                  );
                }}
              />
              <ReferenceLine y={0} stroke="#94A3B8" strokeDasharray="3 3" />
              <Line
                type="monotone"
                dataKey="realEstateNetProfit"
                stroke="#4F46E5"
                strokeWidth={2.5}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="capitalMarketNetProfit"
                stroke="#10B981"
                strokeWidth={2.5}
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Unified Detail Card with Pill Switcher: Comparison Table / 3x3 Sensitivity Matrix */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {detailView === 'table' ? 'טבלת השוואה מפורטת' : 'מטריצת רגישות (3×3)'}
            </h3>
            <p className="text-xs text-slate-500">
              {detailView === 'table'
                ? 'השוואת עלויות, תשואות, מסים ונזילות'
                : 'עליית ערך נדל"ן שנתית מול תשואת שוק ההון שנתית (התא המרכזי = התרחיש הפעיל)'}
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setDetailView('table')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                detailView === 'table'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              טבלת השוואה
            </button>
            <button
              type="button"
              onClick={() => setDetailView('matrix')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                detailView === 'matrix'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              מטריצת רגישות 3×3
            </button>
          </div>
        </div>

        {detailView === 'table' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-right border-collapse tabular-nums">
              <thead>
                <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <th className="py-3 px-4 font-bold">מדד</th>
                  <th className="py-3 px-4 font-bold text-indigo-800">נדל&quot;ן (דירה בהנחה)</th>
                  <th className="py-3 px-4 font-bold text-emerald-800">שוק ההון</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {comparisonRows.map((row) => (
                  <tr
                    key={row.metric}
                    className={row.highlight ? 'bg-slate-50 font-bold' : 'hover:bg-slate-50/50'}
                  >
                    <td className="py-3 px-4 text-slate-700 font-medium">{row.metric}</td>
                    <td className="py-3 px-4 text-slate-900">{row.re}</td>
                    <td className="py-3 px-4 text-slate-900">{row.cm}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-center border-collapse tabular-nums">
              <thead>
                <tr>
                  <th className="p-2.5 text-right text-[11px] font-bold text-slate-500 bg-slate-50 rounded-tr-xl">
                    נדל&quot;ן \ שוק ההון
                  </th>
                  {comparison.stockReturnRates.map((sr, idx) => (
                    <th
                      key={idx}
                      className={`p-2.5 font-bold border-b border-slate-200 ${
                        idx === 1
                          ? 'text-emerald-900 bg-emerald-100/60'
                          : 'text-emerald-800 bg-emerald-50/50'
                      }`}
                    >
                      {sr}% לשנה
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {comparison.sensitivityMatrix.map((row, rIdx) => (
                  <tr key={rIdx}>
                    <td
                      className={`p-3 text-right font-bold ${
                        rIdx === 1
                          ? 'text-indigo-900 bg-indigo-100/50'
                          : 'text-indigo-800 bg-indigo-50/40'
                      }`}
                    >
                      {comparison.appreciationRates[rIdx]}% עלייה
                    </td>
                    {row.map((cell, cIdx) => {
                      const isRe = cell.winner === 'realEstate';
                      const isCm = cell.winner === 'capitalMarket';
                      const isCenter = rIdx === 1 && cIdx === 1;
                      return (
                        <td
                          key={cIdx}
                          className={`p-3 border border-slate-100 ${
                            isCenter ? 'ring-2 ring-inset ring-indigo-500/60' : ''
                          } ${
                            isRe
                              ? 'bg-indigo-50/60 text-indigo-900'
                              : isCm
                                ? 'bg-emerald-50/60 text-emerald-900'
                                : 'bg-slate-50 text-slate-700'
                          }`}
                        >
                          <div className="font-extrabold">
                            {isRe ? 'דירה' : isCm ? 'שוק ההון' : 'תיקו'}
                          </div>
                          <div className="font-semibold mt-0.5">
                            +{formatCompactILS(Math.abs(cell.difference))}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
