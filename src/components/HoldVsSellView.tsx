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
import { Sparkles } from 'lucide-react';
import {
  HoldHorizonYears,
  HoldVsSellSummary,
  RISK_PROFILES,
  RiskProfileId,
} from '../types/simulator';
import { DEFAULT_RE_MARKET_BENCHMARKS_2026 } from '../config/israeliBenchmarks';
import { deflateToToday, formatCompactILS, formatILS } from '../utils/formatters';
import { ResetDefaultButton } from './ResetDefaultButton';
import { SliderInput } from './SliderInput';
import { ChartScrubBar, useIsMobileViewport } from './ChartScrubBar';

interface HoldVsSellViewProps {
  holdSummary: HoldVsSellSummary;
  constructionYears: number;
  rentGrowthRate: number;
  selectedHorizon: HoldHorizonYears;
  onRentGrowthChange: (val: number) => void;
  onHorizonChange: (val: HoldHorizonYears) => void;
  stockTrackId: RiskProfileId;
  stockAnnualReturn: number;
  showRealValues: boolean;
  annualInflation: number;
}

export const HoldVsSellView: React.FC<HoldVsSellViewProps> = ({
  holdSummary,
  constructionYears,
  rentGrowthRate,
  selectedHorizon,
  onRentGrowthChange,
  onHorizonChange,
  stockTrackId,
  stockAnnualReturn,
  showRealValues,
  annualInflation,
}) => {
  const [inspectedYear, setInspectedYear] = useState<string | null>(null);
  const isMobile = useIsMobileViewport();
  const trackLabel =
    RISK_PROFILES.find((p) => p.id === stockTrackId)?.shortLabel ?? 'שוק ההון';
  const defl = (val: number, yrsFromHandover: number) =>
    deflateToToday(val, yrsFromHandover + constructionYears, annualInflation, showRealValues);

  const sel = holdSummary.selectedHorizonRow;
  const diff = defl(sel.differenceHoldMinusSell, sel.yearsFromHandover);
  const holdLeads = diff >= 0;

  const chartData = holdSummary.chartPoints.map((pt) => ({
    ...pt,
    holdNetWealth: Math.round(defl(pt.holdNetWealth, pt.yearFromHandover)),
    sellAndInvestNetWealth: Math.round(defl(pt.sellAndInvestNetWealth, pt.yearFromHandover)),
    monthlyRent: Math.round(defl(pt.monthlyRent, pt.yearFromHandover)),
    monthlyMortgageAndIns: Math.round(defl(pt.monthlyMortgageAndIns, pt.yearFromHandover)),
  }));

  const horizons: { val: HoldHorizonYears; label: string }[] = [
    { val: 10, label: '10 שנים' },
    { val: 15, label: '15 שנים' },
    { val: 20, label: '20 שנים' },
    { val: 30, label: 'סיום משכנתא (30)' },
  ];

  const crossoverText = holdSummary.cashFlowCrossoverYear
    ? `השכירות צפויה לכסות את המשכנתא בשנת ${holdSummary.cashFlowCrossoverYear}`
    : 'השכירות צפויה לכסות את המשכנתא רק לאחר סילוק ההלוואה';

  return (
    <div className="space-y-5">
      {/* Compact Controls Inside View */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/70 items-center">
        <SliderInput
          label="קצב עליית שכירות שנתי"
          value={rentGrowthRate}
          onChange={onRentGrowthChange}
          min={0}
          max={6}
          step={0.25}
          unit="%"
          compact
          resetControl={
            <ResetDefaultButton
              isModified={Math.abs(rentGrowthRate - DEFAULT_RE_MARKET_BENCHMARKS_2026.holdRentGrowthRate) > 1e-6}
              onReset={() => onRentGrowthChange(DEFAULT_RE_MARKET_BENCHMARKS_2026.holdRentGrowthRate)}
              tooltip={`איפוס לדיפולט (${DEFAULT_RE_MARKET_BENCHMARKS_2026.holdRentGrowthRate}%)`}
              compact
            />
          }
        />
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 block">
            אופק השוואה (שנים מהמסירה)
          </label>
          <div className="flex flex-wrap gap-1.5">
            {horizons.map((h) => (
              <button
                key={h.val}
                type="button"
                onClick={() => onHorizonChange(h.val)}
                className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                  selectedHorizon === h.val
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {h.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Dynamic 1-Line Plain-Hebrew Insight */}
      <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-200/70 text-xs text-slate-800 leading-relaxed tabular-nums">
        <Sparkles className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
        <span>
          <strong>שורה תחתונה ({sel.label}):</strong> {crossoverText} — ואם תמכור במועד החוקי
          ותשקיע ב-<strong>{trackLabel}</strong> ({stockAnnualReturn}% לשנה),{' '}
          {holdLeads ? (
            <>
              המשך החזקת הדירה מוביל ב-
              <strong className="text-emerald-700">{formatILS(Math.abs(diff))}</strong>.
            </>
          ) : (
            <>
              מכירה והשקעה בשוק ההון מובילה ב-
              <strong className="text-indigo-700">{formatILS(Math.abs(diff))}</strong>.
            </>
          )}
        </span>
      </div>

      {/* Dual-Line Chart: Hold Apartment vs. Sell & Invest in Capital Market */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-4 font-semibold">
            <span className="inline-flex items-center gap-1.5 text-indigo-700">
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" />
              המשך החזקת הדירה
            </span>
            <span className="inline-flex items-center gap-1.5 text-emerald-700">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              מכירה מיד + השקעה בשוק ההון
            </span>
          </div>
          {holdSummary.cashFlowCrossoverYear && (
            <span className="text-[11px] text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full font-semibold tabular-nums">
              איזון תזרימי (שכירות ≥ משכנתא): {holdSummary.cashFlowCrossoverYear}
            </span>
          )}
        </div>

        {(() => {
          const inspected =
            inspectedYear !== null
              ? (chartData.find((d) => d.label === inspectedYear) ?? null)
              : null;
          if (!inspected) {
            return (
              <ChartScrubBar
                hasSelection={false}
                onClear={() => setInspectedYear(null)}
                hint="גע או גרור על הגרף כדי לבדוק כל שנה"
              />
            );
          }
          const dDiff = inspected.holdNetWealth - inspected.sellAndInvestNetWealth;
          return (
            <ChartScrubBar hasSelection={true} onClear={() => setInspectedYear(null)}>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">
                    שנת {inspected.calendarYear} (שנה {inspected.yearFromHandover})
                  </span>
                  <span className={`text-[11px] font-extrabold ${dDiff >= 0 ? 'text-indigo-700' : 'text-emerald-700'}`}>
                    {dDiff >= 0 ? 'יתרון להחזקה:' : 'יתרון למכירה:'} {formatILS(Math.abs(dDiff))}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px]">
                  <span className="text-indigo-700">
                    המשך החזקה: <strong>{formatILS(inspected.holdNetWealth, true)}</strong>
                  </span>
                  <span className="text-emerald-700">
                    מכירה + שוק ההון: <strong>{formatILS(inspected.sellAndInvestNetWealth, true)}</strong>
                  </span>
                </div>
              </div>
            </ChartScrubBar>
          );
        })()}

        <div className="h-[300px] sm:h-72 w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={chartData}
              margin={{ top: 14, right: isMobile ? 6 : 20, left: isMobile ? 0 : 6, bottom: 6 }}
              onMouseMove={(state) => {
                if (!isMobile) return;
                const idx = state?.activeTooltipIndex;
                if (typeof idx === 'number' && chartData[idx]) {
                  setInspectedYear(chartData[idx].label);
                }
              }}
              onClick={(state) => {
                if (!isMobile) return;
                const idx = state?.activeTooltipIndex;
                if (typeof idx === 'number' && chartData[idx]) {
                  setInspectedYear(chartData[idx].label);
                }
              }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" strokeOpacity={0.7} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#64748B' }}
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
                  const dDiff = d.holdNetWealth - d.sellAndInvestNetWealth;
                  return (
                    <div
                      dir="rtl"
                      className="pointer-events-none bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl shadow-md p-2.5 text-xs space-y-1 tabular-nums max-w-[235px]"
                    >
                      <div className="font-bold text-slate-900 border-b border-slate-100 pb-1">
                        שנת {d.calendarYear} (שנה {d.yearFromHandover} מהמסירה)
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="inline-flex items-center gap-1.5 text-slate-600">
                          <span className="w-2 h-2 rounded-full bg-indigo-600 shrink-0" />
                          המשך החזקה:
                        </span>
                        <span className="font-bold text-indigo-700">{formatILS(d.holdNetWealth, true)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="inline-flex items-center gap-1.5 text-slate-600">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                          מכירה + שוק ההון:
                        </span>
                        <span className="font-bold text-emerald-700">{formatILS(d.sellAndInvestNetWealth, true)}</span>
                      </div>
                      <div className="flex justify-between gap-3 pt-1 border-t border-slate-100 text-[11px] text-slate-600">
                        <span>{dDiff >= 0 ? 'יתרון להחזקה:' : 'יתרון למכירה:'}</span>
                        <span className={`font-extrabold ${dDiff >= 0 ? 'text-indigo-700' : 'text-emerald-700'}`}>
                          {formatILS(Math.abs(dDiff))}
                        </span>
                      </div>
                      <div className="flex justify-between gap-3 text-[10px] text-slate-500">
                        <span>שכירות / משכנתא:</span>
                        <span>
                          {formatILS(d.monthlyRent)} / {formatILS(d.monthlyMortgageAndIns)}
                        </span>
                      </div>
                    </div>
                  );
                }}
              />
              <ReferenceLine
                x={String(holdSummary.legalExitYear)}
                stroke="#64748B"
                strokeDasharray="3 3"
                label={{
                  value: 'מועד מכירה',
                  position: 'insideTopLeft',
                  fill: '#475569',
                  fontSize: 10,
                }}
              />
              {holdSummary.cashFlowCrossoverYear &&
                holdSummary.cashFlowCrossoverYear <=
                  holdSummary.chartPoints[holdSummary.chartPoints.length - 1]?.calendarYear && (
                  <ReferenceLine
                    x={String(holdSummary.cashFlowCrossoverYear)}
                    stroke="#10B981"
                    strokeDasharray="3 3"
                    label={{
                      value: 'איזון תזרימי',
                      position: 'insideBottomRight',
                      fill: '#059669',
                      fontSize: 10,
                    }}
                  />
                )}
              <Line
                type="monotone"
                dataKey="holdNetWealth"
                stroke="#4F46E5"
                strokeWidth={2.5}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="sellAndInvestNetWealth"
                stroke="#10B981"
                strokeWidth={2.5}
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Compact Multi-Horizon Comparison Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-[11px] text-right border-collapse tabular-nums whitespace-nowrap">
          <thead>
            <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <th className="py-2.5 px-2.5 font-bold">אופק</th>
              <th className="py-2.5 px-2.5 font-bold">שווי נכס</th>
              <th className="py-2.5 px-2.5 font-bold">יתרת משכנתא</th>
              <th className="py-2.5 px-2.5 font-bold">שכירות חודשית</th>
              <th className="py-2.5 px-2.5 font-bold">פער / עודף חודשי</th>
              <th className="py-2.5 px-2.5 font-bold text-indigo-800">רווח מצטבר (החזקה)</th>
              <th className="py-2.5 px-2.5 font-bold text-emerald-800">מכירה מיד + שוק ההון</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {holdSummary.rows.map((r) => {
              const deflRow = (v: number) =>
                deflateToToday(v, r.totalYearsFromStart, annualInflation, showRealValues);
              return (
                <tr
                  key={r.key}
                  className={
                    r.key === sel.key ? 'bg-indigo-50/40 font-semibold' : 'hover:bg-slate-50/70'
                  }
                >
                  <td className="py-2 px-2.5 font-bold text-slate-800">{r.label}</td>
                  <td className="py-2 px-2.5 text-slate-800">
                    {formatCompactILS(deflRow(r.propertyValue))}
                  </td>
                  <td className="py-2 px-2.5 text-slate-600">
                    {r.remainingMortgage > 100
                      ? formatCompactILS(deflRow(r.remainingMortgage))
                      : '0 ₪ (סולקה)'}
                  </td>
                  <td className="py-2 px-2.5 text-slate-800">
                    {formatILS(deflRow(r.monthlyRentAtHorizon))}
                  </td>
                  <td
                    className={`py-2 px-2.5 font-semibold ${
                      r.monthlyNetCashFlowAtHorizon >= 0 ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {formatILS(deflRow(r.monthlyNetCashFlowAtHorizon), true)}
                  </td>
                  <td className="py-2 px-2.5 font-bold text-indigo-700">
                    {formatILS(deflRow(r.cumulativeHoldNetProfit), true)}
                  </td>
                  <td className="py-2 px-2.5 font-bold text-emerald-700">
                    {formatILS(deflRow(r.sellAndInvestNetProfit), true)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
