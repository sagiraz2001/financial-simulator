import React from 'react';
import {
  ComparisonSummary,
  HoldVsSellSummary,
  InvestmentSummary,
  RealEstateSummary,
  RISK_PROFILES,
  SimulatorState,
} from '../types/simulator';
import {
  deflateToToday,
  formatCompactILS,
  formatDateHebrew,
  formatHebrewMonthYear,
  formatILS,
  formatPercent,
} from '../utils/formatters';

interface PdfReportTemplateProps {
  state: SimulatorState;
  reSummary: RealEstateSummary;
  invSummary: InvestmentSummary;
  holdSummary: HoldVsSellSummary;
  comparison: ComparisonSummary;
  scenarioName: string;
  containerRef: React.RefObject<HTMLDivElement | null>;
}

const SimpleCashFlowSvg: React.FC<{
  data: { label: string; val: number }[];
}> = ({ data }) => {
  if (data.length < 2) return null;
  const w = 680;
  const h = 155;
  const padL = 56;
  const padR = 16;
  const padT = 14;
  const padB = 24;

  const vals = data.map((d) => d.val);
  const minVal = Math.min(0, ...vals);
  const maxVal = Math.max(1000, ...vals);
  const range = maxVal - minVal || 1;

  const x = (i: number) => padL + (i / (data.length - 1)) * (w - padL - padR);
  const y = (v: number) => padT + ((maxVal - v) / range) * (h - padT - padB);
  const zeroY = y(0);

  const linePath = data
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(d.val).toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${x(data.length - 1).toFixed(1)} ${zeroY.toFixed(1)} L ${x(0).toFixed(1)} ${zeroY.toFixed(1)} Z`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto" style={{ direction: 'ltr' }}>
      <rect x={padL} y={padT} width={w - padL - padR} height={h - padT - padB} fill="#F8FAFC" />
      <line x1={padL} y1={zeroY} x2={w - padR} y2={zeroY} stroke="#E11D48" strokeWidth="1.5" strokeDasharray="4 3" />
      <path d={areaPath} fill="#4F46E5" fillOpacity="0.16" />
      <path d={linePath} fill="none" stroke="#4F46E5" strokeWidth="2.2" />
      <text x={padL - 6} y={padT + 8} textAnchor="end" fontSize="9" fill="#64748B">
        {formatCompactILS(maxVal)}
      </text>
      <text x={padL - 6} y={zeroY + 3} textAnchor="end" fontSize="9" fill="#E11D48">
        0 ₪
      </text>
      <text x={padL - 6} y={h - padB} textAnchor="end" fontSize="9" fill="#64748B">
        {formatCompactILS(minVal)}
      </text>
      <text x={padL} y={h - 6} textAnchor="start" fontSize="9" fill="#64748B">
        {data[0].label}
      </text>
      <text x={w - padR} y={h - 6} textAnchor="end" fontSize="9" fill="#64748B">
        {data[data.length - 1].label}
      </text>
    </svg>
  );
};

const SimpleGrowthSvg: React.FC<{
  years: { year: number; deposits: number; net: number }[];
}> = ({ years }) => {
  if (years.length === 0) return null;
  const w = 680;
  const h = 160;
  const padL = 56;
  const padR = 16;
  const padT = 14;
  const padB = 24;

  const maxVal = Math.max(1000, ...years.map((d) => Math.max(d.deposits, d.net)));
  const x = (i: number) =>
    years.length === 1
      ? padL + (w - padL - padR) / 2
      : padL + (i / (years.length - 1)) * (w - padL - padR);
  const y = (v: number) => padT + ((maxVal - v) / maxVal) * (h - padT - padB);
  const baseY = h - padB;

  const netLine = years
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(d.net).toFixed(1)}`)
    .join(' ');
  const netArea = `${netLine} L ${x(years.length - 1).toFixed(1)} ${baseY} L ${x(0).toFixed(1)} ${baseY} Z`;

  const depLine = years
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(d.deposits).toFixed(1)}`)
    .join(' ');
  const depArea = `${depLine} L ${x(years.length - 1).toFixed(1)} ${baseY} L ${x(0).toFixed(1)} ${baseY} Z`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto" style={{ direction: 'ltr' }}>
      <rect x={padL} y={padT} width={w - padL - padR} height={h - padT - padB} fill="#F8FAFC" />
      <path d={netArea} fill="#10B981" fillOpacity="0.25" />
      <path d={depArea} fill="#94A3B8" fillOpacity="0.4" />
      <path d={netLine} fill="none" stroke="#059669" strokeWidth="2.2" />
      <path d={depLine} fill="none" stroke="#475569" strokeWidth="1.6" />
      <text x={padL - 6} y={padT + 8} textAnchor="end" fontSize="9" fill="#64748B">
        {formatCompactILS(maxVal)}
      </text>
      <text x={padL - 6} y={baseY} textAnchor="end" fontSize="9" fill="#64748B">
        0 ₪
      </text>
      <text x={padL} y={h - 6} textAnchor="start" fontSize="9" fill="#64748B">
        שנה 1
      </text>
      <text x={w - padR} y={h - 6} textAnchor="end" fontSize="9" fill="#64748B">
        שנה {years[years.length - 1].year}
      </text>
    </svg>
  );
};

export const PdfReportTemplate: React.FC<PdfReportTemplateProps> = ({
  state,
  reSummary,
  invSummary,
  holdSummary,
  comparison,
  scenarioName,
  containerRef,
}) => {
  const today = formatDateHebrew();
  const displayWinner = state.showRealValues ? comparison.winnerReal : comparison.winner;
  const winnerLabel =
    displayWinner === 'realEstate'
      ? 'עסקת הנדל"ן (דירה בהנחה) מנצחת'
      : displayWinner === 'capitalMarket'
        ? 'ההשקעה בשוק ההון מנצחת'
        : 'תיקו פיננסי בין המסלולים';

  const graceLabel =
    state.realEstate.graceMode === 'none'
      ? 'ללא גרייס'
      : state.realEstate.graceMode === 'full'
        ? 'גרייס מלא'
        : 'גרייס חלקי';
  const defl = (val: number, yrs = reSummary.totalYears) =>
    deflateToToday(val, yrs, state.investment.annualInflation, state.showRealValues);

  const cmYears =
    comparison.mode === 'mirror' ? reSummary.totalYears : state.investment.horizonYears;
  const reNetSSOT = state.showRealValues
    ? comparison.realEstateNetProfitReal
    : comparison.realEstateNetProfit;
  const cmNetSSOT = state.showRealValues
    ? comparison.capitalMarketNetProfitReal
    : comparison.capitalMarketNetProfit;
  const gapSSOT = state.showRealValues ? comparison.profitGapReal : comparison.profitGap;
  const invFinalSSOT = state.showRealValues
    ? invSummary.netFinalBalanceReal
    : invSummary.netFinalBalanceNominal;
  const invProfitSSOT = state.showRealValues
    ? invSummary.netProfitReal
    : invSummary.netProfitNominal;

  const riskLabel =
    RISK_PROFILES.find((p) => p.id === state.investment.riskProfile)?.label ?? 'מותאם אישית';

  const lotteryLabel = formatHebrewMonthYear(state.realEstate.lotteryDate, false);
  const drawdownLabel = formatHebrewMonthYear(reSummary.firstDrawdownDateYM, false);
  const d = reSummary.deductions;

  const pageClass =
    'pdf-page-break bg-white text-slate-900 p-8 flex flex-col justify-between box-border';
  const pageStyle: React.CSSProperties = {
    width: '794px',
    minHeight: '1123px',
    fontFamily: "'Heebo', sans-serif",
    direction: 'rtl',
  };

  return (
    <div
      ref={containerRef}
      className="print-only fixed -left-[9999px] top-0 pointer-events-none opacity-0"
      aria-hidden="true"
    >
      {/* ==================== PAGE 1: EXECUTIVE SUMMARY & COMPARISON ==================== */}
      <section data-pdf-page="1" className={pageClass} style={pageStyle}>
        <div className="space-y-5">
          <div className="border-b-2 border-indigo-600 pb-4 flex items-end justify-between">
            <div>
              <div className="text-xs font-bold text-indigo-600">דוח סימולציה פיננסית אישי</div>
              <h1 className="text-2xl font-extrabold text-slate-900 mt-0.5">
                דירה בהנחה מול שוק ההון — תקציר מנהלים
              </h1>
            </div>
            <div className="text-left text-xs text-slate-500">
              <div>תאריך הפקה: {today}</div>
              <div>תרחיש: {scenarioName}</div>
            </div>
          </div>

          <div className="rounded-xl bg-indigo-900 text-white p-5 flex items-center justify-between gap-4">
            <div>
              <div className="text-xs text-indigo-200 font-semibold">
                סיכום להחלטה ({comparison.mode === 'mirror' ? 'שקל מול שקל' : 'חופשית'}) • {state.showRealValues ? 'כוח קנייה 2026 (ריאלי)' : 'ערכים נומינליים'} • עד {reSummary.exitDateLabel}
              </div>
              <div className="text-xl font-extrabold mt-1">{winnerLabel}</div>
              <div className="text-sm text-indigo-100 mt-1 tabular-nums">
                פער ברווח הנקי הסופי: <strong>{formatILS(gapSSOT)}</strong> | הישרדות:{' '}
                {reSummary.negativeCashFlowMonthsCount === 0
                  ? '0 חודשים שליליים'
                  : `${reSummary.negativeCashFlowMonthsCount} חודשים במינוס`}
                {reSummary.upfrontEquityGap > 0
                  ? ` | גישור 45 יום: ${formatCompactILS(reSummary.upfrontEquityGap)} (${
                      reSummary.gapFundingMode === 'family'
                        ? 'משפחה'
                        : reSummary.gapFundingMode === 'mortgage'
                          ? reSummary.uncoveredGap > 0.5
                            ? 'תוספת למשכנתא + השלמה עצמית'
                            : 'תוספת למשכנתא'
                          : 'הלוואה'
                    })`
                  : ''}
              </div>
              <div className="text-[11px] text-emerald-200 mt-1.5">
                רווח נקי סופי — כולל ניכוי מלא של כל ההוצאות, דמי הניהול והמיסים (SSOT מטאב 1 וטאב 2).
              </div>
            </div>
            {(state.showRealValues ? comparison.breakEvenStockReturnReal : comparison.breakEvenStockReturn) !== null && (
              <div className="bg-white/10 rounded-lg px-4 py-2.5 text-xs text-right max-w-xs">
                <div className="font-bold text-amber-300">נקודת היפוך</div>
                <div className="mt-1 tabular-nums">
                  שוק ההון צריך{' '}
                  <strong>
                    {formatPercent(
                      (state.showRealValues
                        ? comparison.breakEvenStockReturnReal
                        : comparison.breakEvenStockReturn)!
                    )}
                  </strong>{' '}
                  לשנה
                  {(state.showRealValues
                    ? comparison.flipSalePriceDropPercentReal
                    : comparison.flipSalePriceDropPercent) > 0 ? (
                    <>
                      , או ירידה של{' '}
                      <strong>
                        {formatPercent(
                          -Math.min(
                            100,
                            state.showRealValues
                              ? comparison.flipSalePriceDropPercentReal
                              : comparison.flipSalePriceDropPercent
                          )
                        )}
                      </strong>{' '}
                      במחיר הדירה.
                    </>
                  ) : (
                    '.'
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Real Timeline Milestones & Safety Margin Strip */}
          <div className="grid grid-cols-4 gap-2 text-xs text-center tabular-nums">
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[10px] text-slate-500">זכייה בהגרלה</div>
              <div className="font-bold text-slate-900 mt-0.5">{lotteryLabel}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[10px] text-slate-500">מסירת חזקה חוזית</div>
              <div className="font-bold text-slate-900 mt-0.5">{reSummary.handoverDateDisplay}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[10px] text-slate-500">מועד מכירה</div>
              <div className="font-bold text-indigo-800 mt-0.5">{reSummary.exitDateLabel}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
              <div className="text-[10px] text-emerald-700">מרווח ביטחון (איזון)</div>
              <div className="font-bold text-emerald-900 mt-0.5">
                {formatPercent(Math.min(100, reSummary.safetyMarginPercent))} ({formatCompactILS(defl(reSummary.breakEvenSalePrice))})
              </div>
            </div>
          </div>

          <div>
            <h2 className="text-sm font-extrabold text-slate-900 mb-2">השוואה ראש-בראש</h2>
            <table className="w-full text-xs text-right border-collapse border border-slate-200 tabular-nums">
              <thead>
                <tr className="bg-slate-100 text-slate-700">
                  <th className="p-2.5 border border-slate-200 font-bold">פרמטר</th>
                  <th className="p-2.5 border border-slate-200 font-bold text-indigo-900">נדל&quot;ן (דירה בהנחה)</th>
                  <th className="p-2.5 border border-slate-200 font-bold text-emerald-900">שוק ההון</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="p-2 border border-slate-200 font-semibold">סה&quot;כ כסף שיצא מהכיס (נומינלי)</td>
                  <td className="p-2 border border-slate-200">{formatILS(comparison.realEstateOutOfPocket)}</td>
                  <td className="p-2 border border-slate-200">{formatILS(comparison.capitalMarketOutOfPocket)}</td>
                </tr>
                <tr className="bg-slate-50">
                  <td className="p-2 border border-slate-200 font-semibold">תכלס מזומן נטו ביד בסוף התקופה (אחרי מס/משכנתא)</td>
                  <td className="p-2 border border-slate-200">{formatILS(defl(comparison.realEstateExitValue))}</td>
                  <td className="p-2 border border-slate-200">{formatILS(defl(comparison.capitalMarketExitValue, cmYears))}</td>
                </tr>
                <tr className="bg-emerald-50/60 font-bold">
                  <td className="p-2.5 border border-slate-200">רווח נקי סופי אחרי כל ההוצאות והמיסים</td>
                  <td className="p-2.5 border border-slate-200 text-indigo-900">{formatILS(reNetSSOT, true)}</td>
                  <td className="p-2.5 border border-slate-200 text-emerald-900">{formatILS(cmNetSSOT, true)}</td>
                </tr>
                <tr>
                  <td className="p-2 border border-slate-200 font-semibold">תשואה שנתית אפקטיבית (IRR)</td>
                  <td className="p-2 border border-slate-200">{formatPercent(comparison.realEstateIrr)}</td>
                  <td className="p-2 border border-slate-200">{formatPercent(comparison.capitalMarketIrr)}</td>
                </tr>
                <tr className="bg-slate-50">
                  <td className="p-2 border border-slate-200 font-semibold">סה&quot;כ הוצאות, ד&quot;נ ומיסים שנוכו</td>
                  <td className="p-2 border border-slate-200">{formatILS(defl(comparison.realEstateTotalExpensesAndTaxes))}</td>
                  <td className="p-2 border border-slate-200">{formatILS(defl(comparison.capitalMarketTotalDeductions, cmYears))}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div>
            <h2 className="text-sm font-extrabold text-slate-900 mb-2">
              מטריצת רגישות (3×3) — עליית ערך נדל&quot;ן מול תשואת שוק ההון
            </h2>
            <table className="w-full text-xs text-center border-collapse border border-slate-200 tabular-nums">
              <thead>
                <tr className="bg-slate-100">
                  <th className="p-2.5 border border-slate-200 text-right font-bold">נדל&quot;ן \ שוק ההון</th>
                  {comparison.stockReturnRates.map((sr, i) => (
                    <th key={i} className="p-2.5 border border-slate-200 font-bold text-emerald-900">
                      {formatPercent(sr)} לשנה
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {comparison.sensitivityMatrix.map((row, rIdx) => (
                  <tr key={rIdx}>
                    <td className="p-2.5 border border-slate-200 text-right font-bold bg-indigo-50/50 text-indigo-900">
                      {formatPercent(comparison.appreciationRates[rIdx])} עלייה שנתית
                    </td>
                    {row.map((cell, cIdx) => {
                      const cellWinner = state.showRealValues ? cell.winnerReal : cell.winner;
                      const cellDiff = state.showRealValues ? cell.differenceReal : cell.difference;
                      return (
                        <td
                          key={cIdx}
                          className={`p-2.5 border border-slate-200 font-semibold ${
                            cellWinner === 'realEstate'
                              ? 'bg-indigo-50 text-indigo-900'
                              : cellWinner === 'capitalMarket'
                                ? 'bg-emerald-50 text-emerald-900'
                                : 'bg-slate-50 text-slate-700'
                          }`}
                        >
                          {cellWinner === 'realEstate'
                            ? 'דירה'
                            : cellWinner === 'capitalMarket'
                              ? 'שוק ההון'
                              : 'תיקו'}{' '}
                          (+{formatCompactILS(Math.abs(cellDiff))})
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <footer className="border-t border-slate-200 pt-3 flex justify-between text-[10px] text-slate-400">
          <span>סימולטור החלטות פיננסיות | לצורכי הערכה ותכנון בלבד ואינו מהווה ייעוץ פיננסי</span>
          <span>עמוד 1 מתוך 3</span>
        </footer>
      </section>

      {/* ==================== PAGE 2: REAL ESTATE & MORTGAGE ==================== */}
      <section data-pdf-page="2" className={pageClass} style={pageStyle}>
        <div className="space-y-4">
          <div className="border-b-2 border-indigo-600 pb-3 flex items-end justify-between">
            <h1 className="text-xl font-extrabold text-slate-900">
              ניתוח עסקת הנדל&quot;ן והמשכנתא (דירה בהנחה)
            </h1>
            <span className="text-xs text-slate-500">
              {drawdownLabel} – {reSummary.exitDateLabel} ({reSummary.totalYears.toFixed(1)} שנים) | {graceLabel}
            </span>
          </div>

          <div className="grid grid-cols-5 gap-2 text-center tabular-nums">
            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
              <div className="text-[10px] text-slate-600">רווח נקי סופי</div>
              <div className="text-sm font-extrabold text-emerald-800 mt-0.5">{formatILS(reNetSSOT, true)}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[10px] text-slate-600">מזומן במכירה</div>
              <div className="text-sm font-extrabold text-slate-900 mt-0.5">{formatILS(defl(reSummary.cashFromSale))}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[10px] text-slate-600">החזר חודשי מלא</div>
              <div className="text-sm font-extrabold text-indigo-800 mt-0.5">{formatILS(reSummary.fullMonthlyMortgagePayment)}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[10px] text-slate-600">מחיר איזון (0 ₪)</div>
              <div className="text-sm font-extrabold text-slate-900 mt-0.5">{formatCompactILS(defl(reSummary.breakEvenSalePrice))}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-indigo-50 border border-indigo-200">
              <div className="text-[10px] text-slate-600">DTI בנק / בפועל</div>
              <div className="text-xs font-extrabold text-indigo-900 mt-0.5">
                {formatPercent(reSummary.dtiPercent)} / {formatPercent(reSummary.actualDtiPercent)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 text-xs tabular-nums">
            <div className="border border-slate-200 rounded-lg p-3 space-y-1.5">
              <div className="font-bold text-slate-900 border-b border-slate-100 pb-1">
                נתוני העסקה והוצאות רכישה שנוכו{state.showRealValues ? ' (ריאלי 2026)' : ''}
              </div>
              <div className="flex justify-between"><span className="text-slate-600">מחיר חוזה / שווי שוק:</span><span>{formatILS(state.realEstate.contractPrice)} / {formatILS(state.realEstate.marketValue)}</span></div>
              <div className="flex justify-between"><span className="text-slate-600">משכנתא אפקטיבית (מימון שוק):</span><span>{formatILS(reSummary.effectiveMortgageAmount)} ({formatPercent(reSummary.ltvMarket)})</span></div>
              <div className="flex justify-between"><span className="text-slate-600">מס רכישה + עו&quot;ד קונה/קבלן:</span><span>{formatILS(defl(d.purchaseTax + d.buyerLawyerCost + d.contractorLawyerCost))}</span></div>
              <div className="flex justify-between"><span className="text-slate-600">יועץ, שמאי, תשתיות, בדק בית ואבזור:</span><span>{formatILS(defl(d.mortgageAdvisorCost + d.bankAppraisalNotaryCost + d.utilitiesConnectionCost + d.homeInspectionCost + d.rentalFitOutCost))}</span></div>
              <div className="flex justify-between"><span className="text-slate-600">מדד תשומות / מס שכירות מצטבר:</span><span>{formatILS(defl(d.madadCost))} / {formatILS(defl(d.totalRentalIncomeTax))}</span></div>
              <div className="flex justify-between"><span className="text-slate-600">עלויות מכירה + מס שבח:</span><span>{formatILS(defl(d.sellingCosts + d.capitalGainsTax))}</span></div>
            </div>

            <div className="border border-slate-200 rounded-lg p-3 space-y-1.5">
              <div className="font-bold text-slate-900 border-b border-slate-100 pb-1">מאזן רווח והפסד במכירה (ללא ספירה כפולה)</div>
              <div className="flex justify-between"><span className="text-slate-600">מחיר מכירה צפוי ({reSummary.exitDateLabel}):</span><span className="font-semibold">{formatILS(defl(reSummary.expectedSalePrice))}</span></div>
              <div className="flex justify-between"><span className="text-slate-600">סילוק משכנתא + גישור + מכירה ומס שבח:</span><span className="text-rose-700">{formatILS(-defl(reSummary.remainingBalanceAtExit + reSummary.remainingGapDebtAtExit + d.sellingCosts + d.capitalGainsTax))}</span></div>
              <div className="flex justify-between"><span className="text-slate-600">הון עצמי ששולם + נלוות מסירה והמשך:</span><span>{formatILS(-defl(reSummary.equityUsedUpfront + reSummary.laterAncillaryCosts))}</span></div>
              <div className="flex justify-between"><span className="text-slate-600">בנייה (משכנתא+ביטוח) + תשלומי גישור:</span><span>{formatILS(-defl(reSummary.totalConstructionMortgagePaid + reSummary.totalConstructionInsurance + reSummary.totalGapLoanPaymentsMade))}</span></div>
              <div className="flex justify-between"><span className="text-slate-600">פער שכירות מצטבר (אחרי מס שכירות):</span><span>{formatILS(defl(reSummary.totalRentalNetGap), true)}</span></div>
              <div className="flex justify-between font-bold text-emerald-800 border-t border-slate-200 pt-1">
                <span>רווח נקי סופי ({state.showRealValues ? 'ריאלי 2026' : 'נומינלי'}):</span>
                <span>{formatILS(reNetSSOT, true)}</span>
              </div>
            </div>
          </div>

          <div className="border border-slate-200 rounded-lg p-3">
            <div className="text-xs font-bold text-slate-800 mb-1">
              גרף תזרים חודשי פנוי ({drawdownLabel} – {reSummary.exitDateLabel}{state.showRealValues ? ' • ריאלי 2026' : ''})
            </div>
            <SimpleCashFlowSvg
              data={reSummary.rows.map((r) => ({
                label: r.dateLabel,
                val: defl(r.disposableCashFlow, r.month / 12),
              }))}
            />
          </div>

          {state.realEstate.scheduleMode !== 'even' && reSummary.computedMilestones.length > 0 && (
            <div>
              <div className="text-xs font-bold text-slate-800 mb-1.5">
                לוח תשלומים חוזי (8 פעימות • מסירה {reSummary.handoverDateDisplay} • מדד משוער {formatILS(reSummary.effectiveMadadCost)})
              </div>
              <table className="w-full text-[10px] text-right border-collapse border border-slate-200 tabular-nums">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="p-1.5 border border-slate-200">סעיף</th>
                    <th className="p-1.5 border border-slate-200">תאריך</th>
                    <th className="p-1.5 border border-slate-200">%</th>
                    <th className="p-1.5 border border-slate-200">סכום</th>
                    <th className="p-1.5 border border-slate-200">הון / גישור</th>
                    <th className="p-1.5 border border-slate-200">משכנתא</th>
                    <th className="p-1.5 border border-slate-200">גרייס חלקי</th>
                    <th className="p-1.5 border border-slate-200">מדד משוער</th>
                  </tr>
                </thead>
                <tbody>
                  {reSummary.computedMilestones.map((ms) => (
                    <tr key={ms.id}>
                      <td className="p-1 border border-slate-200 font-bold">{ms.clause}</td>
                      <td className="p-1 border border-slate-200">{ms.dateDisplay}</td>
                      <td className="p-1 border border-slate-200">{ms.percentage}%</td>
                      <td className="p-1 border border-slate-200">{formatILS(ms.totalAmount)}</td>
                      <td className="p-1 border border-slate-200">{ms.equityPortion + ms.gapPortion > 0 ? formatILS(ms.equityPortion + ms.gapPortion) : '—'}</td>
                      <td className="p-1 border border-slate-200">{ms.mortgageDrawdown > 0 ? formatILS(ms.mortgageDrawdown) : '—'}</td>
                      <td className="p-1 border border-slate-200 font-semibold text-indigo-800">{ms.cumulativeMortgage > 0 ? formatILS(ms.paymentPartialGrace) : '—'}</td>
                      <td className="p-1 border border-slate-200">{!state.realEstate.autoCalculateMadad ? 'ידני' : ms.madadCost > 0 ? formatILS(ms.madadCost) : 'פטור'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {/* Hold vs. Sell Compact Summary Table */}
          <div>
            <div className="text-xs font-bold text-slate-800 mb-1">
              מכירה מיד מול המשך החזקה (עליית שכירות {state.realEstate.holdRentGrowthRate}% לשנה
              {holdSummary.cashFlowCrossoverYear ? ` • איזון תזרימי ב-${holdSummary.cashFlowCrossoverYear}` : ''})
            </div>
            <table className="w-full text-[10px] text-right border-collapse border border-slate-200 tabular-nums">
              <thead>
                <tr className="bg-slate-100">
                  <th className="p-1 border border-slate-200">אופק</th>
                  <th className="p-1 border border-slate-200">שווי נכס</th>
                  <th className="p-1 border border-slate-200">יתרת הלוואה</th>
                  <th className="p-1 border border-slate-200">שכירות</th>
                  <th className="p-1 border border-slate-200">רווח החזקה</th>
                  <th className="p-1 border border-slate-200">מכירה + שוק ההון</th>
                </tr>
              </thead>
              <tbody>
                {holdSummary.rows.map((hr) => {
                  const yrsFromStart = hr.totalYearsFromStart;
                  return (
                    <tr key={hr.key}>
                      <td className="p-1 border border-slate-200 font-bold">{hr.label}</td>
                      <td className="p-1 border border-slate-200">{formatCompactILS(defl(hr.propertyValue, yrsFromStart))}</td>
                      <td className="p-1 border border-slate-200">{formatCompactILS(defl(hr.remainingMortgage, yrsFromStart))}</td>
                      <td className="p-1 border border-slate-200">{formatILS(defl(hr.monthlyRentAtHorizon, yrsFromStart))}</td>
                      <td className="p-1 border border-slate-200 font-semibold text-indigo-800">{formatILS(defl(hr.cumulativeHoldNetProfit, yrsFromStart), true)}</td>
                      <td className="p-1 border border-slate-200 font-semibold text-emerald-800">{formatILS(defl(hr.sellAndInvestNetProfit, yrsFromStart), true)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <footer className="border-t border-slate-200 pt-3 flex justify-between text-[10px] text-slate-400">
          <span>רווח נקי סופי — כולל ניכוי מלא של כל ההוצאות והמיסים | סימולטור החלטות פיננסיות</span>
          <span>עמוד 2 מתוך 3</span>
        </footer>
      </section>

      {/* ==================== PAGE 3: CAPITAL MARKET ==================== */}
      <section data-pdf-page="3" className={pageClass} style={pageStyle}>
        <div className="space-y-4">
          <div className="border-b-2 border-emerald-600 pb-3 flex items-end justify-between">
            <h1 className="text-xl font-extrabold text-slate-900">
              תחזית חיסכון והשקעה בשוק ההון
            </h1>
            <span className="text-xs text-slate-500">
              {riskLabel} | {state.investment.expectedAnnualReturn}% לשנה | ד&quot;נ {state.investment.annualManagementFee}% | {invSummary.deductions.taxTrackLabel}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-2.5 text-center tabular-nums">
            <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-200">
              <div className="text-[10px] text-slate-600">שווי תיק נטו ({state.showRealValues ? 'ריאלי 2026' : 'אחרי מס'})</div>
              <div className="text-base font-extrabold text-indigo-800 mt-0.5">{formatILS(invFinalSSOT)}</div>
              <div className="text-[10px] text-slate-500">
                {state.showRealValues
                  ? `נומינלי: ${formatCompactILS(invSummary.netFinalBalanceNominal)}`
                  : `ריאלי: ${formatCompactILS(invSummary.netFinalBalanceReal)}`}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
              <div className="text-[10px] text-slate-600">רווח נקי סופי אחרי מס וד&quot;נ</div>
              <div className="text-base font-extrabold text-emerald-800 mt-0.5">{formatILS(invProfitSSOT, true)}</div>
              <div className="text-[10px] text-emerald-700">{formatPercent(invSummary.compoundingSharePercent)} מהתיק</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[10px] text-slate-600">סה&quot;כ הפקדות ({state.showRealValues ? 'ריאלי' : 'מהכיס'})</div>
              <div className="text-base font-extrabold text-slate-900 mt-0.5">
                {formatILS(
                  state.showRealValues
                    ? Math.round(invFinalSSOT) - Math.round(invProfitSSOT)
                    : invSummary.totalDeposited
                )}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200">
              <div className="text-[10px] text-slate-600">ד&quot;נ מצטברים, עמלות ומס בפדיון</div>
              <div className="text-base font-extrabold text-rose-700 mt-0.5">
                {formatILS(defl(invSummary.deductions.totalFeeAndTaxDeductions, state.investment.horizonYears))}
              </div>
              <div className="text-[9px] text-rose-600">
                ד&quot;נ {formatCompactILS(defl(invSummary.managementFeeDrag, state.investment.horizonYears))}
                {invSummary.tradingFeeDrag > 0
                  ? ` • עמלות ${formatCompactILS(defl(invSummary.tradingFeeDrag, state.investment.horizonYears))}`
                  : ''}{' '}
                • מס {formatCompactILS(defl(invSummary.estimatedTaxAtExit, state.investment.horizonYears))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 text-xs text-center tabular-nums">
            <div className="p-2.5 rounded-lg border border-rose-200 bg-rose-50/40">
              <div className="text-rose-700 font-bold">תרחיש פסימי</div>
              <div className="text-sm font-extrabold mt-0.5">{formatILS(invSummary.pessimisticFinalNet)}</div>
            </div>
            <div className="p-2.5 rounded-lg border border-indigo-200 bg-indigo-50/40">
              <div className="text-indigo-700 font-bold">תרחיש ממוצע</div>
              <div className="text-sm font-extrabold mt-0.5">{formatILS(invFinalSSOT)}</div>
            </div>
            <div className="p-2.5 rounded-lg border border-emerald-200 bg-emerald-50/40">
              <div className="text-emerald-700 font-bold">תרחיש אופטימי</div>
              <div className="text-sm font-extrabold mt-0.5">{formatILS(invSummary.optimisticFinalNet)}</div>
            </div>
          </div>

          <div className="border border-slate-200 rounded-lg p-3">
            <div className="text-xs font-bold text-slate-800 mb-1">
              גרף צמיחת ההון — סך הפקדות (אפור) מול שווי תיק נטו אחרי מס ({state.showRealValues ? 'ריאלי 2026' : 'נומינלי'})
            </div>
            <SimpleGrowthSvg
              years={invSummary.years.map((y) => ({
                year: y.year,
                deposits: defl(y.cumulativeDeposited, y.year),
                net: state.showRealValues ? y.netBalanceReal : y.netBalanceNominal,
              }))}
            />
          </div>

          <div>
            <div className="text-xs font-bold text-slate-800 mb-1.5">פירוט שנתי (ערכים נומינליים)</div>
            <table className="w-full text-[11px] text-right border-collapse border border-slate-200 tabular-nums">
              <thead>
                <tr className="bg-slate-100">
                  <th className="p-1.5 border border-slate-200">שנה</th>
                  <th className="p-1.5 border border-slate-200">הפקדה שנתית</th>
                  <th className="p-1.5 border border-slate-200">סך הפקדות</th>
                  <th className="p-1.5 border border-slate-200">יתרה ברוטו</th>
                  <th className="p-1.5 border border-slate-200">מס משוער</th>
                  <th className="p-1.5 border border-slate-200">יתרה נטו</th>
                  <th className="p-1.5 border border-slate-200">כוח קנייה ריאלי</th>
                </tr>
              </thead>
              <tbody>
                {invSummary.years
                  .filter(
                    (_, i, arr) =>
                      arr.length <= 12 ||
                      i === 0 ||
                      i === arr.length - 1 ||
                      (i + 1) % Math.ceil(arr.length / 10) === 0
                  )
                  .map((y) => (
                    <tr key={y.year}>
                      <td className="p-1.5 border border-slate-200 font-bold">שנה {y.year}</td>
                      <td className="p-1.5 border border-slate-200">{formatILS(y.annualDeposits)}</td>
                      <td className="p-1.5 border border-slate-200">{formatILS(y.cumulativeDeposited)}</td>
                      <td className="p-1.5 border border-slate-200">{formatILS(y.grossBalance)}</td>
                      <td className="p-1.5 border border-slate-200 text-rose-700">{formatILS(y.estimatedTaxAtExit)}</td>
                      <td className="p-1.5 border border-slate-200 font-bold text-indigo-800">{formatILS(y.netBalanceNominal)}</td>
                      <td className="p-1.5 border border-slate-200">{formatILS(y.netBalanceReal)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>

        <footer className="border-t border-slate-200 pt-3 flex justify-between text-[10px] text-slate-400">
          <span>סימולטור החלטות פיננסיות | דירה בהנחה מול שוק ההון</span>
          <span>עמוד 3 מתוך 3</span>
        </footer>
      </section>
    </div>
  );
};
