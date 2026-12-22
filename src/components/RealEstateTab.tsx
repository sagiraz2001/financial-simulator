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
  Home,
  Wallet,
  KeyRound,
  AlertTriangle,
  Info,
  ShieldCheck,
  ChevronDown,
  Zap,
} from 'lucide-react';
import { GraceMode, RealEstateInputs, RealEstateSummary } from '../types/simulator';
import { formatCompactILS, formatILS, formatPercent } from '../utils/formatters';
import { SliderInput } from './SliderInput';
import { AccordionSection } from './AccordionSection';

interface RealEstateTabProps {
  inputs: RealEstateInputs;
  summary: RealEstateSummary;
  onChange: (updated: RealEstateInputs) => void;
}

export const RealEstateTab: React.FC<RealEstateTabProps> = ({
  inputs,
  summary,
  onChange,
}) => {
  const [expensesExpanded, setExpensesExpanded] = useState(false);
  const [ancillaryExpanded, setAncillaryExpanded] = useState(false);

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

  const applyPreset = (preset: 'base' | 'conservative' | 'optimistic' | 'stress') => {
    if (preset === 'base') {
      onChange({
        ...inputs,
        salePriceMode: 'appreciation',
        annualAppreciation: 2.0,
        annualInterestRate: 4.7,
      });
    } else if (preset === 'conservative') {
      onChange({
        ...inputs,
        salePriceMode: 'appreciation',
        annualAppreciation: 0,
      });
    } else if (preset === 'optimistic') {
      onChange({
        ...inputs,
        salePriceMode: 'appreciation',
        annualAppreciation: 4.0,
      });
    } else if (preset === 'stress') {
      onChange({
        ...inputs,
        annualInterestRate: Number((inputs.annualInterestRate + 1.0).toFixed(2)),
      });
    }
  };

  const avgTrancheAmount =
    inputs.numTranches > 0 ? inputs.mortgageAmount / inputs.numTranches : inputs.mortgageAmount;
  const avgTrancheInterval =
    inputs.numTranches > 1
      ? Math.round(inputs.constructionMonths / (inputs.numTranches - 1))
      : inputs.constructionMonths;

  const effectiveAncillary = inputs.useAncillaryBreakdown
    ? inputs.ancillaryBreakdown.indexCost +
      inputs.ancillaryBreakdown.legalAdvisorCost +
      inputs.ancillaryBreakdown.acEquipmentCost
    : inputs.ancillaryCosts;

  const dtiConfig = {
    green: {
      bg: 'bg-emerald-50 border-emerald-200',
      text: 'text-emerald-700',
      badge: 'תקין (עד 33%)',
    },
    yellow: {
      bg: 'bg-amber-50 border-amber-200',
      text: 'text-amber-700',
      badge: 'גבולי (33%–38%)',
    },
    orange: {
      bg: 'bg-orange-50 border-orange-200',
      text: 'text-orange-700',
      badge: 'גבוה (38%–40%)',
    },
    red: {
      bg: 'bg-rose-50 border-rose-200',
      text: 'text-rose-700',
      badge: 'חורג ממגבלת בנק ישראל (>40%)',
    },
  }[summary.dtiStatus];

  // Cash flow chart data
  const cashFlowData = summary.rows.map((r) => ({
    month: r.month,
    label: `חודש ${r.month}`,
    phase: r.phase === 'construction' ? 'בנייה' : 'השכרה',
    disposable: Math.round(r.disposableCashFlow),
    mortgage: Math.round(r.mortgagePayment + r.insurancePaid),
    rent: Math.round(r.effectiveRent),
  }));

  // Profit breakdown bar chart data
  const breakdownData = [
    { name: 'מחיר מכירה', value: Math.round(summary.expectedSalePrice), color: '#4F46E5' },
    { name: 'יתרת משכנתא', value: -Math.round(summary.remainingBalanceAtExit), color: '#64748B' },
    { name: 'הון עצמי', value: -Math.round(inputs.initialEquity), color: '#94A3B8' },
    {
      name: 'תשלומי בנייה',
      value: -Math.round(summary.totalConstructionMortgagePaid + summary.totalConstructionInsurance),
      color: '#F59E0B',
    },
    {
      name: 'פער השכרה',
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
    { key: 'miscExpenses', label: 'הוצאות שוטפות נוספות (פנאי / רכב / בלתי ממופות)', max: 15000 },
  ];

  return (
    <div className="space-y-5">
      {/* Quick Stress-Test Preset Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-600">
          <Zap className="w-4 h-4 text-indigo-600" />
          <span>מבחני רגישות מהירים:</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => applyPreset('base')}
            className="px-3 py-1.5 text-xs font-semibold rounded-xl bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200/80 transition-colors"
          >
            תרחיש בסיס (2% עלייה)
          </button>
          <button
            type="button"
            onClick={() => applyPreset('conservative')}
            className="px-3 py-1.5 text-xs font-semibold rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200 transition-colors"
          >
            שמרני (0% עלייה)
          </button>
          <button
            type="button"
            onClick={() => applyPreset('optimistic')}
            className="px-3 py-1.5 text-xs font-semibold rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 transition-colors"
          >
            אופטימי (4% עלייה)
          </button>
          <button
            type="button"
            onClick={() => applyPreset('stress')}
            className="px-3 py-1.5 text-xs font-semibold rounded-xl bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 transition-colors"
          >
            מבחן לחץ (+1% ריבית)
          </button>
        </div>
      </div>

      {/* Main 2-Column RTL Layout: Inputs on Right, Sticky Analytics on Left */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* RIGHT COLUMN (Inputs) */}
        <div className="lg:col-span-5 xl:col-span-4 space-y-4">
          {/* Section A: Deal & Mortgage */}
          <AccordionSection
            title="פרטי העסקה והמשכנתא"
            subtitle="מחיר חוזה, שווי שוק, ריבית ומסלול גרייס"
            icon={<Home className="w-4 h-4" />}
            defaultOpen={true}
          >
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
              tooltip="השווי האמיתי של דירה דומה בשוק החופשי היום."
            />

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs font-medium text-slate-500">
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

            <SliderInput
              label="הון עצמי התחלתי"
              value={inputs.initialEquity}
              onChange={(v) => update('initialEquity', v)}
              min={100_000}
              max={2_000_000}
              step={10_000}
              unit="₪"
              tooltip="סכום ההון העצמי המושקע ברכישה (לא כולל עלויות נלוות)."
            />

            <SliderInput
              label="סכום משכנתא"
              value={inputs.mortgageAmount}
              onChange={(v) => update('mortgageAmount', v)}
              min={200_000}
              max={3_500_000}
              step={25_000}
              unit="₪"
              tooltip="סכום ההלוואה הכולל הנלקח מהבנק."
            />

            {/* LTV Indicators */}
            <div className="grid grid-cols-2 gap-2 p-2.5 bg-slate-50 rounded-xl border border-slate-200/70 text-xs">
              <div>
                <span className="text-slate-500 block">אחוז מימון מחוזה</span>
                <span className="font-bold text-slate-900 tabular-nums">
                  {formatPercent(summary.ltvContract)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">אחוז מימון משווי שוק</span>
                <span className="font-bold text-indigo-700 tabular-nums">
                  {formatPercent(summary.ltvMarket)}
                </span>
              </div>
            </div>

            <SliderInput
              label="ריבית שנתית משוקללת"
              value={inputs.annualInterestRate}
              onChange={(v) => update('annualInterestRate', v)}
              min={1}
              max={9}
              step={0.1}
              unit="%"
              tooltip="הריבית הממוצעת המשוקללת של כלל מסלולי המשכנתא."
            />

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

            {/* Grace Mode Segmented Toggle */}
            <div className="space-y-1.5 pt-1">
              <label className="text-xs sm:text-sm font-medium text-slate-700 block">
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
                    className={`py-1.5 px-2 text-xs font-semibold rounded-lg transition-all ${
                      inputs.graceMode === g.id
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-500">
                {inputs.graceMode === 'none' &&
                  'תשלום שפיצר מלא (קרן + ריבית) על הסכום שמשך מהיום הראשון.'}
                {inputs.graceMode === 'partial' &&
                  'תשלום ריבית בלבד בזמן הבנייה; הקרן נפרסת על יתרת השנים לאחר המפתח.'}
                {inputs.graceMode === 'full' &&
                  '0 ₪ תשלום בזמן הבנייה; הריבית נצברת ומתווספת לקרן המשכנתא.'}
              </p>
            </div>

            {/* Gradual Drawdown */}
            <div className="pt-2 border-t border-slate-100 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs sm:text-sm font-medium text-slate-700">
                  משיכה מדורגת (קבלן)
                </span>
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

              <SliderInput
                label="משך הבנייה עד קבלת מפתח"
                value={inputs.constructionMonths}
                onChange={(v) => update('constructionMonths', v)}
                min={0}
                max={60}
                step={1}
                unit="חודשים"
              />

              {inputs.gradualDrawdown && inputs.constructionMonths > 0 && (
                <>
                  <SliderInput
                    label="מספר פעימות משיכה"
                    value={inputs.numTranches}
                    onChange={(v) => update('numTranches', Math.max(1, Math.round(v)))}
                    min={1}
                    max={12}
                    step={1}
                    unit="פעימות"
                  />
                  <div className="text-[11px] text-indigo-700 bg-indigo-50/70 border border-indigo-100 rounded-lg px-3 py-2 tabular-nums">
                    ממוצע פעימה: <strong>{formatILS(avgTrancheAmount)}</strong> בכל ~
                    <strong>{avgTrancheInterval} חודשים</strong>
                  </div>
                </>
              )}
            </div>
          </AccordionSection>

          {/* Section B: Household Cash Flow */}
          <AccordionSection
            title="הכנסות והוצאות משק הבית"
            subtitle="בדיקת תזרים פנוי וכשירות בנקאית"
            icon={<Wallet className="w-4 h-4" />}
            defaultOpen={false}
            badge={`הוצאות: ${formatILS(summary.totalMonthlyHouseholdExpenses)}`}
          >
            <SliderInput
              label="הכנסה חודשית משותפת נטו"
              value={inputs.netIncome}
              onChange={(v) => update('netIncome', v)}
              min={10_000}
              max={60_000}
              step={500}
              unit="₪"
            />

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

            {/* Expandable Itemized Fixed Expenses */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 overflow-hidden">
              <button
                type="button"
                onClick={() => setExpensesExpanded((e) => !e)}
                className="w-full flex items-center justify-between px-3 py-2.5 text-right hover:bg-slate-100/70 transition-colors"
              >
                <div>
                  <div className="text-xs font-bold text-slate-800">
                    פירוט הוצאות חודשיות קבועות
                  </div>
                  <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                    {formatILS(summary.declaredExpensesTotal)} מוצהרות +{' '}
                    {formatILS(inputs.expenses.miscExpenses)} שוטפות ={' '}
                    <strong className="text-slate-800">
                      {formatILS(summary.totalMonthlyHouseholdExpenses)}
                    </strong>
                  </div>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 transition-transform ${
                    expensesExpanded ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {expensesExpanded && (
                <div className="px-3 pb-3 pt-2 border-t border-slate-200/70 space-y-3 bg-white">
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
            <div className="p-3 rounded-xl border border-amber-200/80 bg-amber-50/40 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-800">
                    חפיפת גן יקר בתחילת הדרך (הוצאה זמנית)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    תוספת זמנית להוצאות החודשיות בתחילת התקופה
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => update('tempExpenseEnabled', !inputs.tempExpenseEnabled)}
                  className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors shrink-0 ${
                    inputs.tempExpenseEnabled ? 'bg-amber-500' : 'bg-slate-300'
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
                <div className="grid grid-cols-1 gap-2.5 pt-1">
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
                    label="משך האירוע"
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
              label="הלוואות חודשיות קיימות אחרות (ל-DTI בנקאי)"
              value={inputs.otherLoans}
              onChange={(v) => update('otherLoans', v)}
              min={0}
              max={10_000}
              step={100}
              unit="₪"
              tooltip="הלוואות מעל 18 חודשים הנלקחות בחשבון ביחס ההחזר של הבנק."
            />
          </AccordionSection>

          {/* Section C: Rental, Ancillary & Exit */}
          <AccordionSection
            title="השכרה, עלויות נלוות ומכירה"
            subtitle={`סה"כ זמן עסקה: ${summary.totalYears.toFixed(1)} שנים`}
            icon={<KeyRound className="w-4 h-4" />}
            defaultOpen={true}
          >
            <SliderInput
              label="משך תקופת ההשכרה עד המכירה"
              value={inputs.rentalMonths}
              onChange={(v) => update('rentalMonths', v)}
              min={0}
              max={180}
              step={1}
              unit="חודשים"
              badge={`סה"כ ${summary.totalYears.toFixed(1)} שנים`}
            />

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
              <div className="flex items-start gap-2 p-2.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-800">
                <Info className="w-4 h-4 shrink-0 mt-0.5 text-blue-600" />
                <span>
                  שכירות מעל תקרת הפטור (5,650 ₪) עשויה להיות חייבת במס שכירות (10% מסלול מופחת
                  או מס שולי על ההפרש).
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
            />

            {/* Ancillary Costs + Optional Expandable Breakdown */}
            <div className="space-y-2">
              <SliderInput
                label="עלויות נלוות (מדד תשומות, עו&quot;ד, מזגנים, יועץ)"
                value={effectiveAncillary}
                onChange={(v) =>
                  onChange({
                    ...inputs,
                    useAncillaryBreakdown: false,
                    ancillaryCosts: v,
                  })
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
                <span>{ancillaryExpanded ? 'הסתר פירוט עלויות נלוות' : 'פירוט עלויות נלוות לפי סעיפים'}</span>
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
                    label='עו"ד, יועץ משכנתא ושמאות'
                    value={inputs.ancillaryBreakdown.legalAdvisorCost}
                    onChange={(v) => updateAncillaryPart('legalAdvisorCost', v)}
                    min={0}
                    max={100_000}
                    step={1_000}
                    unit="₪"
                    compact
                  />
                  <SliderInput
                    label="מזגנים ואבזור להשכרה"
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

            {/* Sale Price Mode Toggle */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <label className="text-xs sm:text-sm font-medium text-slate-700 block">
                חישוב מחיר מכירה צפוי
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => update('salePriceMode', 'appreciation')}
                  className={`py-1.5 px-2 text-xs font-semibold rounded-lg transition-all ${
                    inputs.salePriceMode === 'appreciation'
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  לפי אחוז עליית ערך שנתית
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
                  className={`py-1.5 px-2 text-xs font-semibold rounded-lg transition-all ${
                    inputs.salePriceMode === 'manual'
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  מחיר מכירה ידני
                </button>
              </div>

              {inputs.salePriceMode === 'appreciation' ? (
                <SliderInput
                  label="אחוז עליית ערך שנתית"
                  value={inputs.annualAppreciation}
                  onChange={(v) => update('annualAppreciation', v)}
                  min={-3}
                  max={8}
                  step={0.25}
                  unit="%"
                  allowNegative
                  badge={`מחיר צפוי: ${formatILS(summary.expectedSalePrice)}`}
                />
              ) : (
                <SliderInput
                  label="מחיר מכירה ידני"
                  value={inputs.manualSalePrice}
                  onChange={(v) => update('manualSalePrice', v)}
                  min={1_200_000}
                  max={6_000_000}
                  step={25_000}
                  unit="₪"
                  badge={`עלייה שנתית מגולמת: ${formatPercent(summary.impliedAnnualAppreciation)}`}
                />
              )}
            </div>

            <SliderInput
              label="עלויות מכירה / תיווך / קנס פירעון מוקדם"
              value={inputs.sellingCosts}
              onChange={(v) => update('sellingCosts', v)}
              min={0}
              max={150_000}
              step={2_500}
              unit="₪"
            />

            {/* Capital Gains Tax Exemption */}
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-slate-800">
                      פטור ממס שבח (דירה יחידה מעל 18 חודשים מטופס 4)
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {inputs.capitalGainsTaxExempt
                        ? 'פטור מלא ממס שבח במכירה'
                        : `חישוב 25% מס שבח: ${formatILS(summary.capitalGainsTax)}`}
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

              {summary.exemptMonthsWarning && (
                <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>
                    שים לב: תקופת ההחזקה לאחר קבלת המפתח ({inputs.rentalMonths} חודשים) קצרה
                    מ-18 חודשים — ייתכן שלא תהיה זכאי לפטור ממס שבח לדירה יחידה.
                  </span>
                </div>
              )}
            </div>
          </AccordionSection>
        </div>

        {/* LEFT COLUMN (Sticky KPIs, Charts & Tables) */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-5 lg:sticky lg:top-32">
          {/* 5 KPI Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
            {/* KPI 1: Net Profit */}
            <div
              className={`xl:col-span-2 p-4 rounded-2xl border shadow-xs ${
                summary.netProfit >= 0
                  ? 'bg-gradient-to-br from-emerald-50 to-white border-emerald-200'
                  : 'bg-gradient-to-br from-rose-50 to-white border-rose-200'
              }`}
            >
              <div className="text-xs font-semibold text-slate-600">
                רווח נקי צפוי בסוף התקופה
              </div>
              <div
                className={`text-2xl sm:text-3xl font-extrabold tabular-nums mt-1 ${
                  summary.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {formatILS(summary.netProfit, true)}
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-2 text-xs font-medium text-slate-600 tabular-nums">
                <span className="px-2 py-0.5 rounded-full bg-white/80 border border-slate-200/80">
                  תשואה על ההון: <strong>{formatPercent(summary.totalRoiPercent)}</strong>
                </span>
                <span className="px-2 py-0.5 rounded-full bg-white/80 border border-slate-200/80">
                  IRR שנתי: <strong>{formatPercent(summary.annualizedIrrPercent)}</strong>
                </span>
              </div>
            </div>

            {/* KPI 2: Cash from Sale */}
            <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-xs">
              <div className="text-xs font-semibold text-slate-500">מזומן נקי ביד במכירה</div>
              <div className="text-xl font-extrabold text-slate-900 tabular-nums mt-1">
                {formatILS(summary.cashFromSale)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1.5 tabular-nums">
                יתרת משכנתא: {formatCompactILS(summary.remainingBalanceAtExit)}
              </div>
            </div>

            {/* KPI 3: Full Monthly Mortgage */}
            <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-xs">
              <div className="text-xs font-semibold text-slate-500">החזר משכנתא מלא (אחרי מפתח)</div>
              <div className="text-xl font-extrabold text-indigo-700 tabular-nums mt-1">
                {formatILS(summary.fullMonthlyMortgagePayment)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1.5 tabular-nums">
                שיא תשלום בבנייה: {formatILS(summary.peakConstructionPayment)}
              </div>
            </div>

            {/* KPI 4: Monthly Rental Gap */}
            <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-xs">
              <div className="text-xs font-semibold text-slate-500">פער תזרימי חודשי בהשכרה</div>
              <div
                className={`text-xl font-extrabold tabular-nums mt-1 ${
                  summary.monthlyRentalNetGap >= 0 ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {formatILS(summary.monthlyRentalNetGap, true)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1.5 tabular-nums">
                שכירות אפקטיבית: {formatILS(inputs.expectedRent * (1 - inputs.vacancyRate / 100))}
              </div>
            </div>
          </div>

          {/* KPI 5: Bank DTI Banner */}
          <div
            className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl border ${dtiConfig.bg}`}
          >
            <div className="flex items-center gap-3">
              <div className="text-xs sm:text-sm font-bold text-slate-800">
                כשירות בנקאית (יחס החזר DTI):
              </div>
              <span className={`text-lg font-extrabold tabular-nums ${dtiConfig.text}`}>
                {formatPercent(summary.dtiPercent)}
              </span>
              <span
                className={`px-2.5 py-0.5 text-xs font-bold rounded-full bg-white/80 border ${dtiConfig.text}`}
              >
                {dtiConfig.badge}
              </span>
            </div>
            <div className="text-xs text-slate-600 tabular-nums">
              שפל תזרים חודשי פנוי:{' '}
              <strong
                className={
                  summary.minDisposableCashFlow >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }
              >
                {formatILS(summary.minDisposableCashFlow, true)}
              </strong>{' '}
              (חודש {summary.minDisposableMonth})
            </div>
          </div>

          {/* Chart 1: Monthly Disposable Cash Flow */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  תזרים חודשי פנוי לאורך ציר הזמן (בנייה והשכרה)
                </h3>
                <p className="text-xs text-slate-500">
                  הכנסה נטו פחות הוצאות משק בית, משכנתא וביטוח + שכירות מהנכס
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" />
                  תזרים פנוי
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                  קו בטיחות 0 ₪
                </span>
              </div>
            </div>

            <div className="h-72 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={cashFlowData} margin={{ top: 10, right: 16, left: 8, bottom: 5 }}>
                  <defs>
                    <linearGradient id="disposableGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4F46E5" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#4F46E5" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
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
                          className="bg-white/95 backdrop-blur-xs border border-slate-200 rounded-xl shadow-lg p-3 text-xs space-y-1"
                        >
                          <div className="font-bold text-slate-900">
                            {d.label} ({d.phase})
                          </div>
                          <div className="flex justify-between gap-4 tabular-nums">
                            <span className="text-slate-500">תזרים חודשי פנוי:</span>
                            <span
                              className={`font-bold ${
                                d.disposable >= 0 ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {formatILS(d.disposable, true)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-4 tabular-nums">
                            <span className="text-slate-500">משכנתא + ביטוח:</span>
                            <span className="font-semibold text-slate-800">
                              {formatILS(d.mortgage)}
                            </span>
                          </div>
                          {d.rent > 0 && (
                            <div className="flex justify-between gap-4 tabular-nums">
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
                  <ReferenceLine y={0} stroke="#E11D48" strokeWidth={2} strokeDasharray="4 4" />
                  {inputs.constructionMonths > 0 && inputs.rentalMonths > 0 && (
                    <ReferenceLine
                      x={inputs.constructionMonths}
                      stroke="#6366F1"
                      strokeDasharray="3 3"
                      label={{
                        value: 'קבלת מפתח',
                        position: 'insideTopRight',
                        fill: '#4338CA',
                        fontSize: 11,
                      }}
                    />
                  )}
                  <Area
                    type="stepAfter"
                    dataKey="disposable"
                    stroke="#4F46E5"
                    strokeWidth={2.5}
                    fill="url(#disposableGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Chart 2 & Profit Accounting Card */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            {/* Profit Breakdown Bar Chart */}
            <div className="xl:col-span-7 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
              <h3 className="text-sm font-bold text-slate-900 mb-1">
                פירוק הרווח הנקי במכירה
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                הכנסות מול התחייבויות והוצאות מצטברות עד יציאה
              </p>
              <div className="h-64 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={breakdownData} margin={{ top: 10, right: 8, left: 8, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 10, fill: '#475569' }}
                      interval={0}
                      angle={-15}
                      textAnchor="end"
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      tickFormatter={(v) => formatCompactILS(v)}
                      width={64}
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
            </div>

            {/* Detailed Profit Accounting Card */}
            <div className="xl:col-span-5 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
              <h3 className="text-sm font-bold text-slate-900 mb-3">
                מאזן רווח והפסד מפורט
              </h3>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-600">מחיר מכירה צפוי</span>
                  <span className="font-bold text-slate-900 tabular-nums">
                    {formatILS(summary.expectedSalePrice)}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-600">פחות יתרת משכנתא לסילוק</span>
                  <span className="font-semibold text-rose-600 tabular-nums">
                    {formatILS(-summary.remainingBalanceAtExit)}
                  </span>
                </div>
                {inputs.sellingCosts > 0 && (
                  <div className="flex justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-600">פחות עלויות מכירה / קנס</span>
                    <span className="font-semibold text-rose-600 tabular-nums">
                      {formatILS(-inputs.sellingCosts)}
                    </span>
                  </div>
                )}
                {summary.capitalGainsTax > 0 && (
                  <div className="flex justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-600">פחות מס שבח (25%)</span>
                    <span className="font-semibold text-rose-600 tabular-nums">
                      {formatILS(-summary.capitalGainsTax)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between py-1.5 bg-slate-50 px-2 rounded-lg font-bold">
                  <span className="text-slate-800">מזומן נקי ביד במכירה</span>
                  <span className="text-indigo-700 tabular-nums">
                    {formatILS(summary.cashFromSale)}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-600">הון עצמי שהושקע</span>
                  <span className="font-semibold text-slate-700 tabular-nums">
                    {formatILS(-inputs.initialEquity)}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-600">עלויות נלוות (מדד, עו&quot;ד, מזגנים)</span>
                  <span className="font-semibold text-slate-700 tabular-nums">
                    {formatILS(-effectiveAncillary)}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-600">תשלומי משכנתא וביטוח בבנייה</span>
                  <span className="font-semibold text-slate-700 tabular-nums">
                    {formatILS(
                      -(summary.totalConstructionMortgagePaid + summary.totalConstructionInsurance)
                    )}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-600">פער שכירות מצטבר בהשכרה</span>
                  <span
                    className={`font-semibold tabular-nums ${
                      summary.totalRentalNetGap >= 0 ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {formatILS(summary.totalRentalNetGap, true)}
                  </span>
                </div>
                <div
                  className={`flex justify-between py-2.5 px-3 rounded-xl font-extrabold text-sm mt-2 ${
                    summary.netProfit >= 0
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border border-rose-200'
                  }`}
                >
                  <span>רווח נקי כולל</span>
                  <span className="tabular-nums">{formatILS(summary.netProfit, true)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Construction Tranches Comparison Table */}
          {summary.trancheComparison.length > 0 && inputs.constructionMonths > 0 && (
            <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
              <div className="mb-3">
                <h3 className="text-sm font-bold text-slate-900">
                  מדרגות תשלום בבנייה — השוואת מסלולי גרייס
                </h3>
                <p className="text-xs text-slate-500">
                  גובה ההחזר החודשי המשוער בכל פעימת משיכה (ללא ביטוח)
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-right border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <th className="py-2.5 px-3 font-bold">פעימה</th>
                      <th className="py-2.5 px-3 font-bold">חודש</th>
                      <th className="py-2.5 px-3 font-bold">משכנתא משוכה מצטברת</th>
                      <th
                        className={`py-2.5 px-3 font-bold ${
                          inputs.graceMode === 'none' ? 'bg-indigo-50 text-indigo-800' : ''
                        }`}
                      >
                        ללא גרייס (שפיצר)
                      </th>
                      <th
                        className={`py-2.5 px-3 font-bold ${
                          inputs.graceMode === 'partial' ? 'bg-indigo-50 text-indigo-800' : ''
                        }`}
                      >
                        גרייס חלקי (ריבית)
                      </th>
                      <th
                        className={`py-2.5 px-3 font-bold ${
                          inputs.graceMode === 'full' ? 'bg-indigo-50 text-indigo-800' : ''
                        }`}
                      >
                        גרייס מלא
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {summary.trancheComparison.map((row) => (
                      <tr key={row.trancheIndex} className="hover:bg-slate-50/70">
                        <td className="py-2 px-3 font-semibold text-slate-800">
                          פעימה {row.trancheIndex}
                        </td>
                        <td className="py-2 px-3 text-slate-600">חודש {row.month}</td>
                        <td className="py-2 px-3 font-semibold text-slate-900">
                          {formatILS(row.cumulativeDrawn)}
                        </td>
                        <td
                          className={`py-2 px-3 ${
                            inputs.graceMode === 'none'
                              ? 'bg-indigo-50/50 font-bold text-indigo-700'
                              : 'text-slate-700'
                          }`}
                        >
                          {formatILS(row.paymentNoGrace)}
                        </td>
                        <td
                          className={`py-2 px-3 ${
                            inputs.graceMode === 'partial'
                              ? 'bg-indigo-50/50 font-bold text-indigo-700'
                              : 'text-slate-700'
                          }`}
                        >
                          {formatILS(row.paymentPartialGrace)}
                        </td>
                        <td
                          className={`py-2 px-3 ${
                            inputs.graceMode === 'full'
                              ? 'bg-indigo-50/50 font-bold text-indigo-700'
                              : 'text-slate-500'
                          }`}
                        >
                          {formatILS(row.paymentFullGrace)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
