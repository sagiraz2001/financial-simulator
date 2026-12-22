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
import {
  Trophy,
  Info,
  HelpCircle,
  CalendarSync,
  ShieldCheck,
  AlertTriangle,
  ArrowLeftRight,
} from 'lucide-react';
import { ComparisonMode, ComparisonSummary, RealEstateSummary } from '../types/simulator';
import { deflateToToday, formatCompactILS, formatILS, formatPercent } from '../utils/formatters';

interface ComparisonTabProps {
  mode: ComparisonMode;
  onModeChange: (mode: ComparisonMode) => void;
  comparison: ComparisonSummary;
  reSummary: RealEstateSummary;
  showRealValues: boolean;
  annualInflation: number;
  investmentHorizonYears: number;
  onSyncInvestmentHorizon: (years: number) => void;
}

type DetailView = 'table' | 'matrix';

export const ComparisonTab: React.FC<ComparisonTabProps> = ({
  mode,
  onModeChange,
  comparison,
  reSummary,
  showRealValues,
  annualInflation,
  investmentHorizonYears,
  onSyncInvestmentHorizon,
}) => {
  const [detailView, setDetailView] = useState<DetailView>('table');
  const [showModeExplainer, setShowModeExplainer] = useState(false);

  const roundedReYears = Math.max(1, Math.round(reSummary.totalYears));
  const horizonMismatch = mode === 'custom' && roundedReYears !== investmentHorizonYears;

  const defl = (amount: number, years = reSummary.totalYears) =>
    deflateToToday(amount, years, annualInflation, showRealValues);

  const reNetDisplay = defl(comparison.realEstateNetProfit);
  const cmNetDisplay = defl(
    comparison.capitalMarketNetProfit,
    mode === 'mirror' ? reSummary.totalYears : investmentHorizonYears
  );
  const gapDisplay = Math.abs(reNetDisplay - cmNetDisplay);
  const displayWinner =
    reNetDisplay > cmNetDisplay + 100
      ? 'realEstate'
      : cmNetDisplay > reNetDisplay + 100
        ? 'capitalMarket'
        : 'tie';

  const winnerLabel =
    displayWinner === 'realEstate'
      ? 'עסקת הדירה מנצחת'
      : displayWinner === 'capitalMarket'
        ? 'שוק ההון מנצח'
        : 'תיקו פיננסי בין המסלולים';

  const cashFlowPassed = reSummary.negativeCashFlowMonthsCount === 0;
  const has45DayGap = reSummary.upfrontEquityGap > 0;

  const timelineData = comparison.timeline.map((pt) => {
    const yrs = pt.month / 12;
    return {
      ...pt,
      realEstateNetProfit: Math.round(defl(pt.realEstateNetProfit, yrs)),
      capitalMarketNetProfit: Math.round(defl(pt.capitalMarketNetProfit, yrs)),
    };
  });

  const comparisonRows = [
    {
      metric: 'סה"כ כסף שיצא מהכיס (נומינלי)',
      re: formatILS(comparison.realEstateOutOfPocket),
      cm: formatILS(comparison.capitalMarketOutOfPocket),
    },
    {
      metric: `שווי נטו ביד ביציאה${showRealValues ? ' (ריאלי 2026)' : ''}`,
      re: formatILS(defl(comparison.realEstateExitValue)),
      cm: formatILS(
        defl(
          comparison.capitalMarketExitValue,
          mode === 'mirror' ? reSummary.totalYears : investmentHorizonYears
        )
      ),
    },
    {
      metric: `רווח נקי כולל אחרי מס${showRealValues ? ' (ריאלי 2026)' : ''}`,
      re: formatILS(reNetDisplay, true),
      cm: formatILS(cmNetDisplay, true),
      highlight: true,
    },
    {
      metric: 'תשואה שנתית אפקטיבית (IRR נומינלי)',
      re: formatPercent(comparison.realEstateIrr),
      cm: formatPercent(comparison.capitalMarketIrr),
    },
    {
      metric: 'מס משוער ביציאה',
      re: formatILS(defl(comparison.realEstateTax)),
      cm: formatILS(
        defl(
          comparison.capitalMarketTax,
          mode === 'mirror' ? reSummary.totalYears : investmentHorizonYears
        )
      ),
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
      {/* Executive 3-Answer Decision Card ("סיכום להחלטה") */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_8px_rgba(15,23,42,0.04)] overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60">
          <div className="flex items-center gap-2">
            <Trophy className="w-4.5 h-4.5 text-indigo-600" />
            <h2 className="text-base font-extrabold text-slate-900">סיכום להחלטה</h2>
          </div>
          <span className="text-[11px] font-semibold text-slate-500">
            {showRealValues ? 'ערכים בכוח הקנייה של 2026 (ריאלי)' : 'ערכים נומינליים אחרי מס'}
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {/* Pillar 1: The Bottom Line */}
          <div className="p-5 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-xs font-bold text-indigo-600">1. השורה התחתונה</div>
              <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight tabular-nums">
                {winnerLabel} ב-{formatILS(gapDisplay)}
              </div>
              <p className="text-xs text-slate-500 tabular-nums">
                רווח נקי דירה: <strong className="text-slate-800">{formatILS(reNetDisplay, true)}</strong>
                {'  •  '}
                רווח נקי שוק ההון: <strong className="text-slate-800">{formatILS(cmNetDisplay, true)}</strong>
              </p>
            </div>
            <span
              className={`inline-flex items-center self-start sm:self-center px-3 py-1 rounded-full text-xs font-bold ${
                displayWinner === 'realEstate'
                  ? 'bg-indigo-50 text-indigo-700'
                  : displayWinner === 'capitalMarket'
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-slate-100 text-slate-700'
              }`}
            >
              {mode === 'mirror' ? 'השוואה הוגנת שקל מול שקל' : 'השוואה חופשית'}
            </span>
          </div>

          {/* Pillar 2: The Survival Test */}
          <div className="p-5 sm:px-6 space-y-2.5">
            <div className="text-xs font-bold text-slate-600">2. מבחן ההישרדות</div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs tabular-nums">
              <div
                className={`flex items-start gap-2.5 p-3 rounded-xl border ${
                  cashFlowPassed
                    ? 'bg-emerald-50/70 border-emerald-200/80 text-emerald-900'
                    : 'bg-rose-50/70 border-rose-200/80 text-rose-900'
                }`}
              >
                {cashFlowPassed ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="font-bold">תזרים חודשי עד המכירה</div>
                  <div className="mt-0.5">
                    {cashFlowPassed
                      ? `עובר חלק — 0 חודשים שליליים (יתרה מינימלית: ${formatILS(reSummary.minDisposableCashFlow, true)})`
                      : `אזהרה: ${reSummary.negativeCashFlowMonthsCount} חודשים במינוס (שיא גירעון: ${formatILS(reSummary.minDisposableCashFlow, true)})`}
                  </div>
                </div>
              </div>

              <div
                className={`flex items-start gap-2.5 p-3 rounded-xl border ${
                  !has45DayGap
                    ? 'bg-emerald-50/70 border-emerald-200/80 text-emerald-900'
                    : reSummary.gapFundingMode === 'loan' && reSummary.dtiPercent > 38
                      ? 'bg-rose-50/70 border-rose-200/80 text-rose-900'
                      : 'bg-amber-50/70 border-amber-200/80 text-amber-900'
                }`}
              >
                {!has45DayGap ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="font-bold">צוואר בקבוק 45 יום</div>
                  <div className="mt-0.5">
                    {!has45DayGap
                      ? 'אין פער מזומן ב-45 היום הראשונים'
                      : reSummary.gapFundingMode === 'family'
                        ? `פער של ${formatILS(reSummary.upfrontEquityGap)} ב-45 יום — מכוסה ע"י עזרה משפחתית (0% ריבית)`
                        : `פער של ${formatILS(reSummary.upfrontEquityGap)} ב-45 יום — הלוואה משלימה (+${formatILS(reSummary.gapLoanMonthlyPayment)}/ח׳, DTI ${formatPercent(reSummary.dtiPercent)})`}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Pillar 3: The Flip Point */}
          <div className="p-5 sm:px-6 space-y-2">
            <div className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
              <ArrowLeftRight className="w-3.5 h-3.5 text-indigo-600" />
              <span>3. נקודת ההיפוך</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs text-slate-700 tabular-nums">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                {comparison.breakEvenStockReturn !== null ? (
                  <>
                    שוק ההון צריך תשואה שנתית של{' '}
                    <strong className="text-indigo-700">
                      {formatPercent(comparison.breakEvenStockReturn)}
                    </strong>{' '}
                    (נומינלי) כדי לעקוף את הדירה.
                  </>
                ) : (
                  <span>נקודת האיזון נמצאת מחוץ לטווח התשואות הסטנדרטי.</span>
                )}
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                {comparison.flipSalePriceDropPercent > 0 ? (
                  <>
                    הדירה במערבא סופגת עד{' '}
                    <strong className="text-emerald-700">
                      {formatPercent(comparison.flipSalePriceDropPercent)}-
                    </strong>{' '}
                    ירידה במחיר המכירה לפני שההכרעה מתהפכת (ועד{' '}
                    <strong>{formatPercent(reSummary.safetyMarginPercent)}-</strong> לפני שהרווח מתאפס).
                  </>
                ) : (
                  <>
                    כרגע שוק ההון מוביל; הדירה סופגת עד{' '}
                    <strong>{formatPercent(reSummary.safetyMarginPercent)}-</strong> ירידה לפני שהרווח מתאפס.
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Mode Switcher + In-App Explanation Banner */}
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
                ? 'מתעלם מסכום ההפקדה החודשית שהזנת בטאב שוק ההון, ובמקום זאת משקיע במסלול שבחרת בדיוק את אותם הסכומים ובאותם תאריכים שיוצאים מהכיס לטובת הדירה (הון עצמי, מדד, גרייס, הלוואה משלימה והשלמת שכירות) — על אותו פרק זמן בדיוק.'
                : 'משווה ישירות בין עסקת הדירה (טאב 1) לבין תוכנית החיסכון האישית שבנית (טאב 2, כולל ההפקדה החודשית ומדרגות ההגדלה), גם אם סך ההשקעה או תקופת הזמן שונים.'}
            </p>
          </div>
        </div>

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
                עונה על השאלה: <em>&quot;איך תוצאת עסקת הדירה שלי עומדת מול תוכנית החיסכון האישית שבניתי בטאב שוק ההון?&quot;</em>
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Dual-Line Net Profit Chart */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              רווח נקי מצטבר לאורך הזמן {showRealValues ? '(ריאלי 2026)' : '(נומינלי אחרי מס)'}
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
            <LineChart data={timelineData} margin={{ top: 10, right: 14, left: 6, bottom: 5 }}>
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

      {/* Detail Card: Comparison Table / 3x3 Sensitivity Matrix */}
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
                      const diffVal = defl(cell.difference);
                      const isRe = diffVal > 500;
                      const isCm = diffVal < -500;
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
                            +{formatCompactILS(Math.abs(diffVal))}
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
