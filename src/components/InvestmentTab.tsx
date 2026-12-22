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
import { Landmark } from 'lucide-react';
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
  chartsSectionRef?: React.RefObject<HTMLDivElement | null>;
}

type InvChartView = 'growth' | 'risk' | 'table';

export const InvestmentTab: React.FC<InvestmentTabProps> = ({
  inputs,
  summary,
  onChange,
  chartsSectionRef,
}) => {
  const [chartView, setChartView] = useState<InvChartView>('growth');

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

  const taxShortLabel =
    inputs.taxTrack === 'real25'
      ? '25% ריאלי'
      : inputs.taxTrack === 'nominal15'
        ? '15% נומינלי'
        : 'פטור ממס';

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
      {/* RIGHT COLUMN: Progressive Disclosure Controls (40%) */}
      <div className="lg:col-span-5 space-y-4">
        {/* Core Controls Card (Open by Default — 5 controls) */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-5 space-y-5">
          <div className="pb-3 border-b border-slate-100">
            <h2 className="text-base font-bold text-slate-900">תוכנית חיסכון והשקעה</h2>
            <p className="text-xs text-slate-500">הון התחלתי, הפקדה חודשית ומסלול השקעה</p>
          </div>

          <SliderInput
            label="הון התחלתי"
            value={inputs.initialLumpSum}
            onChange={(v) => update('initialLumpSum', v)}
            min={0}
            max={2_000_000}
            step={10_000}
            unit="₪"
          />

          <SliderInput
            label="הפקדה חודשית"
            value={inputs.monthlyContribution}
            onChange={(v) => update('monthlyContribution', v)}
            min={0}
            max={25_000}
            step={250}
            unit="₪"
          />

          <div className="space-y-2">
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
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {yr} שנים
                </button>
              ))}
            </div>
          </div>

          {/* Risk Track Pills */}
          <div className="space-y-2 pt-1 border-t border-slate-100">
            <label className="text-[13px] sm:text-sm font-medium text-slate-700 block">
              מסלול השקעה וסיכון
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {RISK_PROFILES.filter((p) => p.id !== 'custom').map((profile) => {
                const active = inputs.riskProfile === profile.id;
                return (
                  <button
                    key={profile.id}
                    type="button"
                    onClick={() => selectRiskProfile(profile.id)}
                    className={`text-right p-2.5 rounded-xl border transition-all ${
                      active
                        ? 'bg-indigo-50/70 border-indigo-400'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900 truncate">
                      {profile.label.split(' / ')[0]}
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                      {profile.returnRate}% (±{profile.volatility}%)
                    </div>
                  </button>
                );
              })}
            </div>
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
        </div>

        {/* Closed Accordion by Default: Tax, Inflation, Fees & Step-Up */}
        <AccordionSection
          title="הגדרות מס, אינפלציה ודמי ניהול"
          subtitle="מס רווחי הון, עמלות והגדלת הפקדה עתידית"
          icon={<Landmark className="w-4 h-4" />}
          defaultOpen={false}
          summaryPill={`${taxShortLabel} | ${inputs.annualManagementFee}% דמי ניהול`}
        >
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 block">מסלול מיסוי ישראלי</label>
            <div className="grid grid-cols-1 gap-1.5">
              {(
                [
                  { id: 'real25', label: 'מס רווחי הון ריאלי (25%)' },
                  { id: 'nominal15', label: 'מס רווחי הון נומינלי (15%)' },
                  { id: 'exempt', label: 'פטור ממס (קרן השתלמות / גמל)' },
                ] as { id: TaxTrack; label: string }[]
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => update('taxTrack', t.id)}
                  className={`text-right px-3 py-2 rounded-xl border text-xs font-semibold transition-all ${
                    inputs.taxTrack === t.id
                      ? 'bg-indigo-50/70 border-indigo-400 text-indigo-900'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <SliderInput
            label="דמי ניהול שנתיים מצבירה"
            value={inputs.annualManagementFee}
            onChange={(v) => update('annualManagementFee', v)}
            min={0}
            max={2}
            step={0.05}
            unit="%"
            compact
          />

          <SliderInput
            label="דמי ניהול מהפקדה"
            value={inputs.depositFee}
            onChange={(v) => update('depositFee', v)}
            min={0}
            max={4}
            step={0.1}
            unit="%"
            compact
          />

          <SliderInput
            label="אינפלציה שנתית משוערת"
            value={inputs.annualInflation}
            onChange={(v) => update('annualInflation', v)}
            min={0}
            max={6}
            step={0.1}
            unit="%"
            compact
          />

          <SliderInput
            label="טווח תנודתיות לתרחישים (±)"
            value={inputs.volatilityRange}
            onChange={(v) => update('volatilityRange', v)}
            min={0}
            max={8}
            step={0.25}
            unit="%"
            compact
          />

          <SliderInput
            label="הגדלת הפקדה עתידית (אופציונלי)"
            value={inputs.futureStepUpAmount}
            onChange={(v) => update('futureStepUpAmount', v)}
            min={0}
            max={15_000}
            step={250}
            unit="₪"
            compact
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

          <div className="pt-1">
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">תצוגת ערכים</label>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => update('showRealValues', false)}
                className={`py-1.5 text-xs font-semibold rounded-lg transition-all ${
                  !inputs.showRealValues ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                ערכים נומינליים
              </button>
              <button
                type="button"
                onClick={() => update('showRealValues', true)}
                className={`py-1.5 text-xs font-semibold rounded-lg transition-all ${
                  inputs.showRealValues ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                כוח קנייה ריאלי
              </button>
            </div>
          </div>
        </AccordionSection>
      </div>

      {/* LEFT COLUMN: Calm 2-Tier Sticky Dashboard (60%) */}
      <div
        ref={chartsSectionRef}
        className="lg:col-span-7 space-y-5 lg:sticky lg:top-20"
      >
        {/* TIER 1: Single Calm Hero Card */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-500">
                שווי תיק נטו בכיס אחרי מס ({inputs.horizonYears} שנים)
              </div>
              <div className="text-3xl sm:text-4xl font-extrabold text-indigo-700 tabular-nums tracking-tight mt-1">
                {formatILS(displayNetFinal)}
              </div>
              <p className="text-xs sm:text-sm text-slate-500 mt-1.5 tabular-nums">
                כולל <strong className="text-emerald-700">{formatILS(displayNetProfit, true)}</strong> רווח מריבית דריבית ({formatPercent(summary.compoundingSharePercent)} מהתיק)
              </p>
            </div>
            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 tabular-nums">
              {inputs.showRealValues
                ? `נומינלי: ${formatCompactILS(summary.netFinalBalanceNominal)}`
                : `ריאלי: ${formatCompactILS(summary.netFinalBalanceReal)}`}
            </span>
          </div>
        </div>

        {/* TIER 2: 3 Compact Secondary Metrics */}
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="text-xs text-slate-500 font-medium">סה&quot;כ הפקדות</div>
            <div className="text-lg sm:text-xl font-extrabold text-slate-900 tabular-nums mt-1">
              {formatILS(summary.totalDeposited)}
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="text-xs text-slate-500 font-medium">רווח ריבית דריבית</div>
            <div className="text-lg sm:text-xl font-extrabold text-emerald-700 tabular-nums mt-1">
              {formatILS(displayNetProfit, true)}
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="text-xs text-slate-500 font-medium">מס ועמלות</div>
            <div className="text-lg sm:text-xl font-extrabold text-slate-900 tabular-nums mt-1">
              {formatILS(summary.estimatedTaxAtExit + summary.totalFeesPaid)}
            </div>
          </div>
        </div>

        {/* Single Clean Visualization Card with Pill View-Switchers */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {chartView === 'growth' && 'צמיחת ההון לאורך זמן'}
                {chartView === 'risk' && 'טווח סיכון ותרחישי שוק'}
                {chartView === 'table' && 'טבלת פירוט שנתית'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {chartView === 'growth' &&
                  'סך הפקדות (אפור) מול רווחי ריבית דריבית נטו אחרי מס (ירוק)'}
                {chartView === 'risk' &&
                  `פסימי ${formatCompactILS(summary.pessimisticFinalNet)} • ממוצע ${formatCompactILS(displayNetFinal)} • אופטימי ${formatCompactILS(summary.optimisticFinalNet)}`}
                {chartView === 'table' && `פירוט שנתי מלא ל-${summary.years.length} שנות השקעה`}
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl shrink-0">
              {(
                [
                  { id: 'growth', label: 'צמיחת הון' },
                  { id: 'risk', label: 'טווח סיכון' },
                  { id: 'table', label: 'פירוט שנתי' },
                ] as { id: InvChartView; label: string }[]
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

          {chartView === 'growth' && (
            <div className="h-72 sm:h-80 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={growthChartData}
                  margin={{ top: 10, right: 14, left: 6, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="year"
                    tick={{ fontSize: 11, fill: '#64748B' }}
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
                          <div className="font-bold text-slate-900">{d.year}</div>
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-500">סך הפקדות:</span>
                            <span className="font-semibold">{formatILS(d.deposits)}</span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-500">רווח נטו:</span>
                            <span className="font-semibold text-emerald-700">
                              {formatILS(d.profit, true)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-4 pt-1 border-t border-slate-100">
                            <span className="font-bold">שווי נטו:</span>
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
                    fillOpacity={0.65}
                  />
                  <Area
                    type="monotone"
                    dataKey="profit"
                    stackId="1"
                    stroke="#059669"
                    fill="#10B981"
                    fillOpacity={0.45}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}

          {chartView === 'risk' && (
            <div className="h-72 sm:h-80 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={riskFanData}
                  margin={{ top: 10, right: 14, left: 6, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="year"
                    tick={{ fontSize: 11, fill: '#64748B' }}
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
                    strokeWidth={2.75}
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
          )}

          {chartView === 'table' && (
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-xs text-right border-collapse tabular-nums">
                <thead className="sticky top-0 bg-slate-50">
                  <tr className="text-slate-600 border-b border-slate-200">
                    <th className="py-2.5 px-3 font-bold">שנה</th>
                    <th className="py-2.5 px-3 font-bold">סך הפקדות</th>
                    <th className="py-2.5 px-3 font-bold">יתרה ברוטו</th>
                    <th className="py-2.5 px-3 font-bold">מס משוער</th>
                    <th className="py-2.5 px-3 font-bold">נטו (נומינלי)</th>
                    <th className="py-2.5 px-3 font-bold">נטו (ריאלי)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summary.years.map((row) => (
                    <tr key={row.year} className="hover:bg-slate-50/70">
                      <td className="py-2 px-3 font-bold text-slate-800">שנה {row.year}</td>
                      <td className="py-2 px-3 text-slate-700">{formatILS(row.cumulativeDeposited)}</td>
                      <td className="py-2 px-3 text-slate-800">{formatILS(row.grossBalance)}</td>
                      <td className="py-2 px-3 text-rose-600">{formatILS(row.estimatedTaxAtExit)}</td>
                      <td className="py-2 px-3 font-bold text-indigo-700">{formatILS(row.netBalanceNominal)}</td>
                      <td className="py-2 px-3 text-slate-600">{formatILS(row.netBalanceReal)}</td>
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
