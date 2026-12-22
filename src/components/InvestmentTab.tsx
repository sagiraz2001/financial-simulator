import React, { useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  PiggyBank,
  Sliders,
  Landmark,
  ChevronDown,
  TrendingUp,
} from 'lucide-react';
import {
  InvestmentInputs,
  InvestmentSummary,
  RISK_PROFILES,
  RiskProfileId,
  TaxTrack,
} from '../types/simulator';
import { formatCompactILS, formatILS, formatPercent } from '../utils/formatters';
import { SliderInput } from './SliderInput';
import { AccordionSection } from './AccordionSection';

interface InvestmentTabProps {
  inputs: InvestmentInputs;
  summary: InvestmentSummary;
  onChange: (updated: InvestmentInputs) => void;
}

export const InvestmentTab: React.FC<InvestmentTabProps> = ({
  inputs,
  summary,
  onChange,
}) => {
  const [tableOpen, setTableOpen] = useState(false);

  const update = <K extends keyof InvestmentInputs>(key: K, val: InvestmentInputs[K]) => {
    const next = { ...inputs, [key]: val };
    if (key === 'expectedAnnualReturn' || key === 'volatilityRange') {
      next.riskProfile = 'custom';
    }
    onChange(next);
  };

  const selectRiskProfile = (id: RiskProfileId) => {
    const preset = RISK_PROFILES.find((p) => p.id === id);
    if (!preset) return;
    if (id === 'custom') {
      onChange({ ...inputs, riskProfile: 'custom' });
    } else {
      onChange({
        ...inputs,
        riskProfile: id,
        expectedAnnualReturn: preset.returnRate,
        volatilityRange: preset.volatility,
      });
    }
  };

  const displayNetFinal = inputs.showRealValues
    ? summary.netFinalBalanceReal
    : summary.netFinalBalanceNominal;
  const displayNetProfit = inputs.showRealValues
    ? summary.netProfitReal
    : summary.netProfitNominal;

  const growthChartData = summary.years.map((y) => {
    const netVal = inputs.showRealValues ? y.netBalanceReal : y.netBalanceNominal;
    const deposits = inputs.showRealValues
      ? y.cumulativeDeposited / Math.pow(1 + inputs.annualInflation / 100, y.year)
      : y.cumulativeDeposited;
    const profit = Math.max(0, netVal - deposits);
    return {
      year: `שנה ${y.year}`,
      deposits: Math.round(deposits),
      profit: Math.round(profit),
      totalNet: Math.round(netVal),
    };
  });

  const riskFanData = summary.years.map((y) => ({
    year: `שנה ${y.year}`,
    pessimistic: Math.round(
      inputs.showRealValues ? y.pessimisticNetReal : y.pessimisticNetNominal
    ),
    average: Math.round(inputs.showRealValues ? y.netBalanceReal : y.netBalanceNominal),
    optimistic: Math.round(
      inputs.showRealValues ? y.optimisticNetReal : y.optimisticNetNominal
    ),
  }));

  const quickHorizons = [5, 6, 10, 15, 20, 30];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* RIGHT COLUMN (Inputs) */}
      <div className="lg:col-span-5 xl:col-span-4 space-y-4">
        <AccordionSection
          title="הפקדות ותקופת חיסכון"
          subtitle="הון התחלתי, הפקדה חודשית ואופק השקעה"
          icon={<PiggyBank className="w-4 h-4" />}
          defaultOpen={true}
        >
          <SliderInput
            label="הון התחלתי (הפקדה חד-פעמית)"
            value={inputs.initialLumpSum}
            onChange={(v) => update('initialLumpSum', v)}
            min={0}
            max={2_000_000}
            step={10_000}
            unit="₪"
          />

          <SliderInput
            label="הפקדה חודשית שוטפת"
            value={inputs.monthlyContribution}
            onChange={(v) => update('monthlyContribution', v)}
            min={0}
            max={25_000}
            step={250}
            unit="₪"
          />

          <SliderInput
            label="הגדלת הפקדה עתידית (אופציונלי)"
            value={inputs.futureStepUpAmount}
            onChange={(v) => update('futureStepUpAmount', v)}
            min={0}
            max={15_000}
            step={250}
            unit="₪"
          />

          {inputs.futureStepUpAmount > 0 && (
            <SliderInput
              label="החל מחודש"
              value={inputs.futureStepUpMonth}
              onChange={(v) => update('futureStepUpMonth', Math.max(1, Math.round(v)))}
              min={1}
              max={120}
              step={1}
              unit="חודש"
              compact
            />
          )}

          <div className="space-y-2 pt-1">
            <SliderInput
              label="תקופת החיסכון"
              value={inputs.horizonYears}
              onChange={(v) => update('horizonYears', Math.max(1, Math.round(v)))}
              min={1}
              max={35}
              step={1}
              unit="שנים"
            />
            <div className="flex flex-wrap gap-1.5">
              {quickHorizons.map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => update('horizonYears', yr)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors ${
                    inputs.horizonYears === yr
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {yr} שנים
                </button>
              ))}
            </div>
          </div>
        </AccordionSection>

        <AccordionSection
          title="פרופיל סיכון ותשואה צפויה"
          subtitle="בחר מסלול או התאם ידנית"
          icon={<Sliders className="w-4 h-4" />}
          defaultOpen={true}
        >
          <div className="grid grid-cols-1 gap-2">
            {RISK_PROFILES.map((profile) => {
              const active = inputs.riskProfile === profile.id;
              return (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() => selectRiskProfile(profile.id)}
                  className={`text-right p-2.5 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                    active
                      ? 'bg-indigo-50/80 border-indigo-400 ring-1 ring-indigo-400/40'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <div className="text-xs font-bold text-slate-900">{profile.label}</div>
                    <div className="text-[11px] text-slate-500">{profile.subtitle}</div>
                  </div>
                  {profile.id !== 'custom' && (
                    <div className="text-left shrink-0 tabular-nums">
                      <div className="text-xs font-extrabold text-indigo-700">
                        {profile.returnRate}%
                      </div>
                      <div className="text-[10px] text-slate-400">±{profile.volatility}%</div>
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          <SliderInput
            label="תשואה שנתית ממוצעת צפויה"
            value={inputs.expectedAnnualReturn}
            onChange={(v) => update('expectedAnnualReturn', v)}
            min={0}
            max={18}
            step={0.25}
            unit="%"
          />

          <SliderInput
            label="טווח תנודתיות לתרחישים (±)"
            value={inputs.volatilityRange}
            onChange={(v) => update('volatilityRange', v)}
            min={0}
            max={8}
            step={0.25}
            unit="%"
            tooltip="קובע את הפער בין התרחיש הפסימי לאופטימי בגרף הסיכון."
          />

          <SliderInput
            label="דמי ניהול שנתיים מצבירה"
            value={inputs.annualManagementFee}
            onChange={(v) => update('annualManagementFee', v)}
            min={0}
            max={2}
            step={0.05}
            unit="%"
          />

          <SliderInput
            label="דמי ניהול מהפקדה"
            value={inputs.depositFee}
            onChange={(v) => update('depositFee', v)}
            min={0}
            max={4}
            step={0.1}
            unit="%"
          />
        </AccordionSection>

        <AccordionSection
          title="מיסוי ישראלי ואינפלציה"
          subtitle="מס רווחי הון והתאמה לכוח קנייה"
          icon={<Landmark className="w-4 h-4" />}
          defaultOpen={true}
        >
          <div className="space-y-1.5">
            <label className="text-xs sm:text-sm font-medium text-slate-700 block">
              מסלול מיסוי
            </label>
            <div className="space-y-1.5">
              {(
                [
                  {
                    id: 'real25',
                    label: 'מס רווחי הון ריאלי (25%)',
                    desc: 'מיסוי 25% רק על הרווח מעל האינפלציה (מניות, ETF, קרנות)',
                  },
                  {
                    id: 'nominal15',
                    label: 'מס רווחי הון נומינלי (15%)',
                    desc: 'מסלולים שקליים לא צמודים (פיקדונות, מק"מ, קרן כספית שקלית)',
                  },
                  {
                    id: 'exempt',
                    label: 'פטור ממס (קרן השתלמות / קופת גמל)',
                    desc: '0% מס רווחי הון ביציאה',
                  },
                ] as { id: TaxTrack; label: string; desc: string }[]
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => update('taxTrack', t.id)}
                  className={`w-full text-right p-2.5 rounded-xl border transition-all ${
                    inputs.taxTrack === t.id
                      ? 'bg-indigo-50/80 border-indigo-400'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-bold text-slate-900">{t.label}</div>
                  <div className="text-[11px] text-slate-500">{t.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <SliderInput
            label="אינפלציה שנתית משוערת"
            value={inputs.annualInflation}
            onChange={(v) => update('annualInflation', v)}
            min={0}
            max={6}
            step={0.1}
            unit="%"
          />

          <div className="pt-1">
            <label className="text-xs font-medium text-slate-700 block mb-1.5">
              תצוגת ערכים
            </label>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => update('showRealValues', false)}
                className={`py-1.5 px-2 text-xs font-semibold rounded-lg transition-all ${
                  !inputs.showRealValues
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                ערכים נומינליים
              </button>
              <button
                type="button"
                onClick={() => update('showRealValues', true)}
                className={`py-1.5 px-2 text-xs font-semibold rounded-lg transition-all ${
                  inputs.showRealValues
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                כוח קנייה ריאלי
              </button>
            </div>
          </div>
        </AccordionSection>
      </div>

      {/* LEFT COLUMN (Sticky KPIs, Charts & Yearly Table) */}
      <div className="lg:col-span-7 xl:col-span-8 space-y-5 lg:sticky lg:top-32">
        {/* 4 KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          <div className="p-4 rounded-2xl bg-gradient-to-br from-indigo-50 to-white border border-indigo-200 shadow-xs">
            <div className="text-xs font-semibold text-slate-600">
              שווי תיק נטו בכיס (אחרי מס)
            </div>
            <div className="text-2xl font-extrabold text-indigo-700 tabular-nums mt-1">
              {formatILS(displayNetFinal)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1.5 tabular-nums">
              {inputs.showRealValues
                ? `נומינלי: ${formatILS(summary.netFinalBalanceNominal)}`
                : `כוח קנייה ריאלי: ${formatILS(summary.netFinalBalanceReal)}`}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-50 to-white border border-emerald-200 shadow-xs">
            <div className="text-xs font-semibold text-slate-600">
              סך רווח נקי מריבית דריבית
            </div>
            <div className="text-2xl font-extrabold text-emerald-700 tabular-nums mt-1">
              {formatILS(displayNetProfit, true)}
            </div>
            <div className="text-[11px] text-emerald-700 font-medium mt-1.5 tabular-nums">
              {formatPercent(summary.compoundingSharePercent)} מהתיק מריבית דריבית
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-xs">
            <div className="text-xs font-semibold text-slate-500">סה&quot;כ הפקדות מהכיס</div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1">
              {formatILS(summary.totalDeposited)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1.5 tabular-nums">
              לאורך {inputs.horizonYears} שנים
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-xs">
            <div className="text-xs font-semibold text-slate-500">
              מס רווחי הון ועמלות שנוכו
            </div>
            <div className="text-2xl font-extrabold text-rose-600 tabular-nums mt-1">
              {formatILS(summary.estimatedTaxAtExit + summary.totalFeesPaid)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1.5 tabular-nums">
              מס: {formatCompactILS(summary.estimatedTaxAtExit)} | דמי ניהול:{' '}
              {formatCompactILS(summary.totalFeesPaid)}
            </div>
          </div>
        </div>

        {/* Chart 1: Stacked Area Chart (Principal vs Compounding) */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                צמיחת ההון לאורך זמן ({inputs.showRealValues ? 'כוח קנייה ריאלי' : 'נומינלי'})
              </h3>
              <p className="text-xs text-slate-500">
                הפרדה בין סך הפקדות (קרן) לבין רווחי ריבית דריבית נטו אחרי מס
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
                סך הפקדות (קרן)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                רווחי ריבית דריבית (נטו)
              </span>
            </div>
          </div>

          <div className="h-72 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={growthChartData} margin={{ top: 10, right: 16, left: 8, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="year" tick={{ fontSize: 11, fill: '#64748B' }} />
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
                        <div className="font-bold text-slate-900">{d.year}</div>
                        <div className="flex justify-between gap-4">
                          <span className="text-slate-500">סך הפקדות:</span>
                          <span className="font-semibold text-slate-800">
                            {formatILS(d.deposits)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span className="text-slate-500">רווח נטו:</span>
                          <span className="font-semibold text-emerald-700">
                            {formatILS(d.profit, true)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-4 pt-1 border-t border-slate-100">
                          <span className="font-bold text-slate-800">שווי נטו כולל:</span>
                          <span className="font-extrabold text-indigo-700">
                            {formatILS(d.totalNet)}
                          </span>
                        </div>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="deposits"
                  stackId="1"
                  stroke="#64748B"
                  fill="#CBD5E1"
                  fillOpacity={0.7}
                />
                <Area
                  type="monotone"
                  dataKey="profit"
                  stackId="1"
                  stroke="#059669"
                  fill="#10B981"
                  fillOpacity={0.55}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Risk Fan / Multi-Line Chart */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                טווח סיכון ותרחישים (פסימי / ממוצע / אופטימי)
              </h3>
              <p className="text-xs text-slate-500 tabular-nums">
                פסימי: {Math.max(0, inputs.expectedAnnualReturn - inputs.volatilityRange).toFixed(1)}%
                {' • '}
                ממוצע: {inputs.expectedAnnualReturn.toFixed(1)}%
                {' • '}
                אופטימי: {(inputs.expectedAnnualReturn + inputs.volatilityRange).toFixed(1)}%
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs font-semibold tabular-nums">
              <span className="text-rose-600">פסימי: {formatCompactILS(summary.pessimisticFinalNet)}</span>
              <span className="text-indigo-700">ממוצע: {formatCompactILS(displayNetFinal)}</span>
              <span className="text-emerald-600">אופטימי: {formatCompactILS(summary.optimisticFinalNet)}</span>
            </div>
          </div>

          <div className="h-64 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={riskFanData} margin={{ top: 10, right: 16, left: 8, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="year" tick={{ fontSize: 11, fill: '#64748B' }} />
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
                        <div className="font-bold text-slate-900">{d.year}</div>
                        <div className="flex justify-between gap-4">
                          <span className="text-emerald-600">אופטימי:</span>
                          <span className="font-bold">{formatILS(d.optimistic)}</span>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span className="text-indigo-700">ממוצע:</span>
                          <span className="font-bold">{formatILS(d.average)}</span>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span className="text-rose-600">פסימי:</span>
                          <span className="font-bold">{formatILS(d.pessimistic)}</span>
                        </div>
                      </div>
                    );
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="optimistic"
                  stroke="#10B981"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="average"
                  stroke="#4F46E5"
                  strokeWidth={3}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="pessimistic"
                  stroke="#F43F5E"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Collapsible Yearly Breakdown Table */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <button
            type="button"
            onClick={() => setTableOpen((o) => !o)}
            className="w-full flex items-center justify-between px-5 py-4 text-right hover:bg-slate-50 transition-colors"
          >
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-indigo-600" />
              <span className="text-sm font-bold text-slate-900">
                טבלת פירוט שנתית מלאה ({summary.years.length} שנים)
              </span>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 transition-transform ${
                tableOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {tableOpen && (
            <div className="overflow-x-auto border-t border-slate-100">
              <table className="w-full text-xs text-right border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <th className="py-2.5 px-3 font-bold">שנה</th>
                    <th className="py-2.5 px-3 font-bold">סך הפקדות</th>
                    <th className="py-2.5 px-3 font-bold">יתרה ברוטו</th>
                    <th className="py-2.5 px-3 font-bold">רווח שנתי</th>
                    <th className="py-2.5 px-3 font-bold">מס משוער ביציאה</th>
                    <th className="py-2.5 px-3 font-bold">יתרה נטו (נומינלי)</th>
                    <th className="py-2.5 px-3 font-bold">כוח קנייה ריאלי</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {summary.years.map((row) => (
                    <tr key={row.year} className="hover:bg-slate-50/70">
                      <td className="py-2 px-3 font-bold text-slate-800">שנה {row.year}</td>
                      <td className="py-2 px-3 text-slate-700">
                        {formatILS(row.cumulativeDeposited)}
                      </td>
                      <td className="py-2 px-3 text-slate-800">{formatILS(row.grossBalance)}</td>
                      <td className="py-2 px-3 text-emerald-700 font-medium">
                        {formatILS(row.annualGain, true)}
                      </td>
                      <td className="py-2 px-3 text-rose-600">
                        {formatILS(row.estimatedTaxAtExit)}
                      </td>
                      <td className="py-2 px-3 font-bold text-indigo-700">
                        {formatILS(row.netBalanceNominal)}
                      </td>
                      <td className="py-2 px-3 text-slate-600">
                        {formatILS(row.netBalanceReal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
