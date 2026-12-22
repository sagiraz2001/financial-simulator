import {
  InvestmentInputs,
  InvestmentMonthPoint,
  InvestmentSummary,
  InvestmentYearRow,
  TaxTrack,
} from '../types/simulator';

interface SingleTrackResult {
  months: InvestmentMonthPoint[];
  totalDeposited: number;
  grossFinalBalance: number;
  totalFeesPaid: number;
  estimatedTaxAtExit: number;
  netFinalBalanceNominal: number;
  netFinalBalanceReal: number;
}

/**
 * Calculates Israeli capital gains tax at exit given gross balance, nominal cost basis,
 * and inflation-adjusted cost basis.
 */
export function computeIsraeliCapitalGainsTax(
  grossBalance: number,
  nominalBasis: number,
  inflationAdjustedBasis: number,
  taxTrack: TaxTrack
): number {
  if (taxTrack === 'exempt') return 0;
  if (taxTrack === 'nominal15') {
    const nominalGain = Math.max(0, grossBalance - nominalBasis);
    return nominalGain * 0.15;
  }
  // real25: 25% on real gains above inflation-adjusted cost basis (capped by nominal gain)
  const nominalGain = Math.max(0, grossBalance - nominalBasis);
  const realGain = Math.max(0, grossBalance - inflationAdjustedBasis);
  return Math.min(nominalGain, realGain) * 0.25;
}

/**
 * Simulates a single monthly-compounding capital market path given arbitrary monthly deposits.
 * Index 0 of depositsByMonth = initial lump sum at Month 0.
 * Indices 1..N = monthly contributions at Months 1..N.
 */
export function simulateCashFlowPortfolio(
  depositsByMonth: number[],
  annualReturnPercent: number,
  annualManagementFeePercent: number,
  depositFeePercent: number,
  taxTrack: TaxTrack,
  annualInflationPercent: number
): SingleTrackResult {
  const totalMonths = Math.max(1, depositsByMonth.length - 1);
  const monthlyReturn = Math.pow(1 + annualReturnPercent / 100, 1 / 12) - 1;
  const monthlyMgmtFee = annualManagementFeePercent / 100 / 12;
  const monthlyInflation = Math.pow(1 + annualInflationPercent / 100, 1 / 12) - 1;

  const initialGross = Math.max(0, depositsByMonth[0] ?? 0);
  const initialDepFee = initialGross * (depositFeePercent / 100);
  let balance = initialGross - initialDepFee;
  let totalDeposited = initialGross;
  let totalFeesPaid = initialDepFee;
  let inflationAdjustedBasis = initialGross;

  const months: InvestmentMonthPoint[] = [];

  for (let m = 1; m <= totalMonths; m++) {
    // Apply monthly return & management fee
    const growth = balance * monthlyReturn;
    const fee = (balance + Math.max(0, growth)) * monthlyMgmtFee;
    balance = Math.max(0, balance + growth - fee);
    totalFeesPaid += fee;

    // Inflate existing cost basis by 1 month of inflation
    inflationAdjustedBasis *= 1 + monthlyInflation;

    // Add monthly contribution (if any)
    const deposit = depositsByMonth[m] ?? 0;
    if (deposit > 0) {
      const depFee = deposit * (depositFeePercent / 100);
      balance += deposit - depFee;
      totalDeposited += deposit;
      totalFeesPaid += depFee;
      inflationAdjustedBasis += deposit;
    }

    const taxAtExit = computeIsraeliCapitalGainsTax(
      balance,
      totalDeposited,
      inflationAdjustedBasis,
      taxTrack
    );
    const netNominal = balance - taxAtExit;
    const inflationFactor = Math.pow(1 + annualInflationPercent / 100, m / 12);
    const netReal = inflationFactor > 0 ? netNominal / inflationFactor : netNominal;

    months.push({
      month: m,
      cumulativeDeposited: totalDeposited,
      grossBalance: balance,
      netBalanceNominal: netNominal,
      netBalanceReal: netReal,
      netProfitNominal: netNominal - totalDeposited,
      netProfitReal: netReal - totalDeposited / inflationFactor,
      estimatedTaxAtExit: taxAtExit,
    });
  }

  const last = months[months.length - 1];
  return {
    months,
    totalDeposited,
    grossFinalBalance: last?.grossBalance ?? balance,
    totalFeesPaid,
    estimatedTaxAtExit: last?.estimatedTaxAtExit ?? 0,
    netFinalBalanceNominal: last?.netBalanceNominal ?? balance,
    netFinalBalanceReal: last?.netBalanceReal ?? balance,
  };
}

export function simulateInvestment(inputs: InvestmentInputs): InvestmentSummary {
  const horizonYears = Math.max(1, Math.round(inputs.horizonYears));
  const totalMonths = horizonYears * 12;

  const deposits: number[] = new Array(totalMonths + 1).fill(0);
  deposits[0] = inputs.initialLumpSum;
  for (let m = 1; m <= totalMonths; m++) {
    deposits[m] =
      inputs.monthlyContribution +
      (m >= inputs.futureStepUpMonth ? inputs.futureStepUpAmount : 0);
  }

  const base = simulateCashFlowPortfolio(
    deposits,
    inputs.expectedAnnualReturn,
    inputs.annualManagementFee,
    inputs.depositFee,
    inputs.taxTrack,
    inputs.annualInflation
  );

  const pessimisticRate = Math.max(0, inputs.expectedAnnualReturn - inputs.volatilityRange);
  const optimisticRate = inputs.expectedAnnualReturn + inputs.volatilityRange;

  const pessimistic = simulateCashFlowPortfolio(
    deposits,
    pessimisticRate,
    inputs.annualManagementFee,
    inputs.depositFee,
    inputs.taxTrack,
    inputs.annualInflation
  );

  const optimistic = simulateCashFlowPortfolio(
    deposits,
    optimisticRate,
    inputs.annualManagementFee,
    inputs.depositFee,
    inputs.taxTrack,
    inputs.annualInflation
  );

  const years: InvestmentYearRow[] = [];
  for (let y = 1; y <= horizonYears; y++) {
    const idx = y * 12 - 1;
    const prevIdx = (y - 1) * 12 - 1;
    const cur = base.months[idx];
    const prevGross = prevIdx >= 0 ? base.months[prevIdx].grossBalance : inputs.initialLumpSum;
    const prevDep = prevIdx >= 0 ? base.months[prevIdx].cumulativeDeposited : inputs.initialLumpSum;
    const annualDeposits = cur.cumulativeDeposited - prevDep;
    const annualGain = cur.grossBalance - prevGross - annualDeposits;

    const pess = pessimistic.months[idx];
    const opt = optimistic.months[idx];

    years.push({
      year: y,
      cumulativeDeposited: cur.cumulativeDeposited,
      grossBalance: cur.grossBalance,
      annualGain,
      estimatedTaxAtExit: cur.estimatedTaxAtExit,
      netBalanceNominal: cur.netBalanceNominal,
      netBalanceReal: cur.netBalanceReal,
      pessimisticNetNominal: pess.netBalanceNominal,
      pessimisticNetReal: pess.netBalanceReal,
      optimisticNetNominal: opt.netBalanceNominal,
      optimisticNetReal: opt.netBalanceReal,
      netProfitNominal: cur.netProfitNominal,
      netProfitReal: cur.netProfitReal,
    });
  }

  const netProfitNominal = base.netFinalBalanceNominal - base.totalDeposited;
  const inflationFactorEnd = Math.pow(1 + inputs.annualInflation / 100, horizonYears);
  const netProfitReal = base.netFinalBalanceReal - base.totalDeposited / inflationFactorEnd;
  const compoundingSharePercent =
    base.netFinalBalanceNominal > 0
      ? Math.max(0, (netProfitNominal / base.netFinalBalanceNominal) * 100)
      : 0;

  const annualizedNetCagr =
    base.totalDeposited > 0 && base.netFinalBalanceNominal > 0
      ? (Math.pow(base.netFinalBalanceNominal / base.totalDeposited, 1 / horizonYears) - 1) * 100
      : 0;

  return {
    years,
    months: base.months,
    totalDeposited: base.totalDeposited,
    grossFinalBalance: base.grossFinalBalance,
    totalFeesPaid: base.totalFeesPaid,
    estimatedTaxAtExit: base.estimatedTaxAtExit,
    netFinalBalanceNominal: base.netFinalBalanceNominal,
    netFinalBalanceReal: base.netFinalBalanceReal,
    netProfitNominal,
    netProfitReal,
    compoundingSharePercent,
    pessimisticFinalNet: inputs.showRealValues
      ? pessimistic.netFinalBalanceReal
      : pessimistic.netFinalBalanceNominal,
    optimisticFinalNet: inputs.showRealValues
      ? optimistic.netFinalBalanceReal
      : optimistic.netFinalBalanceNominal,
    annualizedNetCagr,
  };
}
