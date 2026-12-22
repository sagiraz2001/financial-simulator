import {
  DepositIncreaseImpact,
  InvestmentInputs,
  InvestmentMonthPoint,
  InvestmentSummary,
  InvestmentYearRow,
  TaxTrack,
} from '../types/simulator';

export interface SingleTrackResult {
  months: InvestmentMonthPoint[];
  totalDeposited: number;
  indexedCostBasis: number;
  grossFinalBalance: number;
  totalFeesPaid: number;
  estimatedTaxAtExit: number;
  netFinalBalanceNominal: number;
  netFinalBalanceReal: number;
}

/**
 * Builds the exact monthly deposit series (index 0 = initial lump sum, indices 1..N = monthly contributions)
 * supporting multiple scheduled step-up rules (+₪ or =₪ by year or month) and an annual % escalator.
 */
export function buildInvestmentDepositsSeries(inputs: InvestmentInputs): {
  deposits: number[];
  stepUpYears: number[];
} {
  const horizonYears = Math.max(1, Math.round(inputs.horizonYears));
  const totalMonths = horizonYears * 12;
  const deposits: number[] = new Array(totalMonths + 1).fill(0);
  deposits[0] = Math.max(0, inputs.initialLumpSum);

  const rules = Array.isArray(inputs.depositStepUps) ? inputs.depositStepUps : [];
  const rulesByMonth = new Map<number, typeof rules>();
  const stepUpYearSet = new Set<number>();

  for (const rule of rules) {
    const targetMonth =
      rule.timingType === 'year'
        ? Math.max(1, (Math.round(rule.timingValue) - 1) * 12 + 1)
        : Math.max(1, Math.round(rule.timingValue));
    if (targetMonth <= totalMonths) {
      const existing = rulesByMonth.get(targetMonth) ?? [];
      existing.push(rule);
      rulesByMonth.set(targetMonth, existing);
      stepUpYearSet.add(Math.ceil(targetMonth / 12));
    }
  }

  const escalatorFactor = 1 + Math.max(0, inputs.annualEscalatorPercent || 0) / 100;
  let currentMonthly = Math.max(0, inputs.monthlyContribution);

  for (let m = 1; m <= totalMonths; m++) {
    // Annual percentage escalator applies at the start of Year 2, 3, ... (months 13, 25, ...)
    if (m > 1 && (m - 1) % 12 === 0 && escalatorFactor > 1) {
      currentMonthly *= escalatorFactor;
    }

    // Apply scheduled multi-period step-up rules for this month
    const monthRules = rulesByMonth.get(m);
    if (monthRules) {
      for (const r of monthRules) {
        if (r.mode === 'add') {
          currentMonthly = Math.max(0, currentMonthly + r.amount);
        } else {
          currentMonthly = Math.max(0, r.amount);
        }
      }
    }

    // Backwards compatibility for legacy single step-up field if no rules exist
    if (
      rules.length === 0 &&
      inputs.futureStepUpAmount > 0 &&
      m === Math.max(1, Math.round(inputs.futureStepUpMonth))
    ) {
      currentMonthly = Math.max(0, currentMonthly + inputs.futureStepUpAmount);
      stepUpYearSet.add(Math.ceil(m / 12));
    }

    deposits[m] = currentMonthly;
  }

  return {
    deposits,
    stepUpYears: Array.from(stepUpYearSet).sort((a, b) => a - b),
  };
}

/**
 * Calculates Israeli capital gains tax at exit per Israeli Tax Authority rules:
 * - real25: 25% on real gains above per-deposit CPI-indexed cost basis, capped at nominal gain (never negative).
 * - nominal15: 15% on positive nominal gains (unlinked shekel deposits).
 * - exempt: 0% (Keren Hishtalmut / Kupat Gemel exempt track).
 */
export function computeIsraeliCapitalGainsTax(
  grossBalance: number,
  nominalBasis: number,
  indexedCostBasis: number,
  taxTrack: TaxTrack
): number {
  if (taxTrack === 'exempt') return 0;
  const nominalGain = Math.max(0, grossBalance - nominalBasis);
  if (nominalGain <= 0) return 0;

  if (taxTrack === 'nominal15') {
    return nominalGain * 0.15;
  }

  const realGain = Math.max(0, grossBalance - indexedCostBasis);
  const taxableGain = Math.min(nominalGain, realGain);
  return taxableGain * 0.25;
}

/**
 * Simulates a single monthly-compounding capital market path given arbitrary monthly cash flows.
 * Uses exact effective monthly compounding:
 *   monthlyNetFactor = Math.pow(1 + R, 1 / 12) * Math.pow(1 - F, 1 / 12)
 * Uses exact per-deposit CPI inflation indexing for Israeli 25% real capital gains tax.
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
  const R = annualReturnPercent / 100;
  const F = Math.min(0.99, Math.max(0, annualManagementFeePercent / 100));
  const inf = annualInflationPercent / 100;

  const monthlyGrossFactor = Math.pow(1 + R, 1 / 12);
  const monthlyFeeRetention = Math.pow(1 - F, 1 / 12);
  const monthlyInflationFactor = Math.pow(1 + inf, 1 / 12);

  const initialGross = Math.max(0, depositsByMonth[0] ?? 0);
  const initialDepFee = initialGross * (depositFeePercent / 100);
  let balance = initialGross - initialDepFee;
  let totalDeposited = initialGross;
  let totalFeesPaid = initialDepFee;
  let indexedCostBasis = initialGross;

  const months: InvestmentMonthPoint[] = [];

  for (let m = 1; m <= totalMonths; m++) {
    const balanceAfterGross = balance * monthlyGrossFactor;
    const balanceAfterFee = balanceAfterGross * monthlyFeeRetention;
    const mgmtFeeThisMonth = Math.max(0, balanceAfterGross - balanceAfterFee);
    balance = Math.max(0, balanceAfterFee);
    totalFeesPaid += mgmtFeeThisMonth;

    indexedCostBasis *= monthlyInflationFactor;

    const flow = depositsByMonth[m] ?? 0;
    if (flow > 0) {
      const depFee = flow * (depositFeePercent / 100);
      balance += flow - depFee;
      totalDeposited += flow;
      totalFeesPaid += depFee;
      indexedCostBasis += flow;
    } else if (flow < 0) {
      const withdrawal = Math.min(balance, -flow);
      const proportion = balance > 0 ? withdrawal / balance : 0;
      balance = Math.max(0, balance - withdrawal);
      totalDeposited = Math.max(0, totalDeposited - withdrawal);
      indexedCostBasis = Math.max(0, indexedCostBasis * (1 - proportion));
    }

    const taxAtExit = computeIsraeliCapitalGainsTax(
      balance,
      totalDeposited,
      indexedCostBasis,
      taxTrack
    );
    const netNominal = balance - taxAtExit;
    const cumulativeInflation = Math.pow(1 + inf, m / 12);
    const netReal = cumulativeInflation > 0 ? netNominal / cumulativeInflation : netNominal;

    months.push({
      month: m,
      monthlyDeposit: flow,
      cumulativeDeposited: totalDeposited,
      indexedCostBasis,
      grossBalance: balance,
      netBalanceNominal: netNominal,
      netBalanceReal: netReal,
      netProfitNominal: netNominal - totalDeposited,
      netProfitReal: netReal - totalDeposited / cumulativeInflation,
      estimatedTaxAtExit: taxAtExit,
    });
  }

  const last = months[months.length - 1];
  return {
    months,
    totalDeposited,
    indexedCostBasis: last?.indexedCostBasis ?? indexedCostBasis,
    grossFinalBalance: last?.grossBalance ?? balance,
    totalFeesPaid,
    estimatedTaxAtExit: last?.estimatedTaxAtExit ?? 0,
    netFinalBalanceNominal: last?.netBalanceNominal ?? balance,
    netFinalBalanceReal: last?.netBalanceReal ?? balance,
  };
}

export function simulateInvestment(inputs: InvestmentInputs): InvestmentSummary {
  const horizonYears = Math.max(1, Math.round(inputs.horizonYears));
  const { deposits, stepUpYears } = buildInvestmentDepositsSeries(inputs);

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

  // Silent baseline comparison when any step-up or annual escalator is active
  const hasIncreases =
    (inputs.depositStepUps?.length ?? 0) > 0 ||
    (inputs.annualEscalatorPercent || 0) > 0 ||
    (inputs.futureStepUpAmount || 0) > 0;

  let increaseImpact: DepositIncreaseImpact = {
    hasIncreases: false,
    extraDeposited: 0,
    extraNetProfit: 0,
    totalExtraWealth: 0,
    stepUpYears,
  };

  if (hasIncreases) {
    const { deposits: baselineDeposits } = buildInvestmentDepositsSeries({
      ...inputs,
      depositStepUps: [],
      annualEscalatorPercent: 0,
      futureStepUpAmount: 0,
    });
    const baseline = simulateCashFlowPortfolio(
      baselineDeposits,
      inputs.expectedAnnualReturn,
      inputs.annualManagementFee,
      inputs.depositFee,
      inputs.taxTrack,
      inputs.annualInflation
    );
    const extraDeposited = base.totalDeposited - baseline.totalDeposited;
    const totalExtraWealth = base.netFinalBalanceNominal - baseline.netFinalBalanceNominal;
    const extraNetProfit = totalExtraWealth - extraDeposited;
    increaseImpact = {
      hasIncreases: Math.abs(extraDeposited) > 1 || Math.abs(totalExtraWealth) > 1,
      extraDeposited,
      extraNetProfit,
      totalExtraWealth,
      stepUpYears,
    };
  }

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
      annualDeposits,
      monthlyContributionAtYearEnd: cur.monthlyDeposit,
      cumulativeDeposited: cur.cumulativeDeposited,
      indexedCostBasis: cur.indexedCostBasis,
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
    indexedCostBasis: base.indexedCostBasis,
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
    increaseImpact,
  };
}
