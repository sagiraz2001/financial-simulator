import {
  ComparisonMode,
  ComparisonPoint,
  ComparisonSummary,
  GlobalSimulationSettings,
  InvestmentInputs,
  InvestmentSummary,
  RealEstateInputs,
  RealEstateSummary,
  SensitivityCell,
} from '../types/simulator';
import { addMonthsYM, deflateToToday, diffMonthsYM, formatHebrewMonthYear } from './formatters';
import { calculateAnnualizedIRR, calculateRealEstate } from './mortgageEngine';
import {
  buildInvestmentDepositsSeries,
  getCustomTaxConfig,
  getEffectiveTradingFeePercent,
  simulateCashFlowPortfolio,
} from './investmentEngine';

/**
 * Extracts exact post-expense monthly net out-of-pocket cash flows from Tab 1's Real Estate simulation
 * (including equity used upfront, signing fees inside equity/gap, later ancillary costs — Madad, utilities,
 * inspection, fit-out — mortgage, insurance, supplemental gap loan payments, and net rent after vacancy & rental tax)
 * so Mirror Mode invests the exact same shekels on the exact same months.
 */
export function extractRealEstateOutOfPocketSeries(
  reSummary: RealEstateSummary
): number[] {
  const deposits: number[] = new Array(reSummary.totalMonths + 1).fill(0);
  deposits[0] = reSummary.equityUsedUpfront + reSummary.laterAncillaryCosts;

  for (const row of reSummary.rows) {
    deposits[row.month] = -row.netCashFlowToDeal;
  }
  return deposits;
}

export function findBreakEvenStockReturn(
  deposits: number[],
  targetNetProfit: number,
  invInputs: InvestmentInputs,
  annualInflation: number,
  useRealTarget = false
): number | null {
  const tradingFeePercent = getEffectiveTradingFeePercent(invInputs);
  const customTax = getCustomTaxConfig(invInputs);

  const evalDiff = (annualRate: number): number => {
    const res = simulateCashFlowPortfolio(
      deposits,
      annualRate,
      invInputs.annualManagementFee,
      tradingFeePercent,
      invInputs.taxTrack,
      annualInflation,
      customTax
    );
    const achieved = useRealTarget ? res.netProfitReal : res.netProfitNominal;
    return achieved - targetNetProfit;
  };

  if (!deposits.some((d) => Math.abs(d) > 0.01)) {
    return null;
  }

  let low = -25;
  let high = 65;
  let fLow = evalDiff(low);
  let fHigh = evalDiff(high);

  if (Math.abs(fLow) < 0.25 && Math.abs(fHigh) < 0.25) {
    return null;
  }

  if (fLow * fHigh > 0) {
    return null;
  }

  for (let i = 0; i < 70; i++) {
    const mid = (low + high) / 2;
    const fMid = evalDiff(mid);
    if (Math.abs(fMid) < 0.25) return mid;
    if (fLow * fMid <= 0) {
      high = mid;
      fHigh = fMid;
    } else {
      low = mid;
      fLow = fMid;
    }
  }

  return (low + high) / 2;
}

/**
 * Solves exact sale-price drop % at which Real Estate net profit equals targetProfit,
 * accurately handling the piecewise Israeli Capital Gains Tax kink around the indexed purchase basis.
 */
function computeExactFlipSalePriceDropPercent(
  reInputs: RealEstateInputs,
  reSummary: RealEstateSummary,
  targetNominalProfit: number,
  annualInflation: number
): number {
  if (reSummary.expectedSalePrice <= 0) return 0;

  const sellingCosts = Math.max(0, reInputs.sellingCosts || 0);
  const fixedNonTaxSunk =
    reSummary.remainingBalanceAtExit +
    reSummary.remainingGapDebtAtExit +
    sellingCosts +
    reSummary.equityUsedUpfront +
    reSummary.laterAncillaryCosts +
    reSummary.totalMortgageAndInsurancePaid +
    reSummary.totalGapLoanPaymentsMade -
    reSummary.totalNetRentReceived;

  const manualTax = reInputs.capitalGainsTaxAuto === false ? reSummary.capitalGainsTax : 0;
  const isAutoTaxable =
    reInputs.capitalGainsTaxAuto !== false && !reInputs.capitalGainsTaxExempt;

  const baseFlipPrice = targetNominalProfit + fixedNonTaxSunk + manualTax;

  let flipPrice = baseFlipPrice;
  if (isAutoTaxable) {
    const valuationYears =
      reSummary.valuationConstructionYears + reSummary.effectiveRentalMonths / 12;
    const nominalPurchaseBasis = reInputs.contractPrice + reSummary.effectiveAncillaryCosts;
    const indexedPurchaseBasis =
      nominalPurchaseBasis *
      Math.pow(1 + Math.max(0, annualInflation) / 100, valuationYears);
    const effectiveBasis = Math.max(nominalPurchaseBasis, indexedPurchaseBasis) + sellingCosts;
    if (baseFlipPrice > effectiveBasis) {
      flipPrice = (baseFlipPrice - 0.25 * effectiveBasis) / 0.75;
    }
  }

  return ((reSummary.expectedSalePrice - flipPrice) / reSummary.expectedSalePrice) * 100;
}

function computeInterimRealEstateProfits(
  reInputs: RealEstateInputs,
  reSummary: RealEstateSummary,
  annualInflation: number
): number[] {
  const effectiveAncillary = reSummary.effectiveAncillaryCosts;
  const impliedRate = reSummary.impliedAnnualAppreciation / 100;
  const waveDiscount = Math.min(50, Math.max(0, reInputs.salePriceWaveDiscountPercent || 0));
  const sellingCosts = Math.max(0, reInputs.sellingCosts || 0);
  const nominalPurchaseBasis = reInputs.contractPrice + effectiveAncillary;
  let cumulativeMortgageAndIns = 0;
  let cumulativeGapPaid = 0;
  let cumulativeNetRent = 0;
  const profits: number[] = [];

  for (const row of reSummary.rows) {
    cumulativeMortgageAndIns += row.mortgagePayment + row.insurancePaid;
    cumulativeGapPaid += row.gapLoanPayment;
    cumulativeNetRent += row.effectiveRent;

    const elapsedValuationYears =
      row.month <= reSummary.effectiveConstructionMonths
        ? reSummary.effectiveConstructionMonths > 0
          ? (row.month / reSummary.effectiveConstructionMonths) * reSummary.valuationConstructionYears
          : 0
        : reSummary.valuationConstructionYears +
          (row.month - reSummary.effectiveConstructionMonths) / 12;
    const currentMarketValue =
      reInputs.marketValue *
      Math.pow(1 + impliedRate, elapsedValuationYears) *
      (reInputs.salePriceMode === 'appreciation' ? 1 - waveDiscount / 100 : 1);

    let tax = 0;
    if (reInputs.capitalGainsTaxAuto === false) {
      tax = Math.max(0, reInputs.capitalGainsTaxManual ?? 0);
    } else if (!reInputs.capitalGainsTaxExempt) {
      const indexedBasis =
        nominalPurchaseBasis * Math.pow(1 + Math.max(0, annualInflation) / 100, elapsedValuationYears);
      const effBasis = Math.max(nominalPurchaseBasis, indexedBasis) + sellingCosts;
      tax = Math.max(0, currentMarketValue - effBasis) * 0.25;
    }

    const unpaidContractBalance = Math.max(0, reSummary.totalMortgageDrawn - row.cumulativeDrawn);
    const cashIfSoldNow =
      currentMarketValue -
      row.remainingBalance -
      unpaidContractBalance -
      row.remainingGapBalance -
      sellingCosts -
      tax;
    const netProfitNow =
      cashIfSoldNow +
      cumulativeNetRent -
      (reSummary.equityUsedUpfront +
        reSummary.laterAncillaryCosts +
        cumulativeMortgageAndIns +
        cumulativeGapPaid);
    profits.push(netProfitNow);
  }

  if (profits.length > 0) {
    profits[profits.length - 1] = reSummary.netProfit;
  }
  return profits;
}

interface RealizedMonthSnapshot {
  realizedNominal: number;
  cumExpensesNominal: number;
  cumNetRentNominal: number;
  realizedSaleGainNominal: number;
  phase: 'construction' | 'rental' | 'sale';
}

/**
 * Computes strictly realized P&L month-by-month ("מימוש בפועל"):
 * - Before sale (m < saleMonth): cumNetRentAfterTax - cumRealizedExpenses (signing fees, Madad,
 *   handover ancillary, mortgage interest, insurance, gap-loan interest; never principal/equity).
 * - At saleMonth: adds (expectedSalePrice - contractPrice - sellingCosts - capitalGainsTax)
 *   so final point equals reSummary.netProfit to ±0.01 ILS across ALL scenarios.
 */
function computeRealizedRealEstateTimeline(
  reInputs: RealEstateInputs,
  reSummary: RealEstateSummary
): {
  points: RealizedMonthSnapshot[];
  handoverMonth: number;
  troughAtHandoverNominal: number;
} {
  const totalMonths = reSummary.rows.length;
  const handoverMonth =
    reSummary.effectiveConstructionMonths > 0
      ? Math.min(totalMonths, reSummary.effectiveConstructionMonths)
      : 1;

  // Map construction Madad to exact milestone months (when auto contract mode), else handoverMonth
  const madadByMonth = new Map<number, number>();
  const isAutoContractMadad = reInputs.scheduleMode !== 'even' && reInputs.autoCalculateMadad;
  if (isAutoContractMadad && reSummary.computedMilestones.length > 0) {
    for (const ms of reSummary.computedMilestones) {
      if (ms.madadCost <= 0) continue;
      const mIdx = Math.max(
        1,
        Math.min(handoverMonth, diffMonthsYM(reSummary.firstDrawdownDateYM, ms.dateYM) + 1)
      );
      madadByMonth.set(mIdx, (madadByMonth.get(mIdx) ?? 0) + ms.madadCost);
    }
  } else if (reSummary.effectiveMadadCost > 0 && totalMonths > 0) {
    madadByMonth.set(handoverMonth, reSummary.effectiveMadadCost);
  }

  const handoverAncillary =
    reSummary.deductions.utilitiesConnectionCost +
    reSummary.deductions.homeInspectionCost +
    reSummary.deductions.rentalFitOutCost;

  const realizedSaleGainFull =
    reSummary.expectedSalePrice -
    reInputs.contractPrice -
    reSummary.deductions.sellingCosts -
    reSummary.capitalGainsTax;

  // Account for any capitalized interest in legacy 'full' grace mode at exit
  const totalRowInterest = reSummary.rows.reduce((s, r) => s + r.interestPaid, 0);
  const capitalizedUnpaidInterest = Math.max(
    0,
    reSummary.deductions.totalMortgageInterest - totalRowInterest
  );

  let cumExpenses = reSummary.deductions.totalUpfrontSigningFees;
  let cumNetRent = 0;
  const points: RealizedMonthSnapshot[] = [];

  for (let idx = 0; idx < totalMonths; idx++) {
    const row = reSummary.rows[idx];
    const isHandover = row.month === handoverMonth;
    const isSale = idx === totalMonths - 1;

    cumExpenses +=
      (madadByMonth.get(row.month) ?? 0) +
      (isHandover ? handoverAncillary : 0) +
      row.interestPaid +
      row.insurancePaid +
      row.gapLoanInterestPaid +
      (isSale ? capitalizedUnpaidInterest : 0);

    cumNetRent += row.effectiveRent;

    const saleGainThisMonth = isSale ? realizedSaleGainFull : 0;
    const realizedNominal = isSale
      ? reSummary.netProfit
      : cumNetRent - cumExpenses;

    const phase: 'construction' | 'rental' | 'sale' = isSale
      ? 'sale'
      : row.phase === 'construction'
        ? 'construction'
        : 'rental';

    points.push({
      realizedNominal,
      cumExpensesNominal: cumExpenses,
      cumNetRentNominal: cumNetRent,
      realizedSaleGainNominal: saleGainThisMonth,
      phase,
    });
  }

  const troughIdx = Math.max(0, Math.min(points.length - 1, handoverMonth - 1));
  const troughPt = points[troughIdx];
  const troughAtHandoverNominal = troughPt
    ? troughPt.cumNetRentNominal - troughPt.cumExpensesNominal
    : 0;

  return {
    points,
    handoverMonth,
    troughAtHandoverNominal,
  };
}

function decideWinner(diff: number): 'realEstate' | 'capitalMarket' | 'tie' {
  if (diff > 100) return 'realEstate';
  if (diff < -100) return 'capitalMarket';
  return 'tie';
}

/**
 * Canonical Head-to-Head Comparison Engine (Strict SSOT).
 * - Real Estate side ALWAYS pulls directly from realEstateResult.netProfit (exact 0-ILS diff with Tab 1).
 * - Capital Market side in Custom Mode ALWAYS pulls directly from capitalMarketResult.netProfitNominal (exact 0-ILS diff with Tab 2).
 * - Capital Market side in Mirror Mode feeds realEstateResult's exact post-expense cash flows through the exact same investment tax/fee engine.
 */
export function calculateComparison(
  reSummary: RealEstateSummary,
  invSummary: InvestmentSummary,
  reInputs: RealEstateInputs,
  invInputs: InvestmentInputs,
  mode: ComparisonMode,
  globalSettings: GlobalSimulationSettings = {
    showRealValues: invInputs.showRealValues,
    annualInflation: invInputs.annualInflation,
  }
): ComparisonSummary {
  const annualInflation = globalSettings.annualInflation ?? invInputs.annualInflation;
  const mirrorDeposits = extractRealEstateOutOfPocketSeries(reSummary);
  const { deposits: customDeposits } = buildInvestmentDepositsSeries(invInputs);
  const tradingFeePercent = getEffectiveTradingFeePercent(invInputs);
  const customTax = getCustomTaxConfig(invInputs);
  const cmYears = mode === 'mirror' ? reSummary.totalYears : Math.max(1, Math.round(invInputs.horizonYears));

  let capitalMarketNetProfit: number;
  let capitalMarketNetProfitReal: number;
  let capitalMarketOutOfPocket: number;
  let capitalMarketExitValue: number;
  let capitalMarketTax: number;
  let capitalMarketManagementFeeDrag: number;
  let capitalMarketTradingFees: number;
  let capitalMarketTotalDeductions: number;
  let capitalMarketIrr: number;
  let timeline: ComparisonPoint[] = [];

  const interimReProfits = computeInterimRealEstateProfits(reInputs, reSummary, annualInflation);
  const {
    points: realizedRePoints,
    handoverMonth,
    troughAtHandoverNominal,
  } = computeRealizedRealEstateTimeline(reInputs, reSummary);
  const handoverDateLabel = reSummary.keyHandoverDateLabel;
  const saleMonth = reSummary.totalMonths;
  const saleDateLabel = reSummary.exitDateLabel;
  const realizedTroughAtHandover = Math.round(troughAtHandoverNominal);
  const realizedTroughAtHandoverReal = Math.round(
    deflateToToday(
      troughAtHandoverNominal,
      Math.min(handoverMonth / 12, reSummary.totalYears),
      annualInflation,
      true
    )
  );

  if (mode === 'mirror') {
    const mirrorResult = simulateCashFlowPortfolio(
      mirrorDeposits,
      invInputs.expectedAnnualReturn,
      invInputs.annualManagementFee,
      tradingFeePercent,
      invInputs.taxTrack,
      annualInflation,
      customTax
    );

    // Measure pure fee drags on 0%-tax runs so interim withdrawal sell commissions are captured identically
    const mirrorWithFeesNoTax = simulateCashFlowPortfolio(
      mirrorDeposits,
      invInputs.expectedAnnualReturn,
      invInputs.annualManagementFee,
      tradingFeePercent,
      'exempt',
      annualInflation,
      undefined
    );
    const mirrorZeroMgmtNoTax =
      invInputs.annualManagementFee > 0
        ? simulateCashFlowPortfolio(
            mirrorDeposits,
            invInputs.expectedAnnualReturn,
            0,
            tradingFeePercent,
            'exempt',
            annualInflation,
            undefined
          )
        : mirrorWithFeesNoTax;
    const mirrorZeroAllNoTax =
      invInputs.annualManagementFee > 0 || tradingFeePercent > 0
        ? simulateCashFlowPortfolio(
            mirrorDeposits,
            invInputs.expectedAnnualReturn,
            0,
            0,
            'exempt',
            annualInflation,
            undefined
          )
        : mirrorWithFeesNoTax;

    const mirrorMgmtDrag = Math.max(
      0,
      mirrorZeroMgmtNoTax.netProfitNominal - mirrorWithFeesNoTax.netProfitNominal
    );
    const mirrorTotalFeeDrag = Math.max(
      0,
      mirrorZeroAllNoTax.netProfitNominal - mirrorWithFeesNoTax.netProfitNominal
    );
    const mirrorTradingFeeDrag =
      tradingFeePercent > 0 ? Math.max(0, mirrorTotalFeeDrag - mirrorMgmtDrag) : 0;

    capitalMarketOutOfPocket = mirrorResult.totalContributions;
    capitalMarketExitValue = mirrorResult.netFinalBalanceNominal + mirrorResult.totalWithdrawals;
    capitalMarketNetProfit = mirrorResult.netProfitNominal;
    capitalMarketNetProfitReal = mirrorResult.netProfitReal;
    capitalMarketTax = mirrorResult.estimatedTaxAtExit;
    capitalMarketManagementFeeDrag = mirrorMgmtDrag;
    capitalMarketTradingFees = mirrorTradingFeeDrag;
    capitalMarketTotalDeductions = mirrorTotalFeeDrag + mirrorResult.estimatedTaxAtExit;

    const mirrorIrrFlows = [...mirrorResult.actualNetFlows];
    mirrorIrrFlows[mirrorIrrFlows.length - 1] += mirrorResult.netFinalBalanceNominal;
    capitalMarketIrr = calculateAnnualizedIRR(mirrorIrrFlows);

    timeline = reSummary.rows.map((row, idx) => {
      const isLast = idx === reSummary.rows.length - 1;
      const yrs = Math.min(row.month / 12, reSummary.totalYears);
      const reNom = interimReProfits[idx] ?? 0;
      const reReal = isLast
        ? reSummary.netProfitReal
        : deflateToToday(reNom, yrs, annualInflation, true);
      const rz = realizedRePoints[idx] ?? {
        realizedNominal: 0,
        cumExpensesNominal: 0,
        cumNetRentNominal: 0,
        realizedSaleGainNominal: 0,
        phase: 'construction' as const,
      };
      const rzReal = isLast
        ? reSummary.netProfitReal
        : deflateToToday(rz.realizedNominal, yrs, annualInflation, true);
      const cmPt = mirrorResult.months[idx];
      return {
        month: row.month,
        dateLabel: row.dateLabel,
        yearLabel: row.dateFullLabel,
        phase: rz.phase,
        realizedRealEstatePnl: Math.round(rz.realizedNominal),
        realizedRealEstatePnlReal: Math.round(rzReal),
        cumRealizedExpenses: Math.round(rz.cumExpensesNominal),
        cumRealizedExpensesReal: Math.round(
          deflateToToday(rz.cumExpensesNominal, yrs, annualInflation, true)
        ),
        cumNetRent: Math.round(rz.cumNetRentNominal),
        cumNetRentReal: Math.round(
          deflateToToday(rz.cumNetRentNominal, yrs, annualInflation, true)
        ),
        realizedSaleGain: Math.round(rz.realizedSaleGainNominal),
        realizedSaleGainReal: Math.round(
          deflateToToday(rz.realizedSaleGainNominal, yrs, annualInflation, true)
        ),
        realEstateNetProfit: Math.round(reNom),
        capitalMarketNetProfit: Math.round(cmPt?.netProfitNominal ?? 0),
        realEstateNetProfitReal: Math.round(reReal),
        capitalMarketNetProfitReal: Math.round(isLast ? capitalMarketNetProfitReal : cmPt?.netProfitReal ?? 0),
      };
    });
  } else {
    // STRICT SSOT: Exact equality to Tab 2
    capitalMarketOutOfPocket = invSummary.totalDeposited;
    capitalMarketExitValue = invSummary.netFinalBalanceNominal;
    capitalMarketNetProfit = invSummary.netProfitNominal;
    capitalMarketNetProfitReal = invSummary.netProfitReal;
    capitalMarketTax = invSummary.estimatedTaxAtExit;
    capitalMarketManagementFeeDrag = invSummary.managementFeeDrag;
    capitalMarketTradingFees = invSummary.tradingFeeDrag;
    capitalMarketTotalDeductions = invSummary.deductions.totalFeeAndTaxDeductions;

    const customIrrFlows = customDeposits.map((d) => -d);
    customIrrFlows[customIrrFlows.length - 1] += invSummary.netFinalBalanceNominal;
    capitalMarketIrr = calculateAnnualizedIRR(customIrrFlows);

    const maxMonths = Math.max(reSummary.totalMonths, invSummary.months.length);
    for (let m = 1; m <= maxMonths; m++) {
      const dateYM = addMonthsYM(reSummary.firstDrawdownDateYM, m - 1);
      const yrs = Math.min(m / 12, reSummary.totalYears);
      const reVal =
        m <= interimReProfits.length
          ? interimReProfits[m - 1]
          : interimReProfits[interimReProfits.length - 1] ?? 0;
      const reValReal =
        m >= interimReProfits.length
          ? reSummary.netProfitReal
          : deflateToToday(reVal, yrs, annualInflation, true);
      const rz =
        m <= realizedRePoints.length
          ? realizedRePoints[m - 1]
          : {
              ...(realizedRePoints[realizedRePoints.length - 1] ?? {
                realizedNominal: 0,
                cumExpensesNominal: 0,
                cumNetRentNominal: 0,
                realizedSaleGainNominal: 0,
              }),
              phase: 'sale' as const,
            };
      const rzReal =
        m >= realizedRePoints.length
          ? reSummary.netProfitReal
          : deflateToToday(rz.realizedNominal, yrs, annualInflation, true);
      const cmMonth =
        m <= invSummary.months.length
          ? invSummary.months[m - 1]
          : invSummary.months[invSummary.months.length - 1];
      const cmVal = cmMonth?.netProfitNominal ?? 0;
      const cmValReal = m >= invSummary.months.length ? capitalMarketNetProfitReal : cmMonth?.netProfitReal ?? 0;

      timeline.push({
        month: m,
        dateLabel: formatHebrewMonthYear(dateYM, true),
        yearLabel: formatHebrewMonthYear(dateYM, false),
        phase: rz.phase,
        realizedRealEstatePnl: Math.round(rz.realizedNominal),
        realizedRealEstatePnlReal: Math.round(rzReal),
        cumRealizedExpenses: Math.round(rz.cumExpensesNominal),
        cumRealizedExpensesReal: Math.round(
          deflateToToday(rz.cumExpensesNominal, yrs, annualInflation, true)
        ),
        cumNetRent: Math.round(rz.cumNetRentNominal),
        cumNetRentReal: Math.round(
          deflateToToday(rz.cumNetRentNominal, yrs, annualInflation, true)
        ),
        realizedSaleGain: Math.round(rz.realizedSaleGainNominal),
        realizedSaleGainReal: Math.round(
          deflateToToday(rz.realizedSaleGainNominal, yrs, annualInflation, true)
        ),
        realEstateNetProfit: Math.round(reVal),
        capitalMarketNetProfit: Math.round(cmVal),
        realEstateNetProfitReal: Math.round(reValReal),
        capitalMarketNetProfitReal: Math.round(cmValReal),
      });
    }
  }

  // STRICT SSOT: Exact equality to Tab 1
  const realEstateNetProfit = reSummary.netProfit;
  const realEstateNetProfitReal = reSummary.netProfitReal;

  const profitGap = Math.abs(realEstateNetProfit - capitalMarketNetProfit);
  const profitGapReal = Math.abs(realEstateNetProfitReal - capitalMarketNetProfitReal);

  const winner = decideWinner(realEstateNetProfit - capitalMarketNetProfit);
  const winnerReal = decideWinner(realEstateNetProfitReal - capitalMarketNetProfitReal);

  const breakEvenDeposits = mode === 'mirror' ? mirrorDeposits : customDeposits;
  const breakEvenStockReturn = findBreakEvenStockReturn(
    breakEvenDeposits,
    realEstateNetProfit,
    invInputs,
    annualInflation,
    false
  );
  const breakEvenStockReturnReal = findBreakEvenStockReturn(
    breakEvenDeposits,
    realEstateNetProfitReal,
    invInputs,
    annualInflation,
    true
  );

  const flipSalePriceDropPercent = computeExactFlipSalePriceDropPercent(
    reInputs,
    reSummary,
    capitalMarketNetProfit,
    annualInflation
  );

  // For Real mode: target RE nominal profit whose deflated value equals capitalMarketNetProfitReal
  const targetReNominalForRealParity =
    capitalMarketNetProfitReal * Math.pow(1 + Math.max(-99.99, annualInflation) / 100, reSummary.totalYears);
  const flipSalePriceDropPercentReal = computeExactFlipSalePriceDropPercent(
    reInputs,
    reSummary,
    targetReNominalForRealParity,
    annualInflation
  );

  const centerApp = Number(reSummary.impliedAnnualAppreciation.toFixed(2));
  const appreciationRates = [
    Number((centerApp - 2).toFixed(2)),
    centerApp,
    Number((centerApp + 2).toFixed(2)),
  ];

  const centerStock = Number(invInputs.expectedAnnualReturn.toFixed(2));
  const lowStock = Number((centerStock - 2.5).toFixed(2));
  const stockReturnRates = [
    Math.max(-5, lowStock),
    centerStock,
    Number((centerStock + 2.5).toFixed(2)),
  ];

  const sensitivityMatrix: SensitivityCell[][] = appreciationRates.map((appRate, rIdx) => {
    const reSim =
      rIdx === 1
        ? reSummary
        : calculateRealEstate(
            {
              ...reInputs,
              salePriceMode: 'appreciation',
              annualAppreciation: appRate,
              salePriceWaveDiscountPercent:
                reInputs.salePriceMode === 'manual' ? 0 : reInputs.salePriceWaveDiscountPercent,
            },
            globalSettings
          );
    const depositsForCell =
      mode === 'mirror' ? extractRealEstateOutOfPocketSeries(reSim) : customDeposits;

    return stockReturnRates.map((stockRate, cIdx) => {
      const isCenter = rIdx === 1 && cIdx === 1;
      let stockProfit: number;
      let stockProfitReal: number;

      if (isCenter) {
        stockProfit = capitalMarketNetProfit;
        stockProfitReal = capitalMarketNetProfitReal;
      } else {
        const evalRate = cIdx === 1 ? invInputs.expectedAnnualReturn : stockRate;
        const stockRes = simulateCashFlowPortfolio(
          depositsForCell,
          evalRate,
          invInputs.annualManagementFee,
          tradingFeePercent,
          invInputs.taxTrack,
          annualInflation,
          customTax
        );
        stockProfit = stockRes.netProfitNominal;
        stockProfitReal = stockRes.netProfitReal;
      }

      const diff = reSim.netProfit - stockProfit;
      const diffReal = reSim.netProfitReal - stockProfitReal;

      return {
        appreciationRate: appRate,
        stockReturnRate: stockRate,
        realEstateProfit: reSim.netProfit,
        stockProfit,
        difference: diff,
        winner: decideWinner(diff),
        realEstateProfitReal: reSim.netProfitReal,
        stockProfitReal,
        differenceReal: diffReal,
        winnerReal: decideWinner(diffReal),
      };
    });
  });

  return {
    mode,
    realEstateNetProfit,
    realEstateNetProfitReal,
    capitalMarketNetProfit,
    capitalMarketNetProfitReal,
    winner,
    winnerReal,
    profitGap,
    profitGapReal,
    breakEvenStockReturn,
    breakEvenStockReturnReal,
    flipSalePriceDropPercent,
    flipSalePriceDropPercentReal,
    realEstateOutOfPocket: reSummary.totalGrossCashOutOfPocket,
    capitalMarketOutOfPocket,
    realEstateExitValue: reSummary.totalNetCashEnding,
    capitalMarketExitValue,
    realEstateIrr: reSummary.annualizedIrrPercent,
    capitalMarketIrr,
    realEstateTax:
      reSummary.capitalGainsTax + reSummary.deductions.purchaseTax + reSummary.totalRentalTaxPaid,
    realEstateTotalExpensesAndTaxes: reSummary.deductions.totalAllExpensesAndTaxes,
    capitalMarketTax,
    capitalMarketManagementFeeDrag,
    capitalMarketTradingFees,
    capitalMarketTotalDeductions,
    handoverMonth,
    handoverDateLabel,
    saleMonth,
    saleDateLabel,
    realizedTroughAtHandover,
    realizedTroughAtHandoverReal,
    timeline,
    sensitivityMatrix,
    appreciationRates,
    stockReturnRates,
  };
}

/**
 * Backwards-compatible wrapper with original argument order.
 */
export function simulateComparison(
  reInputs: RealEstateInputs,
  reSummary: RealEstateSummary,
  invInputs: InvestmentInputs,
  invSummary: InvestmentSummary,
  mode: ComparisonMode,
  globalSettings: GlobalSimulationSettings = {
    showRealValues: invInputs.showRealValues,
    annualInflation: invInputs.annualInflation,
  }
): ComparisonSummary {
  return calculateComparison(reSummary, invSummary, reInputs, invInputs, mode, globalSettings);
}
