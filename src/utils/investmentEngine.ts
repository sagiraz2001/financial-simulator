import {
  ISRAELI_CAPITAL_GAINS_TAX,
} from '../config/israeliBenchmarks';
import {
  DEFAULT_GLOBAL_SETTINGS,
  DepositIncreaseImpact,
  GlobalSimulationSettings,
  InvestmentInputs,
  InvestmentMonthPoint,
  InvestmentSummary,
  InvestmentYearRow,
  TaxTrack,
} from '../types/simulator';
import { calculateAnnualizedIRR } from './irr';

export interface CustomTaxConfig {
  enabled: boolean;
  ratePercent: number;
  isReal: boolean;
}

export interface SingleTrackResult {
  months: InvestmentMonthPoint[];
  totalDeposited: number; // net out-of-pocket (clamped >= 0)
  totalContributions: number; // gross cash contributed
  totalWithdrawals: number; // gross cash withdrawn
  actualNetFlows: number[]; // exact realized monthly cash flows for IRR
  indexedCostBasis: number;
  grossFinalBalance: number;
  managementFeesPaid: number;
  tradingFeesPaid: number;
  exitSellFee: number;
  totalFeesPaid: number;
  estimatedTaxAtExit: number;
  netFinalBalanceNominal: number;
  netFinalBalanceReal: number;
  netProfitNominal: number; // true net profit including all realized withdrawals
  netProfitReal: number;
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
    }
  }

  const escalatorFactor = 1 + Math.max(0, inputs.annualEscalatorPercent || 0) / 100;
  let currentMonthly = Math.max(0, inputs.monthlyContribution);

  for (let m = 1; m <= totalMonths; m++) {
    if (m > 1 && (m - 1) % 12 === 0 && escalatorFactor > 1) {
      currentMonthly *= escalatorFactor;
    }

    const monthRules = rulesByMonth.get(m);
    if (monthRules) {
      const prevMonthly = currentMonthly;
      for (const r of monthRules) {
        if (r.mode === 'add') {
          currentMonthly = Math.max(0, currentMonthly + r.amount);
        } else {
          currentMonthly = Math.max(0, r.amount);
        }
      }
      if (Math.abs(currentMonthly - prevMonthly) > 0.01) {
        stepUpYearSet.add(Math.ceil(m / 12));
      }
    }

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
 * Calculates Israeli capital gains tax at redemption per Israeli Tax Authority rules:
 * - real25: 25% on real gains above per-deposit CPI-indexed cost basis, capped at nominal gain (never negative).
 * - nominal15: 15% on positive nominal gains (unlinked shekel deposits).
 * - exempt: 0% (Keren Hishtalmut after 6 years seniority).
 * - customTax: optional user override for tax % and real/nominal basis.
 */
export function computeIsraeliCapitalGainsTax(
  proceedsBeforeTax: number,
  nominalBasis: number,
  indexedCostBasis: number,
  taxTrack: TaxTrack,
  customTax?: CustomTaxConfig
): number {
  const nominalGain = Math.max(0, proceedsBeforeTax - nominalBasis);
  if (nominalGain <= 0) return 0;

  if (customTax?.enabled) {
    const rate = Math.min(1, Math.max(0, (customTax.ratePercent || 0) / 100));
    if (rate <= 0) return 0;
    if (customTax.isReal) {
      const realGain = Math.max(0, proceedsBeforeTax - indexedCostBasis);
      const taxableGain = Math.min(nominalGain, realGain);
      return taxableGain * rate;
    }
    return nominalGain * rate;
  }

  if (taxTrack === 'exempt') return 0;
  if (taxTrack === 'nominal15') {
    return nominalGain * ISRAELI_CAPITAL_GAINS_TAX.nominal15Rate;
  }

  const realGain = Math.max(0, proceedsBeforeTax - indexedCostBasis);
  const taxableGain = Math.min(nominalGain, realGain);
  return taxableGain * ISRAELI_CAPITAL_GAINS_TAX.real25Rate;
}

export function getCustomTaxConfig(inputs: InvestmentInputs): CustomTaxConfig | undefined {
  if (!inputs.customTaxRateEnabled) return undefined;
  return {
    enabled: true,
    ratePercent: Math.min(100, Math.max(0, inputs.customTaxRatePercent ?? 25)),
    isReal: inputs.customTaxIsReal ?? true,
  };
}

export function getEffectiveTradingFeePercent(inputs: InvestmentInputs): number {
  const raw =
    inputs.tradingFeePercent !== undefined && inputs.tradingFeePercent !== null
      ? inputs.tradingFeePercent
      : inputs.depositFee ?? 0;
  return Math.min(25, Math.max(0, raw || 0));
}

/**
 * Simulates a single monthly-compounding capital market path given arbitrary monthly cash flows.
 * Uses exact effective monthly compounding:
 *   monthlyGrossFactor = Math.pow(1 + R, 1 / 12)
 *   monthlyFeeRetention = Math.pow(1 - F, 1 / 12)
 * Applies optional buy/sell trading/brokerage commissions and exact per-deposit CPI-indexed Israeli capital gains tax.
 * Handles negative cash flows (withdrawals in Mirror Mode) accurately without dropping cash withdrawals when totalDeposited reaches 0.
 */
export function simulateCashFlowPortfolio(
  depositsByMonth: number[],
  annualReturnPercent: number,
  annualManagementFeePercent: number,
  tradingFeePercent: number,
  taxTrack: TaxTrack,
  annualInflationPercent: number,
  customTax?: CustomTaxConfig
): SingleTrackResult {
  const totalMonths = Math.max(1, depositsByMonth.length - 1);
  const safeAnnualR = Math.max(-99.99, annualReturnPercent);
  const safeAnnualInf = Math.max(-99.99, annualInflationPercent);
  const R = safeAnnualR / 100;
  const F = Math.min(1, Math.max(0, annualManagementFeePercent / 100));
  const inf = safeAnnualInf / 100;
  const tradeRate = Math.min(0.25, Math.max(0, (tradingFeePercent || 0) / 100));

  const monthlyGrossFactor = Math.pow(1 + R, 1 / 12);
  const monthlyFeeRetention = F >= 1 ? 0 : Math.pow(1 - F, 1 / 12);
  const monthlyInflationFactor = Math.pow(1 + inf, 1 / 12);

  const initialGross = Math.max(0, depositsByMonth[0] ?? 0);
  const initialBuyFee = initialGross * tradeRate;
  let balance = initialGross - initialBuyFee;
  let totalContributions = initialGross;
  let totalWithdrawals = 0;
  let nominalBasisRemaining = initialGross;
  let managementFeesPaid = 0;
  let buyTradingFeesPaid = initialBuyFee;
  let withdrawalTaxPaid = 0;
  let indexedCostBasis = initialGross;

  const actualNetFlows: number[] = [-initialGross];
  const months: InvestmentMonthPoint[] = [];

  for (let m = 1; m <= totalMonths; m++) {
    const balanceAfterGross = balance * monthlyGrossFactor;
    const balanceAfterFee = balanceAfterGross * monthlyFeeRetention;
    const mgmtFeeThisMonth = Math.max(0, balanceAfterGross - balanceAfterFee);
    balance = Math.max(0, balanceAfterFee);
    managementFeesPaid += mgmtFeeThisMonth;

    indexedCostBasis *= monthlyInflationFactor;

    const flow = depositsByMonth[m] ?? 0;
    let realizedFlowForIrr = 0;

    if (flow > 0) {
      const buyFee = flow * tradeRate;
      balance += flow - buyFee;
      totalContributions += flow;
      nominalBasisRemaining += flow;
      buyTradingFeesPaid += buyFee;
      indexedCostBasis += flow;
      realizedFlowForIrr = -flow;
    } else if (flow < 0) {
      const desiredWithdrawal = -flow;
      if (desiredWithdrawal > 0.0001 && balance > 0.0001) {
        const fullProceeds = Math.max(0, balance * (1 - tradeRate));
        const fullTax = computeIsraeliCapitalGainsTax(
          fullProceeds,
          nominalBasisRemaining,
          indexedCostBasis,
          taxTrack,
          customTax
        );
        const fullNetLiquidation = Math.max(0, fullProceeds - fullTax);
        if (fullNetLiquidation > 0.0001) {
          const proportion = Math.min(1, desiredWithdrawal / fullNetLiquidation);
          const grossWithdrawal = balance * proportion;
          const basisPortionNominal = nominalBasisRemaining * proportion;
          const basisPortionIndexed = indexedCostBasis * proportion;
          const sellFeeW = grossWithdrawal * tradeRate;
          const proceedsW = Math.max(0, grossWithdrawal - sellFeeW);
          const taxW = computeIsraeliCapitalGainsTax(
            proceedsW,
            basisPortionNominal,
            basisPortionIndexed,
            taxTrack,
            customTax
          );
          const netWithdrawnCash = Math.max(0, proceedsW - taxW);
          balance = Math.max(0, balance - grossWithdrawal);
          nominalBasisRemaining = Math.max(0, nominalBasisRemaining - basisPortionNominal);
          indexedCostBasis = Math.max(0, indexedCostBasis - basisPortionIndexed);
          buyTradingFeesPaid += sellFeeW;
          withdrawalTaxPaid += taxW;
          totalWithdrawals += netWithdrawnCash;
          realizedFlowForIrr = netWithdrawnCash;
        }
      }
    }

    actualNetFlows.push(realizedFlowForIrr);

    const netOutOfPocket = Math.max(0, totalContributions - totalWithdrawals);
    const sellFeeIfSoldNow = balance * tradeRate;
    const proceedsBeforeTax = Math.max(0, balance - sellFeeIfSoldNow);
    const exitTax = computeIsraeliCapitalGainsTax(
      proceedsBeforeTax,
      nominalBasisRemaining,
      indexedCostBasis,
      taxTrack,
      customTax
    );
    const totalTax = withdrawalTaxPaid + exitTax;
    const netNominal = proceedsBeforeTax - exitTax;
    const cumulativeInflation = Math.pow(1 + inf, m / 12);
    const safeInfl = cumulativeInflation > 1e-9 ? cumulativeInflation : 1;
    const netReal = netNominal / safeInfl;
    // True cumulative profit includes all realized net cash withdrawals + remaining net balance - total contributions
    const netProfitNominal = netNominal + totalWithdrawals - totalContributions;
    const netProfitReal = netProfitNominal / safeInfl;

    months.push({
      month: m,
      monthlyDeposit: flow,
      cumulativeDeposited: netOutOfPocket,
      indexedCostBasis,
      grossBalance: balance,
      netBalanceNominal: netNominal,
      netBalanceReal: netReal,
      netProfitNominal,
      netProfitReal,
      estimatedTaxAtExit: totalTax,
    });
  }

  const last = months[months.length - 1];
  const finalGross = last?.grossBalance ?? balance;
  const exitSellFee = finalGross * tradeRate;
  const tradingFeesPaid = buyTradingFeesPaid + exitSellFee;
  const totalFeesPaid = managementFeesPaid + tradingFeesPaid;
  const netOutOfPocketFinal = Math.max(0, totalContributions - totalWithdrawals);

  return {
    months,
    totalDeposited: netOutOfPocketFinal,
    totalContributions,
    totalWithdrawals,
    actualNetFlows,
    indexedCostBasis: last?.indexedCostBasis ?? indexedCostBasis,
    grossFinalBalance: finalGross,
    managementFeesPaid,
    tradingFeesPaid,
    exitSellFee,
    totalFeesPaid,
    estimatedTaxAtExit: last?.estimatedTaxAtExit ?? 0,
    netFinalBalanceNominal: last?.netBalanceNominal ?? finalGross,
    netFinalBalanceReal: last?.netBalanceReal ?? finalGross,
    netProfitNominal: last?.netProfitNominal ?? 0,
    netProfitReal: last?.netProfitReal ?? 0,
  };
}

export function getTaxTrackDisplayLabel(inputs: InvestmentInputs): string {
  if (inputs.customTaxRateEnabled) {
    return `${inputs.customTaxRatePercent}% ${inputs.customTaxIsReal ? 'ריאלי (מותאם)' : 'נומינלי (מותאם)'}`;
  }
  if (inputs.taxTrack === 'real25') {
    return '25% ריאלי מעל אינפלציה (גמל להשקעה / ETF)';
  }
  if (inputs.taxTrack === 'nominal15') {
    return '15% נומינלי (פיקדון לא צמוד)';
  }
  return '0% פטור ממס (קרן השתלמות)';
}

/**
 * Canonical Capital Market calculation engine (SSOT).
 * Computes exact net balance & profit AFTER cumulative management fees, trading fees, and legal redemption tax.
 */
export function calculateCapitalMarket(
  inputs: InvestmentInputs,
  globalSettings: GlobalSimulationSettings = {
    showRealValues: inputs.showRealValues,
    annualInflation: inputs.annualInflation,
  }
): InvestmentSummary {
  const horizonYears = Math.max(1, Math.round(inputs.horizonYears));
  const inflationRate = Math.max(
    -99.99,
    globalSettings.annualInflation ?? inputs.annualInflation
  );
  const showReal = globalSettings.showRealValues ?? inputs.showRealValues;
  const tradingFeePercent = getEffectiveTradingFeePercent(inputs);
  const customTax = getCustomTaxConfig(inputs);
  const { deposits, stepUpYears } = buildInvestmentDepositsSeries(inputs);

  const base = simulateCashFlowPortfolio(
    deposits,
    inputs.expectedAnnualReturn,
    inputs.annualManagementFee,
    tradingFeePercent,
    inputs.taxTrack,
    inflationRate,
    customTax
  );

  // Exact 0%-all-fees baseline so total fee drag captures the full compounding + cross-term drag
  const zeroAllFees =
    inputs.annualManagementFee > 0 || tradingFeePercent > 0
      ? simulateCashFlowPortfolio(
          deposits,
          inputs.expectedAnnualReturn,
          0,
          0,
          inputs.taxTrack,
          inflationRate,
          customTax
        )
      : base;

  // Exact cumulative management fee drag vs. 0% management fee baseline (holding trading fee constant)
  const zeroMgmtFee =
    inputs.annualManagementFee > 0
      ? simulateCashFlowPortfolio(
          deposits,
          inputs.expectedAnnualReturn,
          0,
          tradingFeePercent,
          inputs.taxTrack,
          inflationRate,
          customTax
        )
      : base;

  const managementFeeDrag = Math.max(
    0,
    zeroMgmtFee.grossFinalBalance - base.grossFinalBalance
  );

  // Exact total fee drag from 0%-all-fees baseline to proceeds-before-tax
  const proceedsBeforeTax = Math.max(0, base.grossFinalBalance - base.exitSellFee);
  const totalFeeDragAll = Math.max(0, zeroAllFees.grossFinalBalance - proceedsBeforeTax);
  const tradingFeeDrag =
    tradingFeePercent > 0 ? Math.max(0, totalFeeDragAll - managementFeeDrag) : 0;

  const pessimisticRate = Math.max(0, inputs.expectedAnnualReturn - inputs.volatilityRange);
  const optimisticRate = inputs.expectedAnnualReturn + inputs.volatilityRange;

  const pessimistic = simulateCashFlowPortfolio(
    deposits,
    pessimisticRate,
    inputs.annualManagementFee,
    tradingFeePercent,
    inputs.taxTrack,
    inflationRate,
    customTax
  );

  const optimistic = simulateCashFlowPortfolio(
    deposits,
    optimisticRate,
    inputs.annualManagementFee,
    tradingFeePercent,
    inputs.taxTrack,
    inflationRate,
    customTax
  );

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
      tradingFeePercent,
      inputs.taxTrack,
      inflationRate,
      customTax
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

  const safeInitial = Math.max(0, inputs.initialLumpSum);
  const years: InvestmentYearRow[] = [];
  for (let y = 1; y <= horizonYears; y++) {
    const idx = y * 12 - 1;
    const prevIdx = (y - 1) * 12 - 1;
    const cur = base.months[idx];
    const prevGross = prevIdx >= 0 ? base.months[prevIdx].grossBalance : safeInitial;
    const prevDep = prevIdx >= 0 ? base.months[prevIdx].cumulativeDeposited : safeInitial;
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

  const netProfitNominal = base.netProfitNominal;
  const netProfitReal = base.netProfitReal;
  const compoundingSharePercent =
    base.netFinalBalanceNominal > 0
      ? Math.max(0, (netProfitNominal / base.netFinalBalanceNominal) * 100)
      : 0;

  const cagrFlows = deposits.map((d) => -d);
  cagrFlows[cagrFlows.length - 1] += base.netFinalBalanceNominal;
  const annualizedNetCagr =
    base.totalDeposited > 0
      ? base.netFinalBalanceNominal <= 0
        ? -100
        : calculateAnnualizedIRR(cagrFlows)
      : 0;

  const hishtalmutShortHorizonWarning =
    !inputs.customTaxRateEnabled &&
    inputs.taxTrack === 'exempt' &&
    horizonYears < ISRAELI_CAPITAL_GAINS_TAX.hishtalmutMinYearsForExemption;

  const deductions = {
    directManagementFeesPaid: base.managementFeesPaid,
    managementFeeDrag,
    tradingFeesPaid: base.tradingFeesPaid,
    tradingFeeDrag,
    estimatedTaxAtExit: base.estimatedTaxAtExit,
    totalFeeAndTaxDeductions: totalFeeDragAll + base.estimatedTaxAtExit,
    totalDirectFeesAndTax: base.totalFeesPaid + base.estimatedTaxAtExit,
    taxTrackLabel: getTaxTrackDisplayLabel(inputs),
  };

  return {
    years,
    months: base.months,
    totalDeposited: base.totalDeposited,
    indexedCostBasis: base.indexedCostBasis,
    grossFinalBalance: base.grossFinalBalance,
    grossZeroFeeBalance: zeroAllFees.grossFinalBalance,
    totalFeesPaid: base.totalFeesPaid,
    managementFeesPaid: base.managementFeesPaid,
    managementFeeDrag,
    tradingFeesPaid: base.tradingFeesPaid,
    tradingFeeDrag,
    estimatedTaxAtExit: base.estimatedTaxAtExit,
    deductions,
    netFinalBalanceNominal: base.netFinalBalanceNominal,
    netFinalBalanceReal: base.netFinalBalanceReal,
    netProfitNominal,
    netProfitReal,
    compoundingSharePercent,
    pessimisticFinalNet: showReal
      ? pessimistic.netFinalBalanceReal
      : pessimistic.netFinalBalanceNominal,
    optimisticFinalNet: showReal
      ? optimistic.netFinalBalanceReal
      : optimistic.netFinalBalanceNominal,
    annualizedNetCagr,
    hishtalmutShortHorizonWarning,
    increaseImpact,
  };
}

/**
 * Backwards-compatible alias for calculateCapitalMarket.
 */
export function simulateInvestment(
  inputs: InvestmentInputs,
  globalSettings: GlobalSimulationSettings = {
    showRealValues: inputs.showRealValues,
    annualInflation: inputs.annualInflation ?? DEFAULT_GLOBAL_SETTINGS.annualInflation,
  }
): InvestmentSummary {
  return calculateCapitalMarket(inputs, globalSettings);
}
