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
import { calculateAnnualizedIRR, simulateRealEstate } from './mortgageEngine';
import { simulateCashFlowPortfolio } from './investmentEngine';

/**
 * Extracts exact out-of-pocket monthly cash flows from a Real Estate simulation
 * so the Capital Market mirror invests the exact same shekels on the exact same months.
 */
function extractRealEstateOutOfPocketSeries(
  reInputs: RealEstateInputs,
  reSummary: RealEstateSummary
): number[] {
  const effectiveAncillary = reInputs.useAncillaryBreakdown
    ? reInputs.ancillaryBreakdown.indexCost +
      reInputs.ancillaryBreakdown.legalAdvisorCost +
      reInputs.ancillaryBreakdown.acEquipmentCost
    : reInputs.ancillaryCosts;

  const deposits: number[] = new Array(reSummary.totalMonths + 1).fill(0);
  deposits[0] = reInputs.initialEquity + effectiveAncillary;

  for (const row of reSummary.rows) {
    // Only invest positive out-of-pocket contributions (when deal requires cash from household)
    deposits[row.month] = row.netCashFlowToDeal < 0 ? -row.netCashFlowToDeal : 0;
  }
  return deposits;
}

/**
 * Finds the annual gross stock return (%) needed for the capital market portfolio
 * to match the Real Estate net profit, via bisection.
 */
function findBreakEvenStockReturn(
  deposits: number[],
  targetNetProfit: number,
  invInputs: InvestmentInputs
): number | null {
  const evalDiff = (annualRate: number): number => {
    const res = simulateCashFlowPortfolio(
      deposits,
      annualRate,
      invInputs.annualManagementFee,
      invInputs.depositFee,
      invInputs.taxTrack,
      invInputs.annualInflation
    );
    return res.netFinalBalanceNominal - res.totalDeposited - targetNetProfit;
  };

  let low = -10;
  let high = 45;
  const fLow = evalDiff(low);
  const fHigh = evalDiff(high);

  if (fLow * fHigh > 0) {
    return null;
  }

  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    const fMid = evalDiff(mid);
    if (Math.abs(fMid) < 50) return mid;
    if (fLow * fMid <= 0) {
      high = mid;
    } else {
      low = mid;
    }
  }

  return (low + high) / 2;
}

/**
 * Computes an approximate interim real estate net profit at each month (for the head-to-head timeline chart).
 */
function computeInterimRealEstateProfits(
  reInputs: RealEstateInputs,
  reSummary: RealEstateSummary
): number[] {
  const effectiveAncillary = reInputs.useAncillaryBreakdown
    ? reInputs.ancillaryBreakdown.indexCost +
      reInputs.ancillaryBreakdown.legalAdvisorCost +
      reInputs.ancillaryBreakdown.acEquipmentCost
    : reInputs.ancillaryCosts;

  const impliedRate = reSummary.impliedAnnualAppreciation / 100;
  let cumulativeMortgageAndIns = 0;
  let cumulativeNetRent = 0;
  const profits: number[] = [];

  for (const row of reSummary.rows) {
    cumulativeMortgageAndIns += row.mortgagePayment + row.insurancePaid;
    cumulativeNetRent += row.effectiveRent;

    const currentMarketValue = reInputs.marketValue * Math.pow(1 + impliedRate, row.month / 12);
    let tax = 0;
    if (!reInputs.capitalGainsTaxExempt) {
      const taxableGain = Math.max(
        0,
        currentMarketValue - reInputs.contractPrice - effectiveAncillary - reInputs.sellingCosts
      );
      tax = taxableGain * 0.25;
    }
    const cashIfSoldNow =
      currentMarketValue - row.remainingBalance - reInputs.sellingCosts - tax;
    const netProfitNow =
      cashIfSoldNow +
      cumulativeNetRent -
      (reInputs.initialEquity + effectiveAncillary + cumulativeMortgageAndIns);
    profits.push(netProfitNow);
  }

  // Ensure the final month matches the exact exit netProfit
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
  const mirrorDeposits = extractRealEstateOutOfPocketSeries(reInputs, reSummary);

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
      invInputs.depositFee,
      invInputs.taxTrack,
      invInputs.annualInflation
    );

    capitalMarketOutOfPocket = mirrorResult.totalDeposited;
    capitalMarketExitValue = mirrorResult.netFinalBalanceNominal;
    capitalMarketNetProfit = mirrorResult.netFinalBalanceNominal - mirrorResult.totalDeposited;
    capitalMarketTax = mirrorResult.estimatedTaxAtExit;

    // IRR of mirror portfolio
    const mirrorIrrFlows = mirrorDeposits.map((d) => -d);
    mirrorIrrFlows[mirrorIrrFlows.length - 1] += mirrorResult.netFinalBalanceNominal;
    capitalMarketIrr = calculateAnnualizedIRR(mirrorIrrFlows);

    timeline = reSummary.rows.map((row, idx) => ({
      month: row.month,
      yearLabel: row.month % 12 === 0 ? `שנה ${row.month / 12}` : `חודש ${row.month}`,
      realEstateNetProfit: Math.round(interimReProfits[idx] ?? 0),
      capitalMarketNetProfit: Math.round(mirrorResult.months[idx]?.netProfitNominal ?? 0),
    }));
  } else {
    // Custom vs Custom
    capitalMarketOutOfPocket = invSummary.totalDeposited;
    capitalMarketExitValue = invSummary.netFinalBalanceNominal;
    capitalMarketNetProfit = invSummary.netProfitNominal;
    capitalMarketTax = invSummary.estimatedTaxAtExit;

    // IRR of custom portfolio
    const totalInvMonths = invSummary.months.length;
    const customIrrFlows: number[] = new Array(totalInvMonths + 1).fill(0);
    customIrrFlows[0] = -invInputs.initialLumpSum;
    for (let m = 1; m <= totalInvMonths; m++) {
      customIrrFlows[m] = -(
        invInputs.monthlyContribution +
        (m >= invInputs.futureStepUpMonth ? invInputs.futureStepUpAmount : 0)
      );
    }
    customIrrFlows[customIrrFlows.length - 1] += invSummary.netFinalBalanceNominal;
    capitalMarketIrr = calculateAnnualizedIRR(customIrrFlows);

    const maxMonths = Math.max(reSummary.totalMonths, invSummary.months.length);
    for (let m = 1; m <= maxMonths; m++) {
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
        yearLabel: m % 12 === 0 ? `שנה ${m / 12}` : `חודש ${m}`,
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

  const breakEvenDeposits =
    mode === 'mirror'
      ? mirrorDeposits
      : (() => {
          const totalM = Math.max(1, Math.round(invInputs.horizonYears * 12));
          const arr = new Array(totalM + 1).fill(0);
          arr[0] = invInputs.initialLumpSum;
          for (let m = 1; m <= totalM; m++) {
            arr[m] =
              invInputs.monthlyContribution +
              (m >= invInputs.futureStepUpMonth ? invInputs.futureStepUpAmount : 0);
          }
          return arr;
        })();

  const breakEvenStockReturn = findBreakEvenStockReturn(
    breakEvenDeposits,
    realEstateNetProfit,
    invInputs
  );

  // 3x3 Sensitivity Matrix: Property Appreciation [0%, 2%, 4%] vs Stock Return [6%, 8.5%, 11%]
  const appreciationRates = [0, 2, 4];
  const stockReturnRates = [6, 8.5, 11];

  const sensitivityMatrix: SensitivityCell[][] = appreciationRates.map((appRate) => {
    const reSim = simulateRealEstate({
      ...reInputs,
      salePriceMode: 'appreciation',
      annualAppreciation: appRate,
    });
    const depositsForCell =
      mode === 'mirror'
        ? extractRealEstateOutOfPocketSeries(reInputs, reSim)
        : breakEvenDeposits;

    return stockReturnRates.map((stockRate) => {
      const stockRes = simulateCashFlowPortfolio(
        depositsForCell,
        stockRate,
        invInputs.annualManagementFee,
        invInputs.depositFee,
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
