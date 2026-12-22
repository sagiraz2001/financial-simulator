import {
  ComparisonMode,
  ComparisonPoint,
  ComparisonSummary,
  InvestmentInputs,
  InvestmentSummary,
  RealEstateInputs,
  RealEstateSummary,
  SensitivityCell,
} from '../types/simulator';
import { addMonthsYM, formatHebrewMonthYear } from './formatters';
import { calculateAnnualizedIRR, simulateRealEstate } from './mortgageEngine';
import {
  buildInvestmentDepositsSeries,
  simulateCashFlowPortfolio,
} from './investmentEngine';

/**
 * Extracts exact monthly net out-of-pocket cash flows from Tab 1's Real Estate simulation
 * (including equity, later ancillary costs, mortgage, insurance, supplemental gap loan payments, and rent)
 * so Mirror Mode invests the exact same shekels on the exact same months.
 */
export function extractRealEstateOutOfPocketSeries(
  reSummary: RealEstateSummary
): number[] {
  const deposits: number[] = new Array(reSummary.totalMonths + 1).fill(0);
  deposits[0] = reSummary.effectiveInitialEquity + reSummary.laterAncillaryCosts;

  for (const row of reSummary.rows) {
    deposits[row.month] = -row.netCashFlowToDeal;
  }
  return deposits;
}

export function findBreakEvenStockReturn(
  deposits: number[],
  targetNetProfit: number,
  invInputs: InvestmentInputs
): number | null {
  const evalDiff = (annualRate: number): number => {
    const res = simulateCashFlowPortfolio(
      deposits,
      annualRate,
      invInputs.annualManagementFee,
      0,
      invInputs.taxTrack,
      invInputs.annualInflation
    );
    return res.netFinalBalanceNominal - res.totalDeposited - targetNetProfit;
  };

  let low = -25;
  let high = 65;
  let fLow = evalDiff(low);
  let fHigh = evalDiff(high);

  if (fLow * fHigh > 0) {
    return null;
  }

  for (let i = 0; i < 65; i++) {
    const mid = (low + high) / 2;
    const fMid = evalDiff(mid);
    if (Math.abs(fMid) < 0.5) return mid;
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

function computeInterimRealEstateProfits(
  reInputs: RealEstateInputs,
  reSummary: RealEstateSummary
): number[] {
  const effectiveAncillary = reSummary.effectiveAncillaryCosts;
  const impliedRate = reSummary.impliedAnnualAppreciation / 100;
  const waveDiscount = Math.min(50, Math.max(0, reInputs.salePriceWaveDiscountPercent || 0));
  let cumulativeMortgageAndIns = 0;
  let cumulativeGapPaid = 0;
  let cumulativeNetRent = 0;
  const profits: number[] = [];

  for (const row of reSummary.rows) {
    cumulativeMortgageAndIns += row.mortgagePayment + row.insurancePaid;
    cumulativeGapPaid += row.gapLoanPayment;
    cumulativeNetRent += row.effectiveRent;

    const currentMarketValue =
      reInputs.marketValue *
      Math.pow(1 + impliedRate, row.month / 12) *
      (1 - waveDiscount / 100);
    let tax = 0;
    if (!reInputs.capitalGainsTaxExempt) {
      const taxableGain = Math.max(
        0,
        currentMarketValue - reInputs.contractPrice - effectiveAncillary - reInputs.sellingCosts
      );
      tax = taxableGain * 0.25;
    }
    const cashIfSoldNow =
      currentMarketValue -
      row.remainingBalance -
      row.remainingGapBalance -
      reInputs.sellingCosts -
      tax;
    const netProfitNow =
      cashIfSoldNow +
      cumulativeNetRent -
      (reSummary.effectiveInitialEquity +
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

export function simulateComparison(
  reInputs: RealEstateInputs,
  reSummary: RealEstateSummary,
  invInputs: InvestmentInputs,
  invSummary: InvestmentSummary,
  mode: ComparisonMode
): ComparisonSummary {
  const mirrorDeposits = extractRealEstateOutOfPocketSeries(reSummary);
  const { deposits: customDeposits } = buildInvestmentDepositsSeries(invInputs);

  let capitalMarketNetProfit: number;
  let capitalMarketOutOfPocket: number;
  let capitalMarketExitValue: number;
  let capitalMarketTax: number;
  let capitalMarketIrr: number;
  let timeline: ComparisonPoint[] = [];

  const interimReProfits = computeInterimRealEstateProfits(reInputs, reSummary);

  if (mode === 'mirror') {
    const mirrorResult = simulateCashFlowPortfolio(
      mirrorDeposits,
      invInputs.expectedAnnualReturn,
      invInputs.annualManagementFee,
      0,
      invInputs.taxTrack,
      invInputs.annualInflation
    );

    capitalMarketOutOfPocket = mirrorResult.totalDeposited;
    capitalMarketExitValue = mirrorResult.netFinalBalanceNominal;
    capitalMarketNetProfit = mirrorResult.netFinalBalanceNominal - mirrorResult.totalDeposited;
    capitalMarketTax = mirrorResult.estimatedTaxAtExit;

    const mirrorIrrFlows = mirrorDeposits.map((d) => -d);
    mirrorIrrFlows[mirrorIrrFlows.length - 1] += mirrorResult.netFinalBalanceNominal;
    capitalMarketIrr = calculateAnnualizedIRR(mirrorIrrFlows);

    timeline = reSummary.rows.map((row, idx) => ({
      month: row.month,
      dateLabel: row.dateLabel,
      yearLabel: row.dateFullLabel,
      realEstateNetProfit: Math.round(interimReProfits[idx] ?? 0),
      capitalMarketNetProfit: Math.round(mirrorResult.months[idx]?.netProfitNominal ?? 0),
    }));
  } else {
    capitalMarketOutOfPocket = invSummary.totalDeposited;
    capitalMarketExitValue = invSummary.netFinalBalanceNominal;
    capitalMarketNetProfit = invSummary.netProfitNominal;
    capitalMarketTax = invSummary.estimatedTaxAtExit;

    const customIrrFlows = customDeposits.map((d) => -d);
    customIrrFlows[customIrrFlows.length - 1] += invSummary.netFinalBalanceNominal;
    capitalMarketIrr = calculateAnnualizedIRR(customIrrFlows);

    const maxMonths = Math.max(reSummary.totalMonths, invSummary.months.length);
    for (let m = 1; m <= maxMonths; m++) {
      const dateYM = addMonthsYM(reSummary.firstDrawdownDateYM, m - 1);
      const reVal =
        m <= interimReProfits.length
          ? interimReProfits[m - 1]
          : interimReProfits[interimReProfits.length - 1] ?? 0;
      const cmVal =
        m <= invSummary.months.length
          ? invSummary.months[m - 1].netProfitNominal
          : invSummary.months[invSummary.months.length - 1]?.netProfitNominal ?? 0;

      timeline.push({
        month: m,
        dateLabel: formatHebrewMonthYear(dateYM, true),
        yearLabel: formatHebrewMonthYear(dateYM, false),
        realEstateNetProfit: Math.round(reVal),
        capitalMarketNetProfit: Math.round(cmVal),
      });
    }
  }

  const realEstateNetProfit = reSummary.netProfit;
  const profitGap = Math.abs(realEstateNetProfit - capitalMarketNetProfit);
  let winner: 'realEstate' | 'capitalMarket' | 'tie' = 'tie';
  if (realEstateNetProfit > capitalMarketNetProfit + 100) winner = 'realEstate';
  else if (capitalMarketNetProfit > realEstateNetProfit + 100) winner = 'capitalMarket';

  const breakEvenDeposits = mode === 'mirror' ? mirrorDeposits : customDeposits;
  const breakEvenStockReturn = findBreakEvenStockReturn(
    breakEvenDeposits,
    realEstateNetProfit,
    invInputs
  );

  // Flip Sale Price Drop %: how much sale price can drop before RE net profit equals CM net profit
  const taxMultiplier = reInputs.capitalGainsTaxExempt ? 1 : 0.75;
  const requiredPriceDelta =
    (realEstateNetProfit - capitalMarketNetProfit) / taxMultiplier;
  const flipSalePriceDropPercent =
    reSummary.expectedSalePrice > 0
      ? (requiredPriceDelta / reSummary.expectedSalePrice) * 100
      : 0;

  const centerApp = Number(reSummary.impliedAnnualAppreciation.toFixed(2));
  const appreciationRates = [
    Number((centerApp - 2).toFixed(2)),
    centerApp,
    Number((centerApp + 2).toFixed(2)),
  ];

  const centerStock = Number(invInputs.expectedAnnualReturn.toFixed(2));
  const stockReturnRates = [
    Number(Math.max(0, centerStock - 2.5).toFixed(2)),
    centerStock,
    Number((centerStock + 2.5).toFixed(2)),
  ];

  const sensitivityMatrix: SensitivityCell[][] = appreciationRates.map((appRate, rIdx) => {
    const reSim =
      rIdx === 1
        ? reSummary
        : simulateRealEstate({
            ...reInputs,
            salePriceMode: 'appreciation',
            annualAppreciation: appRate,
          });
    const depositsForCell =
      mode === 'mirror' ? extractRealEstateOutOfPocketSeries(reSim) : customDeposits;

    return stockReturnRates.map((stockRate) => {
      const stockRes = simulateCashFlowPortfolio(
        depositsForCell,
        stockRate,
        invInputs.annualManagementFee,
        0,
        invInputs.taxTrack,
        invInputs.annualInflation
      );
      const stockProfit = stockRes.netFinalBalanceNominal - stockRes.totalDeposited;
      const diff = reSim.netProfit - stockProfit;
      let cellWinner: 'realEstate' | 'capitalMarket' | 'tie' = 'tie';
      if (diff > 500) cellWinner = 'realEstate';
      else if (diff < -500) cellWinner = 'capitalMarket';

      return {
        appreciationRate: appRate,
        stockReturnRate: stockRate,
        realEstateProfit: reSim.netProfit,
        stockProfit,
        difference: diff,
        winner: cellWinner,
      };
    });
  });

  return {
    mode,
    realEstateNetProfit,
    capitalMarketNetProfit,
    winner,
    profitGap,
    breakEvenStockReturn,
    flipSalePriceDropPercent,
    realEstateOutOfPocket: reSummary.totalOutOfPocket,
    capitalMarketOutOfPocket,
    realEstateExitValue: reSummary.cashFromSale,
    capitalMarketExitValue,
    realEstateIrr: reSummary.annualizedIrrPercent,
    capitalMarketIrr,
    realEstateTax: reSummary.capitalGainsTax,
    capitalMarketTax,
    timeline,
    sensitivityMatrix,
    appreciationRates,
    stockReturnRates,
  };
}
