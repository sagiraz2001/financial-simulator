import React, { useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ReferenceArea,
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
import {
  ComparisonChartMode,
  ComparisonDetailView,
  ComparisonMode,
  ComparisonSummary,
  InvestmentSummary,
  RealEstateSummary,
} from '../types/simulator';
import { deflateToToday, formatCompactILS, formatILS, formatPercent } from '../utils/formatters';
import { DeductionReceiptLine, NetProfitDisclaimer } from './NetProfitDisclaimer';
import { ChartScrubBar, useIsMobileViewport } from './ChartScrubBar';
import { SegmentedControl } from './SegmentedControl';

interface ComparisonTabProps {
  mode: ComparisonMode;
  onModeChange: (mode: ComparisonMode) => void;
  comparison: ComparisonSummary;
  reSummary: RealEstateSummary;
  invSummary: InvestmentSummary;
  showRealValues: boolean;
  annualInflation: number;
  investmentHorizonYears: number;
  onSyncInvestmentHorizon: (years: number) => void;
  chartProfitMode?: ComparisonChartMode;
  onChartProfitModeChange?: (mode: ComparisonChartMode) => void;
  detailView?: ComparisonDetailView;
  onDetailViewChange?: (view: ComparisonDetailView) => void;
}

type DetailView = ComparisonDetailView;
type ChartProfitMode = ComparisonChartMode;

function computeDynamicYAxis(values: number[]): {
  domain: [number, number];
  ticks: number[];
} {
  const rawMin = Math.min(0, ...values);
  const rawMax = Math.max(0, ...values);
  const span = Math.max(50_000, rawMax - rawMin);
  const targetMin = rawMin < 0 ? rawMin - span * 0.085 : 0;
  const targetMax = rawMax > 0 ? rawMax + span * 0.085 : 0;
  const paddedSpan = Math.max(50_000, targetMax - targetMin);

  const candidateSteps = [
    10_000, 25_000, 50_000, 100_000, 150_000, 200_000, 250_000, 500_000, 1_000_000, 2_000_000,
  ];
  const step =
    candidateSteps.find((s) => paddedSpan / s <= 8.5) ??
    Math.ceil(paddedSpan / 7 / 1_000_000) * 1_000_000;

  const snapUnit = step >= 50_000 ? step / 2 : step;
  const domainMin = rawMin < 0 ? Math.floor(targetMin / snapUnit) * snapUnit : 0;
  const domainMax = rawMax > 0 ? Math.ceil(targetMax / snapUnit) * snapUnit : 0;

  const ticks: number[] = [];
  const firstTick = Math.ceil(domainMin / step) * step;
  for (let t = firstTick; t <= domainMax + 0.5; t += step) {
    ticks.push(Math.round(t));
  }
  return { domain: [domainMin, domainMax], ticks };
}

export const ComparisonTab: React.FC<ComparisonTabProps> = ({
  mode,
  onModeChange,
  comparison,
  reSummary,
  invSummary,
  showRealValues,
  annualInflation,
  investmentHorizonYears,
  onSyncInvestmentHorizon,
  chartProfitMode: controlledChartMode,
  onChartProfitModeChange,
  detailView: controlledDetailView,
  onDetailViewChange,
}) => {
  const [localDetailView, setLocalDetailView] = useState<DetailView>('table');
  const [localChartProfitMode, setLocalChartProfitMode] = useState<ChartProfitMode>('realized');
  const detailView = controlledDetailView ?? localDetailView;
  const setDetailView = (v: DetailView) => {
    setLocalDetailView(v);
    onDetailViewChange?.(v);
  };
  const chartProfitMode = controlledChartMode ?? localChartProfitMode;
  const setChartProfitMode = (m: ChartProfitMode) => {
    setLocalChartProfitMode(m);
    onChartProfitModeChange?.(m);
  };
  const [showModeExplainer, setShowModeExplainer] = useState(false);
  const [inspectedMonth, setInspectedMonth] = useState<number | null>(null);
  const [hoveredMatrixCell, setHoveredMatrixCell] = useState<{ r: number; c: number } | null>(null);
  const isMobile = useIsMobileViewport();

  const roundedReYears = Math.max(1, Math.round(reSummary.totalYears));
  const horizonMismatch = mode === 'custom' && roundedReYears !== investmentHorizonYears;

  const defl = (amount: number, years = reSummary.totalYears) =>
    deflateToToday(amount, years, annualInflation, showRealValues);

  // Strict SSOT: read directly from comparisonResult (0 ILS diff with Tab 1 & Tab 2!)
  const reNetDisplay = showRealValues
    ? comparison.realEstateNetProfitReal
    : comparison.realEstateNetProfit;
  const cmNetDisplay = showRealValues
    ? comparison.capitalMarketNetProfitReal
    : comparison.capitalMarketNetProfit;
  const gapDisplay = showRealValues ? comparison.profitGapReal : comparison.profitGap;
  const displayWinner = showRealValues ? comparison.winnerReal : comparison.winner;

  const cmYears = mode === 'mirror' ? reSummary.totalYears : investmentHorizonYears;

  const tab3DisclaimerLines: DeductionReceiptLine[] = [
    {
      label: 'נדל"ן — הוצאות רכישה, מדד, ריביות, ביטוח, מכירה ומיסים (מטאב 1)',
      amount: defl(comparison.realEstateTotalExpensesAndTaxes),
      sublabel: `כולל מס רכישה ${formatILS(defl(reSummary.deductions.purchaseTax))}, מדד ${formatILS(defl(reSummary.deductions.madadCost))}, מס שכירות ${formatILS(defl(reSummary.deductions.totalRentalIncomeTax))} ומכירה ${formatILS(defl(reSummary.deductions.sellingCosts))}`,
    },
    {
      label: `שוק ההון — דמי ניהול מצטברים, עמלות ומס רווחי הון בפדיון (${mode === 'mirror' ? 'מצב שקל מול שקל' : 'מטאב 2'})`,
      amount: defl(comparison.capitalMarketTotalDeductions, cmYears),
      sublabel: `ד"נ ${formatILS(defl(comparison.capitalMarketManagementFeeDrag, cmYears))}${
        comparison.capitalMarketTradingFees > 0
          ? ` + עמלות ${formatILS(defl(comparison.capitalMarketTradingFees, cmYears))}`
          : ''
      } + מס ${formatILS(defl(comparison.capitalMarketTax, cmYears))} (${invSummary.deductions.taxTrackLabel})`,
    },
    {
      label: 'רווח נקי סופי נדל"ן (תואם 100% לטאב 1)',
      valueText: formatILS(reNetDisplay, true),
      emphasis: 'subtle',
    },
    {
      label: `רווח נקי סופי שוק ההון (${mode === 'mirror' ? 'מול אותם תזרימים נטו' : 'תואם 100% לטאב 2'})`,
      valueText: formatILS(cmNetDisplay, true),
      emphasis: 'subtle',
    },
  ];

  const winnerLabel =
    displayWinner === 'realEstate'
      ? 'עסקת הדירה מנצחת'
      : displayWinner === 'capitalMarket'
        ? 'שוק ההון מנצח'
        : 'תיקו פיננסי בין המסלולים';

  const cashFlowPassed = reSummary.negativeCashFlowMonthsCount === 0;
  const has45DayGap = reSummary.upfrontEquityGap > 0;

  const timelineData = comparison.timeline.map((pt) => {
    const realizedRe = showRealValues ? pt.realizedRealEstatePnlReal : pt.realizedRealEstatePnl;
    const paperRe = showRealValues ? pt.realEstateNetProfitReal : pt.realEstateNetProfit;
    const activeRe = chartProfitMode === 'realized' ? realizedRe : paperRe;
    const cmVal = showRealValues ? pt.capitalMarketNetProfitReal : pt.capitalMarketNetProfit;

    return {
      ...pt,
      realEstateChartVal: activeRe,
      realEstateNegArea: activeRe < 0 ? activeRe : 0,
      capitalMarketChartVal: cmVal,
      cumExpensesDisplay: showRealValues ? pt.cumRealizedExpensesReal : pt.cumRealizedExpenses,
      cumNetRentDisplay: showRealValues ? pt.cumNetRentReal : pt.cumNetRent,
      saleGainDisplay: showRealValues ? pt.realizedSaleGainReal : pt.realizedSaleGain,
      realEstateNetProfit: paperRe,
      capitalMarketNetProfit: cmVal,
    };
  });

  const yAxisConfig = computeDynamicYAxis(
    timelineData.flatMap((d) => [d.realEstateChartVal, d.capitalMarketChartVal])
  );
  const troughDisplay = showRealValues
    ? comparison.realizedTroughAtHandoverReal
    : comparison.realizedTroughAtHandover;
  const firstDateTick = timelineData[0]?.dateLabel;
  const handoverTick =
    timelineData.find((d) => d.month === comparison.handoverMonth)?.dateLabel ??
    comparison.handoverDateLabel;
  const saleTick =
    timelineData.find((d) => d.month === comparison.saleMonth)?.dateLabel ??
    comparison.saleDateLabel;

  const reExitDisp = defl(comparison.realEstateExitValue);
  const cmExitDisp = defl(comparison.capitalMarketExitValue, cmYears);
  const reTaxDisp = defl(comparison.realEstateTax);
  const cmTaxDisp = defl(comparison.capitalMarketTax, cmYears);

  const comparisonRows: {
    metric: string;
    re: string;
    cm: string;
    highlight?: boolean;
    winSide?: 're' | 'cm' | null;
  }[] = [
    {
      metric: 'סה"כ כסף שיצא מהכיס (נומינלי)',
      re: formatILS(comparison.realEstateOutOfPocket),
      cm: formatILS(comparison.capitalMarketOutOfPocket),
      winSide: null,
    },
    {
      metric: `תכלס מזומן נטו ביד בסוף התקופה (אחרי מס/משכנתא)${showRealValues ? ' (ריאלי 2026)' : ''}`,
      re: formatILS(reExitDisp),
      cm: formatILS(cmExitDisp),
      winSide: reExitDisp > cmExitDisp ? 're' : cmExitDisp > reExitDisp ? 'cm' : null,
    },
    {
      metric: `רווח נקי סופי אחרי כל ההוצאות והמיסים${showRealValues ? ' (ריאלי 2026)' : ''}`,
      re: formatILS(reNetDisplay, true),
      cm: formatILS(cmNetDisplay, true),
      highlight: true,
      winSide: reNetDisplay > cmNetDisplay ? 're' : cmNetDisplay > reNetDisplay ? 'cm' : null,
    },
    {
      metric: 'תשואה שנתית אפקטיבית (IRR נומינלי)',
      re: formatPercent(comparison.realEstateIrr),
      cm: formatPercent(comparison.capitalMarketIrr),
      winSide:
        comparison.realEstateIrr > comparison.capitalMarketIrr
          ? 're'
          : comparison.capitalMarketIrr > comparison.realEstateIrr
            ? 'cm'
            : null,
    },
    {
      metric: 'מיסים משוערים (רכישה/שכירות/שבח מול רווחי הון)',
      re: formatILS(reTaxDisp),
      cm: formatILS(cmTaxDisp),
      winSide: reTaxDisp < cmTaxDisp ? 're' : cmTaxDisp < reTaxDisp ? 'cm' : null,
    },
    {
      metric: 'נזילות',
      re: 'נמוכה (חודשים)',
      cm: 'גבוהה (ימי עסקים)',
      winSide: 'cm',
    },
    {
      metric: 'מאמץ ניהולי',
      re: 'בינוני–גבוה',
      cm: 'נמוך (אוטומטי)',
      winSide: 'cm',
    },
  ];

  const minCashFlowDisplay = defl(
    reSummary.minDisposableCashFlow,
    reSummary.minDisposableMonth / 12
  );
  const gapCardIsHighRisk =
    (reSummary.gapFundingMode === 'loan' && reSummary.dtiPercent > 38) ||
    (reSummary.gapFundingMode === 'mortgage' &&
      (reSummary.dtiPercent > 38 || reSummary.uncoveredGap > 0.5));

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
            {showRealValues ? 'ערכים בכוח הקנייה של 2026 (ריאלי)' : 'ערכים נומינליים אחרי כל ההוצאות והמיסים'}
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {/* Pillar 1: The Bottom Line */}
          <div className="p-5 sm:px-6 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-xs font-bold text-indigo-600">1. השורה התחתונה</div>
                <div
                  key={`${showRealValues}-${mode}-${Math.round(gapDisplay)}`}
                  className="animate-kpi-pulse inline-block px-1 -mx-1 text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight tabular-nums"
                >
                  {winnerLabel} ב-{formatILS(gapDisplay)}
                </div>
                <p className="text-xs text-slate-500 tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="whitespace-nowrap">
                    רווח נקי דירה: <strong className="text-slate-800">{formatILS(reNetDisplay, true)}</strong>
                  </span>
                  <span className="text-slate-300" aria-hidden="true">•</span>
                  <span className="whitespace-nowrap">
                    רווח נקי שוק ההון: <strong className="text-slate-800">{formatILS(cmNetDisplay, true)}</strong>
                  </span>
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

            <NetProfitDisclaimer
              testId="tab3-net-disclaimer"
              summaryLine={`שני הצדדים משוקללים נטו אחרי כל ההוצאות והמיסים מטאב 1 וטאב 2${
                showRealValues ? ' (בכוח קנייה 2026)' : ' (נומינלי)'
              }.`}
              lines={tab3DisclaimerLines}
              confirmationText="ההשוואה נשענת על מקור אמת יחיד (SSOT): כל שינוי בטאב 1, בטאב 2 או במצב נומינלי/ריאלי מתעדכן כאן מיידית ללא ספירה כפולה."
            />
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
                      ? `עובר חלק — 0 חודשים שליליים (יתרה מינימלית: ${formatILS(minCashFlowDisplay, true)})`
                      : `אזהרה: ${reSummary.negativeCashFlowMonthsCount} חודשים במינוס (שיא גירעון: ${formatILS(minCashFlowDisplay, true)})`}
                  </div>
                </div>
              </div>

              <div
                className={`flex items-start gap-2.5 p-3 rounded-xl border ${
                  !has45DayGap
                    ? 'bg-emerald-50/70 border-emerald-200/80 text-emerald-900'
                    : gapCardIsHighRisk
                      ? 'bg-rose-50/70 border-rose-200/80 text-rose-900'
                      : 'bg-amber-50/70 border-amber-200/80 text-amber-900'
                }`}
              >
                {!has45DayGap ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      gapCardIsHighRisk ? 'text-rose-600' : 'text-amber-600'
                    }`}
                  />
                )}
                <div>
                  <div className="font-bold">צוואר בקבוק 45 יום</div>
                  <div className="mt-0.5">
                    {!has45DayGap
                      ? 'אין פער מזומן ב-45 היום הראשונים'
                      : reSummary.gapFundingMode === 'family'
                        ? `פער של ${formatILS(reSummary.upfrontEquityGap)} ב-45 יום — מכוסה ע"י עזרה משפחתית (0% ריבית)`
                        : reSummary.gapFundingMode === 'mortgage'
                          ? reSummary.uncoveredGap > 0.5
                            ? `פער של ${formatILS(reSummary.upfrontEquityGap)} ב-45 יום — תוספת למשכנתא ${formatILS(reSummary.mortgageGapAdded)} (מגבלת בנק ישראל: נותר פער של ${formatILS(reSummary.uncoveredGap)} להשלמה עצמית, DTI ${formatPercent(reSummary.dtiPercent)})`
                            : `פער של ${formatILS(reSummary.upfrontEquityGap)} ב-45 יום — תוספת למשכנתא בפעימה 2 (ללא חוב גישור במכירה, DTI ${formatPercent(reSummary.dtiPercent)})`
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
            {(() => {
              const beStock = showRealValues
                ? comparison.breakEvenStockReturnReal
                : comparison.breakEvenStockReturn;
              const flipDrop = showRealValues
                ? comparison.flipSalePriceDropPercentReal
                : comparison.flipSalePriceDropPercent;
              const breakEvenPhrase =
                reSummary.safetyMarginPercent < 0
                  ? 'הדירה כבר מתחת למחיר האיזון'
                  : reSummary.breakEvenSalePrice <= 0
                    ? 'עודף הכנסות — רווחי גם במכירה ב-0 ₪'
                    : `ועד ${formatPercent(-Math.min(100, reSummary.safetyMarginPercent))} לפני שהרווח מתאפס`;
              return (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs text-slate-700 tabular-nums">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                    {beStock !== null ? (
                      <>
                        שוק ההון צריך תשואה שנתית של{' '}
                        <strong className="text-indigo-700">{formatPercent(beStock)}</strong>{' '}
                        (נומינלי) כדי לעקוף את הדירה.
                      </>
                    ) : (
                      <span>נקודת האיזון נמצאת מחוץ לטווח התשואות הסטנדרטי.</span>
                    )}
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                    {flipDrop > 0 ? (
                      <>
                        הדירה במערבא סופגת עד{' '}
                        <strong className="text-emerald-700">
                          {formatPercent(-Math.min(100, flipDrop))}
                        </strong>{' '}
                        ירידה במחיר המכירה לפני שההכרעה מתהפכת (<strong>{breakEvenPhrase}</strong>).
                      </>
                    ) : (
                      <>
                        כרגע שוק ההון מוביל;{' '}
                        <strong>
                          {reSummary.safetyMarginPercent < 0
                            ? 'הדירה כבר מתחת למחיר האיזון'
                            : reSummary.breakEvenSalePrice <= 0
                              ? 'הדירה רווחית גם במכירה ב-0 ₪'
                              : `הדירה סופגת עד ${formatPercent(-Math.min(100, reSummary.safetyMarginPercent))} ירידה לפני שהרווח מתאפס`}
                        </strong>
                        .
                      </>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      </div>

      {/* Mode Switcher + In-App Explanation Banner */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedControl<ComparisonMode>
            ariaLabel="מצב השוואה"
            value={mode}
            onChange={onModeChange}
            className="w-full sm:w-auto"
            buttonClassName="px-4 py-1.5 text-xs font-bold"
            options={[
              { value: 'mirror', label: 'השוואה הוגנת "שקל מול שקל"' },
              { value: 'custom', label: 'השוואה חופשית' },
            ]}
          />

          <button
            type="button"
            onClick={() => setShowModeExplainer((s) => !s)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer active:scale-[0.97] transition-all"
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer active:scale-[0.97] transition-all shrink-0"
            >
              <CalendarSync className="w-3.5 h-3.5" />
              <span>התאם את תקופת שוק ההון ל-{roundedReYears} שנים להשוואה אחידה</span>
            </button>
          </div>
        )}

        {showModeExplainer && (
          <div className="animate-tab-in grid grid-cols-1 md:grid-cols-2 gap-3 pt-1 text-xs">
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

      {/* Dual-Line Cumulative Net Profit Chart */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-3 sm:p-5 space-y-3.5 sm:space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900">
              רווח נקי מצטבר לאורך הזמן {showRealValues ? '(ריאלי 2026)' : '(נומינלי אחרי מס)'}
            </h3>
            <p key={chartProfitMode} className="animate-tab-in text-xs text-slate-600 leading-relaxed tabular-nums">
              {chartProfitMode === 'realized' ? (
                <>
                  בבנייה מצטברות הוצאות עד שפל של{' '}
                  <strong className="text-rose-700">{formatILS(troughDisplay, true)}</strong> במסירה (
                  {comparison.handoverDateLabel}), ובמכירה ({comparison.saleDateLabel}) הרווח הנקי
                  קופץ ל-<strong className="text-indigo-700">{formatILS(reNetDisplay, true)}</strong>.
                </>
              ) : (
                <>
                  שווי תיאורטי על הנייר לאורך תקופת החסימה עד המכירה ({comparison.saleDateLabel}).
                </>
              )}
            </p>
          </div>

          <SegmentedControl<ChartProfitMode>
            ariaLabel="מצב תצוגת גרף רווח מצטבר"
            value={chartProfitMode}
            onChange={setChartProfitMode}
            className="shrink-0"
            options={[
              { value: 'realized', label: 'מימוש בפועל' },
              { value: 'paper', label: 'שווי על הנייר' },
            ]}
          />
        </div>

        {/* 3-Pill Key Takeaway Strip (Zero Hover Required) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 tabular-nums">
          <div className="flex items-center justify-between sm:justify-start sm:gap-2 px-3 py-2 rounded-xl bg-rose-50/70 border border-rose-200/70 text-xs">
            <span className="text-rose-800 font-medium">שפל הוצאות (מסירה):</span>
            <strong className="text-rose-700 font-extrabold">{formatILS(troughDisplay, true)}</strong>
          </div>
          <div className="flex items-center justify-between sm:justify-start sm:gap-2 px-3 py-2 rounded-xl bg-indigo-50/70 border border-indigo-200/70 text-xs">
            <span className="text-indigo-900 font-medium">רווח נקי במכירה (נדל&quot;ן):</span>
            <strong className="text-indigo-700 font-extrabold">{formatILS(reNetDisplay, true)}</strong>
          </div>
          <div className="flex items-center justify-between sm:justify-start sm:gap-2 px-3 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200/70 text-xs">
            <span className="text-emerald-900 font-medium">רווח נקי מקביל (שוק ההון):</span>
            <strong className="text-emerald-700 font-extrabold">{formatILS(cmNetDisplay, true)}</strong>
          </div>
        </div>

        {/* Legend + Jargon-Free Clarification */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-4 font-semibold">
            <span className="inline-flex items-center gap-1.5 text-indigo-700">
              <span
                className={`w-3.5 h-0.5 ${
                  chartProfitMode === 'paper'
                    ? 'border-t-2 border-dashed border-indigo-600'
                    : 'bg-indigo-600'
                }`}
              />
              {chartProfitMode === 'paper'
                ? 'נדל"ן (תקופת חסימה — רווח על הנייר)'
                : 'נדל"ן (מימוש בפועל)'}
            </span>
            <span className="inline-flex items-center gap-1.5 text-emerald-700">
              <span className="w-3.5 h-0.5 bg-emerald-500" />
              שוק ההון (אחרי מס)
            </span>
          </div>
          <span className="text-[11px] text-slate-500">
            {chartProfitMode === 'realized'
              ? 'במצב מימוש בפועל: מוצגות הוצאות ריבית, מדד ועסקה בלבד (ההון העצמי וההפקדות אינם נספרים כהפסד).'
              : 'שווי על הנייר אינו נזיל עד מועד המכירה החוקי.'}
          </span>
        </div>

        {/* Mobile Docked Live Scrub Readout Strip (0% Chart Occlusion) */}
        {(() => {
          const inspected =
            inspectedMonth !== null
              ? (timelineData.find((d) => d.month === inspectedMonth) ?? null)
              : null;
          if (!inspected) {
            return (
              <ChartScrubBar
                hasSelection={false}
                onClear={() => setInspectedMonth(null)}
                hint="גע או גרור על הגרף כדי לבדוק כל חודש"
              />
            );
          }
          const reVal = inspected.realEstateChartVal;
          const cmVal = inspected.capitalMarketChartVal;
          const diff = reVal - cmVal;
          const phaseBadge =
            inspected.phase === 'sale'
              ? { label: 'מכירה ומימוש', cls: 'bg-indigo-100 text-indigo-800' }
              : inspected.phase === 'rental'
                ? { label: 'השכרה והחזקה', cls: 'bg-emerald-100 text-emerald-800' }
                : { label: 'תקופת בנייה', cls: 'bg-amber-100 text-amber-800' };
          return (
            <ChartScrubBar hasSelection={true} onClear={() => setInspectedMonth(null)}>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-bold text-slate-900 truncate">{inspected.yearLabel}</span>
                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${phaseBadge.cls}`}>
                      {phaseBadge.label}
                    </span>
                  </div>
                  <span className={`text-[11px] font-extrabold shrink-0 ${diff >= 0 ? 'text-indigo-700' : 'text-emerald-700'}`}>
                    פער: {formatILS(Math.abs(diff))}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px]">
                  <span className="text-slate-700">
                    נדל&quot;ן:{' '}
                    <strong className={reVal < 0 ? 'text-rose-700' : 'text-indigo-700'}>
                      {formatILS(reVal, true)}
                    </strong>
                    {chartProfitMode === 'realized' && (
                      <span className="text-[10px] text-slate-500 mr-1">
                        (הוצ׳ {formatCompactILS(-Math.abs(inspected.cumExpensesDisplay))}
                        {inspected.cumNetRentDisplay > 0
                          ? ` · שכ׳ ${formatCompactILS(inspected.cumNetRentDisplay, true)}`
                          : ''}
                        )
                      </span>
                    )}
                  </span>
                  <span className="text-slate-700">
                    שוק ההון:{' '}
                    <strong className={cmVal < 0 ? 'text-rose-700' : 'text-emerald-700'}>
                      {formatILS(cmVal, true)}
                    </strong>
                  </span>
                </div>
              </div>
            </ChartScrubBar>
          );
        })()}

        <div className="h-[360px] md:h-[440px] w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={timelineData}
              margin={{
                top: 22,
                right: isMobile ? 6 : 18,
                left: isMobile ? 0 : 6,
                bottom: 6,
              }}
              onMouseMove={(state) => {
                if (!isMobile) return;
                const idx = state?.activeTooltipIndex;
                if (typeof idx === 'number' && timelineData[idx]) {
                  setInspectedMonth(timelineData[idx].month);
                }
              }}
              onClick={(state) => {
                if (!isMobile) return;
                const idx = state?.activeTooltipIndex;
                if (typeof idx === 'number' && timelineData[idx]) {
                  setInspectedMonth(timelineData[idx].month);
                }
              }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#E2E8F0"
                strokeOpacity={0.7}
                vertical={false}
              />
              {firstDateTick && handoverTick && (
                <ReferenceArea
                  x1={firstDateTick}
                  x2={handoverTick}
                  fill="#F1F5F9"
                  fillOpacity={0.65}
                  ifOverflow="extendDomain"
                  label={{
                    value: 'תקופת בנייה',
                    position: 'insideTop',
                    dy: 4,
                    fill: '#64748B',
                    fontSize: 10,
                    fontWeight: 600,
                  }}
                />
              )}
              <XAxis
                dataKey="dateLabel"
                tick={{ fontSize: 11, fill: '#64748B' }}
                minTickGap={isMobile ? 36 : 46}
                interval="preserveStartEnd"
                padding={{ left: isMobile ? 4 : 8, right: isMobile ? 8 : 16 }}
                axisLine={{ stroke: '#E2E8F0' }}
                tickLine={false}
              />
              <YAxis
                domain={yAxisConfig.domain}
                ticks={yAxisConfig.ticks}
                tick={{ fontSize: isMobile ? 10 : 11, fill: '#64748B' }}
                tickFormatter={(v) => formatCompactILS(v)}
                width={isMobile ? 56 : 60}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ stroke: '#CBD5E1', strokeWidth: 1.25, strokeDasharray: '3 3' }}
                allowEscapeViewBox={{ x: false, y: false }}
                offset={20}
                wrapperStyle={{ pointerEvents: 'none', zIndex: 30 }}
                content={({ active, payload }) => {
                  if (isMobile || !active || !payload?.length) return null;
                  const d = payload[0].payload;
                  const reVal = d.realEstateChartVal;
                  const cmVal = d.capitalMarketChartVal;
                  const diff = reVal - cmVal;
                  const reLeads = diff >= 0;
                  const phaseBadge =
                    d.phase === 'sale'
                      ? { label: 'חודש מכירה ומימוש', cls: 'bg-indigo-50 text-indigo-700' }
                      : d.phase === 'rental'
                        ? { label: 'השכרה והחזקה', cls: 'bg-emerald-50 text-emerald-700' }
                        : { label: 'תקופת בנייה', cls: 'bg-amber-50 text-amber-800' };

                  return (
                    <div
                      dir="rtl"
                      className="pointer-events-none bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl shadow-md p-2.5 text-xs space-y-1.5 tabular-nums w-[228px] max-w-[235px]"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1">
                        <span className="font-bold text-slate-900">{d.yearLabel}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${phaseBadge.cls}`}
                        >
                          {phaseBadge.label}
                        </span>
                      </div>

                      <div className="space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-slate-600">
                            <span className="w-2 h-2 rounded-full bg-indigo-600 shrink-0" />
                            {chartProfitMode === 'realized' ? 'נדל"ן (ממומש):' : 'נדל"ן (על הנייר):'}
                          </span>
                          <span
                            className={`font-bold ${
                              reVal < 0 ? 'text-rose-700' : 'text-emerald-700'
                            }`}
                          >
                            {formatILS(reVal, true)}
                          </span>
                        </div>
                        {chartProfitMode === 'realized' && (
                          <div className="text-[10px] text-slate-500 pr-3 leading-tight space-y-0.5">
                            <div>
                              הוצאות:{' '}
                              <span className="text-rose-700 font-semibold">
                                {formatILS(-Math.abs(d.cumExpensesDisplay))}
                              </span>
                              {d.cumNetRentDisplay > 0 && (
                                <>
                                  {' · '}שכ׳:{' '}
                                  <span className="text-emerald-700 font-semibold">
                                    {formatILS(d.cumNetRentDisplay, true)}
                                  </span>
                                </>
                              )}
                            </div>
                            {d.saleGainDisplay !== 0 && (
                              <div>
                                רווח הון במכירה:{' '}
                                <span
                                  className={`font-semibold ${
                                    d.saleGainDisplay >= 0 ? 'text-emerald-700' : 'text-rose-700'
                                  }`}
                                >
                                  {formatILS(d.saleGainDisplay, true)}
                                </span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-slate-600">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                          שוק ההון (אחרי מס):
                        </span>
                        <span
                          className={`font-bold ${
                            cmVal < 0 ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {formatILS(cmVal, true)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 text-[11px]">
                        <span className="text-slate-500">
                          {reLeads ? 'יתרון נדל"ן:' : 'יתרון שוק ההון:'}
                        </span>
                        <span
                          className={`font-extrabold ${
                            reLeads ? 'text-indigo-700' : 'text-emerald-700'
                          }`}
                        >
                          {formatILS(Math.abs(diff))}
                        </span>
                      </div>
                    </div>
                  );
                }}
              />
              {/* Strong crisp 0 ILS baseline */}
              <ReferenceLine y={0} stroke="#94A3B8" strokeWidth={1.75} />

              {/* Sep 2029 Handover marker */}
              {handoverTick && (
                <ReferenceLine
                  x={handoverTick}
                  stroke="#6366F1"
                  strokeDasharray="3 3"
                  label={{
                    value: `מסירה · ${comparison.handoverDateLabel}`,
                    position: 'insideBottomRight',
                    dx: -4,
                    dy: -6,
                    fill: '#4338CA',
                    fontSize: 10,
                    fontWeight: 600,
                  }}
                />
              )}

              {/* Sale Month marker */}
              {saleTick && (
                <ReferenceLine
                  x={saleTick}
                  stroke="#4F46E5"
                  strokeDasharray="3 3"
                  label={{
                    value: 'מכירה ומימוש',
                    position: 'insideTopRight',
                    dx: -4,
                    dy: 20,
                    fill: '#4338CA',
                    fontSize: 10,
                    fontWeight: 700,
                  }}
                />
              )}

              {/* Subtle rose shading strictly under the negative Real Estate trough */}
              {chartProfitMode === 'realized' && (
                <Area
                  type="monotone"
                  dataKey="realEstateNegArea"
                  stroke="none"
                  fill="#FFE4E6"
                  fillOpacity={0.6}
                  baseValue={0}
                  isAnimationActive={false}
                />
              )}

              <Line
                type="monotone"
                dataKey="realEstateChartVal"
                stroke="#4F46E5"
                strokeWidth={2.5}
                strokeDasharray={chartProfitMode === 'paper' ? '5 4' : undefined}
                activeDot={{ r: 5, fill: '#4F46E5', stroke: '#FFFFFF', strokeWidth: 2 }}
                dot={(props) => {
                  const { cx, cy, payload } = props as {
                    cx?: number;
                    cy?: number;
                    payload?: { month?: number };
                  };
                  if (
                    payload?.month === comparison.saleMonth &&
                    typeof cx === 'number' &&
                    typeof cy === 'number'
                  ) {
                    return (
                      <circle
                        key="sale-peak-dot"
                        cx={cx}
                        cy={cy}
                        r={5.5}
                        fill="#4F46E5"
                        stroke="#FFFFFF"
                        strokeWidth={2.5}
                      />
                    );
                  }
                  return <g key={`empty-${payload?.month ?? 'pt'}`} />;
                }}
              />
              <Line
                type="monotone"
                dataKey="capitalMarketChartVal"
                stroke="#10B981"
                strokeWidth={2.5}
                dot={false}
                activeDot={{ r: 5, fill: '#10B981', stroke: '#FFFFFF', strokeWidth: 2 }}
              />
            </ComposedChart>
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

          <SegmentedControl<DetailView>
            ariaLabel="תצוגת השוואה מפורטת"
            value={detailView}
            onChange={setDetailView}
            options={[
              { value: 'table', label: 'טבלת השוואה' },
              { value: 'matrix', label: 'מטריצת רגישות 3×3' },
            ]}
          />
        </div>

        <div key={detailView} className="animate-tab-in">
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
                      className={`transition-colors ${
                        row.highlight
                          ? 'bg-slate-50/90 hover:bg-slate-100/70 font-bold'
                          : 'hover:bg-slate-50/90'
                      }`}
                    >
                      <td className="py-3 px-4 text-slate-700 font-medium">{row.metric}</td>
                      <td
                        className={`py-3 px-4 ${
                          row.winSide === 're'
                            ? 'text-emerald-800 bg-emerald-50/45 font-bold'
                            : 'text-slate-900'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <span>{row.re}</span>
                          {row.winSide === 're' && (
                            <span className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-bold rounded bg-emerald-100 text-emerald-800">
                              עדיף
                            </span>
                          )}
                        </span>
                      </td>
                      <td
                        className={`py-3 px-4 ${
                          row.winSide === 'cm'
                            ? 'text-emerald-800 bg-emerald-50/45 font-bold'
                            : 'text-slate-900'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <span>{row.cm}</span>
                          {row.winSide === 'cm' && (
                            <span className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-bold rounded bg-emerald-100 text-emerald-800">
                              עדיף
                            </span>
                          )}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table
                className="w-full text-xs text-center border-collapse tabular-nums"
                onMouseLeave={() => setHoveredMatrixCell(null)}
              >
                <thead>
                  <tr>
                    <th className="p-2.5 text-right text-[11px] font-bold text-slate-500 bg-slate-50 rounded-tr-xl">
                      נדל&quot;ן \ שוק ההון
                    </th>
                    {comparison.stockReturnRates.map((sr, idx) => {
                      const colActive = hoveredMatrixCell?.c === idx;
                      return (
                        <th
                          key={idx}
                          className={`p-2.5 font-bold border-b border-slate-200 transition-colors duration-150 ${
                            colActive
                              ? 'bg-indigo-100/80 text-indigo-950'
                              : idx === 1
                                ? 'text-emerald-900 bg-emerald-100/60'
                                : 'text-emerald-800 bg-emerald-50/50'
                          }`}
                        >
                          {formatPercent(sr)} לשנה
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {comparison.sensitivityMatrix.map((row, rIdx) => {
                    const rowActive = hoveredMatrixCell?.r === rIdx;
                    return (
                      <tr key={rIdx}>
                        <td
                          className={`p-3 text-right font-bold transition-colors duration-150 ${
                            rowActive
                              ? 'bg-indigo-100/80 text-indigo-950'
                              : rIdx === 1
                                ? 'text-indigo-900 bg-indigo-100/50'
                                : 'text-indigo-800 bg-indigo-50/40'
                          }`}
                        >
                          {formatPercent(comparison.appreciationRates[rIdx])} עלייה
                        </td>
                        {row.map((cell, cIdx) => {
                          const diffVal = showRealValues ? cell.differenceReal : cell.difference;
                          const cellWinner = showRealValues ? cell.winnerReal : cell.winner;
                          const isRe = cellWinner === 'realEstate';
                          const isCm = cellWinner === 'capitalMarket';
                          const isCenter = rIdx === 1 && cIdx === 1;
                          const isHovered =
                            hoveredMatrixCell?.r === rIdx && hoveredMatrixCell?.c === cIdx;
                          return (
                            <td
                              key={cIdx}
                              onMouseEnter={() => setHoveredMatrixCell({ r: rIdx, c: cIdx })}
                              className={`relative p-3 border border-slate-100 transition-all duration-150 ${
                                isHovered
                                  ? 'ring-2 ring-indigo-500/60 shadow-sm scale-[1.02] z-10'
                                  : isCenter
                                    ? 'ring-2 ring-inset ring-indigo-500/60'
                                    : ''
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
                                {formatCompactILS(Math.abs(diffVal), true)}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
