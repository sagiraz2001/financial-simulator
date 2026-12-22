import React, { useState } from 'react';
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
} from 'lucide-react';
import { GraceMode, RealEstateInputs, RealEstateSummary } from '../types/simulator';
import { formatCompactILS, formatILS, formatPercent } from '../utils/formatters';
import { SliderInput } from './SliderInput';
import { MonthYearInput } from './MonthYearInput';
import { AccordionSection } from './AccordionSection';
import { MethodologyDrawer } from './MethodologyDrawer';

interface RealEstateTabProps {
  inputs: RealEstateInputs;
  summary: RealEstateSummary;
  onChange: (updated: RealEstateInputs) => void;
  chartsSectionRef?: React.RefObject<HTMLDivElement | null>;
}

type ReChartView = 'cashflow' | 'breakdown' | 'tranches';

export const RealEstateTab: React.FC<RealEstateTabProps> = ({
  inputs,
  summary,
  onChange,
  chartsSectionRef,
}) => {
  const [chartView, setChartView] = useState<ReChartView>('cashflow');
  const [expensesExpanded, setExpensesExpanded] = useState(false);
  const [ancillaryExpanded, setAncillaryExpanded] = useState(false);
  const [customCushionMode, setCustomCushionMode] = useState(
    inputs.cashCushion !== 0 && inputs.cashCushion !== 30_000 && inputs.cashCushion !== 40_000
  );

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

  const updateExpense = (key: keyof RealEstateInputs['expenses'], val: number) => {
    onChange({
      ...inputs,
      expenses: { ...inputs.expenses, [key]: val },
    });
  };

  const updateAncillaryPart = (
    key: keyof RealEstateInputs['ancillaryBreakdown'],
    val: number
  ) => {
    const nextBreakdown = { ...inputs.ancillaryBreakdown, [key]: val };
    const total =
      nextBreakdown.indexCost +
      nextBreakdown.legalAdvisorCost +
      nextBreakdown.acEquipmentCost;
    onChange({
      ...inputs,
      useAncillaryBreakdown: true,
      ancillaryBreakdown: nextBreakdown,
      ancillaryCosts: total,
    });
  };

  const applyQuickScenario = (preset: 'base' | 'conservative' | 'optimistic' | 'stress') => {
    if (preset === 'base') {
      onChange({
        ...inputs,
        salePriceMode: 'appreciation',
        annualAppreciation: 2.0,
        annualInterestRate: 4.7,
      });
    } else if (preset === 'conservative') {
      onChange({ ...inputs, salePriceMode: 'appreciation', annualAppreciation: 0 });
    } else if (preset === 'optimistic') {
      onChange({ ...inputs, salePriceMode: 'appreciation', annualAppreciation: 4.0 });
    } else if (preset === 'stress') {
      onChange({
        ...inputs,
        annualInterestRate: Number((inputs.annualInterestRate + 1.0).toFixed(2)),
      });
    }
  };

  const effectiveAncillary = inputs.useAncillaryBreakdown
    ? inputs.ancillaryBreakdown.indexCost +
      inputs.ancillaryBreakdown.legalAdvisorCost +
      inputs.ancillaryBreakdown.acEquipmentCost
    : inputs.ancillaryCosts;

  const avgTrancheAmount =
    inputs.numTranches > 0
      ? summary.effectiveMortgageAmount / inputs.numTranches
      : summary.effectiveMortgageAmount;
  const avgTrancheInterval =
    inputs.numTranches > 1
      ? Math.round(inputs.constructionMonths / (inputs.numTranches - 1))
      : inputs.constructionMonths;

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

  const cashFlowData = summary.rows.map((r) => ({
    month: r.month,
    dateLabel: r.dateLabel,
    dateFullLabel: r.dateFullLabel,
    phase: r.phase === 'construction' ? 'בנייה' : 'השכרה',
    disposable: Math.round(r.disposableCashFlow),
    mortgage: Math.round(r.mortgagePayment + r.insurancePaid),
    rent: Math.round(r.effectiveRent),
  }));

  const keyHandoverDateTick =
    inputs.constructionMonths > 0 && summary.effectiveRentalMonths > 0
      ? summary.rows[inputs.constructionMonths]?.dateLabel
      : undefined;
  const daycareEndDateTick =
    summary.daycareEndMonth && summary.rows[summary.daycareEndMonth - 1]
      ? summary.rows[summary.daycareEndMonth - 1].dateLabel
      : undefined;
  const exitDateTick = summary.rows[summary.rows.length - 1]?.dateLabel;

  const cashFlowTakeaway =
    summary.minDisposableCashFlow >= 0
      ? `התזרים החודשי נשאר חיובי לכל אורך הבנייה וההשכרה (שפל של ${formatILS(summary.minDisposableCashFlow, true)} ב-${summary.minDisposableDateLabel}).`
      : `קיים לחץ תזרימי חודשי — השפל עומד על ${formatILS(summary.minDisposableCashFlow, true)} ב-${summary.minDisposableDateLabel}.`;

  const breakdownData = [
    { name: 'מכירה', value: Math.round(summary.expectedSalePrice), color: '#4F46E5' },
    { name: 'יתרת הלוואה', value: -Math.round(summary.remainingBalanceAtExit), color: '#64748B' },
    { name: 'הון עצמי', value: -Math.round(summary.effectiveInitialEquity), color: '#94A3B8' },
    {
      name: 'בנייה',
      value: -Math.round(summary.totalConstructionMortgagePaid + summary.totalConstructionInsurance),
      color: '#F59E0B',
    },
    {
      name: 'השכרה',
      value: Math.round(summary.totalRentalNetGap),
      color: summary.totalRentalNetGap >= 0 ? '#10B981' : '#FB7185',
    },
    {
      name: 'נלוות ומס',
      value: -Math.round(effectiveAncillary + inputs.sellingCosts + summary.capitalGainsTax),
      color: '#F43F5E',
    },
    {
      name: 'רווח נקי',
      value: Math.round(summary.netProfit),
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

  return (
    <div className="space-y-6">
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* RIGHT COLUMN: Progressive Disclosure Controls (40%) */}
      <div className="lg:col-span-5 space-y-4">
        {/* Core Controls Card (Open by Default — 6 high-impact controls) */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">נתוני העסקה העיקריים</h2>
              <p className="text-xs text-slate-500">שנה ערכים וצפה בתוצאה בזמן אמת</p>
            </div>
            <div className="flex items-center gap-1">
              {[
                { id: 'conservative', label: '0%' },
                { id: 'base', label: '2%' },
                { id: 'optimistic', label: '4%' },
                { id: 'stress', label: '+1% ריבית' },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyQuickScenario(p.id as 'base' | 'conservative' | 'optimistic' | 'stress')}
                  className="px-2 py-1 text-[11px] font-semibold rounded-lg bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-slate-600 transition-colors"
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

          <SliderInput
            label="הון עצמי"
            value={inputs.initialEquity}
            onChange={(v) => update('initialEquity', v)}
            min={100_000}
            max={2_000_000}
            step={10_000}
            unit="₪"
            badge={`משכנתא: ${formatILS(summary.effectiveMortgageAmount)} • מימון שוק ${formatPercent(summary.ltvMarket)}`}
            badgeVariant={summary.ltvMarketWarning ? 'amber' : 'slate'}
            tooltip="סכום ההון העצמי (מתעדכן אוטומטית מול המשכנתא)."
          />

          <SliderInput
            label="ריבית שנתית משוקללת"
            value={inputs.annualInterestRate}
            onChange={(v) => update('annualInterestRate', v)}
            min={1}
            max={9}
            step={0.1}
            unit="%"
            tooltip="הריבית הממוצעת המשוקללת של מסלולי המשכנתא."
          />

          {/* Grace Mode Segmented Pill */}
          <div className="space-y-1.5">
            <label className="text-[13px] sm:text-sm font-medium text-slate-700 block">
              מסלול גרייס בזמן הבנייה
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
              {(
                [
                  { id: 'none', label: 'ללא גרייס' },
                  { id: 'partial', label: 'גרייס חלקי' },
                  { id: 'full', label: 'גרייס מלא' },
                ] as { id: GraceMode; label: string }[]
              ).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => update('graceMode', g.id)}
                  className={`py-2 px-2 text-xs font-semibold rounded-lg transition-all ${
                    inputs.graceMode === g.id
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>

          {/* Feature 4: Signing-Day Liquid Cash Cushion ("מבחן הנשימה") */}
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
                תוספת של ~<strong>{formatILS(summary.cushionMonthlyPaymentDelta)}</strong> בחודש
                להחזר המלא, תמורת <strong>{formatILS(inputs.cashCushion)}</strong> נזילים ביד ביום
                החתימה.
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
            badge={`מחיר מכירה צפוי: ${formatILS(summary.expectedSalePrice)}`}
            badgeVariant="indigo"
          />
        </div>

        {/* Accordion 2 (CLOSED by default): Dates, Construction & 5/7-Year Rule */}
        <AccordionSection
          title="תאריכים, בנייה וכלל 5/7 שנים"
          subtitle="תאריך זכייה, משיכה ראשונה, השכרה ומועד מכירה חוקי"
          icon={<CalendarClock className="w-4 h-4" />}
          defaultOpen={false}
          summaryPill={`מכירה: ${summary.exitDateLabel} • ${summary.effectiveRentalMonths} ח׳ השכרה`}
        >
          <MonthYearInput
            label="תאריך זכייה בהגרלה"
            value={inputs.lotteryDate}
            onChange={(ym) => update('lotteryDate', ym)}
          />

          <MonthYearInput
            label="תאריך משיכה ראשונה מהמשכנתא"
            value={inputs.firstDrawdownDate}
            onChange={(ym) => update('firstDrawdownDate', ym)}
            helper={`קבלת מפתח משוערת: ${summary.keyHandoverDateLabel}`}
          />

          <SliderInput
            label="משך הבנייה עד קבלת מפתח"
            value={inputs.constructionMonths}
            onChange={(v) => update('constructionMonths', Math.max(0, Math.round(v)))}
            min={0}
            max={60}
            step={1}
            unit="חודשים"
          />

          {/* Auto 5/7 Legal Sale Rule Toggle */}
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
                onChange({ ...inputs, autoLegalSaleRule: false, rentalMonths: Math.max(0, Math.round(v)) })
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
            <div className="flex items-start gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-indigo-600" />
              <span>שכירות מעל 5,650 ₪ עשויה להיות חייבת במס שכירות.</span>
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
          />

          <div className="pt-2 border-t border-slate-100 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">משיכה מדורגת (קבלן)</span>
              <button
                type="button"
                onClick={() => update('gradualDrawdown', !inputs.gradualDrawdown)}
                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                  inputs.gradualDrawdown ? 'bg-indigo-600' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                    inputs.gradualDrawdown ? '-translate-x-4.5' : '-translate-x-1'
                  }`}
                />
              </button>
            </div>

            {inputs.gradualDrawdown && inputs.constructionMonths > 0 && (
              <SliderInput
                label="מספר פעימות משיכה"
                value={inputs.numTranches}
                onChange={(v) => update('numTranches', Math.max(1, Math.round(v)))}
                min={1}
                max={12}
                step={1}
                unit="פעימות"
                badge={`~${formatILS(avgTrancheAmount)} כל ~${avgTrancheInterval} ח׳`}
                compact
              />
            )}
          </div>
        </AccordionSection>

        {/* Accordion 3 (CLOSED by default): Household Income, Bank DTI & Expenses */}
        <AccordionSection
          title="הכנסות, הוצאות משק בית ו-DTI"
          subtitle="תזרים שוטף מול הכנסה מוכרת לבנק (עצמאי/שכיר)"
          icon={<Wallet className="w-4 h-4" />}
          defaultOpen={false}
          summaryPill={`הוצאות: ${formatILS(summary.totalMonthlyHouseholdExpenses)}/ח׳`}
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

          {/* Feature 5: Separate Bank-Recognized Income */}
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

          <SliderInput
            label="צפי לעליית שכר עתידית (אופציונלי)"
            value={inputs.futureIncomeRaise}
            onChange={(v) => update('futureIncomeRaise', v)}
            min={0}
            max={15_000}
            step={500}
            unit="₪"
          />

          {inputs.futureIncomeRaise > 0 && (
            <SliderInput
              label="החל מחודש"
              value={inputs.futureIncomeRaiseMonth}
              onChange={(v) => update('futureIncomeRaiseMonth', Math.max(1, Math.round(v)))}
              min={1}
              max={72}
              step={1}
              unit="חודש"
              compact
            />
          )}

          {/* Nested Expandable Fixed Expenses */}
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <button
              type="button"
              onClick={() => setExpensesExpanded((e) => !e)}
              className="w-full flex items-center justify-between px-3.5 py-2.5 text-right bg-slate-50/70 hover:bg-slate-100/70 transition-colors"
            >
              <div>
                <div className="text-xs font-bold text-slate-800">
                  הוצאות משק בית מפורטות ({formatILS(summary.totalMonthlyHouseholdExpenses)}/חודש)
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

          {/* Temporary Expense Event */}
          <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-800">
                  חפיפת גן יקר בתחילת הדרך
                </div>
                <div className="text-[11px] text-slate-500">
                  תוספת זמנית להוצאות עד מעבר לגן עירייה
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

        {/* Accordion 4 (CLOSED by default): Advanced Settings */}
        <AccordionSection
          title="הגדרות מתקדמות: עלויות נלוות, מס שבח ותקופה"
          subtitle="מדד תשומות, ביטוח, מחיר מכירה ידני ופטור מס שבח"
          icon={<SlidersHorizontal className="w-4 h-4" />}
          defaultOpen={false}
          summaryPill={`נלוות ${formatCompactILS(effectiveAncillary)} • ${inputs.loanTermYears} שנים`}
        >
          <SliderInput
            label="תקופת המשכנתא"
            value={inputs.loanTermYears}
            onChange={(v) => update('loanTermYears', v)}
            min={10}
            max={30}
            step={1}
            unit="שנים"
          />

          <SliderInput
            label="ביטוח משכנתא חודשי (חיים ומבנה)"
            value={inputs.monthlyInsurance}
            onChange={(v) => update('monthlyInsurance', v)}
            min={0}
            max={600}
            step={10}
            unit="₪"
          />

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs font-medium text-slate-600">
              סנכרון אוטומטי (משכנתא = חוזה פחות הון עצמי)
            </span>
            <button
              type="button"
              onClick={() => update('syncEquityMortgage', !inputs.syncEquityMortgage)}
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                inputs.syncEquityMortgage ? 'bg-indigo-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                  inputs.syncEquityMortgage ? '-translate-x-4.5' : '-translate-x-1'
                }`}
              />
            </button>
          </div>

          {!inputs.syncEquityMortgage && (
            <SliderInput
              label="סכום משכנתא בסיסי (לפני כרית)"
              value={inputs.mortgageAmount}
              onChange={(v) => update('mortgageAmount', v)}
              min={200_000}
              max={3_500_000}
              step={25_000}
              unit="₪"
              compact
            />
          )}

          {/* Ancillary Costs */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <SliderInput
              label="עלויות נלוות (מדד, עו&quot;ד, מזגנים, יועץ)"
              value={effectiveAncillary}
              onChange={(v) =>
                onChange({ ...inputs, useAncillaryBreakdown: false, ancillaryCosts: v })
              }
              min={0}
              max={350_000}
              step={5_000}
              unit="₪"
            />
            <button
              type="button"
              onClick={() => setAncillaryExpanded((e) => !e)}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800"
            >
              <span>{ancillaryExpanded ? 'הסתר פירוט' : 'פירוט לפי סעיפים'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${ancillaryExpanded ? 'rotate-180' : ''}`}
              />
            </button>
            {ancillaryExpanded && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <SliderInput
                  label="מדד תשומות בנייה"
                  value={inputs.ancillaryBreakdown.indexCost}
                  onChange={(v) => updateAncillaryPart('indexCost', v)}
                  min={0}
                  max={200_000}
                  step={2_500}
                  unit="₪"
                  compact
                />
                <SliderInput
                  label='עו"ד, יועץ ושמאות'
                  value={inputs.ancillaryBreakdown.legalAdvisorCost}
                  onChange={(v) => updateAncillaryPart('legalAdvisorCost', v)}
                  min={0}
                  max={100_000}
                  step={1_000}
                  unit="₪"
                  compact
                />
                <SliderInput
                  label="מזגנים ואבזור"
                  value={inputs.ancillaryBreakdown.acEquipmentCost}
                  onChange={(v) => updateAncillaryPart('acEquipmentCost', v)}
                  min={0}
                  max={100_000}
                  step={1_000}
                  unit="₪"
                  compact
                />
              </div>
            )}
          </div>

          {/* Manual Sale Price Mode */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => update('salePriceMode', 'appreciation')}
                className={`py-1.5 text-xs font-semibold rounded-lg transition-all ${
                  inputs.salePriceMode === 'appreciation'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                לפי אחוז עלייה
              </button>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...inputs,
                    salePriceMode: 'manual',
                    manualSalePrice: Math.round(summary.expectedSalePrice),
                  })
                }
                className={`py-1.5 text-xs font-semibold rounded-lg transition-all ${
                  inputs.salePriceMode === 'manual'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                מחיר מכירה ידני
              </button>
            </div>

            {inputs.salePriceMode === 'manual' && (
              <SliderInput
                label="מחיר מכירה ידני"
                value={inputs.manualSalePrice}
                onChange={(v) => update('manualSalePrice', v)}
                min={1_200_000}
                max={6_000_000}
                step={25_000}
                unit="₪"
                badge={`עלייה שנתית מגולמת: ${formatPercent(summary.impliedAnnualAppreciation)}`}
                compact
              />
            )}
          </div>

          <SliderInput
            label="עלויות מכירה / תיווך / קנס"
            value={inputs.sellingCosts}
            onChange={(v) => update('sellingCosts', v)}
            min={0}
            max={150_000}
            step={2_500}
            unit="₪"
          />

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <div>
                <div className="text-xs font-bold text-slate-800">
                  פטור ממס שבח (דירה יחידה מעל 18 ח׳)
                </div>
                <div className="text-[11px] text-slate-500">
                  {inputs.capitalGainsTaxExempt
                    ? '0 ₪ מס שבח במכירה'
                    : `מס שבח משוער: ${formatILS(summary.capitalGainsTax)}`}
                </div>
              </div>
            </div>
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
        </AccordionSection>
      </div>

      {/* LEFT COLUMN: Calm 2-Tier Sticky Dashboard (60%) */}
      <div
        ref={chartsSectionRef}
        className="lg:col-span-7 space-y-5 lg:sticky lg:top-20"
      >
        {/* TIER 1: Single Calm Hero Summary Card */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-500">
                רווח נקי צפוי עד מכירה ({summary.exitDateLabel})
              </div>
              <div
                className={`text-3xl sm:text-4xl font-extrabold tabular-nums tracking-tight mt-1 ${
                  summary.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {formatILS(summary.netProfit, true)}
              </div>
              <p className="text-xs sm:text-sm text-slate-500 mt-1.5 tabular-nums">
                תשואה כוללת <strong className="text-slate-700">{formatPercent(summary.totalRoiPercent)}</strong>
                {' • '}
                IRR שנתי <strong className="text-slate-700">{formatPercent(summary.annualizedIrrPercent)}</strong>
                {' • '}
                סה&quot;כ {summary.totalYears.toFixed(1)} שנים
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

          {/* Feature 3: Break-Even & Neighborhood Flood Safety Margin Footer */}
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
                <strong className="text-slate-900">
                  {formatILS(summary.breakEvenSalePrice)}
                </strong>
              </span>
            </div>
            <div className="font-semibold">
              {belowBreakEven ? (
                <span className="text-rose-700">
                  מחיר המכירה נמוך ממחיר האיזון ב-{formatPercent(Math.abs(summary.safetyMarginPercent))}
                </span>
              ) : (
                <span className="text-emerald-700">
                  סופג עד {formatPercent(summary.safetyMarginPercent)}- ירידה במחיר המכירה לפני הפסד
                </span>
              )}
            </div>
          </div>

          {/* Feature 2: Smart <18m Capital Gains Exemption Alert */}
          {summary.exemptMonthsWarning && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>
                <strong>שים לב:</strong> מכירה לפני שעברו 18 חודשים מקבלת טופס 4 ({summary.effectiveRentalMonths}{' '}
                חודשים בלבד) עלולה לשלול את הפטור ממס שבח לדירה יחידה. מועד פטור מוקדם ביותר:{' '}
                <strong>{summary.earliestExemptDateLabel}</strong>.
              </span>
            </div>
          )}
        </div>

        {/* TIER 2: Clean Strip of 4 Compact Secondary Metrics */}
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="text-xs text-slate-500 font-medium">החזר חודשי מלא</div>
            <div className="text-lg sm:text-xl font-extrabold text-slate-900 tabular-nums mt-1">
              {formatILS(summary.fullMonthlyMortgagePayment)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
              שיא בבנייה: {formatILS(summary.peakConstructionPayment)}
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="text-xs text-slate-500 font-medium">מזומן ביד במכירה</div>
            <div className="text-lg sm:text-xl font-extrabold text-slate-900 tabular-nums mt-1">
              {formatILS(summary.cashFromSale)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
              יתרה לסילוק: {formatCompactILS(summary.remainingBalanceAtExit)}
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="text-xs text-slate-500 font-medium">פער שכירות חודשי</div>
            <div
              className={`text-lg sm:text-xl font-extrabold tabular-nums mt-1 ${
                summary.monthlyRentalNetGap >= 0 ? 'text-emerald-700' : 'text-slate-900'
              }`}
            >
              {formatILS(summary.monthlyRentalNetGap, true)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
              שכירות נטו: {formatILS(inputs.expectedRent * (1 - inputs.vacancyRate / 100))}
            </div>
          </div>

          {/* Feature 5: Bank DTI Card (Bank-Recognized vs Actual) */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs text-slate-500 font-medium">כשירות בנקאית (DTI)</span>
            </div>
            <div className="flex items-baseline gap-1.5 mt-1">
              <span className={`text-lg sm:text-xl font-extrabold tabular-nums ${dtiConfig.valueClass}`}>
                {formatPercent(summary.dtiPercent)}
              </span>
              <span className={`px-1.5 py-0.5 text-[10px] font-bold rounded-md ${dtiConfig.pillClass}`}>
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

        {/* Single Clean Visualization Card with Inner Pill View-Switchers */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {chartView === 'cashflow' && 'תזרים חודשי פנוי לאורך ציר הזמן'}
                {chartView === 'breakdown' && 'פירוק הרווח ומאזן העסקה'}
                {chartView === 'tranches' && 'מדרגות משיכה בבנייה (השוואת גרייס)'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {chartView === 'cashflow' && cashFlowTakeaway}
                {chartView === 'breakdown' &&
                  `מחיר מכירה ${formatILS(summary.expectedSalePrice)} בניכוי יתרת משכנתא, הון עצמי והוצאות`}
                {chartView === 'tranches' &&
                  'החזר חודשי משוער בכל פעימת קבלן (ללא ביטוח)'}
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl shrink-0">
              {(
                [
                  { id: 'cashflow', label: 'תזרים חודשי' },
                  { id: 'breakdown', label: 'פירוק רווח' },
                  { id: 'tranches', label: 'מדרגות בנייה' },
                ] as { id: ReChartView; label: string }[]
              ).map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setChartView(v.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                    chartView === v.id
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>

          {/* VIEW 1: Cash Flow Area Chart with Real Hebrew Calendar Dates & Milestones */}
          {chartView === 'cashflow' && (
            <div className="space-y-3">
              <div className="h-72 sm:h-80 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={cashFlowData}
                    margin={{ top: 18, right: 26, left: 6, bottom: 8 }}
                  >
                    <defs>
                      <linearGradient id="disposableGradCalm" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#4F46E5" stopOpacity={0.2} />
                        <stop offset="95%" stopColor="#4F46E5" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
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
                            className="bg-white border border-slate-200 rounded-xl shadow-lg p-3 text-xs space-y-1.5 tabular-nums"
                          >
                            <div className="font-bold text-slate-900">
                              {d.dateFullLabel} • {d.phase}
                            </div>
                            <div className="flex justify-between gap-5">
                              <span className="text-slate-500">תזרים חודשי פנוי:</span>
                              <span
                                className={`font-bold ${
                                  d.disposable >= 0 ? 'text-emerald-700' : 'text-rose-700'
                                }`}
                              >
                                {formatILS(d.disposable, true)}
                              </span>
                            </div>
                            <div className="flex justify-between gap-5">
                              <span className="text-slate-500">משכנתא + ביטוח:</span>
                              <span className="font-semibold text-slate-800">
                                {formatILS(d.mortgage)}
                              </span>
                            </div>
                            {d.rent > 0 && (
                              <div className="flex justify-between gap-5">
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
                    {daycareEndDateTick && (
                      <ReferenceLine
                        x={daycareEndDateTick}
                        stroke="#10B981"
                        strokeDasharray="3 3"
                        label={{
                          value: 'גן עירייה',
                          position: 'insideTopLeft',
                          fill: '#059669',
                          fontSize: 10,
                        }}
                      />
                    )}
                    {keyHandoverDateTick && (
                      <ReferenceLine
                        x={keyHandoverDateTick}
                        stroke="#4F46E5"
                        strokeDasharray="3 3"
                        label={{
                          value: 'קבלת מפתח',
                          position: 'insideTopRight',
                          fill: '#4338CA',
                          fontSize: 10,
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
                          fill: '#475569',
                          fontSize: 10,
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

              {/* Clean Milestone Legend Pills */}
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 pt-1">
                {summary.daycareEndDateLabel && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                    מעבר לגן עירייה: {summary.daycareEndDateLabel}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-800">
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-600" />
                  קבלת מפתח והשכרה: {summary.keyHandoverDateLabel}
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
                  מועד מכירה: {summary.exitDateLabel}
                </span>
              </div>
            </div>
          )}

          {/* VIEW 2: Profit Breakdown Chart + Accounting Table */}
          {chartView === 'breakdown' && (
            <div className="space-y-5">
              <div className="h-60 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={breakdownData}
                    margin={{ top: 10, right: 8, left: 6, bottom: 10 }}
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
                            className="bg-white border border-slate-200 rounded-xl shadow-lg p-2.5 text-xs tabular-nums"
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
                  <span className="font-bold text-slate-900">{formatILS(summary.expectedSalePrice)}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-600">יתרת משכנתא לסילוק</span>
                  <span className="text-rose-600 font-medium">{formatILS(-summary.remainingBalanceAtExit)}</span>
                </div>
                {(inputs.sellingCosts > 0 || summary.capitalGainsTax > 0) && (
                  <div className="flex justify-between py-1">
                    <span className="text-slate-600">עלויות מכירה ומס שבח</span>
                    <span className="text-rose-600 font-medium">
                      {formatILS(-(inputs.sellingCosts + summary.capitalGainsTax))}
                    </span>
                  </div>
                )}
                <div className="flex justify-between py-1.5 px-3 bg-slate-50 rounded-xl font-bold">
                  <span className="text-slate-800">מזומן נקי ביד במכירה</span>
                  <span className="text-indigo-700">{formatILS(summary.cashFromSale)}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-600">
                    הון עצמי נטו מהכיס {inputs.cashCushion > 0 ? `(לאחר כרית ${formatCompactILS(inputs.cashCushion)})` : ''}
                  </span>
                  <span className="text-slate-700">{formatILS(-summary.effectiveInitialEquity)}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-600">עלויות נלוות</span>
                  <span className="text-slate-700">{formatILS(-effectiveAncillary)}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-600">תשלומי בנייה (משכנתא + ביטוח)</span>
                  <span className="text-slate-700">
                    {formatILS(-(summary.totalConstructionMortgagePaid + summary.totalConstructionInsurance))}
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-600">פער שכירות מצטבר</span>
                  <span className={summary.totalRentalNetGap >= 0 ? 'text-emerald-700' : 'text-rose-600'}>
                    {formatILS(summary.totalRentalNetGap, true)}
                  </span>
                </div>
                <div className="flex justify-between py-2 px-3 rounded-xl bg-emerald-50/70 border border-emerald-200/70 font-extrabold text-sm text-emerald-900">
                  <span>רווח נקי כולל</span>
                  <span>{formatILS(summary.netProfit, true)}</span>
                </div>
                <div className="flex justify-between pt-1 text-[11px] text-slate-500">
                  <span>מחיר איזון לרווח 0 ₪: {formatILS(summary.breakEvenSalePrice)}</span>
                  <span>מרווח ביטחון: {formatPercent(summary.safetyMarginPercent)}</span>
                </div>
              </div>
            </div>
          )}

          {/* VIEW 3: Construction Tranches Table */}
          {chartView === 'tranches' && (
            <div className="overflow-x-auto">
              {summary.trancheComparison.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  אין שלב בנייה פעיל (משך בנייה מוגדר ל-0 חודשים).
                </p>
              ) : (
                <table className="w-full text-xs text-right border-collapse tabular-nums">
                  <thead>
                    <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <th className="py-2.5 px-3 font-bold">פעימה</th>
                      <th className="py-2.5 px-3 font-bold">תאריך</th>
                      <th className="py-2.5 px-3 font-bold">משכנתא מצטברת</th>
                      <th className="py-2.5 px-3 font-bold">ללא גרייס</th>
                      <th className="py-2.5 px-3 font-bold">גרייס חלקי</th>
                      <th className="py-2.5 px-3 font-bold">גרייס מלא</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {summary.trancheComparison.map((row) => (
                      <tr key={row.trancheIndex} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-semibold text-slate-800">
                          פעימה {row.trancheIndex}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">{row.dateLabel}</td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900">
                          {formatILS(row.cumulativeDrawn)}
                        </td>
                        <td
                          className={`py-2.5 px-3 ${
                            inputs.graceMode === 'none' ? 'font-bold text-indigo-700' : 'text-slate-600'
                          }`}
                        >
                          {formatILS(row.paymentNoGrace)}
                        </td>
                        <td
                          className={`py-2.5 px-3 ${
                            inputs.graceMode === 'partial' ? 'font-bold text-indigo-700' : 'text-slate-600'
                          }`}
                        >
                          {formatILS(row.paymentPartialGrace)}
                        </td>
                        <td
                          className={`py-2.5 px-3 ${
                            inputs.graceMode === 'full' ? 'font-bold text-indigo-700' : 'text-slate-500'
                          }`}
                        >
                          {formatILS(row.paymentFullGrace)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
    <MethodologyDrawer />
    </div>
  );
};
