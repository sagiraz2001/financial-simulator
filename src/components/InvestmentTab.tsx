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
import { Landmark, HelpCircle, Info, Plus, Trash2, Sparkles, AlertTriangle, RotateCcw } from 'lucide-react';
import {
  DepositStepUpRule,
  InvestmentChartView,
  InvestmentInputs,
  InvestmentSummary,
  RISK_PROFILES,
  RiskProfileId,
  TaxTrack,
} from '../types/simulator';
import {
  getRiskProfileDefaults,
  ISRAELI_CAPITAL_GAINS_TAX,
  ISRAELI_MACRO,
} from '../config/israeliBenchmarks';
import { deflateToToday, formatCompactILS, formatILS, formatPercent } from '../utils/formatters';
import { SliderInput } from './SliderInput';
import { AccordionSection } from './AccordionSection';
import { MethodologyDrawer } from './MethodologyDrawer';
import { DeductionReceiptLine, NetProfitDisclaimer } from './NetProfitDisclaimer';
import { ResetDefaultButton } from './ResetDefaultButton';
import { ChartScrubBar, useIsMobileViewport } from './ChartScrubBar';

interface InvestmentTabProps {
  inputs: InvestmentInputs;
  summary: InvestmentSummary;
  showRealValues: boolean;
  onChange: (updated: InvestmentInputs) => void;
  chartsSectionRef?: React.RefObject<HTMLDivElement | null>;
  chartView?: InvestmentChartView;
  onChartViewChange?: (view: InvestmentChartView) => void;
}

type InvChartView = InvestmentChartView;

export const InvestmentTab: React.FC<InvestmentTabProps> = ({
  inputs,
  summary,
  showRealValues,
  onChange,
  chartsSectionRef,
  chartView: controlledChartView,
  onChartViewChange,
}) => {
  const [localChartView, setLocalChartView] = useState<InvChartView>('growth');
  const chartView = controlledChartView ?? localChartView;
  const setChartView = (v: InvChartView) => {
    setLocalChartView(v);
    onChartViewChange?.(v);
  };
  const [hoveredTrackId, setHoveredTrackId] = useState<RiskProfileId | null>(null);
  const [inspectedYear, setInspectedYear] = useState<string | null>(null);
  const isMobile = useIsMobileViewport();

  const coreTracks = RISK_PROFILES.filter((p) => p.tier === 'core');
  const secondaryTracks = RISK_PROFILES.filter((p) => p.tier === 'secondary');
  const activePreset = RISK_PROFILES.find((p) => p.id === inputs.riskProfile);
  const trackDefaults = getRiskProfileDefaults(inputs.riskProfile);
  const isSecondaryActive = secondaryTracks.some((p) => p.id === inputs.riskProfile);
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

  const resetTrackAndTaxDefaults = () => {
    onChange({
      ...inputs,
      expectedAnnualReturn: trackDefaults.returnRate,
      volatilityRange: trackDefaults.volatility,
      annualManagementFee: trackDefaults.managementFee,
      tradingFeePercent: ISRAELI_CAPITAL_GAINS_TAX.defaultTradingFeePercent,
      annualInflation: ISRAELI_MACRO.defaultInflationPercent,
      taxTrack: trackDefaults.defaultTaxTrack,
      customTaxRateEnabled: false,
      customTaxRatePercent: 25,
      customTaxIsReal: true,
    });
  };

  const addStepUpRule = () => {
    const nextYear = Math.min(inputs.horizonYears, Math.max(1, Math.min(inputs.horizonYears, stepUps.length + 2)));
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
        customTaxRateEnabled: false,
      });
    }
  };

  const displayNetFinal = showRealValues
    ? summary.netFinalBalanceReal
    : summary.netFinalBalanceNominal;
  const displayNetProfit = showRealValues
    ? summary.netProfitReal
    : summary.netProfitNominal;

  const deflEnd = (val: number) =>
    deflateToToday(val, inputs.horizonYears, inputs.annualInflation, showRealValues);

  const taxShortLabel = inputs.customTaxRateEnabled
    ? `${inputs.customTaxRatePercent}% ${inputs.customTaxIsReal ? 'ריאלי' : 'נומינלי'}`
    : inputs.taxTrack === 'real25'
      ? '25% ריאלי'
      : inputs.taxTrack === 'nominal15'
        ? '15% נומינלי'
        : 'פטור ממס';

  const rawMgmtDisp = Math.round(deflEnd(summary.managementFeeDrag));
  const rawTradingDisp = summary.tradingFeesPaid > 0 ? Math.round(deflEnd(summary.tradingFeeDrag)) : 0;
  const rawTaxDisp = Math.round(deflEnd(summary.estimatedTaxAtExit));
  const totalFeeAndTaxRounded = Math.round(deflEnd(summary.deductions.totalFeeAndTaxDeductions));
  const feeRoundingDelta = totalFeeAndTaxRounded - (rawMgmtDisp + rawTradingDisp + rawTaxDisp);
  const mgmtDisp =
    Math.abs(feeRoundingDelta) <= 2 ? Math.max(0, rawMgmtDisp + feeRoundingDelta) : rawMgmtDisp;

  const deductionLines: DeductionReceiptLine[] = [
    {
      label: `דמי ניהול מצבירה (${inputs.annualManagementFee}% לשנה)`,
      amount: mgmtDisp,
      sublabel: `עלות מצטברת מול 0% ד"נ • ישיר ${formatILS(deflEnd(summary.managementFeesPaid))}`,
    },
    ...(summary.tradingFeesPaid > 0
      ? [
          {
            label: `עמלות קנייה/מכירה (${inputs.tradingFeePercent || 0}%)`,
            amount: rawTradingDisp,
            sublabel: `עמלות ישירות ${formatILS(deflEnd(summary.tradingFeesPaid))}`,
          },
        ]
      : []),
    {
      label: 'מס רווחי הון בעת פדיון',
      amount: rawTaxDisp,
      sublabel: summary.deductions.taxTrackLabel,
    },
    {
      label: 'סה"כ דמי ניהול, עמלות ומס שנוכו',
      amount: totalFeeAndTaxRounded,
      emphasis: 'total',
    },
  ];

  const growthChartData = summary.years.map((y) => {
    const netVal = showRealValues ? y.netBalanceReal : y.netBalanceNominal;
    const inflDiv = Math.pow(1 + Math.max(-99.99, inputs.annualInflation) / 100, y.year);
    const depositsRaw = showRealValues ? y.cumulativeDeposited / inflDiv : y.cumulativeDeposited;
    const totalNetRounded = Math.round(netVal);
    const actualProfitRounded = Math.round(netVal - depositsRaw);
    const depositsRounded = totalNetRounded - actualProfitRounded;
    const profitRounded = Math.max(0, actualProfitRounded);
    const monthlyDisp = showRealValues
      ? y.monthlyContributionAtYearEnd / inflDiv
      : y.monthlyContributionAtYearEnd;
    return {
      year: `שנה ${y.year}`,
      yearNum: y.year,
      deposits: depositsRounded,
      profit: profitRounded,
      actualProfit: actualProfitRounded,
      totalNet: totalNetRounded,
      monthlyAtYearEnd: Math.round(monthlyDisp),
    };
  });

  const riskFanData = summary.years.map((y) => ({
    year: `שנה ${y.year}`,
    pessimistic: Math.round(
      showRealValues ? y.pessimisticNetReal : y.pessimisticNetNominal
    ),
    average: Math.round(showRealValues ? y.netBalanceReal : y.netBalanceNominal),
    optimistic: Math.round(
      showRealValues ? y.optimisticNetReal : y.optimisticNetNominal
    ),
  }));

  const quickHorizons = [5, 6, 10, 15, 20, 30];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* RIGHT COLUMN: Streamlined Controls (40%) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-5 space-y-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-slate-900">תוכנית חיסכון והשקעה</h2>
                <p className="text-xs text-slate-500">בנצ׳מרק ישראל (גמל-נט נוב׳ 2026)</p>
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
              label="הפקדה חודשית"
              value={inputs.monthlyContribution}
              onChange={(v) => update('monthlyContribution', v)}
              min={0}
              max={25_000}
              step={250}
              unit="₪"
            />

            {/* Simplified Shekel-Only Scheduled Deposit Step-Ups */}
            <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/70 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">
                  מדרגות הגדלת הפקדה בשקלים
                </span>
                <button
                  type="button"
                  onClick={addStepUpRule}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>הוסף הגדלת הפקדה</span>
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
                            onChange={(e) => {
                              const nextType = e.target.value as 'year' | 'month';
                              const maxVal =
                                nextType === 'year'
                                  ? Math.max(1, inputs.horizonYears)
                                  : Math.max(1, inputs.horizonYears * 12);
                              updateStepUpRule(rule.id, {
                                timingType: nextType,
                                timingValue: Math.min(maxVal, nextType === 'year' ? 2 : 13),
                              });
                            }}
                            className="text-[11px] font-semibold border border-slate-200 rounded-lg px-1.5 py-1 bg-slate-50"
                          >
                            <option value="year">שנה</option>
                            <option value="month">חודש</option>
                          </select>
                          <input
                            type="number"
                            min={1}
                            max={
                              rule.timingType === 'year'
                                ? inputs.horizonYears
                                : inputs.horizonYears * 12
                            }
                            value={rule.timingValue}
                            onChange={(e) => {
                              const maxVal =
                                rule.timingType === 'year'
                                  ? Math.max(1, inputs.horizonYears)
                                  : Math.max(1, inputs.horizonYears * 12);
                              updateStepUpRule(rule.id, {
                                timingValue: Math.min(maxVal, Math.max(1, Number(e.target.value) || 1)),
                              });
                            }}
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
                            onChange={(e) => {
                              const parsed = Number(e.target.value);
                              const safe = Number.isFinite(parsed)
                                ? Math.min(10_000_000, Math.max(0, parsed))
                                : 0;
                              updateStepUpRule(rule.id, { amount: safe });
                            }}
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

            {/* Streamlined 5 Core Track Cards + Secondary Dropdown */}
            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <label className="text-[13px] sm:text-sm font-semibold text-slate-700 block">
                מסלול השקעה
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {coreTracks.map((profile) => {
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
                            ? 'עריכה חופשית של תשואה, ד"נ ומס'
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

              {/* Compact Secondary Tracks Dropdown */}
              <select
                aria-label="מסלולים נוספים"
                value={isSecondaryActive ? inputs.riskProfile : ''}
                onChange={(e) => {
                  if (e.target.value) {
                    selectRiskProfile(e.target.value as RiskProfileId);
                  }
                }}
                className={`w-full text-xs font-semibold rounded-xl border px-3 py-2 transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500/25 ${
                  isSecondaryActive
                    ? 'bg-indigo-50/75 border-indigo-400 text-indigo-900'
                    : 'bg-slate-50/70 border-slate-200 text-slate-600'
                }`}
              >
                <option value="">מסלולים נוספים (אג&quot;ח / הלכה / נאסד&quot;ק)...</option>
                {secondaryTracks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label} — {t.returnRate}% לשנה (ד&quot;נ {t.managementFee}%)
                  </option>
                ))}
              </select>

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
              resetControl={
                <ResetDefaultButton
                  isModified={Math.abs(inputs.expectedAnnualReturn - trackDefaults.returnRate) > 1e-6}
                  onReset={() => onChange({ ...inputs, expectedAnnualReturn: trackDefaults.returnRate })}
                  tooltip={`איפוס לדיפולט (${trackDefaults.returnRate}%)`}
                />
              }
            />
          </div>

          {/* Closed Accordion: Advanced Tax, Inflation, Management Fees & Trading Fees */}
          <AccordionSection
            title="הגדרות מס, אינפלציה, דמי ניהול ועמלות"
            subtitle="מס רווחי הון בפדיון, דמי ניהול מצבירה, עמלות מסחר ואינפלציה"
            icon={<Landmark className="w-4 h-4" />}
            defaultOpen={false}
            summaryPill={`${taxShortLabel} | ${inputs.annualManagementFee}% ד"נ`}
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <label className="text-xs font-semibold text-slate-700">
                    מסלול מיסוי ישראלי בעת פדיון
                  </label>
                  <ResetDefaultButton
                    isModified={
                      inputs.customTaxRateEnabled ||
                      inputs.taxTrack !== trackDefaults.defaultTaxTrack
                    }
                    onReset={() =>
                      onChange({
                        ...inputs,
                        taxTrack: trackDefaults.defaultTaxTrack,
                        customTaxRateEnabled: false,
                        customTaxRatePercent: 25,
                        customTaxIsReal: true,
                      })
                    }
                    tooltip="איפוס לדיפולט (25% ריאלי)"
                    compact
                  />
                </div>
                <button
                  type="button"
                  onClick={() => update('customTaxRateEnabled', !inputs.customTaxRateEnabled)}
                  className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border transition-colors ${
                    inputs.customTaxRateEnabled
                      ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {inputs.customTaxRateEnabled ? 'חזור למסלולי חוק' : 'עריכה ידנית (%)'}
                </button>
              </div>

              {!inputs.customTaxRateEnabled ? (
                <div className="grid grid-cols-1 gap-1.5">
                  {(
                    [
                      { id: 'real25', label: 'מס רווחי הון ריאלי (25% — גמל להשקעה / ETF)' },
                      { id: 'nominal15', label: 'מס רווחי הון נומינלי (15% — פיקדון לא צמוד)' },
                      { id: 'exempt', label: 'פטור ממס (0% — קרן השתלמות לאחר 6 שנים)' },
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
              ) : (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <SliderInput
                    label="שיעור מס רווחי הון מותאם"
                    value={inputs.customTaxRatePercent}
                    onChange={(v) => update('customTaxRatePercent', Math.min(100, Math.max(0, v)))}
                    min={0}
                    max={50}
                    step={0.5}
                    unit="%"
                    compact
                  />
                  <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-200/70 rounded-lg">
                    <button
                      type="button"
                      onClick={() => update('customTaxIsReal', true)}
                      className={`py-1 text-[11px] font-semibold rounded-md ${
                        inputs.customTaxIsReal
                          ? 'bg-white text-indigo-700 shadow-2xs'
                          : 'text-slate-600'
                      }`}
                    >
                      ריאלי (מעל אינפלציה)
                    </button>
                    <button
                      type="button"
                      onClick={() => update('customTaxIsReal', false)}
                      className={`py-1 text-[11px] font-semibold rounded-md ${
                        !inputs.customTaxIsReal
                          ? 'bg-white text-indigo-700 shadow-2xs'
                          : 'text-slate-600'
                      }`}
                    >
                      נומינלי (מהשקל הראשון)
                    </button>
                  </div>
                </div>
              )}

              {summary.hishtalmutShortHorizonWarning && (
                <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 leading-relaxed">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>
                    <strong>שים לב (ותק קרן השתלמות):</strong> פטור מלא ממס רווחי הון בקרן השתלמות
                    דורש ותק של {ISRAELI_CAPITAL_GAINS_TAX.hishtalmutMinYearsForExemption} שנים
                    לפחות (נבחרה תקופה של {inputs.horizonYears} שנים).
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-1">
              <SliderInput
                label="דמי ניהול שנתיים מצבירה"
                value={inputs.annualManagementFee}
                onChange={(v) => update('annualManagementFee', Math.min(100, Math.max(0, v)))}
                min={0}
                max={2}
                step={0.05}
                unit="%"
                compact
                resetControl={
                  <ResetDefaultButton
                    isModified={
                      Math.abs(inputs.annualManagementFee - trackDefaults.managementFee) > 1e-6
                    }
                    onReset={() =>
                      onChange({ ...inputs, annualManagementFee: trackDefaults.managementFee })
                    }
                    tooltip={`איפוס לדיפולט (${trackDefaults.managementFee}%)`}
                    compact
                  />
                }
              />
              <div className="text-[11px] text-slate-500 tabular-nums px-1">
                עלות מצטברת מול 0% ד&quot;נ (כולל אובדן ריבית דריבית{showRealValues ? ' • ריאלי 2026' : ''}):{' '}
                <strong className="text-slate-700">{formatILS(deflEnd(summary.managementFeeDrag))}</strong>
              </div>
            </div>

            <SliderInput
              label="עמלות קנייה/מכירה (תיק מסחר עצמאי)"
              value={inputs.tradingFeePercent ?? 0}
              onChange={(v) => update('tradingFeePercent', Math.min(25, Math.max(0, v)))}
              min={0}
              max={1.5}
              step={0.05}
              unit="%"
              compact
              tooltip='ברירת מחדל 0% לקופת גמל להשקעה / פוליסת חיסכון. בתיק מסחר עצמאי ניתן להזין עמלת קנייה ומכירה (למשל 0.08%–0.1%).'
              resetControl={
                <ResetDefaultButton
                  isModified={
                    Math.abs(
                      (inputs.tradingFeePercent ?? 0) -
                        ISRAELI_CAPITAL_GAINS_TAX.defaultTradingFeePercent
                    ) > 1e-6
                  }
                  onReset={() =>
                    update('tradingFeePercent', ISRAELI_CAPITAL_GAINS_TAX.defaultTradingFeePercent)
                  }
                  tooltip={`איפוס לדיפולט (${ISRAELI_CAPITAL_GAINS_TAX.defaultTradingFeePercent}%)`}
                  compact
                />
              }
            />

            <SliderInput
              label="אינפלציה שנתית משוערת"
              value={inputs.annualInflation}
              onChange={(v) => update('annualInflation', Math.max(0, v))}
              min={0}
              max={6}
              step={0.1}
              unit="%"
              compact
              resetControl={
                <ResetDefaultButton
                  isModified={
                    Math.abs(inputs.annualInflation - ISRAELI_MACRO.defaultInflationPercent) > 1e-6
                  }
                  onReset={() =>
                    update('annualInflation', ISRAELI_MACRO.defaultInflationPercent)
                  }
                  tooltip={`איפוס לדיפולט (${ISRAELI_MACRO.defaultInflationPercent}%)`}
                  compact
                />
              }
            />

            <SliderInput
              label="טווח תנודתיות לתרחישים (±)"
              value={inputs.volatilityRange}
              onChange={(v) => update('volatilityRange', Math.max(0, v))}
              min={0}
              max={8}
              step={0.25}
              unit="%"
              compact
              resetControl={
                <ResetDefaultButton
                  isModified={Math.abs(inputs.volatilityRange - trackDefaults.volatility) > 1e-6}
                  onReset={() =>
                    onChange({ ...inputs, volatilityRange: trackDefaults.volatility })
                  }
                  tooltip={`איפוס לדיפולט (${trackDefaults.volatility}%)`}
                  compact
                />
              }
            />

            <div className="pt-2 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={resetTrackAndTaxDefaults}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:text-indigo-700 hover:bg-indigo-50/70 rounded-lg transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>איפוס נתוני מסלול ומיסוי לדיפולט</span>
              </button>
            </div>
          </AccordionSection>
        </div>

        {/* LEFT COLUMN: Sticky Dashboard (60%) */}
        <div
          ref={chartsSectionRef}
          className="lg:col-span-7 space-y-5 lg:sticky lg:top-20"
        >
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-6 space-y-3.5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-slate-500">
                  שווי תיק נטו בכיס אחרי מס ועמלות ({inputs.horizonYears} שנים • {activePreset?.shortLabel}
                  {showRealValues ? ' • ריאלי 2026' : ''})
                </div>
                <div className="text-3xl sm:text-4xl font-extrabold text-indigo-700 tabular-nums tracking-tight mt-1">
                  {formatILS(displayNetFinal)}
                </div>
                <p className="text-xs sm:text-sm text-slate-500 mt-1.5 tabular-nums">
                  רווח נקי אחרי כל הד&quot;נ והמיסים:{' '}
                  <strong className={displayNetProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                    {formatILS(displayNetProfit, true)}
                  </strong>{' '}
                  ({formatPercent(summary.compoundingSharePercent)} מהתיק)
                </p>
              </div>
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 tabular-nums">
                {showRealValues
                  ? `נומינלי: ${formatCompactILS(summary.netFinalBalanceNominal)}`
                  : `ריאלי 2026: ${formatCompactILS(summary.netFinalBalanceReal)}`}
              </span>
            </div>

            <NetProfitDisclaimer
              testId="tab2-net-disclaimer"
              summaryLine={`כולל ניכוי ${formatILS(deflEnd(summary.managementFeeDrag))} דמי ניהול מצטברים${
                summary.tradingFeesPaid > 0
                  ? `, ${formatILS(deflEnd(summary.tradingFeeDrag))} עמלות מסחר`
                  : ''
              } ו-${formatILS(deflEnd(summary.estimatedTaxAtExit))} מס רווחי הון בפדיון (${taxShortLabel}).`}
              lines={deductionLines}
              confirmationText="כל דמי הניהול, עמלות המסחר (אם הוזנו) ומס רווחי ההון לפי החוק בעת פדיון כבר נוכו מהרווח הנקי ומשווי התיק הסופי המוצגים למעלה."
            />

            {summary.hishtalmutShortHorizonWarning && (
              <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  <strong>הערת נזילות קרן השתלמות:</strong> משיכה פטורה ממס דורשת ותק של 6 שנים
                  לפחות (האופק הנבחר הוא {inputs.horizonYears} שנים).
                </span>
              </div>
            )}

            {summary.increaseImpact.hasIncreases && (() => {
              const extraDepSigned = deflEnd(summary.increaseImpact.extraDeposited);
              const extraProfSigned = deflEnd(summary.increaseImpact.extraNetProfit);
              const extraWealthSigned = deflEnd(summary.increaseImpact.totalExtraWealth);
              const isStepDown = extraDepSigned < -1;
              const isPositiveOutcome = extraProfSigned >= 0 && extraWealthSigned >= 0;
              return (
                <div
                  className={`flex items-start gap-2 px-3.5 py-2.5 rounded-xl border text-xs tabular-nums ${
                    isStepDown || !isPositiveOutcome
                      ? 'bg-amber-50/80 border-amber-200/80 text-amber-900'
                      : 'bg-emerald-50/80 border-emerald-200/80 text-emerald-900'
                  }`}
                >
                  <Sparkles
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      isStepDown || !isPositiveOutcome ? 'text-amber-600' : 'text-emerald-600'
                    }`}
                  />
                  <span>
                    {Math.abs(extraDepSigned) <= 1 ? (
                      <>
                        שינוי תזמון ההפקדות השפיע על הרווח הנקי ב-
                        <strong>{formatILS(extraProfSigned, true)}</strong> (השפעה על שווי התיק:{' '}
                        <strong>{formatILS(extraWealthSigned, true)}</strong>).
                      </>
                    ) : isStepDown ? (
                      <>
                        הפחתת ההפקדות הקטינה את ההפקדות ב-
                        <strong>{formatILS(Math.abs(extraDepSigned))}</strong>, השפעה על רווח נקי:{' '}
                        <strong>{formatILS(extraProfSigned, true)}</strong> (השפעה על התיק:{' '}
                        <strong>{formatILS(extraWealthSigned, true)}</strong>).
                      </>
                    ) : (
                      <>
                        הגדלת ההפקדות הוסיפה <strong>{formatILS(extraDepSigned)}</strong> להפקדות
                        {extraProfSigned >= 0 ? ' והניבה עוד ' : ' עם השפעת תשואה/עמלות של '}
                        <strong>{formatILS(extraProfSigned, true)}</strong> רווח נקי (סה&quot;כ
                        שינוי של <strong>{formatILS(extraWealthSigned, true)}</strong> בתיק).
                      </>
                    )}
                  </span>
                </div>
              );
            })()}
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div className="bg-white p-3 sm:p-4 rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <div className="text-[11px] sm:text-xs text-slate-500 font-medium">
                {showRealValues ? 'סה"כ הפקדות (ריאלי)' : 'סה"כ הפקדות'}
              </div>
              <div className="text-sm sm:text-xl font-extrabold text-slate-900 tabular-nums whitespace-nowrap mt-1">
                {formatILS(
                  showRealValues
                    ? Math.round(displayNetFinal) - Math.round(displayNetProfit)
                    : summary.totalDeposited
                )}
              </div>
            </div>

            <div className="bg-white p-3 sm:p-4 rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <div className="text-[11px] sm:text-xs text-slate-500 font-medium">רווח נקי אחרי מס</div>
              <div
                className={`text-sm sm:text-xl font-extrabold tabular-nums whitespace-nowrap mt-1 ${
                  displayNetProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {formatILS(displayNetProfit, true)}
              </div>
            </div>

            <div className="bg-white p-3 sm:p-4 rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <div className="text-[11px] sm:text-xs text-slate-500 font-medium">מס ועלות ד&quot;נ</div>
              <div className="text-sm sm:text-xl font-extrabold text-slate-900 tabular-nums whitespace-nowrap mt-1">
                {formatILS(deflEnd(summary.deductions.totalFeeAndTaxDeductions))}
              </div>
            </div>
          </div>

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
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 transition-all ${
                      chartView === v.id
                        ? 'bg-white text-indigo-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                    }`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            </div>

            {chartView === 'growth' && (
              <div className="space-y-3">
                {(() => {
                  const inspected =
                    inspectedYear !== null
                      ? (growthChartData.find((d) => d.year === inspectedYear) ?? null)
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
                  return (
                    <ChartScrubBar hasSelection={true} onClear={() => setInspectedYear(null)}>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">{inspected.year}</span>
                          <span className="text-[11px] font-extrabold text-indigo-700">
                            שווי נטו: {formatILS(inspected.totalNet)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px]">
                          <span className="text-slate-600">
                            הפקדות: <strong className="text-slate-800">{formatILS(inspected.deposits)}</strong>
                          </span>
                          <span className="text-slate-600">
                            רווח נטו:{' '}
                            <strong className={inspected.actualProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'}>
                              {formatILS(inspected.actualProfit, true)}
                            </strong>
                          </span>
                        </div>
                      </div>
                    </ChartScrubBar>
                  );
                })()}
                <div className="h-[320px] sm:h-80 w-full" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={growthChartData}
                      margin={{ top: 14, right: isMobile ? 6 : 14, left: isMobile ? 0 : 6, bottom: 5 }}
                      onMouseMove={(state) => {
                        if (!isMobile) return;
                        const idx = state?.activeTooltipIndex;
                        if (typeof idx === 'number' && growthChartData[idx]) {
                          setInspectedYear(growthChartData[idx].year);
                        }
                      }}
                      onClick={(state) => {
                        if (!isMobile) return;
                        const idx = state?.activeTooltipIndex;
                        if (typeof idx === 'number' && growthChartData[idx]) {
                          setInspectedYear(growthChartData[idx].year);
                        }
                      }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" strokeOpacity={0.7} vertical={false} />
                      <XAxis
                        dataKey="year"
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
                          return (
                            <div
                              dir="rtl"
                              className="pointer-events-none bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl shadow-md p-2.5 text-xs space-y-1 tabular-nums max-w-[235px]"
                            >
                              <div className="font-bold text-slate-900 border-b border-slate-100 pb-1">
                                {d.year}
                              </div>
                              <div className="flex justify-between gap-3">
                                <span className="text-slate-500">הפקדה חודשית:</span>
                                <span className="font-semibold text-slate-800">{formatILS(d.monthlyAtYearEnd)}</span>
                              </div>
                              <div className="flex items-center justify-between gap-3">
                                <span className="inline-flex items-center gap-1.5 text-slate-500">
                                  <span className="w-2 h-2 rounded-full bg-slate-400 shrink-0" />
                                  סך הפקדות:
                                </span>
                                <span className="font-semibold text-slate-800">{formatILS(d.deposits)}</span>
                              </div>
                              <div className="flex items-center justify-between gap-3">
                                <span className="inline-flex items-center gap-1.5 text-slate-500">
                                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                                  רווח נטו:
                                </span>
                                <span
                                  className={`font-semibold ${
                                    d.actualProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                                  }`}
                                >
                                  {formatILS(d.actualProfit, true)}
                                </span>
                              </div>
                              <div className="flex justify-between gap-3 pt-1 border-t border-slate-100">
                                <span className="font-bold text-slate-900">שווי נטו:</span>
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
                            value:
                              summary.increaseImpact.extraDeposited < 0
                                ? 'שינוי הפקדה'
                                : 'הגדלת הפקדה',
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
              </div>
            )}

            {chartView === 'risk' && (
              <div className="space-y-3">
                {(() => {
                  const inspected =
                    inspectedYear !== null
                      ? (riskFanData.find((d) => d.year === inspectedYear) ?? null)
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
                  return (
                    <ChartScrubBar hasSelection={true} onClear={() => setInspectedYear(null)}>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">{inspected.year}</span>
                          <span className="text-[11px] font-extrabold text-indigo-700">
                            ממוצע: {formatILS(inspected.average)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px]">
                          <span className="text-emerald-700">
                            אופטימי: <strong>{formatILS(inspected.optimistic)}</strong>
                          </span>
                          <span className="text-rose-600">
                            פסימי: <strong>{formatILS(inspected.pessimistic)}</strong>
                          </span>
                        </div>
                      </div>
                    </ChartScrubBar>
                  );
                })()}
                <div className="h-[320px] sm:h-80 w-full" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={riskFanData}
                      margin={{ top: 10, right: isMobile ? 6 : 14, left: isMobile ? 0 : 6, bottom: 5 }}
                      onMouseMove={(state) => {
                        if (!isMobile) return;
                        const idx = state?.activeTooltipIndex;
                        if (typeof idx === 'number' && riskFanData[idx]) {
                          setInspectedYear(riskFanData[idx].year);
                        }
                      }}
                      onClick={(state) => {
                        if (!isMobile) return;
                        const idx = state?.activeTooltipIndex;
                        if (typeof idx === 'number' && riskFanData[idx]) {
                          setInspectedYear(riskFanData[idx].year);
                        }
                      }}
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
                              className="pointer-events-none bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl shadow-md p-2.5 text-xs space-y-1 tabular-nums max-w-[225px]"
                            >
                              <div className="font-bold text-slate-900">{d.year}</div>
                              <div className="flex justify-between gap-3">
                                <span className="text-emerald-600">אופטימי:</span>
                                <span className="font-bold">{formatILS(d.optimistic)}</span>
                              </div>
                              <div className="flex justify-between gap-3">
                                <span className="text-indigo-700">ממוצע:</span>
                                <span className="font-bold">{formatILS(d.average)}</span>
                              </div>
                              <div className="flex justify-between gap-3">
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
              </div>
            )}

            {chartView === 'table' && (
              <div className="space-y-2">
                {(inputs.tradingFeePercent || 0) > 0 && (
                  <p className="text-[11px] text-slate-500">
                    עמודת &quot;נטו (נומינלי)&quot; כוללת גם ניכוי עמלת מכירה בפדיון ({inputs.tradingFeePercent}%), בנוסף למס המשוער ולדמי הניהול.
                  </p>
                )}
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
              </div>
            )}
          </div>
        </div>
      </div>

      <MethodologyDrawer />
    </div>
  );
};
