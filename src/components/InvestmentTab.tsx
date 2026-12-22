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
  ReferenceLine,
} from 'recharts';
import { Landmark, HelpCircle, Info, Plus, Trash2, Sparkles } from 'lucide-react';
import {
  DepositStepUpRule,
  InvestmentInputs,
  InvestmentSummary,
  RISK_PROFILES,
  RiskProfileId,
  TaxTrack,
} from '../types/simulator';
import { formatCompactILS, formatILS, formatPercent } from '../utils/formatters';
import { SliderInput } from './SliderInput';
import { AccordionSection } from './AccordionSection';
import { MethodologyDrawer } from './MethodologyDrawer';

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
  const [hoveredTrackId, setHoveredTrackId] = useState<RiskProfileId | null>(null);

  const activePreset = RISK_PROFILES.find((p) => p.id === inputs.riskProfile);
  const stepUps = inputs.depositStepUps ?? [];

  const update = <K extends keyof InvestmentInputs>(key: K, val: InvestmentInputs[K]) => {
    const next = { ...inputs, [key]: val };
    if (
      key === 'expectedAnnualReturn' ||
      key === 'volatilityRange' ||
      key === 'annualManagementFee'
    ) {
      next.riskProfile = 'custom';
    }
    onChange(next);
  };

  const addStepUpRule = () => {
    const nextYear = Math.min(inputs.horizonYears, Math.max(2, stepUps.length + 2));
    const newRule: DepositStepUpRule = {
      id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timingType: 'year',
      timingValue: nextYear,
      mode: 'add',
      amount: 1_000,
    };
    onChange({ ...inputs, depositStepUps: [...stepUps, newRule] });
  };

  const updateStepUpRule = (id: string, patch: Partial<DepositStepUpRule>) => {
    onChange({
      ...inputs,
      depositStepUps: stepUps.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  };

  const deleteStepUpRule = (id: string) => {
    onChange({
      ...inputs,
      depositStepUps: stepUps.filter((r) => r.id !== id),
    });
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
        annualManagementFee: preset.managementFee,
        taxTrack: preset.defaultTaxTrack,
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
      yearNum: y.year,
      deposits: Math.round(deposits),
      profit: Math.round(profit),
      totalNet: Math.round(netVal),
      monthlyAtYearEnd: Math.round(y.monthlyContributionAtYearEnd),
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
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* RIGHT COLUMN: Controls (40%) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-5 space-y-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-slate-900">תוכנית חיסכון והשקעה</h2>
                <p className="text-xs text-slate-500">מסלולי השקעה ישראליים (גמל-נט נוב׳ 2026)</p>
              </div>
              {inputs.riskProfile === 'custom' && (
                <span className="px-2.5 py-0.5 text-[11px] font-semibold rounded-full bg-indigo-50 text-indigo-700">
                  מותאם אישית
                </span>
              )}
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
              label="הפקדה חודשית התחלתית"
              value={inputs.monthlyContribution}
              onChange={(v) => update('monthlyContribution', v)}
              min={0}
              max={25_000}
              step={250}
              unit="₪"
            />

            {/* Part 1: Flexible Multi-Period Deposit Increases & Annual Escalator */}
            <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/70 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">
                  מדרגות הגדלת הפקדה חודשית
                </span>
                <button
                  type="button"
                  onClick={addStepUpRule}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>הוסף הגדלת הפקדה עתידית</span>
                </button>
              </div>

              {stepUps.length > 0 && (
                <div className="space-y-2">
                  {stepUps.map((rule) => (
                    <div
                      key={rule.id}
                      className="p-2.5 rounded-xl bg-white border border-slate-200/80 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-slate-500">החל מ:</span>
                          <select
                            value={rule.timingType}
                            onChange={(e) =>
                              updateStepUpRule(rule.id, {
                                timingType: e.target.value as 'year' | 'month',
                                timingValue: e.target.value === 'year' ? 2 : 13,
                              })
                            }
                            className="text-[11px] font-semibold border border-slate-200 rounded-lg px-1.5 py-1 bg-slate-50"
                          >
                            <option value="year">שנה</option>
                            <option value="month">חודש</option>
                          </select>
                          <input
                            type="number"
                            min={1}
                            max={rule.timingType === 'year' ? inputs.horizonYears : inputs.horizonYears * 12}
                            value={rule.timingValue}
                            onChange={(e) =>
                              updateStepUpRule(rule.id, {
                                timingValue: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                            className="w-14 text-[11px] font-bold text-center border border-slate-200 rounded-lg py-1 tabular-nums"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={() => deleteStepUpRule(rule.id)}
                          aria-label="מחק מדרגת הפקדה"
                          className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 rounded-lg shrink-0">
                          <button
                            type="button"
                            onClick={() => updateStepUpRule(rule.id, { mode: 'add' })}
                            className={`px-2 py-1 text-[11px] font-semibold rounded-md ${
                              rule.mode === 'add'
                                ? 'bg-white text-indigo-700 shadow-2xs'
                                : 'text-slate-600'
                            }`}
                          >
                            תוספת (+₪)
                          </button>
                          <button
                            type="button"
                            onClick={() => updateStepUpRule(rule.id, { mode: 'set' })}
                            className={`px-2 py-1 text-[11px] font-semibold rounded-md ${
                              rule.mode === 'set'
                                ? 'bg-white text-indigo-700 shadow-2xs'
                                : 'text-slate-600'
                            }`}
                          >
                            קבע סכום (=₪)
                          </button>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              updateStepUpRule(rule.id, {
                                amount: Math.max(0, rule.amount - 250),
                              })
                            }
                            className="w-6 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min={0}
                            step={250}
                            value={rule.amount}
                            onChange={(e) =>
                              updateStepUpRule(rule.id, {
                                amount: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-20 text-xs font-bold text-left px-2 py-1 border border-slate-200 rounded-lg tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateStepUpRule(rule.id, { amount: rule.amount + 250 })
                            }
                            className="w-6 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <SliderInput
                label="הגדלה שנתית אוטומטית באחוזים"
                value={inputs.annualEscalatorPercent}
                onChange={(v) => update('annualEscalatorPercent', v)}
                min={0}
                max={10}
                step={0.5}
                unit="%"
                compact
                tooltip="מגדיל אוטומטית את ההפקדה החודשית בכל 12 חודשים (למשל בהתאמה לעליית שכר)."
              />
            </div>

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

            {/* 9 Israeli Investment Tracks Selector */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <label className="text-[13px] sm:text-sm font-semibold text-slate-700 block">
                מסלול השקעה (בנצ׳מרק ישראל, דצמ׳ 2026)
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {RISK_PROFILES.map((profile) => {
                  const active = inputs.riskProfile === profile.id;
                  const isCustom = profile.id === 'custom';
                  return (
                    <div
                      key={profile.id}
                      className={`relative rounded-xl border transition-all ${
                        isCustom ? 'sm:col-span-2' : ''
                      } ${
                        active
                          ? 'bg-indigo-50/75 border-indigo-400 shadow-2xs'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => selectRiskProfile(profile.id)}
                        className="w-full text-right p-2.5 pl-8 focus:outline-none"
                      >
                        <div className="text-xs font-bold text-slate-900 leading-snug">
                          {profile.shortLabel}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                          {isCustom
                            ? 'עריכה חופשית של תשואה, עמלות ומס'
                            : `${profile.returnRate}% לשנה • ד"נ ${profile.managementFee}%`}
                        </div>
                      </button>

                      <button
                        type="button"
                        aria-label={`מקור נתונים - ${profile.label}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setHoveredTrackId((prev) => (prev === profile.id ? null : profile.id));
                        }}
                        onMouseEnter={() => setHoveredTrackId(profile.id)}
                        onMouseLeave={() => setHoveredTrackId(null)}
                        className="absolute top-2.5 left-2 p-1 text-slate-400 hover:text-indigo-600 transition-colors"
                      >
                        <HelpCircle className="w-3.5 h-3.5" />
                      </button>

                      {hoveredTrackId === profile.id && (
                        <div className="absolute z-40 bottom-full right-0 mb-1.5 w-64 p-2.5 rounded-xl bg-slate-900 text-slate-100 text-[11px] leading-relaxed shadow-xl pointer-events-none">
                          <div className="font-bold text-white mb-0.5">{profile.label}</div>
                          <div>{profile.basisTooltip}</div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {activePreset?.taxNote && (
                <div className="flex items-start gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px] text-slate-700 leading-relaxed">
                  <Info className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
                  <span>{activePreset.taxNote}</span>
                </div>
              )}
            </div>

            <SliderInput
              label="תשואה שנתית ממוצעת צפויה"
              value={inputs.expectedAnnualReturn}
              onChange={(v) => update('expectedAnnualReturn', v)}
              min={0}
              max={18}
              step={0.1}
              unit="%"
            />
          </div>

          {/* Closed Accordion by Default: Tax, Inflation, Fees */}
          <AccordionSection
            title="הגדרות מס, אינפלציה ודמי ניהול"
            subtitle="מס רווחי הון, עמלות ותצוגה ריאלית"
            icon={<Landmark className="w-4 h-4" />}
            defaultOpen={false}
            summaryPill={`${taxShortLabel} | ${inputs.annualManagementFee}% דמי ניהול`}
          >
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 block">
                מסלול מיסוי ישראלי
              </label>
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

            <div className="pt-1">
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                תצוגת ערכים
              </label>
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

        {/* LEFT COLUMN: Sticky Dashboard (60%) */}
        <div
          ref={chartsSectionRef}
          className="lg:col-span-7 space-y-5 lg:sticky lg:top-20"
        >
          {/* TIER 1: Hero Card + Live Deposit Increase Impact Insight */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-6 space-y-3.5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-slate-500">
                  שווי תיק נטו בכיס אחרי מס ({inputs.horizonYears} שנים • {activePreset?.shortLabel})
                </div>
                <div className="text-3xl sm:text-4xl font-extrabold text-indigo-700 tabular-nums tracking-tight mt-1">
                  {formatILS(displayNetFinal)}
                </div>
                <p className="text-xs sm:text-sm text-slate-500 mt-1.5 tabular-nums">
                  כולל{' '}
                  <strong className="text-emerald-700">{formatILS(displayNetProfit, true)}</strong>{' '}
                  רווח מריבית דריבית ({formatPercent(summary.compoundingSharePercent)} מהתיק)
                </p>
              </div>
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 tabular-nums">
                {inputs.showRealValues
                  ? `נומינלי: ${formatCompactILS(summary.netFinalBalanceNominal)}`
                  : `ריאלי: ${formatCompactILS(summary.netFinalBalanceReal)}`}
              </span>
            </div>

            {summary.increaseImpact.hasIncreases && (
              <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200/80 text-xs text-emerald-900 tabular-nums">
                <Sparkles className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  הגדלת ההפקדות הוסיפה{' '}
                  <strong>{formatILS(summary.increaseImpact.extraDeposited)}</strong> להפקדות
                  והניבה עוד <strong>{formatILS(summary.increaseImpact.extraNetProfit)}</strong> רווח
                  נקי (סה&quot;כ תוספת של{' '}
                  <strong>{formatILS(summary.increaseImpact.totalExtraWealth)}</strong> בתיק).
                </span>
              </div>
            )}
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

          {/* Visualization Card */}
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
                    margin={{ top: 14, right: 14, left: 6, bottom: 5 }}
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
                              <span className="text-slate-500">הפקדה חודשית:</span>
                              <span className="font-semibold">{formatILS(d.monthlyAtYearEnd)}</span>
                            </div>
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
                    {summary.increaseImpact.stepUpYears.map((yr) => (
                      <ReferenceLine
                        key={yr}
                        x={`שנה ${yr}`}
                        stroke="#4F46E5"
                        strokeDasharray="3 3"
                        label={{
                          value: 'הגדלת הפקדה',
                          position: 'insideTopRight',
                          fill: '#4338CA',
                          fontSize: 10,
                        }}
                      />
                    ))}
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
                <table className="w-full text-xs text-right border-collapse tabular-nums whitespace-nowrap">
                  <thead className="sticky top-0 bg-slate-50">
                    <tr className="text-slate-600 border-b border-slate-200">
                      <th className="py-2.5 px-2.5 font-bold">שנה</th>
                      <th className="py-2.5 px-2.5 font-bold">הפקדה שנתית</th>
                      <th className="py-2.5 px-2.5 font-bold">סך הפקדות</th>
                      <th className="py-2.5 px-2.5 font-bold">יתרה ברוטו</th>
                      <th className="py-2.5 px-2.5 font-bold">מס משוער</th>
                      <th className="py-2.5 px-2.5 font-bold">נטו (נומינלי)</th>
                      <th className="py-2.5 px-2.5 font-bold">נטו (ריאלי)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {summary.years.map((row) => (
                      <tr key={row.year} className="hover:bg-slate-50/70">
                        <td className="py-2 px-2.5 font-bold text-slate-800">שנה {row.year}</td>
                        <td className="py-2 px-2.5 text-slate-600">
                          {formatILS(row.annualDeposits)}
                        </td>
                        <td className="py-2 px-2.5 text-slate-700">
                          {formatILS(row.cumulativeDeposited)}
                        </td>
                        <td className="py-2 px-2.5 text-slate-800">
                          {formatILS(row.grossBalance)}
                        </td>
                        <td className="py-2 px-2.5 text-rose-600">
                          {formatILS(row.estimatedTaxAtExit)}
                        </td>
                        <td className="py-2 px-2.5 font-bold text-indigo-700">
                          {formatILS(row.netBalanceNominal)}
                        </td>
                        <td className="py-2 px-2.5 text-slate-600">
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

      <MethodologyDrawer />
    </div>
  );
};
