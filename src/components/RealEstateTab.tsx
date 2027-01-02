import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  BarChart,
  Bar,
  Cell,
} from 'recharts';
import {
  CalendarClock,
  Wallet,
  SlidersHorizontal,
  AlertTriangle,
  Info,
  ShieldCheck,
  ChevronDown,
  ShieldAlert,
  RotateCcw,
} from 'lucide-react';
import {
  BuyerLawyerMode,
  ContractMilestone,
  DEFAULT_REAL_ESTATE_EXPENSE_FIELDS,
  GapFundingMode,
  GraceMode,
  HoldVsSellSummary,
  InvestmentInputs,
  RealEstateChartView,
  RealEstateInputs,
  RealEstateSummary,
} from '../types/simulator';
import {
  DEFAULT_APARTMENT_SPECS_2026,
  DEFAULT_RE_EXPENSES_2026,
  DEFAULT_RE_MARKET_BENCHMARKS_2026,
  ISRAELI_MACRO,
  ISRAELI_RENTAL_TAX_2026,
} from '../config/israeliBenchmarks';
import {
  deflateToToday,
  formatCompactILS,
  formatILS,
  formatPercent,
} from '../utils/formatters';
import { SliderInput } from './SliderInput';
import { MonthYearInput } from './MonthYearInput';
import { AccordionSection } from './AccordionSection';
import { MethodologyDrawer } from './MethodologyDrawer';
import { MaaravaProfileDrawer } from './MaaravaProfileDrawer';
import { HoldVsSellView } from './HoldVsSellView';
import { DeductionReceiptLine, NetProfitDisclaimer } from './NetProfitDisclaimer';
import { ResetDefaultButton } from './ResetDefaultButton';
import { KpiFormulaPopover } from './KpiFormulaPopover';
import { ChartScrubBar, useIsMobileViewport } from './ChartScrubBar';
import { SegmentedControl } from './SegmentedControl';

interface RealEstateTabProps {
  inputs: RealEstateInputs;
  summary: RealEstateSummary;
  holdSummary: HoldVsSellSummary;
  invInputs: InvestmentInputs;
  showRealValues: boolean;
  onChange: (updated: RealEstateInputs) => void;
  chartsSectionRef?: React.RefObject<HTMLDivElement | null>;
  chartView?: RealEstateChartView;
  onChartViewChange?: (view: RealEstateChartView) => void;
}

type ReChartView = RealEstateChartView;

export const RealEstateTab: React.FC<RealEstateTabProps> = ({
  inputs,
  summary,
  holdSummary,
  invInputs,
  showRealValues,
  onChange,
  chartsSectionRef,
  chartView: controlledChartView,
  onChartViewChange,
}) => {
  const [localChartView, setLocalChartView] = useState<ReChartView>('cashflow');
  const chartView = controlledChartView ?? localChartView;
  const setChartView = (v: ReChartView) => {
    setLocalChartView(v);
    onChartViewChange?.(v);
  };
  const [expensesExpanded, setExpensesExpanded] = useState(false);
  const [milestonesEditOpen, setMilestonesEditOpen] = useState(false);
  const [inspectedCashFlowDate, setInspectedCashFlowDate] = useState<string | null>(null);
  const [inspectedBreakdownName, setInspectedBreakdownName] = useState<string | null>(null);
  const isMobile = useIsMobileViewport();
  const [customCushionMode, setCustomCushionMode] = useState(
    inputs.cashCushion !== 0 && inputs.cashCushion !== 30_000 && inputs.cashCushion !== 40_000
  );

  useEffect(() => {
    setCustomCushionMode(
      inputs.cashCushion !== 0 && inputs.cashCushion !== 30_000 && inputs.cashCushion !== 40_000
    );
  }, [inputs.cashCushion]);

  const defl = (val: number, years = summary.totalYears) =>
    deflateToToday(val, years, invInputs.annualInflation, showRealValues);

  const update = <K extends keyof RealEstateInputs>(key: K, val: RealEstateInputs[K]) => {
    const next = { ...inputs, [key]: val };
    if (key === 'contractPrice' && next.syncEquityMortgage) {
      next.mortgageAmount = Math.max(0, (val as number) - next.initialEquity);
    } else if (key === 'initialEquity' && next.syncEquityMortgage) {
      next.mortgageAmount = Math.max(0, next.contractPrice - (val as number));
    } else if (key === 'mortgageAmount' && next.syncEquityMortgage) {
      next.initialEquity = Math.max(0, next.contractPrice - (val as number));
    }
    onChange(next);
  };

  const updateMilestone = (id: string, patch: Partial<ContractMilestone>) => {
    onChange({
      ...inputs,
      contractMilestones: inputs.contractMilestones.map((m) =>
        m.id === id ? { ...m, ...patch } : m
      ),
    });
  };

  const updateExpense = (key: keyof RealEstateInputs['expenses'], val: number) => {
    onChange({
      ...inputs,
      expenses: { ...inputs.expenses, [key]: val },
    });
  };

  const resetExpenseDefaults = () => {
    onChange({
      ...inputs,
      ...DEFAULT_REAL_ESTATE_EXPENSE_FIELDS,
    });
  };

  const applyQuickScenario = (
    preset: 'base' | 'conservative' | 'optimistic' | 'stress' | 'maaravaGradual' | 'maaravaFlood'
  ) => {
    if (preset === 'base') {
      onChange({
        ...inputs,
        salePriceMode: 'appreciation',
        annualAppreciation: DEFAULT_RE_MARKET_BENCHMARKS_2026.annualAppreciation,
        annualInterestRate: DEFAULT_RE_MARKET_BENCHMARKS_2026.defaultMortgageRatePercent,
        expectedRent: 5_500,
        handoverSoftnessEnabled: false,
        salePriceWaveDiscountPercent: 0,
      });
    } else if (preset === 'conservative') {
      onChange({
        ...inputs,
        salePriceMode: 'appreciation',
        annualAppreciation: 0,
        salePriceWaveDiscountPercent: 0,
      });
    } else if (preset === 'optimistic') {
      onChange({
        ...inputs,
        salePriceMode: 'appreciation',
        annualAppreciation: 4.0,
        salePriceWaveDiscountPercent: 0,
      });
    } else if (preset === 'stress') {
      onChange({
        ...inputs,
        annualInterestRate: Number((inputs.annualInterestRate + 1.0).toFixed(2)),
      });
    } else if (preset === 'maaravaGradual') {
      onChange({
        ...inputs,
        salePriceMode: 'appreciation',
        annualAppreciation: DEFAULT_RE_MARKET_BENCHMARKS_2026.annualAppreciation,
        expectedRent: 5_200,
        handoverSoftnessEnabled: true,
        handoverSoftnessDiscountPercent:
          DEFAULT_RE_MARKET_BENCHMARKS_2026.handoverSoftnessDiscountPercent,
        handoverSoftnessExtraVacantMonths: 1,
        salePriceWaveDiscountPercent: 0,
      });
    } else if (preset === 'maaravaFlood') {
      onChange({
        ...inputs,
        salePriceMode: 'appreciation',
        annualAppreciation: DEFAULT_RE_MARKET_BENCHMARKS_2026.annualAppreciation,
        expectedRent: 5_200,
        handoverSoftnessEnabled: true,
        handoverSoftnessDiscountPercent:
          DEFAULT_RE_MARKET_BENCHMARKS_2026.handoverSoftnessDiscountPercent,
        handoverSoftnessExtraVacantMonths: 1,
        salePriceWaveDiscountPercent: 8,
      });
    }
  };

  const totalMilestonePct = inputs.contractMilestones.reduce((s, m) => s + m.percentage, 0);

  const dtiConfig = {
    green: {
      badge: 'תקין (עד 33%)',
      pillClass: 'bg-emerald-50 text-emerald-700',
      valueClass: 'text-emerald-700',
    },
    yellow: {
      badge: 'גבולי (33%–38%)',
      pillClass: 'bg-amber-50 text-amber-700',
      valueClass: 'text-amber-700',
    },
    orange: {
      badge: 'גבוה (38%–40%)',
      pillClass: 'bg-orange-50 text-orange-700',
      valueClass: 'text-orange-700',
    },
    red: {
      badge: 'חריגה (>40%)',
      pillClass: 'bg-rose-50 text-rose-700',
      valueClass: 'text-rose-700',
    },
  }[summary.dtiStatus];

  const legalRuleText =
    summary.legalSaleRuleTriggered === 'lottery7'
      ? `מועד מכירה חוקי: ${summary.exitDateLabel} (7 שנים מההגרלה)`
      : summary.legalSaleRuleTriggered === 'key5'
        ? `מועד מכירה חוקי: ${summary.exitDateLabel} (5 שנים מטופס 4)`
        : `מועד מכירה ידני: ${summary.exitDateLabel}`;

  const cashFlowData = summary.rows.map((r) => {
    const yrs = r.month / 12;
    return {
      month: r.month,
      dateLabel: r.dateLabel,
      dateFullLabel: r.dateFullLabel,
      phase: r.phase === 'construction' ? 'בנייה' : 'השכרה',
      disposable: Math.round(defl(r.disposableCashFlow, yrs)),
      mortgage: Math.round(defl(r.mortgagePayment + r.insurancePaid + r.gapLoanPayment, yrs)),
      rent: Math.round(defl(r.effectiveRent, yrs)),
    };
  });

  const firstMajorTrancheTick = summary.firstMajorTrancheDateLabel
    ? cashFlowData.find((d) => d.dateLabel === summary.firstMajorTrancheDateLabel)?.dateLabel
    : undefined;
  const daycareEndDateTick =
    summary.daycareEndMonth && summary.rows[summary.daycareEndMonth - 1]
      ? summary.rows[summary.daycareEndMonth - 1].dateLabel
      : undefined;
  const keyHandoverDateTick =
    summary.effectiveConstructionMonths > 0 && summary.effectiveRentalMonths > 0
      ? summary.rows[summary.effectiveConstructionMonths - 1]?.dateLabel
      : undefined;
  const exitDateTick = summary.rows[summary.rows.length - 1]?.dateLabel;

  const minDispDisplay = defl(summary.minDisposableCashFlow, summary.minDisposableMonth / 12);
  const cashFlowTakeaway =
    summary.negativeCashFlowMonthsCount === 0
      ? `התזרים החודשי נשאר חיובי לכל אורך הבנייה וההשכרה (שפל של ${formatILS(minDispDisplay, true)} ב-${summary.minDisposableDateLabel}).`
      : `אזהרה: ${summary.negativeCashFlowMonthsCount} חודשים בתזרים שלילי (שיא גירעון ${formatILS(minDispDisplay, true)} ב-${summary.minDisposableDateLabel}).`;

  const breakdownData = [
    { name: 'מכירה', value: Math.round(defl(summary.expectedSalePrice)), color: '#4F46E5' },
    {
      name: 'סילוק הלוואות',
      value: -Math.round(defl(summary.remainingBalanceAtExit + summary.remainingGapDebtAtExit)),
      color: '#64748B',
    },
    { name: 'הון עצמי', value: -Math.round(defl(summary.equityUsedUpfront)), color: '#94A3B8' },
    {
      name: 'בנייה וגישור',
      value: -Math.round(
        defl(
          summary.totalConstructionMortgagePaid +
            summary.totalConstructionInsurance +
            summary.totalGapLoanPaymentsMade
        )
      ),
      color: '#F59E0B',
    },
    {
      name: 'השכרה נטו',
      value: Math.round(defl(summary.totalRentalNetGap)),
      color: summary.totalRentalNetGap >= 0 ? '#10B981' : '#FB7185',
    },
    {
      name: 'נלוות ומכירה',
      value: -Math.round(
        defl(summary.laterAncillaryCosts + inputs.sellingCosts + summary.capitalGainsTax)
      ),
      color: '#F43F5E',
    },
    {
      name: 'רווח נקי',
      value: Math.round(showRealValues ? summary.netProfitReal : summary.netProfit),
      color: summary.netProfit >= 0 ? '#059669' : '#E11D48',
    },
  ];

  const expenseFields: { key: keyof RealEstateInputs['expenses']; label: string; max: number }[] = [
    { key: 'currentRent', label: 'שכירות נוכחית', max: 15000 },
    { key: 'vaadBayit', label: 'ועד בית', max: 2000 },
    { key: 'arnona', label: 'ארנונה (חודשי)', max: 2000 },
    { key: 'electricity', label: 'חשמל (חודשי)', max: 1500 },
    { key: 'water', label: 'מים (חודשי)', max: 800 },
    { key: 'daycare', label: 'גן לילדה (שוטף)', max: 8000 },
    { key: 'groceries', label: 'קניות ומזון', max: 8000 },
    { key: 'fuel', label: 'דלק', max: 3000 },
    { key: 'privateInsurance', label: 'ביטוחים עסקיים / פרטיים', max: 2500 },
    { key: 'miscExpenses', label: 'הוצאות שוטפות נוספות (פנאי / רכב)', max: 15000 },
  ];

  const belowBreakEven = summary.expectedSalePrice < summary.breakEvenSalePrice;
  const displayNetProfit = showRealValues ? summary.netProfitReal : summary.netProfit;
  const displayCashFromSale = defl(summary.cashFromSale);
  const displayBreakEven = defl(summary.breakEvenSalePrice);

  const d = summary.deductions;
  const reDeductionLines: DeductionReceiptLine[] = [
    {
      label: 'מס רכישה (2026)',
      amount: defl(d.purchaseTax),
      sublabel: inputs.purchaseTaxAuto
        ? inputs.isSingleHome
          ? 'דירה יחידה — פטור עד 1,978,745 ₪'
          : 'דירה נוספת — 8% מהשקל הראשון'
        : 'עריכה ידנית',
    },
    {
      label: 'עו"ד קונה + עו"ד קבלן',
      amount: defl(d.buyerLawyerCost + d.contractorLawyerCost),
      sublabel: `קונה ${formatILS(defl(d.buyerLawyerCost))} + קבלן ${formatILS(defl(d.contractorLawyerCost))}`,
    },
    {
      label: 'יועץ משכנתאות, שמאי, נוטריון ורישום',
      amount: defl(d.mortgageAdvisorCost + d.bankAppraisalNotaryCost),
      sublabel: `יועץ ${formatILS(defl(d.mortgageAdvisorCost))} + בנק/שמאי/טאבו ${formatILS(defl(d.bankAppraisalNotaryCost))}`,
    },
    {
      label: 'תשתיות ומונים + בדק בית לפני מסירה',
      amount: defl(d.utilitiesConnectionCost + d.homeInspectionCost),
      sublabel: `תשתיות ${formatILS(defl(d.utilitiesConnectionCost))} + בדק בית ${formatILS(defl(d.homeInspectionCost))}`,
    },
    {
      label: 'אבזור בסיסי להשכרה (מזגנים, רשתות, תאורה, מקלחונים)',
      amount: defl(d.rentalFitOutCost),
    },
    {
      label: 'מדד תשומות הבנייה',
      amount: defl(d.madadCost),
      sublabel: inputs.autoCalculateMadad
        ? `0% על 20% הראשונים • 50% על 80% הנותרים`
        : 'עריכה ידנית',
    },
    {
      label: 'ריביות בנייה ומשכנתא + ביטוחי חיים ומבנה',
      amount: defl(d.totalMortgageInterest + d.totalMortgageInsurance),
      sublabel: `ריבית בנייה ${formatILS(defl(d.totalConstructionInterest))} • ריבית השכרה ${formatILS(defl(d.totalRentalMortgageInterest))} • ביטוחים ${formatILS(defl(d.totalMortgageInsurance))}`,
    },
    ...(d.totalGapLoanInterest > 0
      ? [
          {
            label: 'ריבית הלוואת גישור (פער 45 יום)',
            amount: defl(d.totalGapLoanInterest),
          },
        ]
      : []),
    {
      label: 'בלת"מ/תחזוקה ומס שכירות',
      amount: defl(d.totalRentalVacancyAndMaintenance + d.totalRentalIncomeTax),
      sublabel: `בלת"מ/אכלוס ${formatILS(defl(d.totalRentalVacancyAndMaintenance))} + מס שכירות ${formatILS(defl(d.totalRentalIncomeTax))}`,
    },
    {
      label: 'עלויות מכירה ומס שבח',
      amount: defl(d.sellingCosts + d.capitalGainsTax),
      sublabel: `מכירה ${formatILS(defl(d.sellingCosts))} + מס שבח ${formatILS(defl(d.capitalGainsTax))}`,
    },
    {
      label: `סה"כ הוצאות, ריביות ומיסים שנוכו${showRealValues ? ' (ריאלי 2026)' : ''}`,
      amount: defl(d.totalAllExpensesAndTaxes),
      emphasis: 'total',
    },
  ];

  // Feature 1: Canonical "Today vs. Sale Day" Cash Reconciliation (0-drift with Net Profit)
  const recInitialEquity = showRealValues ? summary.equityUsedUpfrontReal : summary.equityUsedUpfront;
  const recEndingCash = showRealValues ? summary.totalNetCashEndingReal : summary.totalNetCashEnding;
  const recAdditionalCash = showRealValues
    ? summary.additionalCashOutOfPocketReal
    : summary.additionalCashOutOfPocket;
  const recNetProfit = displayNetProfit;
  const recGrossCapitalGain = defl(summary.expectedSalePrice - inputs.contractPrice);
  const recGrossRentalIncome = defl(summary.totalGrossRentBeforeVacancy);
  const recTotalExpenses = defl(d.totalAllExpensesAndTaxes);
  const recRentalSurplus = showRealValues
    ? defl(summary.cumPositiveRentalSurplus)
    : summary.cumPositiveRentalSurplus;
  const recCashDelta = recEndingCash - recInitialEquity;

  const recAdditionalPhrase =
    Math.abs(recAdditionalCash) < 0.5
      ? 'ללא תוספות מהכיס לאורך השנים'
      : `${formatILS(recAdditionalCash)} כסף נוסף שהוספת מהכיס לאורך השנים`;
  const recLossAdditionalClause =
    Math.abs(recAdditionalCash) < 0.5
      ? 'וללא תוספות מהכיס לאורך השנים'
      : `ו-${formatILS(recAdditionalCash)} כסף נוסף שהוספת מהכיס לאורך השנים`;
  const recTakeawayText = showRealValues
    ? recNetProfit >= -0.5
      ? `בכוח קנייה של 2026 (מנוכה אינפלציה): ההון ההתחלתי שלך שווה ${formatILS(recInitialEquity)}. בסוף העסקה תצא תכלס עם ${formatILS(recEndingCash)} ביד — מתוכם ${formatILS(recInitialEquity)} ההון ההתחלתי שלך שחזר, ${recAdditionalPhrase}, ו-${formatILS(Math.max(0, recNetProfit))} רווח נקי אמיתי.`
      : `בכוח קנייה של 2026 (מנוכה אינפלציה): ההון ההתחלתי שלך שווה ${formatILS(recInitialEquity)}. בסוף העסקה תצא תכלס עם ${formatILS(recEndingCash)} ביד (לעומת ${formatILS(recInitialEquity)} התחלתי ${recLossAdditionalClause}) — כלומר הפסד נקי של ${formatILS(Math.abs(recNetProfit))}.`
    : recNetProfit >= -0.5
      ? `היום יש לך ${formatILS(recInitialEquity)}. בסוף העסקה תצא תכלס עם ${formatILS(recEndingCash)} ביד — מתוכם ${formatILS(recInitialEquity)} ההון ההתחלתי שלך שחזר, ${recAdditionalPhrase}, ו-${formatILS(Math.max(0, recNetProfit))} רווח נקי אמיתי.`
      : `היום יש לך ${formatILS(recInitialEquity)}. בסוף העסקה תצא תכלס עם ${formatILS(recEndingCash)} ביד (לעומת ${formatILS(recInitialEquity)} התחלתי ${recLossAdditionalClause}) — כלומר הפסד נקי של ${formatILS(Math.abs(recNetProfit))}.`;

  const reCashReconciliationNode = (
    <div
      data-testid="tab1-cash-reconciliation"
      className="bg-white rounded-xl border border-indigo-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-3.5 space-y-3 tabular-nums"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="text-xs font-extrabold text-slate-900">
          תכלס: מה יש לי היום מול עם כמה אני יוצא ביד
        </div>
        {showRealValues && (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200/70">
            ריאלי 2026
          </span>
        )}
      </div>

      {/* 2-Side Visual Comparison Bar (RTL: Today on right, Sale Day on left) */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50/90 border border-slate-200/70">
        <div className="flex-1 min-w-0">
          <div className="text-[11px] font-medium text-slate-500">
            היום בכיס (הון עצמי התחלתי)
          </div>
          <div className="text-base sm:text-lg font-extrabold text-slate-900 mt-0.5">
            {formatILS(recInitialEquity)}
          </div>
        </div>

        <div
          aria-hidden="true"
          className="hidden sm:flex items-center justify-center w-8 h-8 rounded-full bg-white border border-slate-200 text-indigo-600 font-bold text-sm shrink-0"
        >
          ←
        </div>
        <div aria-hidden="true" className="sm:hidden text-indigo-600 font-bold text-xs text-center">
          ↓
        </div>

        <div className="flex-1 min-w-0 sm:text-left">
          <div className="text-[11px] font-medium text-slate-500">
            תכלס יוצא ביד במכירה (מזומן נטו)
          </div>
          <div className="text-base sm:text-lg font-extrabold text-indigo-800 mt-0.5">
            {formatILS(recEndingCash)}
          </div>
          <div className="mt-1 flex flex-wrap sm:justify-end gap-1">
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                recCashDelta >= 0
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                  : 'bg-rose-50 text-rose-700 border border-rose-200/70'
              }`}
            >
              {recCashDelta >= 0
                ? `עלייה של ${formatILS(recCashDelta, true)} ביתרת המזומן לעומת היום`
                : `ירידה של ${formatILS(Math.abs(recCashDelta))} ביתרת המזומן לעומת היום`}
            </span>
          </div>
          {recRentalSurplus > 1 && (
            <div className="text-[10px] text-emerald-700 font-medium mt-0.5">
              כולל {formatILS(recRentalSurplus)} עודף שכירות מצטבר שנשאר בכיס
            </div>
          )}
        </div>
      </div>

      {/* Exact 4-Row Breakdown */}
      <div className="space-y-1.5 text-[11px] sm:text-xs">
        <div className="flex items-baseline justify-between gap-3 text-slate-800">
          <span className="min-w-0 font-medium">
            {recRentalSurplus > 1
              ? 'מזומן נטו שאצא איתו ביד במכירה (אחרי סגירת משכנתא, גישור ועלויות מכירה + עודף שכירות)'
              : 'מזומן נטו שאצא איתו ביד במכירה (אחרי סגירת משכנתא, גישור ועלויות מכירה)'}
          </span>
          <span className="shrink-0 font-bold text-indigo-800">
            {formatILS(recEndingCash, true)}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-3 text-slate-700">
          <span className="min-w-0">פחות: ההון העצמי שהוצאתי בתחילת הדרך</span>
          <span className="shrink-0 font-semibold text-slate-800">
            {formatILS(recInitialEquity > 0.5 ? -recInitialEquity : 0, true)}
          </span>
        </div>
        <div className="space-y-0.5">
          <div className="flex items-baseline justify-between gap-3 text-slate-700">
            <span className="min-w-0">
              פחות: כסף נוסף שהוצאתי מהכיס לאורך הדרך (הוצאות והשלמות חודשיות נטו אחרי שכירות)
            </span>
            <span className="shrink-0 font-semibold text-slate-800">
              {formatILS(recAdditionalCash > 0.5 ? -recAdditionalCash : 0, true)}
            </span>
          </div>
          <div
            data-testid="tab1-additional-cash-subnote"
            className="text-xs text-slate-500 leading-relaxed"
          >
            כולל תשלומי בנייה, מסירה והחזרי משכנתא
            {recGrossRentalIncome > 0.5 && (
              <>
                , בניכוי{' '}
                <span className="font-semibold text-emerald-700 whitespace-nowrap">
                  {formatILS(recGrossRentalIncome, true)}
                </span>{' '}
                שכירות מהשוכרים
              </>
            )}
          </div>
        </div>
        <div className="flex items-baseline justify-between gap-3 pt-2 mt-1 border-t border-slate-200 font-extrabold text-xs sm:text-sm">
          <span className="min-w-0 text-slate-900">= רווח נקי אמיתי (כסף חדש שהרווחתי)</span>
          <span
            className={`shrink-0 ${
              recNetProfit >= -0.5 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {formatILS(recNetProfit, true)}
          </span>
        </div>
      </div>

      {/* Plain-Hebrew 1-Sentence Takeaway Callout */}
      <div
        className={`rounded-lg px-3 py-2 text-[11px] leading-relaxed font-medium border ${
          recNetProfit >= -0.5
            ? 'bg-emerald-50/70 border-emerald-200/70 text-emerald-950'
            : 'bg-rose-50/70 border-rose-200/70 text-rose-950'
        }`}
      >
        {recTakeawayText}
      </div>
    </div>
  );

  const reReceiptFooterNode = (
    <div
      data-testid="tab1-net-profit-formula"
      className="mt-2 text-xs sm:text-sm bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2 text-slate-700 leading-relaxed tabular-nums"
    >
      <span className="font-semibold text-slate-800">איך זה מתחבר לרווח הנקי?</span>{' '}
      <span className="whitespace-nowrap">
        עליית ערך (<span className="font-semibold text-slate-900">{formatILS(recGrossCapitalGain, true)}</span>)
      </span>
      {' + '}
      <span className="whitespace-nowrap">
        שכירות (<span className="font-semibold text-emerald-700">{formatILS(recGrossRentalIncome, true)}</span>)
      </span>
      {' − '}
      <span className="whitespace-nowrap">
        הוצאות (<span className="font-semibold text-rose-700">{formatILS(recTotalExpenses)}</span>)
      </span>
      {' = '}
      <strong
        className={`whitespace-nowrap ${
          recNetProfit >= -0.5 ? 'text-emerald-700' : 'text-rose-700'
        }`}
      >
        {formatILS(recNetProfit, true)}
      </strong>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* RIGHT COLUMN: Streamlined Controls (40%) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-slate-900">נתוני העסקה העיקריים</h2>
                <p className="text-xs text-slate-500">
                  לוח תשלומים חוזי (8 פעימות) • מסירה {summary.handoverDateDisplay}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {[
                  { id: 'conservative', label: '0%' },
                  { id: 'base', label: '2%' },
                  { id: 'optimistic', label: '4%' },
                  { id: 'stress', label: '+1% ריבית' },
                  { id: 'maaravaGradual', label: 'מערבא — אכלוס הדרגתי' },
                  { id: 'maaravaFlood', label: 'הצפת שכונה (-8%)' },
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() =>
                      applyQuickScenario(
                        p.id as
                          | 'base'
                          | 'conservative'
                          | 'optimistic'
                          | 'stress'
                          | 'maaravaGradual'
                          | 'maaravaFlood'
                      )
                    }
                    className={`px-2 py-1 text-[11px] font-semibold rounded-lg transition-colors ${
                      p.id === 'maaravaFlood'
                        ? 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                        : p.id === 'maaravaGradual'
                          ? 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                          : 'bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-slate-600'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <SliderInput
              label="מחיר חוזה (דירה בהנחה)"
              value={inputs.contractPrice}
              onChange={(v) => update('contractPrice', v)}
              min={800_000}
              max={4_000_000}
              step={25_000}
              unit="₪"
              tooltip="מחיר הרכישה הנקוב בחוזה מול הקבלן."
            />

            <SliderInput
              label="שווי שוק נוכחי מוערך"
              value={inputs.marketValue}
              onChange={(v) => update('marketValue', v)}
              min={800_000}
              max={5_000_000}
              step={25_000}
              unit="₪"
              badge={`הנחה מובנית: ${formatILS(summary.builtInDiscount)}`}
              badgeVariant={summary.builtInDiscount >= 0 ? 'emerald' : 'amber'}
              tooltip="שווי דירה דומה בשוק החופשי כיום."
            />

            {/* Reference-only Apartment Specifications (for Neighborhood Benchmark) */}
            <div
              data-testid="apartment-specs-panel"
              className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-slate-800">
                      מפרט הדירה (לחישוב בנצ׳מרק שכונות סמוכות)
                    </span>
                    <ResetDefaultButton
                      isModified={
                        inputs.apartmentRooms !== DEFAULT_APARTMENT_SPECS_2026.apartmentRooms ||
                        inputs.apartmentBuiltSqm !==
                          DEFAULT_APARTMENT_SPECS_2026.apartmentBuiltSqm ||
                        inputs.apartmentBalconySqm !==
                          DEFAULT_APARTMENT_SPECS_2026.apartmentBalconySqm ||
                        inputs.apartmentParkingSpots !==
                          DEFAULT_APARTMENT_SPECS_2026.apartmentParkingSpots ||
                        inputs.apartmentHasStorage !==
                          DEFAULT_APARTMENT_SPECS_2026.apartmentHasStorage
                      }
                      onReset={() =>
                        onChange({
                          ...inputs,
                          ...DEFAULT_APARTMENT_SPECS_2026,
                        })
                      }
                      tooltip="איפוס מפרט לדיפולט (5 חד׳, 125 מ״ר)"
                      compact
                    />
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    נתוני ייחוס לבנצ׳מרק בלבד — אינם משנים אוטומטית את חישובי הסימולטור
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                {/* 1. Rooms */}
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-700 block">
                    מספר חדרים
                  </label>
                  <div className="grid grid-cols-7 gap-1 p-1 bg-slate-100/90 rounded-xl">
                    {[3, 3.5, 4, 4.5, 5, 5.5, 6].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => update('apartmentRooms', r)}
                        className={`py-1 text-[11px] font-semibold rounded-lg tabular-nums cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 transition-all ${
                          inputs.apartmentRooms === r
                            ? 'bg-white text-indigo-700 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 2 & 3: Built Sqm + Balcony Sqm */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label
                      htmlFor="spec-built-sqm"
                      className="text-[11px] font-semibold text-slate-700 block"
                    >
                      שטח בנוי (מ״ר)
                    </label>
                    <input
                      id="spec-built-sqm"
                      type="number"
                      min={60}
                      max={220}
                      step={1}
                      dir="ltr"
                      value={inputs.apartmentBuiltSqm}
                      onWheel={(e) => e.currentTarget.blur()}
                      onChange={(e) => {
                        const parsed = Number(e.target.value);
                        if (!Number.isFinite(parsed)) return;
                        update('apartmentBuiltSqm', Math.min(220, Math.max(0, parsed)));
                      }}
                      onBlur={() =>
                        update(
                          'apartmentBuiltSqm',
                          Math.min(220, Math.max(60, Math.round(inputs.apartmentBuiltSqm || 60)))
                        )
                      }
                      className="w-full text-base sm:text-xs font-bold tabular-nums px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-left focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="spec-balcony-sqm"
                      className="text-[11px] font-semibold text-slate-700 block"
                    >
                      מרפסת שמש (מ״ר)
                    </label>
                    <input
                      id="spec-balcony-sqm"
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      dir="ltr"
                      value={inputs.apartmentBalconySqm}
                      onWheel={(e) => e.currentTarget.blur()}
                      onChange={(e) => {
                        const parsed = Number(e.target.value);
                        if (!Number.isFinite(parsed)) return;
                        update('apartmentBalconySqm', Math.min(100, Math.max(0, parsed)));
                      }}
                      onBlur={() =>
                        update(
                          'apartmentBalconySqm',
                          Math.min(100, Math.max(0, Math.round(inputs.apartmentBalconySqm || 0)))
                        )
                      }
                      className="w-full text-base sm:text-xs font-bold tabular-nums px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-left focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
                    />
                  </div>
                </div>

                {/* 4 & 5: Parking + Storage */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-700 block">
                      מספר חניות
                    </label>
                    <SegmentedControl
                      ariaLabel="מספר חניות"
                      size="xs"
                      fullWidth
                      value={inputs.apartmentParkingSpots}
                      onChange={(val) => update('apartmentParkingSpots', val)}
                      options={[
                        { value: 0, label: '0' },
                        { value: 1, label: '1' },
                        { value: 2, label: '2' },
                      ]}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-700 block">
                      מחסן
                    </label>
                    <SegmentedControl
                      ariaLabel="מחסן"
                      size="xs"
                      fullWidth
                      value={inputs.apartmentHasStorage ? 'yes' : 'no'}
                      onChange={(val) => update('apartmentHasStorage', val === 'yes')}
                      options={[
                        { value: 'yes', label: 'כן' },
                        { value: 'no', label: 'לא' },
                      ]}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <SliderInput
                label="הון עצמי זמין"
                value={inputs.initialEquity}
                onChange={(v) => update('initialEquity', v)}
                min={100_000}
                max={2_000_000}
                step={10_000}
                unit="₪"
                badge={`משכנתא: ${formatILS(summary.totalMortgageDrawn)} • מימון שוק ${formatPercent(summary.ltvMarket)}`}
                badgeVariant={summary.ltvMarketWarning ? 'amber' : 'slate'}
                tooltip="ההון העצמי שברשותך ביום החתימה."
              />

              {/* Upgrade C: Conditional 45-Day Upfront Cash Gap Card (Rendered ONLY when gap > 0) */}
              {summary.upfrontEquityGap > 0 && (
                <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 space-y-3 text-xs tabular-nums">
                  <div className="flex items-start gap-2 text-amber-900">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                    <div>
                      <div className="font-bold">
                        גישור פער מזומן (45 ימים ראשונים): {formatILS(summary.upfrontEquityGap)}
                      </div>
                      <div className="text-[11px] text-amber-800 mt-0.5">
                        נדרש ב-45 יום: {formatILS(summary.first45DaysContractDue)} (20% חוזה) +{' '}
                        {formatILS(summary.signingDayFees)} עלויות חתימה ={' '}
                        <strong>{formatILS(summary.total45DayCashNeeded)}</strong>
                      </div>
                    </div>
                  </div>

                  <SegmentedControl
                    ariaLabel="מימון גישור 45 יום"
                    size="xs"
                    fullWidth
                    buttonClassName="!whitespace-normal text-center leading-tight px-1.5 text-[11px]"
                    value={inputs.gapFundingMode}
                    onChange={(val) => update('gapFundingMode', val)}
                    options={[
                      { value: 'family' as GapFundingMode, label: 'עזרה משפחתית (0%)' },
                      { value: 'loan' as GapFundingMode, label: 'הלוואה משלימה' },
                      { value: 'mortgage' as GapFundingMode, label: 'תוספת למשכנתא' },
                    ]}
                  />

                  {inputs.gapFundingMode === 'mortgage' && (
                    <div
                      data-testid="gap-mortgage-panel"
                      className={`p-2.5 rounded-lg border text-[11px] leading-relaxed ${
                        summary.uncoveredGap > 0.5
                          ? 'bg-amber-100/80 border-amber-300 text-amber-950'
                          : 'bg-indigo-50/80 border-indigo-200/80 text-indigo-950'
                      }`}
                    >
                      {summary.uncoveredGap > 0.5 ? (
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700" />
                          <span>
                            מגבלת בנק ישראל (עד 75% משווי שמאי / 90% חוזה ומינימום 100K הון עצמי):
                            ניתן להוסיף למשכנתא עד{' '}
                            <strong>{formatILS(summary.mortgageGapAdded)}</strong>; נותר פער של{' '}
                            <strong>{formatILS(summary.uncoveredGap)}</strong> להשלמה עצמית.
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-start gap-2">
                          <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-indigo-600" />
                          <span>
                            תוספת של <strong>{formatILS(summary.mortgageGapAdded)}</strong> צורפה
                            למשכנתא בפעימה 2 (יום 45) — משכנתא כוללת{' '}
                            <strong>{formatILS(summary.totalMortgageDrawn)}</strong>, ללא חוב גישור
                            במכירה.
                          </span>
                        </div>
                      )}
                      {summary.mortgageGapAdded > 0 && (
                        <p className="text-[11px] text-slate-600 leading-relaxed pt-1.5 border-t border-slate-200/70">
                          לתשומת לב: משיכת משכנתא כבר ביום 45 (פעימה 2) מקדימה את תחילת תשלומי
                          הריבית וביטוח החיים בכ-~5.5 חודשים (לפברואר 2027), ומצריכה תיק משכנתא
                          מאושר, שמאות וליווי בנקאי פעיל לקבלן בזמן.
                        </p>
                      )}
                    </div>
                  )}

                  {inputs.gapFundingMode === 'loan' && (
                    <div className="grid grid-cols-2 gap-2.5 pt-1 bg-white/80 p-2.5 rounded-lg border border-amber-200/70">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <label className="text-[11px] font-semibold text-slate-700 block">
                            ריבית שנתית (%)
                          </label>
                          <ResetDefaultButton
                            isModified={
                              Math.abs(
                                inputs.gapLoanInterestRate -
                                  DEFAULT_RE_MARKET_BENCHMARKS_2026.gapLoanInterestRate
                              ) > 1e-6
                            }
                            onReset={() =>
                              update(
                                'gapLoanInterestRate',
                                DEFAULT_RE_MARKET_BENCHMARKS_2026.gapLoanInterestRate
                              )
                            }
                            tooltip={`איפוס לדיפולט (${DEFAULT_RE_MARKET_BENCHMARKS_2026.gapLoanInterestRate}%)`}
                            compact
                          />
                        </div>
                        <input
                          type="number"
                          min={0}
                          max={12}
                          step={0.25}
                          dir="ltr"
                          value={inputs.gapLoanInterestRate}
                          onWheel={(e) => e.currentTarget.blur()}
                          onChange={(e) => {
                            const parsed = Number(e.target.value);
                            const safe = Number.isFinite(parsed)
                              ? Math.min(30, Math.max(0, parsed))
                              : 0;
                            update('gapLoanInterestRate', safe);
                          }}
                          className="w-full text-base sm:text-xs font-bold tabular-nums px-2 py-1 border border-slate-200 rounded-lg bg-white text-left focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
                        />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <label className="text-[11px] font-semibold text-slate-700 block">
                            תקופה (שנים)
                          </label>
                          <ResetDefaultButton
                            isModified={
                              inputs.gapLoanTermYears !==
                              DEFAULT_RE_MARKET_BENCHMARKS_2026.gapLoanTermYears
                            }
                            onReset={() =>
                              update(
                                'gapLoanTermYears',
                                DEFAULT_RE_MARKET_BENCHMARKS_2026.gapLoanTermYears
                              )
                            }
                            tooltip={`איפוס לדיפולט (${DEFAULT_RE_MARKET_BENCHMARKS_2026.gapLoanTermYears} שנים)`}
                            compact
                          />
                        </div>
                        <input
                          type="number"
                          min={1}
                          max={10}
                          step={1}
                          dir="ltr"
                          value={inputs.gapLoanTermYears}
                          onWheel={(e) => e.currentTarget.blur()}
                          onChange={(e) =>
                            update(
                              'gapLoanTermYears',
                              Math.min(10, Math.max(1, Number(e.target.value) || 1))
                            )
                          }
                          className="w-full text-base sm:text-xs font-bold tabular-nums px-2 py-1 border border-slate-200 rounded-lg bg-white text-left focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
                        />
                      </div>
                      <div className="col-span-2 text-[11px] text-indigo-800 font-semibold">
                        החזר משלים: {formatILS(summary.gapLoanMonthlyPayment)}/חודש (משוקלל ב-DTI ובתזרים)
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <SliderInput
              label="ריבית שנתית משוקללת"
              value={inputs.annualInterestRate}
              onChange={(v) => update('annualInterestRate', v)}
              min={1}
              max={9}
              step={0.1}
              unit="%"
              tooltip="הריבית הממוצעת המשוקללת של מסלולי המשכנתא."
              resetControl={
                <ResetDefaultButton
                  isModified={
                    Math.abs(
                      inputs.annualInterestRate -
                        DEFAULT_RE_MARKET_BENCHMARKS_2026.defaultMortgageRatePercent
                    ) > 1e-6
                  }
                  onReset={() =>
                    update(
                      'annualInterestRate',
                      DEFAULT_RE_MARKET_BENCHMARKS_2026.defaultMortgageRatePercent
                    )
                  }
                  tooltip={`איפוס לדיפולט (${DEFAULT_RE_MARKET_BENCHMARKS_2026.defaultMortgageRatePercent}%)`}
                />
              }
            />

            {/* Simplified 2-Option Grace Mode Selector (Partial Grace vs No Grace) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[13px] sm:text-sm font-medium text-slate-700 block">
                  מסלול גרייס בזמן הבנייה
                </label>
                {inputs.graceMode === 'full' && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                    גרייס מלא (תרחיש שמור)
                  </span>
                )}
              </div>
              <SegmentedControl
                ariaLabel="מסלול גרייס בזמן הבנייה"
                size="sm"
                fullWidth
                value={inputs.graceMode === 'full' ? 'partial' : inputs.graceMode}
                onChange={(val) => update('graceMode', val)}
                options={[
                  { value: 'partial' as GraceMode, label: 'גרייס חלקי (ריבית בלבד)' },
                  { value: 'none' as GraceMode, label: 'ללא גרייס (שפיצר מלא)' },
                ]}
              />
            </div>

            {/* Signing-Day Liquid Cash Cushion */}
            <div className="space-y-2 pt-1 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <label className="text-[13px] sm:text-sm font-medium text-slate-700">
                  כרית מזומן נזילה (הגדלת משכנתא)
                </label>
                {inputs.cashCushion > 0 && (
                  <span className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full tabular-nums">
                    +{formatILS(inputs.cashCushion)}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { label: 'ללא (0 ₪)', val: 0 },
                  { label: '+30,000 ₪', val: 30_000 },
                  { label: '+40,000 ₪', val: 40_000 },
                ].map((opt) => {
                  const active = !customCushionMode && inputs.cashCushion === opt.val;
                  return (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => {
                        setCustomCushionMode(false);
                        update('cashCushion', opt.val);
                      }}
                      className={`py-1.5 px-1.5 text-[11px] font-semibold rounded-xl border transition-all tabular-nums ${
                        active
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setCustomCushionMode(true)}
                  className={`py-1.5 px-1.5 text-[11px] font-semibold rounded-xl border transition-all ${
                    customCushionMode
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  סכום אחר
                </button>
              </div>

              {customCushionMode && (
                <div className="pt-1">
                  <SliderInput
                    label="סכום כרית מזומן"
                    value={inputs.cashCushion}
                    onChange={(v) => update('cashCushion', Math.max(0, v))}
                    min={0}
                    max={150_000}
                    step={5_000}
                    unit="₪"
                    compact
                  />
                </div>
              )}

              {inputs.cashCushion > 0 && (
                <p className="text-xs text-slate-600 bg-slate-50 rounded-xl px-3 py-2 border border-slate-200/70 tabular-nums">
                  {summary.cushionMonthlyPaymentDelta > 0 ? (
                    <>
                      תוספת של ~<strong>{formatILS(summary.cushionMonthlyPaymentDelta)}</strong> בחודש
                      להחזר המשכנתא, תמורת <strong>{formatILS(inputs.cashCushion)}</strong> נזילים
                      ביד ביום החתימה.
                    </>
                  ) : summary.upfrontEquityGap > 0 ? (
                    inputs.gapFundingMode === 'mortgage' ? (
                      <>
                        שמירת <strong>{formatILS(inputs.cashCushion)}</strong> ככרית מזומן מגדילה
                        את פער ה-45 יום (תקרת המשכנתא החוקית הגיעה למגבלת בנק ישראל).
                      </>
                    ) : (
                      <>
                        שמירת <strong>{formatILS(inputs.cashCushion)}</strong> ככרית מזומן מגדילה
                        את פער ה-45 יום (המשכנתא נשארת על יתרת הפעימות ללא תוספת בפעימה 2).
                      </>
                    )
                  ) : (
                    <>
                      שמירת <strong>{formatILS(inputs.cashCushion)}</strong> נזילים ביד ביום
                      החתימה (ללא שינוי בהחזר המשכנתא).
                    </>
                  )}
                </p>
              )}

              {summary.ltvMarketWarning && (
                <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>
                    שים לב: אחוז המימון משווי השוק ({formatPercent(summary.ltvMarket)}) חורג ממגבלת
                    75% לדירה ראשונה של בנק ישראל.
                  </span>
                </div>
              )}
            </div>

            <SliderInput
              label="עליית ערך שנתית צפויה"
              value={inputs.annualAppreciation}
              onChange={(v) =>
                onChange({ ...inputs, salePriceMode: 'appreciation', annualAppreciation: v })
              }
              min={-3}
              max={8}
              step={0.25}
              unit="%"
              allowNegative
              badge={`מחיר מכירה צפוי: ${formatILS(defl(summary.expectedSalePrice))}`}
              badgeVariant="indigo"
              resetControl={
                <ResetDefaultButton
                  isModified={
                    inputs.salePriceMode === 'manual' ||
                    Math.abs(
                      inputs.annualAppreciation -
                        DEFAULT_RE_MARKET_BENCHMARKS_2026.annualAppreciation
                    ) > 1e-6
                  }
                  onReset={() =>
                    onChange({
                      ...inputs,
                      salePriceMode: 'appreciation',
                      annualAppreciation: DEFAULT_RE_MARKET_BENCHMARKS_2026.annualAppreciation,
                    })
                  }
                  tooltip={`איפוס לדיפולט (${DEFAULT_RE_MARKET_BENCHMARKS_2026.annualAppreciation}%)`}
                />
              }
            />
          </div>

          {/* Accordion 2 (CLOSED by default): Contractual Dates, 5/7 Rule & Rental */}
          <AccordionSection
            title="תאריכי חוזה, השכרה וכלל 5/7 שנים"
            subtitle="חתימה, מסירה, עריכת פעימות, שכירות ואפקט אכלוס"
            icon={<CalendarClock className="w-4 h-4" />}
            defaultOpen={false}
            summaryPill={`מסירה ${summary.handoverDateDisplay} • מכירה ${summary.exitDateLabel}`}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700 block">
                  תאריך חתימת חוזה
                </label>
                <input
                  type="date"
                  value={inputs.contractSigningDate}
                  onChange={(e) => update('contractSigningDate', e.target.value)}
                  className="w-full text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700 block">
                  מועד מסירת חזקה חוזי
                </label>
                <input
                  type="date"
                  value={inputs.handoverDate}
                  onChange={(e) => update('handoverDate', e.target.value)}
                  className="w-full text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
                />
              </div>
            </div>

            {/* Editable 8-Milestone Drawer */}
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <button
                type="button"
                onClick={() => setMilestonesEditOpen((o) => !o)}
                className="w-full flex items-center justify-between px-3 py-2.5 bg-slate-50/70 hover:bg-slate-100/70 text-xs font-bold text-slate-800 transition-colors"
              >
                <span>עריכת 8 פעימות החוזה (סה&quot;כ {totalMilestonePct}%)</span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 transition-transform ${
                    milestonesEditOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {milestonesEditOpen && (
                <div className="p-3 border-t border-slate-200/70 bg-white space-y-2">
                  {inputs.contractMilestones.map((ms) => (
                    <div
                      key={ms.id}
                      className="grid grid-cols-12 gap-1.5 items-center text-[11px]"
                    >
                      <span className="col-span-2 font-bold text-slate-700 tabular-nums">
                        {ms.clause}
                      </span>
                      <input
                        type="date"
                        value={ms.dateISO}
                        onChange={(e) => updateMilestone(ms.id, { dateISO: e.target.value })}
                        className="col-span-6 border border-slate-200 rounded-lg px-1.5 py-1 text-[11px] tabular-nums"
                      />
                      <div className="col-span-4 flex items-center gap-1">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={1}
                          dir="ltr"
                          value={ms.percentage}
                          onWheel={(e) => e.currentTarget.blur()}
                          onChange={(e) => {
                            const parsed = Number(e.target.value);
                            const safe = Number.isFinite(parsed)
                              ? Math.min(100, Math.max(0, parsed))
                              : 0;
                            updateMilestone(ms.id, { percentage: safe });
                          }}
                          className="w-full border border-slate-200 rounded-lg px-1.5 py-1 text-base sm:text-[11px] text-left tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
                        />
                        <span className="text-slate-400">%</span>
                      </div>
                    </div>
                  ))}
                  {totalMilestonePct !== 100 && (
                    <p className="text-[11px] text-rose-600 font-semibold">
                      שים לב: סכום האחוזים הוא {totalMilestonePct}% (מומלץ 100%).
                    </p>
                  )}
                </div>
              )}
            </div>

            <MonthYearInput
              label="תאריך זכייה בהגרלה"
              value={inputs.lotteryDate}
              onChange={(ym) => update('lotteryDate', ym)}
            />

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-slate-800">
                    חשב תקופת השכרה אוטומטית לפי כלל 5/7 שנים
                  </div>
                  <div className="text-[11px] text-indigo-700 font-medium mt-0.5">
                    {legalRuleText}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => update('autoLegalSaleRule', !inputs.autoLegalSaleRule)}
                  className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors shrink-0 ${
                    inputs.autoLegalSaleRule ? 'bg-indigo-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                      inputs.autoLegalSaleRule ? '-translate-x-4.5' : '-translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <SliderInput
                label="משך תקופת ההשכרה עד המכירה"
                value={summary.effectiveRentalMonths}
                onChange={(v) =>
                  onChange({
                    ...inputs,
                    autoLegalSaleRule: false,
                    rentalMonths: Math.max(0, Math.round(v)),
                  })
                }
                min={0}
                max={180}
                step={1}
                unit="חודשים"
                disabled={inputs.autoLegalSaleRule}
                compact
              />
            </div>

            <SliderInput
              label="שכירות חודשית צפויה מהדירה"
              value={inputs.expectedRent}
              onChange={(v) => update('expectedRent', v)}
              min={2_500}
              max={12_000}
              step={100}
              unit="₪"
            />

            {summary.rentTaxWarning && (
              <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-50/75 border border-amber-200/80 text-xs text-amber-900 tabular-nums">
                <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <span>
                  שכירות מעל תקרת הפטור 2026 ({formatILS(ISRAELI_RENTAL_TAX_2026.monthlyExemptionCeiling)}/חודש)
                  {inputs.autoRentalTax === false
                    ? ` — הוגדר עוקף מס שכירות ידני של ${formatILS(inputs.manualMonthlyRentalTax || 0)}/חודש (סה"כ ${formatILS(summary.totalRentalTaxPaid)}).`
                    : summary.totalRentalTaxPaid > 0
                      ? ` — נוכה אוטומטית מס שכירות ממוצע של ${formatILS(summary.monthlyRentalTaxAverage)}/חודש (סה"כ ${formatILS(summary.totalRentalTaxPaid)}, לפי המסלול המשתלם בין 10% לפטור חלקי).`
                      : ' — לאחר ניכוי מקדם הבלת"מ/אכלוס השכירות בפועל נותרת מתחת לתקרת הפטור (0 ₪ מס).'}
                </span>
              </div>
            )}

            <SliderInput
              label="מקדם בלת&quot;מ / חודשים ריקים ותחזוקה"
              value={inputs.vacancyRate}
              onChange={(v) => update('vacancyRate', v)}
              min={0}
              max={20}
              step={1}
              unit="%"
              resetControl={
                <ResetDefaultButton
                  isModified={
                    Math.abs(inputs.vacancyRate - DEFAULT_RE_MARKET_BENCHMARKS_2026.vacancyRate) >
                    1e-6
                  }
                  onReset={() => update('vacancyRate', DEFAULT_RE_MARKET_BENCHMARKS_2026.vacancyRate)}
                  tooltip={`איפוס לדיפולט (${DEFAULT_RE_MARKET_BENCHMARKS_2026.vacancyRate}%)`}
                />
              }
            />

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-800">
                    אפקט אכלוס המוני (שנתיים ראשונות במערבא)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    שכירות מופחתת זמנית ב-24 החודשים הראשונים + חודשים ריקים נוספים בשנה א׳
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => update('handoverSoftnessEnabled', !inputs.handoverSoftnessEnabled)}
                  className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors shrink-0 ${
                    inputs.handoverSoftnessEnabled ? 'bg-amber-500' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                      inputs.handoverSoftnessEnabled ? '-translate-x-4.5' : '-translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {inputs.handoverSoftnessEnabled && (
                <div className="space-y-2 pt-1">
                  <SliderInput
                    label="הנחת שכירות בשנתיים הראשונות"
                    value={inputs.handoverSoftnessDiscountPercent}
                    onChange={(v) => update('handoverSoftnessDiscountPercent', v)}
                    min={0}
                    max={35}
                    step={1}
                    unit="%"
                    compact
                    resetControl={
                      <ResetDefaultButton
                        isModified={
                          Math.abs(
                            inputs.handoverSoftnessDiscountPercent -
                              DEFAULT_RE_MARKET_BENCHMARKS_2026.handoverSoftnessDiscountPercent
                          ) > 1e-6
                        }
                        onReset={() =>
                          update(
                            'handoverSoftnessDiscountPercent',
                            DEFAULT_RE_MARKET_BENCHMARKS_2026.handoverSoftnessDiscountPercent
                          )
                        }
                        tooltip={`איפוס לדיפולט (-${DEFAULT_RE_MARKET_BENCHMARKS_2026.handoverSoftnessDiscountPercent}%)`}
                        compact
                      />
                    }
                  />
                  <SliderInput
                    label="חודשים ריקים נוספים בשנה הראשונה"
                    value={inputs.handoverSoftnessExtraVacantMonths}
                    onChange={(v) => update('handoverSoftnessExtraVacantMonths', v)}
                    min={0}
                    max={6}
                    step={1}
                    unit="חודשים"
                    compact
                  />
                  <p className="text-[11px] text-amber-800 font-semibold tabular-nums">
                    השפעה מצטברת על התזרים והרווח הנקי:{' '}
                    {formatILS(-Math.abs(summary.handoverSoftnessProfitImpact))}
                  </p>
                </div>
              )}
            </div>
          </AccordionSection>

          {/* Accordion 3 (CLOSED by default): Household Income, DTI & Collapsed Itemized Expenses */}
          <AccordionSection
            title={`הוצאות משק בית: ${formatILS(summary.totalMonthlyHouseholdExpenses)}/חודש — לחץ לעריכת פירוט`}
            subtitle={`הכנסה בפועל ${formatILS(inputs.netIncome)} | מוכרת לבנק ${formatILS(summary.effectiveBankIncome)}`}
            icon={<Wallet className="w-4 h-4" />}
            defaultOpen={false}
          >
            <SliderInput
              label="הכנסה חודשית משותפת נטו (לתזרים)"
              value={inputs.netIncome}
              onChange={(v) => update('netIncome', v)}
              min={10_000}
              max={60_000}
              step={500}
              unit="₪"
              tooltip="ההכנסה האמיתית בחשבון הבנק — משמשת לגרף התזרים החודשי."
            />

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-800">
                    הפרד הכנסה מוכרת לבנק (לפי שומת מס לעצמאי)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    הבנק מחשב יחס החזר לפי שומה, בעוד התזרים מחושב לפי הכנסה בפועל
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => update('separateBankIncome', !inputs.separateBankIncome)}
                  className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors shrink-0 ${
                    inputs.separateBankIncome ? 'bg-indigo-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                      inputs.separateBankIncome ? '-translate-x-4.5' : '-translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {inputs.separateBankIncome && (
                <SliderInput
                  label="הכנסה מוכרת לבנק (נטו לפי שומה)"
                  value={inputs.bankRecognizedIncome}
                  onChange={(v) => update('bankRecognizedIncome', v)}
                  min={10_000}
                  max={60_000}
                  step={500}
                  unit="₪"
                  compact
                />
              )}
            </div>

            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <button
                type="button"
                onClick={() => setExpensesExpanded((e) => !e)}
                className="w-full flex items-center justify-between px-3.5 py-2.5 text-right bg-slate-50/70 hover:bg-slate-100/70 transition-colors"
              >
                <div>
                  <div className="text-xs font-bold text-slate-800">
                    פירוט 10 סעיפי הוצאות ({formatILS(summary.totalMonthlyHouseholdExpenses)}/חודש)
                  </div>
                  <div className="text-[11px] text-slate-500 tabular-nums">
                    {formatILS(summary.declaredExpensesTotal)} מוצהרות +{' '}
                    {formatILS(inputs.expenses.miscExpenses)} שוטפות
                  </div>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 transition-transform ${
                    expensesExpanded ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {expensesExpanded && (
                <div className="p-3.5 border-t border-slate-200/70 space-y-3 bg-white">
                  {expenseFields.map((f) => (
                    <SliderInput
                      key={f.key}
                      label={f.label}
                      value={inputs.expenses[f.key]}
                      onChange={(v) => updateExpense(f.key, v)}
                      min={0}
                      max={f.max}
                      step={50}
                      unit="₪"
                      compact
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-800">
                    חפיפת גן יקר (יול׳–אוג׳ 27)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    תוספת זמנית עד מעבר לגן עירייה בספט׳ 27
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => update('tempExpenseEnabled', !inputs.tempExpenseEnabled)}
                  className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors shrink-0 ${
                    inputs.tempExpenseEnabled ? 'bg-indigo-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                      inputs.tempExpenseEnabled ? '-translate-x-4.5' : '-translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {inputs.tempExpenseEnabled && (
                <div className="space-y-2.5">
                  <SliderInput
                    label="תוספת הוצאה חודשית"
                    value={inputs.tempExpenseAmount}
                    onChange={(v) => update('tempExpenseAmount', v)}
                    min={0}
                    max={10_000}
                    step={100}
                    unit="₪"
                    compact
                  />
                  <SliderInput
                    label="משך החפיפה"
                    value={inputs.tempExpenseMonths}
                    onChange={(v) => update('tempExpenseMonths', Math.max(1, Math.round(v)))}
                    min={1}
                    max={24}
                    step={1}
                    unit="חודשים"
                    compact
                  />
                </div>
              )}
            </div>

            <SliderInput
              label="הלוואות חודשיות קיימות אחרות"
              value={inputs.otherLoans}
              onChange={(v) => update('otherLoans', v)}
              min={0}
              max={10_000}
              step={100}
              unit="₪"
            />
          </AccordionSection>

          {/* Accordion 4 (CLOSED by default): Complete Itemized Purchase, Handover, Tax & Exit Costs */}
          <AccordionSection
            title="פירוט הוצאות נלוות ורכישה"
            subtitle="מס רכישה, עו״ד, תשתיות, בדק בית, אבזור, מדד, מס שכירות ומכירה"
            icon={<SlidersHorizontal className="w-4 h-4" />}
            defaultOpen={false}
            summaryPill={`נלוות ${formatCompactILS(summary.effectiveAncillaryCosts)} • מכירה ${formatCompactILS(inputs.sellingCosts)}`}
          >
            {/* Group A: Upfront Purchase & Signing Fees (counted ONCE in 45-day cash requirement) */}
            <div className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-3.5">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/70">
                <div>
                  <div className="text-xs font-extrabold text-slate-800">
                    א. הוצאות חתימה ורכישה (נכללות ב-45 יום)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    נספרות פעם אחת בלבד בצוואר הבקבוק ל-45 יום
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 tabular-nums shrink-0">
                  {formatILS(summary.deductions.totalUpfrontSigningFees)}
                </span>
              </div>

              {/* 1. Purchase Tax (2026 Brackets + Single/Investor Toggle + Manual Override) */}
              <div className="p-2.5 rounded-xl bg-white border border-slate-200/80 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-800">מס רכישה (מדרגות 2026)</span>
                      <ResetDefaultButton
                        isModified={
                          !inputs.purchaseTaxAuto ||
                          inputs.isSingleHome !== DEFAULT_RE_EXPENSES_2026.isSingleHome
                        }
                        onReset={() =>
                          onChange({
                            ...inputs,
                            purchaseTaxAuto: DEFAULT_RE_EXPENSES_2026.purchaseTaxAuto,
                            isSingleHome: DEFAULT_RE_EXPENSES_2026.isSingleHome,
                            purchaseTaxManual: DEFAULT_RE_EXPENSES_2026.purchaseTaxManual,
                          })
                        }
                        tooltip="החזר לחישוב אוטומטי (דירה יחידה)"
                        compact
                      />
                    </div>
                    <div className="text-[11px] text-indigo-700 font-semibold tabular-nums">
                      מחושב: {formatILS(summary.deductions.purchaseTax)}
                      {inputs.purchaseTaxAuto && inputs.isSingleHome && summary.deductions.purchaseTax === 0
                        ? ' (פטור עד 1,978,745 ₪)'
                        : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...inputs,
                        purchaseTaxAuto: !inputs.purchaseTaxAuto,
                        purchaseTaxManual: inputs.purchaseTaxAuto
                          ? summary.deductions.purchaseTax
                          : inputs.purchaseTaxManual,
                      })
                    }
                    className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border transition-colors ${
                      !inputs.purchaseTaxAuto
                        ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {inputs.purchaseTaxAuto ? 'עריכה ידנית' : 'חזור לאוטומטי'}
                  </button>
                </div>

                {inputs.purchaseTaxAuto ? (
                  <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => update('isSingleHome', true)}
                      className={`py-1.5 px-2 text-[11px] font-semibold rounded-md transition-all ${
                        inputs.isSingleHome
                          ? 'bg-white text-indigo-700 shadow-2xs'
                          : 'text-slate-600'
                      }`}
                    >
                      דירה יחידה (0% עד 1.98M)
                    </button>
                    <button
                      type="button"
                      onClick={() => update('isSingleHome', false)}
                      className={`py-1.5 px-2 text-[11px] font-semibold rounded-md transition-all ${
                        !inputs.isSingleHome
                          ? 'bg-white text-indigo-700 shadow-2xs'
                          : 'text-slate-600'
                      }`}
                    >
                      דירה נוספת (משקיע 8%+)
                    </button>
                  </div>
                ) : (
                  <SliderInput
                    label="מס רכישה ידני"
                    value={inputs.purchaseTaxManual}
                    onChange={(v) => update('purchaseTaxManual', Math.max(0, v))}
                    min={0}
                    max={400_000}
                    step={1_000}
                    unit="₪"
                    compact
                  />
                )}
              </div>

              {/* 2. Buyer's Lawyer (% + 18% VAT or Fixed ILS) */}
              <div className="p-2.5 rounded-xl bg-white border border-slate-200/80 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-800">עו&quot;ד קונה</span>
                      <ResetDefaultButton
                        isModified={
                          inputs.buyerLawyerMode !== DEFAULT_RE_EXPENSES_2026.buyerLawyerMode ||
                          Math.abs(
                            inputs.buyerLawyerPercent - DEFAULT_RE_EXPENSES_2026.buyerLawyerPercent
                          ) > 1e-6 ||
                          inputs.buyerLawyerIncludeVat !==
                            DEFAULT_RE_EXPENSES_2026.buyerLawyerIncludeVat
                        }
                        onReset={() =>
                          onChange({
                            ...inputs,
                            buyerLawyerMode: DEFAULT_RE_EXPENSES_2026.buyerLawyerMode,
                            buyerLawyerPercent: DEFAULT_RE_EXPENSES_2026.buyerLawyerPercent,
                            buyerLawyerIncludeVat: DEFAULT_RE_EXPENSES_2026.buyerLawyerIncludeVat,
                            buyerLawyerFixed: DEFAULT_RE_EXPENSES_2026.buyerLawyerFixed,
                          })
                        }
                        tooltip={`איפוס לדיפולט (${DEFAULT_RE_EXPENSES_2026.buyerLawyerPercent}% + מע"מ)`}
                        compact
                      />
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      בפועל: <strong className="text-slate-800">{formatILS(summary.deductions.buyerLawyerCost)}</strong>
                      {inputs.buyerLawyerMode === 'percent' && inputs.buyerLawyerIncludeVat
                        ? ` (${inputs.buyerLawyerPercent}% + ${ISRAELI_MACRO.vatRatePercent}% מע"מ)`
                        : ''}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-0.5 p-0.5 bg-slate-100 rounded-lg">
                    {(
                      [
                        { id: 'percent', label: '% + מע"מ' },
                        { id: 'fixed', label: 'סכום ₪' },
                      ] as { id: BuyerLawyerMode; label: string }[]
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          onChange({
                            ...inputs,
                            buyerLawyerMode: m.id,
                            buyerLawyerFixed:
                              m.id === 'fixed'
                                ? summary.deductions.buyerLawyerCost
                                : inputs.buyerLawyerFixed,
                          })
                        }
                        className={`px-2 py-0.5 text-[10px] font-semibold rounded-md ${
                          inputs.buyerLawyerMode === m.id
                            ? 'bg-white text-indigo-700 shadow-2xs'
                            : 'text-slate-600'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {inputs.buyerLawyerMode === 'percent' ? (
                  <SliderInput
                    label='שכר טרחת עו"ד קונה (% לפני מע"מ)'
                    value={inputs.buyerLawyerPercent}
                    onChange={(v) => update('buyerLawyerPercent', Math.max(0, v))}
                    min={0}
                    max={2}
                    step={0.05}
                    unit="%"
                    compact
                  />
                ) : (
                  <SliderInput
                    label='שכר טרחת עו"ד קונה (כולל מע"מ)'
                    value={inputs.buyerLawyerFixed}
                    onChange={(v) => update('buyerLawyerFixed', Math.max(0, v))}
                    min={0}
                    max={50_000}
                    step={500}
                    unit="₪"
                    compact
                  />
                )}
              </div>

              {/* 3. Contractor's Lawyer */}
              <SliderInput
                label='עו"ד קבלן (תקרת חוק המכר כולל 18% מע"מ)'
                value={inputs.contractorLawyerCost}
                onChange={(v) => update('contractorLawyerCost', Math.max(0, v))}
                min={0}
                max={15_000}
                step={200}
                unit="₪"
                compact
                resetControl={
                  <ResetDefaultButton
                    isModified={
                      inputs.contractorLawyerCost !== DEFAULT_RE_EXPENSES_2026.contractorLawyerCost
                    }
                    onReset={() =>
                      update('contractorLawyerCost', DEFAULT_RE_EXPENSES_2026.contractorLawyerCost)
                    }
                    tooltip={`איפוס לדיפולט (${formatILS(DEFAULT_RE_EXPENSES_2026.contractorLawyerCost)})`}
                    compact
                  />
                }
              />

              {/* 4. Mortgage Advisor */}
              <SliderInput
                label="יועץ משכנתאות"
                value={inputs.mortgageAdvisorCost}
                onChange={(v) => update('mortgageAdvisorCost', Math.max(0, v))}
                min={0}
                max={20_000}
                step={500}
                unit="₪"
                compact
                resetControl={
                  <ResetDefaultButton
                    isModified={
                      inputs.mortgageAdvisorCost !== DEFAULT_RE_EXPENSES_2026.mortgageAdvisorCost
                    }
                    onReset={() =>
                      update('mortgageAdvisorCost', DEFAULT_RE_EXPENSES_2026.mortgageAdvisorCost)
                    }
                    tooltip={`איפוס לדיפולט (${formatILS(DEFAULT_RE_EXPENSES_2026.mortgageAdvisorCost)})`}
                    compact
                  />
                }
              />

              {/* 5. Bank, Appraisal, Notary & Registration */}
              <SliderInput
                label="שמאי, פתיחת תיק משכנתא, נוטריון וטאבו/משכון"
                value={inputs.bankAppraisalNotaryCost}
                onChange={(v) => update('bankAppraisalNotaryCost', Math.max(0, v))}
                min={0}
                max={15_000}
                step={250}
                unit="₪"
                compact
                resetControl={
                  <ResetDefaultButton
                    isModified={
                      inputs.bankAppraisalNotaryCost !==
                      DEFAULT_RE_EXPENSES_2026.bankAppraisalNotaryCost
                    }
                    onReset={() =>
                      update(
                        'bankAppraisalNotaryCost',
                        DEFAULT_RE_EXPENSES_2026.bankAppraisalNotaryCost
                      )
                    }
                    tooltip={`איפוס לדיפולט (${formatILS(DEFAULT_RE_EXPENSES_2026.bankAppraisalNotaryCost)})`}
                    compact
                  />
                }
              />
            </div>

            {/* Group B: Handover & Later Ancillary Costs (counted ONCE in laterAncillaryCosts) */}
            <div className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-3.5">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/70">
                <div>
                  <div className="text-xs font-extrabold text-slate-800">
                    ב. הוצאות בנייה, מסירה והכנה להשכרה
                  </div>
                  <div className="text-[11px] text-slate-500">
                    מדד תשומות חוזי, חיבור מונים, בדק בית ואבזור
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 tabular-nums shrink-0">
                  {formatILS(summary.deductions.totalLaterAncillaryCosts)}
                </span>
              </div>

              {/* 6. Construction Madad (Auto + Manual Override) */}
              <div className="p-2.5 rounded-xl bg-white border border-slate-200/80 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-800">מדד תשומות הבנייה</span>
                      <ResetDefaultButton
                        isModified={
                          !inputs.autoCalculateMadad ||
                          Math.abs(
                            inputs.annualMadadRate -
                              DEFAULT_RE_MARKET_BENCHMARKS_2026.annualMadadRate
                          ) > 1e-6
                        }
                        onReset={() =>
                          onChange({
                            ...inputs,
                            autoCalculateMadad:
                              DEFAULT_RE_MARKET_BENCHMARKS_2026.autoCalculateMadad,
                            annualMadadRate: DEFAULT_RE_MARKET_BENCHMARKS_2026.annualMadadRate,
                            manualMadadCost: DEFAULT_REAL_ESTATE_EXPENSE_FIELDS.manualMadadCost,
                          })
                        }
                        tooltip={`החזר לחישוב אוטומטי (${DEFAULT_RE_MARKET_BENCHMARKS_2026.annualMadadRate}%)`}
                        compact
                      />
                    </div>
                    <div className="text-[11px] text-indigo-700 font-semibold tabular-nums">
                      {inputs.autoCalculateMadad
                        ? `אוטומטי: ${formatILS(summary.totalAutoMadad)} (0% ל-20% • 50% ל-80%)`
                        : `ידני: ${formatILS(inputs.manualMadadCost)}`}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...inputs,
                        autoCalculateMadad: !inputs.autoCalculateMadad,
                        manualMadadCost: inputs.autoCalculateMadad
                          ? Math.round(summary.totalAutoMadad)
                          : inputs.manualMadadCost,
                      })
                    }
                    className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border transition-colors ${
                      !inputs.autoCalculateMadad
                        ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {inputs.autoCalculateMadad ? 'עריכה ידנית' : 'חזור לאוטומטי'}
                  </button>
                </div>

                {inputs.autoCalculateMadad ? (
                  <SliderInput
                    label="קצב עליית מדד תשומות שנתי משוער"
                    value={inputs.annualMadadRate}
                    onChange={(v) => update('annualMadadRate', Math.max(0, v))}
                    min={0}
                    max={6}
                    step={0.25}
                    unit="%"
                    compact
                  />
                ) : (
                  <SliderInput
                    label="סכום מדד תשומות ידני"
                    value={inputs.manualMadadCost}
                    onChange={(v) => update('manualMadadCost', Math.max(0, v))}
                    min={0}
                    max={150_000}
                    step={1_000}
                    unit="₪"
                    compact
                  />
                )}
              </div>

              {/* 7. Infrastructure & Utilities Connections */}
              <SliderInput
                label="חיבור תשתיות ומונים (חשמל, מים, גז)"
                value={inputs.utilitiesConnectionCost}
                onChange={(v) => update('utilitiesConnectionCost', Math.max(0, v))}
                min={0}
                max={20_000}
                step={500}
                unit="₪"
                compact
                resetControl={
                  <ResetDefaultButton
                    isModified={
                      inputs.utilitiesConnectionCost !==
                      DEFAULT_RE_EXPENSES_2026.utilitiesConnectionCost
                    }
                    onReset={() =>
                      update(
                        'utilitiesConnectionCost',
                        DEFAULT_RE_EXPENSES_2026.utilitiesConnectionCost
                      )
                    }
                    tooltip={`איפוס לדיפולט (${formatILS(DEFAULT_RE_EXPENSES_2026.utilitiesConnectionCost)})`}
                    compact
                  />
                }
              />

              {/* 8. Home Inspection Engineer */}
              <SliderInput
                label="בדק בית לפני מסירה (מהנדס)"
                value={inputs.homeInspectionCost}
                onChange={(v) => update('homeInspectionCost', Math.max(0, v))}
                min={0}
                max={10_000}
                step={250}
                unit="₪"
                compact
                resetControl={
                  <ResetDefaultButton
                    isModified={
                      inputs.homeInspectionCost !== DEFAULT_RE_EXPENSES_2026.homeInspectionCost
                    }
                    onReset={() =>
                      update('homeInspectionCost', DEFAULT_RE_EXPENSES_2026.homeInspectionCost)
                    }
                    tooltip={`איפוס לדיפולט (${formatILS(DEFAULT_RE_EXPENSES_2026.homeInspectionCost)})`}
                    compact
                  />
                }
              />

              {/* 9. Rental Fit-Out / Essentials */}
              <SliderInput
                label="אבזור בסיסי להשכרה (מזגנים, רשתות, תאורה, מקלחונים)"
                value={inputs.rentalFitOutCost}
                onChange={(v) => update('rentalFitOutCost', Math.max(0, v))}
                min={0}
                max={120_000}
                step={1_000}
                unit="₪"
                compact
                resetControl={
                  <ResetDefaultButton
                    isModified={inputs.rentalFitOutCost !== DEFAULT_RE_EXPENSES_2026.rentalFitOutCost}
                    onReset={() =>
                      update('rentalFitOutCost', DEFAULT_RE_EXPENSES_2026.rentalFitOutCost)
                    }
                    tooltip={`איפוס לדיפולט (${formatILS(DEFAULT_RE_EXPENSES_2026.rentalFitOutCost)})`}
                    compact
                  />
                }
              />
            </div>

            {/* Group C: Ongoing, Rental Tax, Selling Costs & Capital Gains Tax */}
            <div className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-3.5">
              <div className="text-xs font-extrabold text-slate-800 pb-2 border-b border-slate-200/70">
                ג. ביטוח משכנתא, מס שכירות, מכירה ומס שבח
              </div>

              {/* 10. Rental Income Tax (Auto >5,654 ILS + Manual Override) */}
              <div className="p-2.5 rounded-xl bg-white border border-slate-200/80 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-800">
                        מס הכנסה על שכירות (תקרת פטור 5,654 ₪/ח׳)
                      </span>
                      <ResetDefaultButton
                        isModified={!inputs.autoRentalTax}
                        onReset={() =>
                          onChange({
                            ...inputs,
                            autoRentalTax: DEFAULT_RE_EXPENSES_2026.autoRentalTax,
                            manualMonthlyRentalTax: DEFAULT_RE_EXPENSES_2026.manualMonthlyRentalTax,
                          })
                        }
                        tooltip="החזר לחישוב אוטומטי"
                        compact
                      />
                    </div>
                    <div className="text-[11px] text-slate-600 tabular-nums">
                      {inputs.autoRentalTax
                        ? summary.totalRentalTaxPaid > 0
                          ? `אוטומטי (אופטימלי): ${formatILS(summary.monthlyRentalTaxAverage)}/ח׳ (סה"כ ${formatILS(summary.totalRentalTaxPaid)})`
                          : 'אוטומטי: 0 ₪/חודש (בתוך תקרת הפטור)'
                        : `ידני: ${formatILS(inputs.manualMonthlyRentalTax)}/חודש`}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...inputs,
                        autoRentalTax: !inputs.autoRentalTax,
                        manualMonthlyRentalTax: inputs.autoRentalTax
                          ? Math.round(summary.monthlyRentalTaxAverage)
                          : inputs.manualMonthlyRentalTax,
                      })
                    }
                    className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border transition-colors ${
                      !inputs.autoRentalTax
                        ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {inputs.autoRentalTax ? 'עריכה ידנית' : 'חזור לאוטומטי'}
                  </button>
                </div>

                {!inputs.autoRentalTax && (
                  <SliderInput
                    label="מס שכירות חודשי ידני"
                    value={inputs.manualMonthlyRentalTax}
                    onChange={(v) => update('manualMonthlyRentalTax', Math.max(0, v))}
                    min={0}
                    max={2_500}
                    step={25}
                    unit="₪"
                    compact
                  />
                )}
              </div>

              {/* 11. Selling Costs */}
              <SliderInput
                label='עלויות מכירה (עו"ד מכירה, תיווך / ריענון)'
                value={inputs.sellingCosts}
                onChange={(v) => update('sellingCosts', Math.max(0, v))}
                min={0}
                max={150_000}
                step={2_500}
                unit="₪"
                compact
                tooltip='הערכה שמרנית למכירה (עו"ד מכירה ~15,000 ₪ + תיווך מקומי או ריענון קל). ניתן לאפס ל-0 ₪.'
                resetControl={
                  <ResetDefaultButton
                    isModified={inputs.sellingCosts !== DEFAULT_RE_EXPENSES_2026.sellingCosts}
                    onReset={() => update('sellingCosts', DEFAULT_RE_EXPENSES_2026.sellingCosts)}
                    tooltip={`איפוס לדיפולט (${formatILS(DEFAULT_RE_EXPENSES_2026.sellingCosts)})`}
                    compact
                  />
                }
              />

              {/* 12. Mortgage Term & Insurance */}
              <SliderInput
                label="תקופת המשכנתא"
                value={inputs.loanTermYears}
                onChange={(v) => update('loanTermYears', v)}
                min={10}
                max={30}
                step={1}
                unit="שנים"
                compact
              />

              <SliderInput
                label="ביטוח משכנתא חודשי (חיים ומבנה)"
                value={inputs.monthlyInsurance}
                onChange={(v) => update('monthlyInsurance', Math.max(0, v))}
                min={0}
                max={600}
                step={10}
                unit="₪"
                compact
                resetControl={
                  <ResetDefaultButton
                    isModified={
                      inputs.monthlyInsurance !==
                      DEFAULT_RE_MARKET_BENCHMARKS_2026.monthlyInsurance
                    }
                    onReset={() =>
                      update(
                        'monthlyInsurance',
                        DEFAULT_RE_MARKET_BENCHMARKS_2026.monthlyInsurance
                      )
                    }
                    tooltip={`איפוס לדיפולט (${formatILS(DEFAULT_RE_MARKET_BENCHMARKS_2026.monthlyInsurance)}/ח׳)`}
                    compact
                  />
                }
              />

              {/* 13. Capital Gains Tax (Exempt toggle + Manual Override) */}
              <div className="p-2.5 rounded-xl bg-white border border-slate-200/80 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-800">
                          מס שבח במכירה (25% ריאלי / פטור יחידה)
                        </span>
                        <ResetDefaultButton
                          isModified={
                            !inputs.capitalGainsTaxAuto || !inputs.capitalGainsTaxExempt
                          }
                          onReset={() =>
                            onChange({
                              ...inputs,
                              capitalGainsTaxAuto: true,
                              capitalGainsTaxExempt: true,
                              capitalGainsTaxManual: 0,
                            })
                          }
                          tooltip="החזר לחישוב אוטומטי (פטור דירה יחידה)"
                          compact
                        />
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {inputs.capitalGainsTaxAuto
                          ? inputs.capitalGainsTaxExempt
                            ? '0 ₪ (פטור דירה יחידה מעל 18 ח׳)'
                            : `מס שבח משוער (25% ריאלי): ${formatILS(summary.capitalGainsTax)}`
                          : `ידני: ${formatILS(summary.capitalGainsTax)}`}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...inputs,
                        capitalGainsTaxAuto: !inputs.capitalGainsTaxAuto,
                        capitalGainsTaxManual: inputs.capitalGainsTaxAuto
                          ? Math.round(summary.capitalGainsTax)
                          : inputs.capitalGainsTaxManual,
                      })
                    }
                    className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border transition-colors ${
                      !inputs.capitalGainsTaxAuto
                        ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {inputs.capitalGainsTaxAuto ? 'עריכה ידנית' : 'חזור לאוטומטי'}
                  </button>
                </div>

                {inputs.capitalGainsTaxAuto ? (
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] font-semibold text-slate-700">
                      פטור דירה יחידה (החזקה ≥18 ח׳ ממסירה)
                    </span>
                    <button
                      type="button"
                      onClick={() => update('capitalGainsTaxExempt', !inputs.capitalGainsTaxExempt)}
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors shrink-0 ${
                        inputs.capitalGainsTaxExempt ? 'bg-emerald-600' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                          inputs.capitalGainsTaxExempt ? '-translate-x-4.5' : '-translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                ) : (
                  <SliderInput
                    label="מס שבח ידני במכירה"
                    value={inputs.capitalGainsTaxManual}
                    onChange={(v) => update('capitalGainsTaxManual', Math.max(0, v))}
                    min={0}
                    max={400_000}
                    step={2_500}
                    unit="₪"
                    compact
                  />
                )}
              </div>
            </div>

            {/* Subtle 1-click Reset Defaults button */}
            <div className="pt-1 flex justify-end">
              <button
                type="button"
                onClick={resetExpenseDefaults}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:text-indigo-700 hover:bg-indigo-50/70 rounded-lg transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>איפוס הוצאות ומיסים לדיפולט</span>
              </button>
            </div>
          </AccordionSection>
        </div>

        {/* LEFT COLUMN: Calm 2-Tier Sticky Dashboard (60%) */}
        <div
          ref={chartsSectionRef}
          className="lg:col-span-7 space-y-5 lg:sticky lg:top-[84px] lg:max-h-[calc(100vh-96px)] lg:overflow-y-auto fin-scroll lg:pl-1"
        >
          {/* TIER 1: Hero Summary Card */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-slate-500">
                  רווח נקי סופי עד מכירה ({summary.exitDateLabel}
                  {showRealValues ? ' • ריאלי 2026' : ''})
                </div>
                <div
                  key={`${Math.round(displayNetProfit)}-${showRealValues}`}
                  className={`text-3xl sm:text-4xl font-extrabold tabular-nums tracking-tight mt-1 animate-kpi-pulse ${
                    displayNetProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {formatILS(displayNetProfit, true)}
                </div>
                <p className="text-xs sm:text-sm text-slate-500 mt-1.5 tabular-nums">
                  תשואה כוללת{' '}
                  <strong className="text-slate-700">{formatPercent(summary.totalRoiPercent)}</strong>
                  {' • '}
                  IRR שנתי{' '}
                  <strong className="text-slate-700">
                    {formatPercent(summary.annualizedIrrPercent)}
                  </strong>
                  {' • '}
                  מסירה {summary.handoverDateDisplay}
                </p>
              </div>

              <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
                {summary.legalSaleRuleTriggered === 'lottery7'
                  ? 'כלל 7 שנים מההגרלה'
                  : summary.legalSaleRuleTriggered === 'key5'
                    ? 'כלל 5 שנים מטופס 4'
                    : 'מכירה ידנית'}
              </span>
            </div>

            <NetProfitDisclaimer
              testId="tab1-net-disclaimer"
              summaryLine={`כולל ניכוי ${formatILS(defl(d.totalAncillaryCosts))} נלוות ורכישה (מס רכישה, עו"ד, מדד, אבזור), ${formatILS(defl(d.totalMortgageInterest + d.totalMortgageInsurance + d.totalGapLoanInterest))} ריביות וביטוחים ו-${formatILS(defl(d.sellingCosts + d.capitalGainsTax + d.totalRentalIncomeTax))} מכירה ומיסים.`}
              topContent={reCashReconciliationNode}
              receiptTitle="פירוט מלא: הוצאות, ריביות, מדד תשומות ומיסים שנוכו"
              receiptFooter={reReceiptFooterNode}
              expandLabel="תכלס ביד ופירוט הוצאות"
              lines={reDeductionLines}
              confirmationText="כל הוצאות הרכישה, המדד, הריביות, הביטוחים, בלת״מ ומס שכירות, עלויות המכירה ומס השבח כבר נוכו מהרווח הנקי המוצג למעלה (אפס ספירה כפולה)."
            />

            <div
              className={`rounded-xl px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2 tabular-nums ${
                belowBreakEven
                  ? 'bg-rose-50 border border-rose-200 text-rose-800'
                  : 'bg-slate-50 border border-slate-200/70 text-slate-700'
              }`}
            >
              <div className="flex items-center gap-2">
                {belowBreakEven ? (
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                ) : (
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                )}
                <span>
                  מחיר איזון לרווח 0 ₪:{' '}
                  <strong className="text-slate-900">{formatILS(displayBreakEven)}</strong>
                </span>
              </div>
              <div className="font-semibold">
                {belowBreakEven ? (
                  <span className="text-rose-700">
                    מחיר המכירה נמוך ממחיר האיזון ב-
                    {formatPercent(Math.abs(summary.safetyMarginPercent))}
                  </span>
                ) : (
                  <span className="text-emerald-700">
                    סופג עד {formatPercent(-Math.min(100, summary.safetyMarginPercent))} ירידה במחיר
                    המכירה לפני הפסד
                  </span>
                )}
              </div>
            </div>

            {summary.exemptMonthsWarning && (
              <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <span>
                  <strong>שים לב:</strong> מכירה לפני שעברו 18 חודשים מקבלת טופס 4 (
                  {summary.effectiveRentalMonths} חודשים בלבד) עלולה לשלול את הפטור ממס שבח לדירה
                  יחידה. מועד פטור מוקדם ביותר: <strong>{summary.earliestExemptDateLabel}</strong>.
                </span>
              </div>
            )}
          </div>

          {/* TIER 2: 4 Compact Secondary Metrics */}
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <div className="text-xs text-slate-500 font-medium">החזר חודשי מלא</div>
              <div className="text-lg sm:text-xl font-extrabold text-slate-900 tabular-nums mt-1">
                {formatILS(summary.fullMonthlyMortgagePayment)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                {summary.gapLoanMonthlyPayment > 0
                  ? `+${formatILS(summary.gapLoanMonthlyPayment)} הלוואה משלימה`
                  : summary.mortgageGapAdded > 0
                    ? `כולל תוספת ${formatCompactILS(summary.mortgageGapAdded)} למשכנתא • שיא בבנייה ${formatCompactILS(summary.peakConstructionPayment)}`
                    : `שיא בבנייה: ${formatILS(summary.peakConstructionPayment)}`}
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <div className="flex items-center justify-between gap-1">
                <div className="text-xs text-slate-500 font-medium">מזומן ביד במכירה</div>
                <KpiFormulaPopover
                  title="חישוב מזומן ביד במכירה"
                  align="left"
                  lines={[
                    {
                      label: 'מחיר מכירה משוער',
                      value: formatILS(defl(summary.expectedSalePrice)),
                      tone: 'positive',
                    },
                    {
                      label: 'יתרת משכנתא במכירה',
                      value: `−${formatILS(defl(summary.remainingBalanceAtExit))}`,
                      tone: 'negative',
                    },
                    {
                      label: 'עלויות מכירה ומס שבח',
                      value: `−${formatILS(defl(inputs.sellingCosts + summary.capitalGainsTax))}`,
                      tone: 'negative',
                    },
                    ...(summary.remainingGapDebtAtExit > 0
                      ? [
                          {
                            label: 'פירעון גישור 45 יום',
                            value: `−${formatILS(defl(summary.remainingGapDebtAtExit))}`,
                            tone: 'negative' as const,
                          },
                        ]
                      : summary.mortgageGapAdded > 0
                        ? [
                            {
                              label: 'פירעון גישור 45 יום',
                              value: '0 ₪ (שולב במשכנתא)',
                              tone: 'neutral' as const,
                            },
                          ]
                        : []),
                    {
                      label: 'מזומן נטו ביד',
                      value: formatILS(displayCashFromSale),
                      tone: 'total',
                    },
                  ]}
                  footer={showRealValues ? 'כל הסכומים מוצגים בכוח קנייה ריאלי 2026.' : undefined}
                />
              </div>
              <div className="text-lg sm:text-xl font-extrabold text-slate-900 tabular-nums mt-1">
                {formatILS(displayCashFromSale)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                יתרת משכנתא: {formatCompactILS(defl(summary.remainingBalanceAtExit))}
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <div className="text-xs text-slate-500 font-medium">
                {inputs.autoCalculateMadad ? 'מדד תשומות (חוזה)' : 'מדד תשומות (ידני)'}
              </div>
              <div className="text-lg sm:text-xl font-extrabold text-slate-900 tabular-nums mt-1">
                {formatILS(defl(summary.effectiveMadadCost))}
              </div>
              <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                ריבית בנייה: {formatCompactILS(defl(summary.totalConstructionInterest))}
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <div className="flex items-center justify-between gap-1">
                <div className="text-xs text-slate-500 font-medium">כשירות בנקאית (DTI)</div>
                <KpiFormulaPopover
                  title="חישוב יחס החזר להכנסה (DTI)"
                  align="left"
                  lines={[
                    {
                      label: 'החזר משכנתא מלא',
                      value: formatILS(summary.fullMonthlyMortgagePayment),
                    },
                    ...(inputs.otherLoans > 0
                      ? [
                          {
                            label: 'הלוואות קיימות',
                            value: `+${formatILS(inputs.otherLoans)}`,
                          },
                        ]
                      : []),
                    ...(summary.gapLoanMonthlyPayment > 0
                      ? [
                          {
                            label: 'הלוואה משלימה (45 יום)',
                            value: `+${formatILS(summary.gapLoanMonthlyPayment)}`,
                          },
                        ]
                      : []),
                    {
                      label: 'הכנסה מוכרת ע"י הבנק',
                      value: `÷ ${formatILS(summary.effectiveBankIncome)}`,
                    },
                    {
                      label: 'יחס החזר בנקאי (DTI)',
                      value: formatPercent(summary.dtiPercent),
                      tone: 'total',
                    },
                  ]}
                  footer={`יחס החזר מול הכנסה נטו בפועל (${formatILS(inputs.netIncome)}): ${formatPercent(summary.actualDtiPercent)}`}
                />
              </div>
              <div className="flex items-baseline gap-1.5 mt-1">
                <span
                  className={`text-lg sm:text-xl font-extrabold tabular-nums ${dtiConfig.valueClass}`}
                >
                  {formatPercent(summary.dtiPercent)}
                </span>
                <span
                  className={`px-1.5 py-0.5 text-[10px] font-bold rounded-md whitespace-nowrap ${dtiConfig.pillClass}`}
                >
                  {dtiConfig.badge}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1 tabular-nums leading-tight">
                {inputs.separateBankIncome && inputs.bankRecognizedIncome !== inputs.netIncome ? (
                  <>
                    מול הבנק ({formatCompactILS(summary.effectiveBankIncome)}) •{' '}
                    <span className="text-slate-700 font-medium">
                      {formatPercent(summary.actualDtiPercent)} בפועל
                    </span>
                  </>
                ) : (
                  <>מתוך {formatILS(inputs.netIncome)} נטו</>
                )}
              </div>
            </div>
          </div>

          {/* Main Visualization Card */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {chartView === 'cashflow' && 'תזרים חודשי פנוי לאורך ציר הזמן'}
                  {chartView === 'breakdown' && 'פירוק הרווח ומאזן העסקה'}
                  {chartView === 'tranches' && 'לוח תשלומים חוזי מדויק (8 פעימות)'}
                  {chartView === 'holdVsSell' && 'מכירה מיד מול המשך החזקה (10–30 שנה)'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {chartView === 'cashflow' && cashFlowTakeaway}
                  {chartView === 'breakdown' &&
                    `מחיר מכירה ${formatILS(defl(summary.expectedSalePrice))} בניכוי משכנתא, גישור, הון עצמי ועלויות`}
                  {chartView === 'tranches' &&
                    'חלוקה אוטומטית מהון עצמי וגישור למשכנתא + מדד תשומות משוער לכל סעיף'}
                  {chartView === 'holdVsSell' &&
                    'השוואת המשך החזקת הדירה מול מכירה במועד החוקי והשקעת התמורה בשוק ההון'}
                </p>
              </div>

              <SegmentedControl
                ariaLabel="תצוגת גרף נדל״ן"
                size="sm"
                className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto"
                buttonClassName="justify-center"
                value={chartView}
                onChange={(val) => setChartView(val)}
                options={[
                  { value: 'cashflow' as RealEstateChartView, label: 'תזרים חודשי' },
                  { value: 'breakdown' as RealEstateChartView, label: 'פירוק רווח' },
                  { value: 'tranches' as RealEstateChartView, label: 'לוח תשלומים' },
                  { value: 'holdVsSell' as RealEstateChartView, label: 'המשך החזקה' },
                ]}
              />
            </div>

            <div key={chartView} className="animate-tab-in">

            {chartView === 'cashflow' && (
              <div className="space-y-3">
                {(() => {
                  const inspected =
                    inspectedCashFlowDate !== null
                      ? (cashFlowData.find((d) => d.dateLabel === inspectedCashFlowDate) ?? null)
                      : null;
                  if (!inspected) {
                    return (
                      <ChartScrubBar
                        hasSelection={false}
                        onClear={() => setInspectedCashFlowDate(null)}
                        hint="גע או גרור על הגרף כדי לבדוק תזרים בכל חודש"
                      />
                    );
                  }
                  return (
                    <ChartScrubBar hasSelection={true} onClear={() => setInspectedCashFlowDate(null)}>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 truncate">
                            {inspected.dateFullLabel} • {inspected.phase}
                          </span>
                          <span
                            className={`text-[11px] font-extrabold shrink-0 ${
                              inspected.disposable >= 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            פנוי: {formatILS(inspected.disposable, true)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px]">
                          <span className="text-slate-600">
                            החזר הלוואות + ביטוח: <strong className="text-slate-800">{formatILS(inspected.mortgage)}</strong>
                          </span>
                          {inspected.rent > 0 && (
                            <span className="text-emerald-700">
                              שכירות נטו: <strong>{formatILS(inspected.rent)}</strong>
                            </span>
                          )}
                        </div>
                      </div>
                    </ChartScrubBar>
                  );
                })()}
                <div className="h-[320px] sm:h-80 w-full" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={cashFlowData}
                      margin={{ top: 22, right: isMobile ? 8 : 26, left: isMobile ? 0 : 6, bottom: 8 }}
                      onMouseMove={(state) => {
                        if (!isMobile) return;
                        const idx = state?.activeTooltipIndex;
                        if (typeof idx === 'number' && cashFlowData[idx]) {
                          setInspectedCashFlowDate(cashFlowData[idx].dateLabel);
                        }
                      }}
                      onClick={(state) => {
                        if (!isMobile) return;
                        const idx = state?.activeTooltipIndex;
                        if (typeof idx === 'number' && cashFlowData[idx]) {
                          setInspectedCashFlowDate(cashFlowData[idx].dateLabel);
                        }
                      }}
                    >
                      <defs>
                        <linearGradient id="disposableGradCalm" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#4F46E5" stopOpacity={0.2} />
                          <stop offset="95%" stopColor="#4F46E5" stopOpacity={0.01} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" strokeOpacity={0.7} vertical={false} />
                      <XAxis
                        dataKey="dateLabel"
                        tick={{ fontSize: 11, fill: '#64748B' }}
                        minTickGap={32}
                        axisLine={{ stroke: '#E2E8F0' }}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#64748B' }}
                        tickFormatter={(v) => formatCompactILS(v)}
                        width={isMobile ? 48 : 58}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        allowEscapeViewBox={{ x: false, y: false }}
                        offset={20}
                        wrapperStyle={{ pointerEvents: 'none', zIndex: 30 }}
                        content={({ active, payload }) => {
                          if (isMobile || !active || !payload?.length) return null;
                          const d = payload[0].payload;
                          return (
                            <div
                              dir="rtl"
                              className="pointer-events-none bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl shadow-md p-2.5 text-xs space-y-1 tabular-nums max-w-[235px]"
                            >
                              <div className="font-bold text-slate-900 border-b border-slate-100 pb-1 flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-indigo-600 shrink-0" />
                                <span>{d.dateFullLabel} • {d.phase}</span>
                              </div>
                              <div className="flex justify-between gap-3">
                                <span className="text-slate-500">תזרים חודשי פנוי:</span>
                                <span
                                  className={`font-bold ${
                                    d.disposable >= 0 ? 'text-emerald-700' : 'text-rose-700'
                                  }`}
                                >
                                  {formatILS(d.disposable, true)}
                                </span>
                              </div>
                              <div className="flex justify-between gap-3">
                                <span className="text-slate-500">החזר הלוואות + ביטוח:</span>
                                <span className="font-semibold text-slate-800">
                                  {formatILS(d.mortgage)}
                                </span>
                              </div>
                              {d.rent > 0 && (
                                <div className="flex justify-between gap-3">
                                  <span className="text-slate-500">שכירות נטו:</span>
                                  <span className="font-semibold text-emerald-700">
                                    {formatILS(d.rent)}
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        }}
                      />
                      <ReferenceLine y={0} stroke="#E11D48" strokeWidth={1.5} strokeDasharray="4 4" />
                      {firstMajorTrancheTick && (
                        <ReferenceLine
                          x={firstMajorTrancheTick}
                          stroke="#F59E0B"
                          strokeDasharray="3 3"
                          label={{
                            value: 'תחילת בנייה',
                            position: 'insideTopRight',
                            dy: 12,
                            fill: '#B45309',
                            fontSize: 10,
                            fontWeight: 600,
                          }}
                        />
                      )}
                      {daycareEndDateTick && (
                        <ReferenceLine
                          x={daycareEndDateTick}
                          stroke="#10B981"
                          strokeDasharray="3 3"
                        />
                      )}
                      {keyHandoverDateTick && (
                        <ReferenceLine
                          x={keyHandoverDateTick}
                          stroke="#4F46E5"
                          strokeDasharray="3 3"
                          label={{
                            value: 'מסירה והשכרה',
                            position: 'insideTopLeft',
                            dy: 22,
                            fill: '#4338CA',
                            fontSize: 10,
                            fontWeight: 600,
                          }}
                        />
                      )}
                      {exitDateTick && (
                        <ReferenceLine
                          x={exitDateTick}
                          stroke="#64748B"
                          strokeDasharray="3 3"
                          label={{
                            value: 'מכירה',
                            position: 'insideBottomRight',
                            dx: -4,
                            dy: -6,
                            fill: '#475569',
                            fontSize: 10,
                            fontWeight: 600,
                          }}
                        />
                      )}
                      <Area
                        type="stepAfter"
                        dataKey="disposable"
                        stroke="#4F46E5"
                        strokeWidth={2.25}
                        fill="url(#disposableGradCalm)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 pt-1">
                  {summary.firstMajorTrancheDateLabel && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                      {summary.firstMajorTrancheDateLabel} (פעימה 14%)
                    </span>
                  )}
                  {summary.daycareEndDateLabel && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                      {summary.daycareEndDateLabel} (גן עירייה)
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-800">
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-600" />
                    {summary.keyHandoverDateLabel} (מסירה והשכרה)
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
                    {summary.exitDateLabel} (מכירה)
                  </span>
                </div>
              </div>
            )}

            {chartView === 'breakdown' && (
              <div className="space-y-4">
                {(() => {
                  const inspected =
                    inspectedBreakdownName !== null
                      ? (breakdownData.find((d) => d.name === inspectedBreakdownName) ?? null)
                      : null;
                  if (!inspected) {
                    return (
                      <ChartScrubBar
                        hasSelection={false}
                        onClear={() => setInspectedBreakdownName(null)}
                        hint="גע על עמודה בגרף כדי לראות את הסכום המדויק"
                      />
                    );
                  }
                  return (
                    <ChartScrubBar hasSelection={true} onClear={() => setInspectedBreakdownName(null)}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">{inspected.name}</span>
                        <span className="font-extrabold text-indigo-700">
                          {formatILS(inspected.value, true)}
                        </span>
                      </div>
                    </ChartScrubBar>
                  );
                })()}
                <div className="h-[280px] sm:h-64 w-full" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={breakdownData}
                      margin={{ top: 10, right: isMobile ? 4 : 8, left: isMobile ? 0 : 6, bottom: 10 }}
                      onMouseMove={(state) => {
                        if (!isMobile) return;
                        const idx = state?.activeTooltipIndex;
                        if (typeof idx === 'number' && breakdownData[idx]) {
                          setInspectedBreakdownName(breakdownData[idx].name);
                        }
                      }}
                      onClick={(state) => {
                        if (!isMobile) return;
                        const idx = state?.activeTooltipIndex;
                        if (typeof idx === 'number' && breakdownData[idx]) {
                          setInspectedBreakdownName(breakdownData[idx].name);
                        }
                      }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis
                        dataKey="name"
                        tick={{ fontSize: 11, fill: '#475569' }}
                        axisLine={{ stroke: '#E2E8F0' }}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#64748B' }}
                        tickFormatter={(v) => formatCompactILS(v)}
                        width={isMobile ? 48 : 58}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        allowEscapeViewBox={{ x: false, y: false }}
                        offset={20}
                        wrapperStyle={{ pointerEvents: 'none', zIndex: 30 }}
                        content={({ active, payload }) => {
                          if (isMobile || !active || !payload?.length) return null;
                          const d = payload[0].payload;
                          return (
                            <div
                              dir="rtl"
                              className="pointer-events-none bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl shadow-md p-2.5 text-xs tabular-nums max-w-[200px]"
                            >
                              <div className="font-bold text-slate-800">{d.name}</div>
                              <div className="font-extrabold text-indigo-700 mt-0.5">
                                {formatILS(d.value, true)}
                              </div>
                            </div>
                          );
                        }}
                      />
                      <ReferenceLine y={0} stroke="#94A3B8" />
                      <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                        {breakdownData.map((entry, idx) => (
                          <Cell key={idx} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="border-t border-slate-100 pt-4 space-y-2 text-xs tabular-nums">
                  <div className="flex justify-between py-1">
                    <span className="text-slate-600">מחיר מכירה צפוי ({summary.exitDateLabel})</span>
                    <span className="font-bold text-slate-900">
                      {formatILS(defl(summary.expectedSalePrice))}
                    </span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-slate-600">יתרת משכנתא לסילוק</span>
                    <span className="text-rose-600 font-medium">
                      {formatILS(-defl(summary.remainingBalanceAtExit))}
                    </span>
                  </div>
                  {summary.remainingGapDebtAtExit > 0 && (
                    <div className="flex justify-between py-1">
                      <span className="text-slate-600">החזר גישור 45 יום במכירה</span>
                      <span className="text-rose-600 font-medium">
                        {formatILS(-defl(summary.remainingGapDebtAtExit))}
                      </span>
                    </div>
                  )}
                  {(inputs.sellingCosts > 0 || summary.capitalGainsTax > 0) && (
                    <div className="flex justify-between py-1">
                      <span className="text-slate-600">עלויות מכירה ומס שבח</span>
                      <span className="text-rose-600 font-medium">
                        {formatILS(-defl(inputs.sellingCosts + summary.capitalGainsTax))}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between py-1.5 px-3 bg-slate-50 rounded-xl font-bold">
                    <span className="text-slate-800">מזומן נקי ביד במכירה</span>
                    <span className="text-indigo-700">{formatILS(displayCashFromSale)}</span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-slate-600">
                      הון עצמי ששולם (כולל חתימה) + נלוות מסירה והמשך
                    </span>
                    <span className="text-slate-700">
                      {formatILS(-defl(summary.equityUsedUpfront + summary.laterAncillaryCosts))}
                    </span>
                  </div>
                  {summary.totalGapLoanPaymentsMade > 0 && (
                    <div className="flex justify-between py-1">
                      <span className="text-slate-600">תשלומי הלוואה משלימה</span>
                      <span className="text-slate-700">
                        {formatILS(-defl(summary.totalGapLoanPaymentsMade))}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between py-1">
                    <span className="text-slate-600">תשלומי בנייה (משכנתא + ביטוח)</span>
                    <span className="text-slate-700">
                      {formatILS(
                        -defl(summary.totalConstructionMortgagePaid + summary.totalConstructionInsurance)
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-slate-600">
                      פער שכירות מצטבר (אחרי בלת&quot;מ ומס שכירות{' '}
                      {formatILS(defl(summary.totalRentalTaxPaid))})
                    </span>
                    <span
                      className={
                        summary.totalRentalNetGap >= 0 ? 'text-emerald-700' : 'text-rose-600'
                      }
                    >
                      {formatILS(defl(summary.totalRentalNetGap), true)}
                    </span>
                  </div>
                  <div className="flex justify-between py-2 px-3 rounded-xl bg-emerald-50/70 border border-emerald-200/70 font-extrabold text-sm text-emerald-900">
                    <span>רווח נקי כולל {showRealValues ? '(ריאלי 2026)' : ''}</span>
                    <span>{formatILS(displayNetProfit, true)}</span>
                  </div>
                </div>
              </div>
            )}

            {chartView === 'tranches' && (
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] text-right border-collapse tabular-nums whitespace-nowrap">
                  <thead>
                    <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <th className="py-2.5 px-2 font-bold">סעיף</th>
                      <th className="py-2.5 px-2 font-bold">תאריך</th>
                      <th className="py-2.5 px-2 font-bold">אחוז</th>
                      <th className="py-2.5 px-2 font-bold">סכום תשלום</th>
                      <th className="py-2.5 px-2 font-bold">מהון / גישור</th>
                      <th className="py-2.5 px-2 font-bold">משיכה ממשכנתא</th>
                      <th className="py-2.5 px-2 font-bold">מצטבר משכנתא</th>
                      <th className="py-2.5 px-2 font-bold">חלקי / ללא גרייס</th>
                      <th className="py-2.5 px-2 font-bold">מדד משוער</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {summary.computedMilestones.map((row) => {
                      const upfrontPortion = row.equityPortion + row.gapPortion;
                      return (
                        <tr key={row.id} className="hover:bg-slate-50/70">
                          <td className="py-2 px-2 font-bold text-slate-800">{row.clause}</td>
                          <td className="py-2 px-2 text-slate-600">{row.dateDisplay}</td>
                          <td className="py-2 px-2 text-slate-700">{row.percentage}%</td>
                          <td className="py-2 px-2 font-semibold text-slate-900">
                            {formatILS(row.totalAmount)}
                          </td>
                          <td className="py-2 px-2 text-emerald-700">
                            {upfrontPortion > 0 ? formatILS(upfrontPortion) : '—'}
                          </td>
                          <td className="py-2 px-2 text-indigo-700 font-medium">
                            {row.mortgageDrawdown > 0 ? formatILS(row.mortgageDrawdown) : '—'}
                          </td>
                          <td className="py-2 px-2 font-semibold text-slate-800">
                            {row.cumulativeMortgage > 0 ? formatILS(row.cumulativeMortgage) : '—'}
                          </td>
                          <td className="py-2 px-2 text-slate-700">
                            {row.cumulativeMortgage > 0
                              ? `${formatILS(row.paymentPartialGrace)} / ${formatILS(row.paymentNoGrace)}`
                              : '—'}
                          </td>
                          <td className="py-2 px-2 text-amber-700 font-medium">
                            {!inputs.autoCalculateMadad
                              ? 'ידני'
                              : row.madadCost > 0
                                ? formatILS(row.madadCost)
                                : 'פטור'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-900">
                      <td className="py-2.5 px-2" colSpan={2}>
                        סה&quot;כ חוזה
                      </td>
                      <td className="py-2.5 px-2">{totalMilestonePct}%</td>
                      <td className="py-2.5 px-2">
                        {formatILS(
                          summary.computedMilestones.reduce((acc, m) => acc + m.totalAmount, 0)
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-emerald-800">
                        {formatILS(
                          summary.computedMilestones.reduce(
                            (acc, m) => acc + m.equityPortion + m.gapPortion,
                            0
                          )
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-indigo-800">
                        {formatILS(summary.totalMortgageDrawn)}
                      </td>
                      <td className="py-2.5 px-2" colSpan={2} />
                      <td className="py-2.5 px-2 text-amber-800">
                        {formatILS(summary.effectiveMadadCost)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}

            {chartView === 'holdVsSell' && (
              <HoldVsSellView
                holdSummary={holdSummary}
                rentGrowthRate={inputs.holdRentGrowthRate}
                selectedHorizon={inputs.holdHorizonYears}
                onRentGrowthChange={(v) => update('holdRentGrowthRate', v)}
                onHorizonChange={(h) => update('holdHorizonYears', h)}
                stockTrackId={invInputs.riskProfile}
                stockAnnualReturn={invInputs.expectedAnnualReturn}
                showRealValues={showRealValues}
                annualInflation={invInputs.annualInflation}
                constructionYears={summary.effectiveConstructionMonths / 12}
              />
            )}
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <MaaravaProfileDrawer
          specs={{
            rooms: inputs.apartmentRooms,
            builtSqm: inputs.apartmentBuiltSqm,
            balconySqm: inputs.apartmentBalconySqm,
            parkingSpots: inputs.apartmentParkingSpots,
            hasStorage: inputs.apartmentHasStorage,
          }}
          currentMarketValue={inputs.marketValue}
          currentExpectedRent={inputs.expectedRent}
          onApplyMarketValue={(val) => update('marketValue', val)}
          onApplyExpectedRent={(val) => update('expectedRent', val)}
        />
        <MethodologyDrawer />
      </div>
    </div>
  );
};
