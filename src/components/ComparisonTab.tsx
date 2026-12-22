import React from 'react';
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
import { Trophy, Info, Scale, Sparkles } from 'lucide-react';
import { ComparisonMode, ComparisonSummary } from '../types/simulator';
import { formatCompactILS, formatILS, formatPercent } from '../utils/formatters';

interface ComparisonTabProps {
  mode: ComparisonMode;
  onModeChange: (mode: ComparisonMode) => void;
  comparison: ComparisonSummary;
}

export const ComparisonTab: React.FC<ComparisonTabProps> = ({
  mode,
  onModeChange,
  comparison,
}) => {
  const winnerLabel =
    comparison.winner === 'realEstate'
      ? 'עסקת הנדל"ן (דירה בהנחה) מנצחת!'
      : comparison.winner === 'capitalMarket'
        ? 'ההשקעה בשוק ההון מנצחת!'
        : 'תיקו פיננסי בין שני המסלולים';

  const winnerBg =
    comparison.winner === 'realEstate'
      ? 'from-indigo-600 to-blue-700'
      : comparison.winner === 'capitalMarket'
        ? 'from-emerald-600 to-teal-700'
        : 'from-slate-700 to-slate-800';

  const comparisonRows = [
    {
      metric: 'סה"כ כסף שיצא מהכיס',
      re: formatILS(comparison.realEstateOutOfPocket),
      cm: formatILS(comparison.capitalMarketOutOfPocket),
    },
    {
      metric: 'שווי נטו ביד ביציאה (אחרי מס וסילוק)',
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
      metric: 'נזילות ההון',
      re: 'נמוכה (מכירת נכס אורכת חודשים)',
      cm: 'גבוהה (נזילות תוך ימי עסקים בודדים)',
    },
    {
      metric: 'סיכון ותנודתיות',
      re: 'מינוף משכנתא, ריבית, מדד תשומות ושוכרים',
      cm: 'תנודתיות שוק ההון בטווח הקצר',
    },
    {
      metric: 'מאמץ ניהולי והתעסקות',
      re: 'בינוני–גבוה (קבלן, משכנתא, השכרה, מכירה)',
      cm: 'נמוך מאוד (הוראת קבע אוטומטית)',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Mode Toggle + Helper Banner */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <Scale className="w-4 h-4 text-indigo-600" />
            <span>מצב השוואה:</span>
          </div>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl w-full sm:w-auto">
            <button
              type="button"
              onClick={() => onModeChange('mirror')}
              className={`px-4 py-2 text-xs font-bold rounded-lg transition-all ${
                mode === 'mirror'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              השוואה הוגנת &quot;שקל מול שקל&quot; (מומלץ)
            </button>
            <button
              type="button"
              onClick={() => onModeChange('custom')}
              className={`px-4 py-2 text-xs font-bold rounded-lg transition-all ${
                mode === 'custom'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              השוואה חופשית (טאב 1 מול טאב 2)
            </button>
          </div>
        </div>

        {mode === 'mirror' && (
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-indigo-50/70 border border-indigo-200/80 text-xs text-indigo-900">
            <Info className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
            <span>
              כדי שההשוואה תהיה הוגנת, הסימולציה משקיעה בשוק ההון בדיוק את אותם הסכומים ובאותם
              חודשים שהיית מוציא מהכיס על הדירה (הון עצמי + עלויות נלוות בחודש 0, תשלומי בנייה
              ופער השכרה חודשי), לפי התשואה, דמי הניהול ומסלול המס שהוגדרו בטאב שוק ההון.
            </span>
          </div>
        )}
      </div>

      {/* Winner Verdict Banner */}
      <div
        className={`rounded-2xl bg-gradient-to-l ${winnerBg} text-white p-6 shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4`}
      >
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 text-xs font-semibold">
            <Trophy className="w-3.5 h-3.5" />
            <span>שורה תחתונה</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold">{winnerLabel}</h2>
          <p className="text-sm text-white/90 tabular-nums">
            פער ברווח הנקי לטובת המסלול המנצח:{' '}
            <strong className="text-white underline decoration-white/40 underline-offset-4">
              {formatILS(comparison.profitGap)}
            </strong>
          </p>
        </div>

        {comparison.breakEvenStockReturn !== null && (
          <div className="bg-white/15 backdrop-blur-xs border border-white/20 rounded-xl px-4 py-3 text-xs sm:text-sm max-w-sm">
            <div className="flex items-center gap-1.5 font-bold mb-1">
              <Sparkles className="w-4 h-4 text-amber-300" />
              <span>נקודת איזון (Break-Even)</span>
            </div>
            <p className="text-white/95 leading-relaxed tabular-nums">
              שוק ההון יצטרך תשואה שנתית ממוצעת של{' '}
              <strong className="text-amber-200 text-base">
                {formatPercent(comparison.breakEvenStockReturn)}
              </strong>{' '}
              כדי להשתוות לרווח הנקי של הדירה.
            </p>
          </div>
        )}
      </div>

      {/* Dual-Line Net Profit Over Time Chart */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              רווח נקי מצטבר לאורך הזמן — דירה בהנחה מול שוק ההון
            </h3>
            <p className="text-xs text-slate-500">
              השוואה חודשית של הרווח הנקי המשוער במימוש בכל נקודת זמן
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 text-indigo-700">
              <span className="w-3 h-1 rounded-full bg-indigo-600" />
              נדל&quot;ן (דירה בהנחה)
            </span>
            <span className="inline-flex items-center gap-1.5 text-emerald-700">
              <span className="w-3 h-1 rounded-full bg-emerald-500" />
              שוק ההון
            </span>
          </div>
        </div>

        <div className="h-72 w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={comparison.timeline}
              margin={{ top: 10, right: 16, left: 8, bottom: 5 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis
                dataKey="month"
                tick={{ fontSize: 11, fill: '#64748B' }}
                tickFormatter={(m) => `ח׳ ${m}`}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748B' }}
                tickFormatter={(v) => formatCompactILS(v)}
                width={68}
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
                        <span className="text-indigo-700">רווח נקי נדל&quot;ן:</span>
                        <span className="font-bold">
                          {formatILS(d.realEstateNetProfit, true)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-emerald-700">רווח נקי שוק ההון:</span>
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
                strokeWidth={2.75}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="capitalMarketNetProfit"
                stroke="#10B981"
                strokeWidth={2.75}
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Side-by-Side Table + Sensitivity 3x3 Matrix */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Side-by-Side Comparison Table */}
        <div className="xl:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900">טבלת השוואה מפורטת</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <th className="py-3 px-4 font-bold">פרמטר</th>
                  <th className="py-3 px-4 font-bold text-indigo-800">נדל&quot;ן (דירה בהנחה)</th>
                  <th className="py-3 px-4 font-bold text-emerald-800">שוק ההון</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {comparisonRows.map((row) => (
                  <tr
                    key={row.metric}
                    className={row.highlight ? 'bg-indigo-50/40 font-bold' : 'hover:bg-slate-50/60'}
                  >
                    <td className="py-2.5 px-4 text-slate-700 font-semibold">{row.metric}</td>
                    <td className="py-2.5 px-4 text-slate-900">{row.re}</td>
                    <td className="py-2.5 px-4 text-slate-900">{row.cm}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* 3x3 Sensitivity Matrix */}
        <div className="xl:col-span-5 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900 mb-1">
            מטריצת רגישות (3×3) — מי מנצח ובכמה?
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            עליית ערך נדל&quot;ן שנתית (שורות) מול תשואת שוק ההון שנתית (עמודות)
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-center border-collapse tabular-nums">
              <thead>
                <tr>
                  <th className="p-2 text-right text-[11px] font-bold text-slate-500 bg-slate-50 rounded-tr-lg">
                    נדל&quot;ן \ שוק ההון
                  </th>
                  {comparison.stockReturnRates.map((sr) => (
                    <th
                      key={sr}
                      className="p-2 font-bold text-emerald-800 bg-emerald-50/60 border-b border-slate-200"
                    >
                      {sr}% לשנה
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {comparison.sensitivityMatrix.map((row, rIdx) => (
                  <tr key={comparison.appreciationRates[rIdx]}>
                    <td className="p-2.5 text-right font-bold text-indigo-800 bg-indigo-50/50">
                      {comparison.appreciationRates[rIdx]}% עלייה
                    </td>
                    {row.map((cell) => {
                      const isRe = cell.winner === 'realEstate';
                      const isCm = cell.winner === 'capitalMarket';
                      return (
                        <td
                          key={cell.stockReturnRate}
                          className={`p-2.5 border border-slate-100 ${
                            isRe
                              ? 'bg-indigo-50/70 text-indigo-900'
                              : isCm
                                ? 'bg-emerald-50/70 text-emerald-900'
                                : 'bg-slate-50 text-slate-700'
                          }`}
                        >
                          <div className="text-[11px] font-extrabold">
                            {isRe ? 'דירה' : isCm ? 'שוק ההון' : 'תיקו'}
                          </div>
                          <div className="text-[11px] font-semibold mt-0.5">
                            {isRe ? '+' : isCm ? '+' : ''}
                            {formatCompactILS(Math.abs(cell.difference))}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
