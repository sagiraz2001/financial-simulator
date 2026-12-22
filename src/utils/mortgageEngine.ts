import {
  ComputedMilestoneRow,
  DEFAULT_CONTRACT_MILESTONES,
  GraceMode,
  HoldChartPoint,
  HoldHorizonRow,
  HoldVsSellSummary,
  InvestmentInputs,
  LegalSaleRuleTriggered,
  RealEstateInputs,
  RealEstateMonthRow,
  RealEstateSummary,
  TrancheComparisonRow,
} from '../types/simulator';
import {
  addMonthsYM,
  dateISOToYM,
  daysBetweenISO,
  diffMonthsYM,
  formatDateISODotted,
  formatHebrewMonthYear,
  minDateISO,
  parseYM,
} from './formatters';
import { simulateCashFlowPortfolio } from './investmentEngine';

/**
 * Standard Spitzer (annuity) monthly payment formula.
 */
export function calcSpitzerPMT(principal: number, monthlyRate: number, months: number): number {
  if (principal <= 0 || months <= 0) return 0;
  if (monthlyRate === 0) return principal / months;
  const factor = Math.pow(1 + monthlyRate, months);
  return (principal * (monthlyRate * factor)) / (factor - 1);
}

/**
 * Compute evenly spaced tranche release months (1-based) for 'even' mode.
 */
export function getTrancheSchedule(
  mortgageAmount: number,
  constructionMonths: number,
  numTranches: number,
  gradualDrawdown: boolean
): Map<number, number> {
  const map = new Map<number, number>();
  if (mortgageAmount <= 0) return map;

  if (!gradualDrawdown || constructionMonths <= 0 || numTranches <= 1) {
    map.set(1, mortgageAmount);
    return map;
  }

  const safeTranches = Math.max(1, Math.min(numTranches, constructionMonths));
  const trancheAmount = mortgageAmount / safeTranches;

  for (let k = 0; k < safeTranches; k++) {
    const month =
      safeTranches === 1
        ? 1
        : Math.round((k * (constructionMonths - 1)) / (safeTranches - 1)) + 1;
    map.set(month, (map.get(month) ?? 0) + trancheAmount);
  }
  return map;
}

/**
 * Computes annualized IRR (%) from a monthly cash flow series (index 0 = month 0).
 * Guaranteed finite output (never NaN or Infinity).
 */
export function calculateAnnualizedIRR(monthlyCashFlows: number[]): number {
  if (monthlyCashFlows.length < 2) return 0;

  let hasPositive = false;
  let hasNegative = false;
  for (const cf of monthlyCashFlows) {
    if (cf > 0.01) hasPositive = true;
    if (cf < -0.01) hasNegative = true;
  }
  if (!hasPositive || !hasNegative) return 0;

  const npv = (r: number): number => {
    let sum = 0;
    let denom = 1;
    const base = 1 + r;
    if (base <= 0.0001) return Number.POSITIVE_INFINITY;
    for (let t = 0; t < monthlyCashFlows.length; t++) {
      if (t > 0) denom *= base;
      sum += monthlyCashFlows[t] / denom;
    }
    return sum;
  };

  let low = -0.075;
  let high = 0.15;
  let npvLow = npv(low);
  let npvHigh = npv(high);

  if (npvLow * npvHigh > 0) {
    low = -0.25;
    high = 0.5;
    npvLow = npv(low);
    npvHigh = npv(high);
    if (npvLow * npvHigh > 0) return 0;
  }

  for (let i = 0; i < 80; i++) {
    const mid = (low + high) / 2;
    const npvMid = npv(mid);
    if (Math.abs(npvMid) < 1e-4) {
      const ann = (Math.pow(1 + mid, 12) - 1) * 100;
      return Number.isFinite(ann) ? ann : 0;
    }
    if (npvLow * npvMid <= 0) {
      high = mid;
      npvHigh = npvMid;
    } else {
      low = mid;
      npvLow = npvMid;
    }
  }

  const finalMonthly = (low + high) / 2;
  const ann = (Math.pow(1 + finalMonthly, 12) - 1) * 100;
  return Number.isFinite(ann) ? ann : 0;
}

function simulateConstructionMapForGrace(
  trancheMap: Map<number, number>,
  annualInterestRate: number,
  loanTermYears: number,
  constructionMonths: number,
  graceMode: GraceMode
): Map<number, number> {
  const monthlyRate = annualInterestRate / 100 / 12;
  const loanTermMonths = Math.max(12, Math.round(loanTermYears * 12));

  let balance = 0;
  const paymentsByMonth = new Map<number, number>();

  for (let m = 1; m <= constructionMonths; m++) {
    const drawn = trancheMap.get(m) ?? 0;
    balance += drawn;
    const remainingTerm = Math.max(1, loanTermMonths - m + 1);

    let payment = 0;
    const interest = balance * monthlyRate;

    if (graceMode === 'none') {
      payment = calcSpitzerPMT(balance, monthlyRate, remainingTerm);
      const principal = Math.max(0, payment - interest);
      balance = Math.max(0, balance - principal);
    } else if (graceMode === 'partial') {
      payment = interest;
    } else {
      payment = 0;
      balance += interest;
    }
    paymentsByMonth.set(m, payment);
  }

  return paymentsByMonth;
}

function computeRentalMonthEffectiveRent(
  rentalMonthIndex: number, // 1-based month of rental
  baseEffectiveMonthlyRent: number,
  inputs: RealEstateInputs,
  rentGrowthRatePercent = 0
): number {
  const yearIndex = Math.floor((rentalMonthIndex - 1) / 12);
  const grownRent =
    rentGrowthRatePercent > 0
      ? baseEffectiveMonthlyRent * Math.pow(1 + rentGrowthRatePercent / 100, yearIndex)
      : baseEffectiveMonthlyRent;

  if (!inputs.handoverSoftnessEnabled || rentalMonthIndex > 24) {
    return grownRent;
  }

  const extraVacant = Math.max(0, Math.round(inputs.handoverSoftnessExtraVacantMonths || 0));
  if (rentalMonthIndex <= extraVacant) {
    return 0;
  }
  const discount = Math.min(80, Math.max(0, inputs.handoverSoftnessDiscountPercent || 0));
  return grownRent * (1 - discount / 100);
}

export function simulateRealEstate(inputs: RealEstateInputs): RealEstateSummary {
  const isContractMode = inputs.scheduleMode !== 'even';
  const milestonesSource =
    inputs.contractMilestones && inputs.contractMilestones.length > 0
      ? inputs.contractMilestones
      : DEFAULT_CONTRACT_MILESTONES;

  const signingDateISO = inputs.contractSigningDate || '2026-12-22';
  const handoverDateISO = inputs.handoverDate || '2029-09-15';
  const handoverYMFromContract = dateISOToYM(handoverDateISO, '2029-09');
  const lotteryDateYM = inputs.lotteryDate || '2026-07';

  const cashCushion = Math.max(0, inputs.cashCushion || 0);
  const effectiveInitialEquity = Math.max(0, inputs.initialEquity - cashCushion);
  const effectiveMortgageAmount = Math.max(0, inputs.mortgageAmount + cashCushion);

  const monthlyRate = inputs.annualInterestRate / 100 / 12;
  const loanTermMonths = Math.max(12, Math.round(inputs.loanTermYears * 12));

  // 1. Contractual Milestone Waterfall & Exact Madad Calculator
  const upfront20PercentRequired = Math.round(inputs.contractPrice * 0.2);
  const upfrontEquityGap = Math.max(0, upfront20PercentRequired - effectiveInitialEquity);

  let remainingEquityPool = effectiveInitialEquity;
  let runningMortgage = 0;
  let totalAutoMadad = 0;

  const rawMilestones = milestonesSource.map((ms) => {
    const totalAmount = Math.round(inputs.contractPrice * (ms.percentage / 100));
    const equityPortion = Math.min(remainingEquityPool, totalAmount);
    remainingEquityPool = Math.max(0, remainingEquityPool - equityPortion);
    const mortgageDrawdown = Math.max(0, totalAmount - equityPortion);
    runningMortgage += mortgageDrawdown;

    let madadCost = 0;
    if (ms.indexationRate > 0 && inputs.annualMadadRate > 0) {
      const cappedDate = minDateISO(ms.dateISO, handoverDateISO);
      const elapsedYears = daysBetweenISO(signingDateISO, cappedDate) / 365.25;
      const indexedPortion = totalAmount * ms.indexationRate;
      madadCost = indexedPortion * (Math.pow(1 + inputs.annualMadadRate / 100, elapsedYears) - 1);
    }
    totalAutoMadad += madadCost;

    const dateYM = dateISOToYM(ms.dateISO, '2027-07');
    return {
      ...ms,
      dateYM,
      dateDisplay: formatDateISODotted(ms.dateISO),
      dateLabel: formatHebrewMonthYear(dateYM, true),
      totalAmount,
      equityPortion,
      mortgageDrawdown,
      cumulativeMortgage: runningMortgage,
      madadCost,
    };
  });

  let firstDrawdownDateYM: string;
  let keyHandoverDateYM: string;
  let effectiveConstructionMonths: number;
  let trancheMap: Map<number, number>;

  if (isContractMode) {
    const firstMortgageMs = rawMilestones.find((m) => m.mortgageDrawdown > 0.01);
    firstDrawdownDateYM = firstMortgageMs ? firstMortgageMs.dateYM : '2027-07';
    keyHandoverDateYM = handoverYMFromContract;
    effectiveConstructionMonths = Math.max(
      1,
      diffMonthsYM(firstDrawdownDateYM, keyHandoverDateYM) + 1
    );

    trancheMap = new Map<number, number>();
    for (const ms of rawMilestones) {
      if (ms.mortgageDrawdown <= 0.01) continue;
      const mIndex = Math.max(
        1,
        Math.min(effectiveConstructionMonths, diffMonthsYM(firstDrawdownDateYM, ms.dateYM) + 1)
      );
      trancheMap.set(mIndex, (trancheMap.get(mIndex) ?? 0) + ms.mortgageDrawdown);
    }
  } else {
    firstDrawdownDateYM = inputs.firstDrawdownDate || '2027-07';
    effectiveConstructionMonths = Math.max(0, Math.round(inputs.constructionMonths));
    keyHandoverDateYM = addMonthsYM(firstDrawdownDateYM, effectiveConstructionMonths);
    trancheMap = getTrancheSchedule(
      effectiveMortgageAmount,
      effectiveConstructionMonths,
      inputs.numTranches,
      inputs.gradualDrawdown
    );
  }

  let effectiveRentalMonths = Math.max(0, Math.round(inputs.rentalMonths));
  let legalSaleRuleTriggered: LegalSaleRuleTriggered = 'manual';

  if (inputs.autoLegalSaleRule) {
    const lotteryPlus7YM = addMonthsYM(lotteryDateYM, 84);
    const keyPlus5YM = addMonthsYM(keyHandoverDateYM, 60);
    const diffLottery = diffMonthsYM(keyHandoverDateYM, lotteryPlus7YM);
    const diffKey5 = diffMonthsYM(keyHandoverDateYM, keyPlus5YM);

    if (diffLottery <= diffKey5) {
      effectiveRentalMonths = Math.max(0, diffLottery);
      legalSaleRuleTriggered = 'lottery7';
    } else {
      effectiveRentalMonths = Math.max(0, diffKey5);
      legalSaleRuleTriggered = 'key5';
    }
  }

  const exitDateYM = addMonthsYM(keyHandoverDateYM, effectiveRentalMonths);
  const earliestExemptDateYM = addMonthsYM(keyHandoverDateYM, 18);

  const totalMonths = Math.max(1, effectiveConstructionMonths + effectiveRentalMonths);
  const totalYears = totalMonths / 12;

  let effectiveAncillaryCosts: number;
  if (isContractMode && inputs.autoCalculateMadad) {
    effectiveAncillaryCosts =
      totalAutoMadad +
      inputs.ancillaryBreakdown.legalAdvisorCost +
      inputs.ancillaryBreakdown.acEquipmentCost;
  } else if (inputs.useAncillaryBreakdown) {
    effectiveAncillaryCosts =
      inputs.ancillaryBreakdown.indexCost +
      inputs.ancillaryBreakdown.legalAdvisorCost +
      inputs.ancillaryBreakdown.acEquipmentCost;
  } else {
    effectiveAncillaryCosts = inputs.ancillaryCosts;
  }

  const declaredExpensesTotal =
    inputs.expenses.currentRent +
    inputs.expenses.vaadBayit +
    inputs.expenses.arnona +
    inputs.expenses.electricity +
    inputs.expenses.water +
    inputs.expenses.daycare +
    inputs.expenses.groceries +
    inputs.expenses.fuel +
    inputs.expenses.privateInsurance;

  const totalMonthlyHouseholdExpenses = declaredExpensesTotal + inputs.expenses.miscExpenses;

  // 2. Month-by-Month Simulation
  const rows: RealEstateMonthRow[] = [];
  let balance = 0;
  let cumulativeDrawn = 0;
  let totalConstructionInterest = 0;
  let totalConstructionMortgagePaid = 0;
  let totalConstructionInsurance = 0;
  let totalRentalMortgagePaid = 0;
  let totalRentalInsurance = 0;
  let totalNetRentReceived = 0;
  let totalRentWithoutSoftness = 0;
  let peakConstructionPayment = 0;
  let fullMonthlyMortgagePayment = 0;

  let cumulativeOutOfPocket = effectiveInitialEquity + effectiveAncillaryCosts;
  const irrCashFlows: number[] = [-(effectiveInitialEquity + effectiveAncillaryCosts)];

  const baseEffectiveMonthlyRent = inputs.expectedRent * (1 - inputs.vacancyRate / 100);

  let minDisposableCashFlow = Number.POSITIVE_INFINITY;
  let minDisposableMonth = 1;
  let minDisposableDateLabel = formatHebrewMonthYear(firstDrawdownDateYM, true);

  if (effectiveConstructionMonths === 0) {
    balance = effectiveMortgageAmount;
    cumulativeDrawn = effectiveMortgageAmount;
  }

  let fixedRentalSpitzer = 0;
  const daycareAnchorYM = isContractMode ? '2027-07' : firstDrawdownDateYM;

  for (let m = 1; m <= totalMonths; m++) {
    const dateYM = addMonthsYM(firstDrawdownDateYM, m - 1);
    const dateLabel = formatHebrewMonthYear(dateYM, true);
    const dateFullLabel = formatHebrewMonthYear(dateYM, false);
    const isConstruction = m <= effectiveConstructionMonths;

    const householdIncome =
      inputs.netIncome + (m >= inputs.futureIncomeRaiseMonth ? inputs.futureIncomeRaise : 0);

    const monthsSinceDaycareStart = diffMonthsYM(daycareAnchorYM, dateYM);
    const isDaycareOverlapMonth =
      inputs.tempExpenseEnabled &&
      monthsSinceDaycareStart >= 0 &&
      monthsSinceDaycareStart < inputs.tempExpenseMonths;
    const tempExtra = isDaycareOverlapMonth ? inputs.tempExpenseAmount : 0;

    const householdExpenses = totalMonthlyHouseholdExpenses + tempExtra + inputs.otherLoans;

    let trancheDrawn = 0;
    let interestPaid = 0;
    let principalPaid = 0;
    let mortgagePayment = 0;
    const insurancePaid = inputs.monthlyInsurance;
    let rentForMonth = 0;

    if (isConstruction) {
      trancheDrawn = trancheMap.get(m) ?? 0;
      balance += trancheDrawn;
      cumulativeDrawn += trancheDrawn;

      const interest = balance * monthlyRate;
      if (inputs.graceMode === 'none') {
        const remainingTerm = Math.max(1, loanTermMonths - m + 1);
        mortgagePayment = calcSpitzerPMT(balance, monthlyRate, remainingTerm);
        interestPaid = interest;
        principalPaid = Math.max(0, mortgagePayment - interestPaid);
        balance = Math.max(0, balance - principalPaid);
      } else if (inputs.graceMode === 'partial') {
        mortgagePayment = interest;
        interestPaid = interest;
        principalPaid = 0;
      } else {
        mortgagePayment = 0;
        interestPaid = 0;
        principalPaid = 0;
        balance += interest;
      }

      totalConstructionInterest += inputs.graceMode === 'full' ? interest : interestPaid;
      totalConstructionMortgagePaid += mortgagePayment;
      totalConstructionInsurance += insurancePaid;
      if (mortgagePayment > peakConstructionPayment) {
        peakConstructionPayment = mortgagePayment;
      }
    } else {
      const rentalMonthIdx = m - effectiveConstructionMonths;
      if (rentalMonthIdx === 1) {
        const remainingTerm = Math.max(1, loanTermMonths - effectiveConstructionMonths);
        fixedRentalSpitzer = calcSpitzerPMT(balance, monthlyRate, remainingTerm);
        fullMonthlyMortgagePayment = fixedRentalSpitzer;
      }

      const interest = balance * monthlyRate;
      mortgagePayment = Math.min(balance + interest, fixedRentalSpitzer);
      interestPaid = interest;
      principalPaid = Math.max(0, mortgagePayment - interestPaid);
      balance = Math.max(0, balance - principalPaid);

      rentForMonth = computeRentalMonthEffectiveRent(
        rentalMonthIdx,
        baseEffectiveMonthlyRent,
        inputs,
        0
      );
      totalRentWithoutSoftness += baseEffectiveMonthlyRent;
      totalRentalMortgagePaid += mortgagePayment;
      totalRentalInsurance += insurancePaid;
      totalNetRentReceived += rentForMonth;
    }

    const netCashFlowToDeal = rentForMonth - mortgagePayment - insurancePaid;
    // Net out-of-pocket: outflows add, any net positive surplus reduces net cash out-of-pocket
    cumulativeOutOfPocket = Math.max(0, cumulativeOutOfPocket - netCashFlowToDeal);

    const disposableCashFlow =
      householdIncome - householdExpenses - mortgagePayment - insurancePaid + rentForMonth;

    if (disposableCashFlow < minDisposableCashFlow) {
      minDisposableCashFlow = disposableCashFlow;
      minDisposableMonth = m;
      minDisposableDateLabel = dateLabel;
    }

    irrCashFlows.push(netCashFlowToDeal);

    rows.push({
      month: m,
      dateYM,
      dateLabel,
      dateFullLabel,
      phase: isConstruction ? 'construction' : 'rental',
      trancheDrawn,
      cumulativeDrawn,
      interestPaid,
      principalPaid,
      mortgagePayment,
      insurancePaid,
      effectiveRent: rentForMonth,
      householdIncome,
      householdExpenses,
      disposableCashFlow,
      remainingBalance: balance,
      cumulativeOutOfPocket,
      netCashFlowToDeal,
    });
  }

  if (effectiveRentalMonths === 0) {
    const remainingTerm = Math.max(1, loanTermMonths - effectiveConstructionMonths);
    fullMonthlyMortgagePayment = calcSpitzerPMT(balance, monthlyRate, remainingTerm);
  }

  const remainingTermPostConstruction = Math.max(1, loanTermMonths - effectiveConstructionMonths);
  const cushionMonthlyPaymentDelta =
    cashCushion > 0
      ? calcSpitzerPMT(cashCushion, monthlyRate, remainingTermPostConstruction)
      : 0;

  const remainingBalanceAtExit = balance;
  const handoverSoftnessProfitImpact = Math.max(0, totalRentWithoutSoftness - totalNetRentReceived);

  // Expected Sale Price & Implied Appreciation (including optional supply-wave discount)
  const waveDiscount = Math.min(50, Math.max(0, inputs.salePriceWaveDiscountPercent || 0));
  let expectedSalePrice = inputs.marketValue;
  let impliedAnnualAppreciation = inputs.annualAppreciation;

  if (inputs.salePriceMode === 'appreciation') {
    const baseMarketAppreciated =
      inputs.marketValue * Math.pow(1 + inputs.annualAppreciation / 100, totalYears);
    expectedSalePrice = baseMarketAppreciated * (1 - waveDiscount / 100);
    impliedAnnualAppreciation = inputs.annualAppreciation;
  } else {
    expectedSalePrice = inputs.manualSalePrice;
    if (inputs.marketValue > 0 && totalYears > 0 && expectedSalePrice > 0) {
      impliedAnnualAppreciation =
        (Math.pow(expectedSalePrice / inputs.marketValue, 1 / totalYears) - 1) * 100;
    } else {
      impliedAnnualAppreciation = 0;
    }
  }

  const taxBasis = inputs.contractPrice + effectiveAncillaryCosts + inputs.sellingCosts;
  let capitalGainsTax = 0;
  if (!inputs.capitalGainsTaxExempt) {
    const taxableGain = Math.max(0, expectedSalePrice - taxBasis);
    capitalGainsTax = taxableGain * 0.25;
  }

  const cashFromSale =
    expectedSalePrice - remainingBalanceAtExit - inputs.sellingCosts - capitalGainsTax;

  const totalMortgageAndInsurancePaid =
    totalConstructionMortgagePaid +
    totalConstructionInsurance +
    totalRentalMortgagePaid +
    totalRentalInsurance;

  const totalCostsExcludingSale =
    effectiveInitialEquity +
    effectiveAncillaryCosts +
    totalMortgageAndInsurancePaid -
    totalNetRentReceived;

  const netProfit =
    expectedSalePrice -
    remainingBalanceAtExit -
    inputs.sellingCosts -
    capitalGainsTax -
    totalCostsExcludingSale;

  const baseBreakEven = remainingBalanceAtExit + inputs.sellingCosts + totalCostsExcludingSale;
  let breakEvenSalePrice = baseBreakEven;
  if (!inputs.capitalGainsTaxExempt && baseBreakEven > taxBasis) {
    breakEvenSalePrice = (baseBreakEven - 0.25 * taxBasis) / 0.75;
  }
  const safetyMarginPercent =
    expectedSalePrice > 0
      ? ((expectedSalePrice - breakEvenSalePrice) / expectedSalePrice) * 100
      : 0;

  irrCashFlows[irrCashFlows.length - 1] += cashFromSale;
  const annualizedIrrPercent = calculateAnnualizedIRR(irrCashFlows);

  const totalRoiPercent =
    cumulativeOutOfPocket > 0 ? (netProfit / cumulativeOutOfPocket) * 100 : 0;

  const totalRentalNetGap =
    totalNetRentReceived - totalRentalMortgagePaid - totalRentalInsurance;
  const monthlyRentalNetGap =
    effectiveRentalMonths > 0 ? totalRentalNetGap / effectiveRentalMonths : 0;

  const effectiveBankIncome = inputs.separateBankIncome
    ? inputs.bankRecognizedIncome
    : inputs.netIncome;

  const dtiPercent =
    effectiveBankIncome > 0
      ? ((fullMonthlyMortgagePayment + inputs.otherLoans) / effectiveBankIncome) * 100
      : 0;

  const actualDtiPercent =
    inputs.netIncome > 0
      ? ((fullMonthlyMortgagePayment + inputs.otherLoans) / inputs.netIncome) * 100
      : 0;

  let dtiStatus: 'green' | 'yellow' | 'orange' | 'red' = 'green';
  if (dtiPercent > 40) dtiStatus = 'red';
  else if (dtiPercent > 38) dtiStatus = 'orange';
  else if (dtiPercent > 33) dtiStatus = 'yellow';

  const noGraceMap = simulateConstructionMapForGrace(
    trancheMap,
    inputs.annualInterestRate,
    inputs.loanTermYears,
    effectiveConstructionMonths,
    'none'
  );
  const partialGraceMap = simulateConstructionMapForGrace(
    trancheMap,
    inputs.annualInterestRate,
    inputs.loanTermYears,
    effectiveConstructionMonths,
    'partial'
  );
  const fullGraceMap = simulateConstructionMapForGrace(
    trancheMap,
    inputs.annualInterestRate,
    inputs.loanTermYears,
    effectiveConstructionMonths,
    'full'
  );

  const computedMilestones: ComputedMilestoneRow[] = rawMilestones.map((ms) => {
    const mIdx = diffMonthsYM(firstDrawdownDateYM, ms.dateYM) + 1;
    const hasMortgage =
      ms.cumulativeMortgage > 0.01 && mIdx >= 1 && mIdx <= effectiveConstructionMonths;
    return {
      id: ms.id,
      clause: ms.clause,
      label: ms.label,
      dateISO: ms.dateISO,
      dateDisplay: ms.dateDisplay,
      dateYM: ms.dateYM,
      dateLabel: ms.dateLabel,
      percentage: ms.percentage,
      indexationRate: ms.indexationRate,
      totalAmount: ms.totalAmount,
      equityPortion: ms.equityPortion,
      mortgageDrawdown: ms.mortgageDrawdown,
      cumulativeMortgage: ms.cumulativeMortgage,
      paymentPartialGrace: hasMortgage ? partialGraceMap.get(mIdx) ?? 0 : 0,
      paymentNoGrace: hasMortgage ? noGraceMap.get(mIdx) ?? 0 : 0,
      paymentFullGrace: hasMortgage ? fullGraceMap.get(mIdx) ?? 0 : 0,
      madadCost: ms.madadCost,
      note: ms.note,
    };
  });

  const trancheComparison: TrancheComparisonRow[] = [];
  const sortedTrancheMonths = Array.from(trancheMap.keys()).sort((a, b) => a - b);
  let runningDrawn = 0;
  sortedTrancheMonths.forEach((m, idx) => {
    runningDrawn += trancheMap.get(m) ?? 0;
    const trancheDateYM = addMonthsYM(firstDrawdownDateYM, m - 1);
    trancheComparison.push({
      trancheIndex: idx + 1,
      month: m,
      dateLabel: formatHebrewMonthYear(trancheDateYM, true),
      cumulativeDrawn: runningDrawn,
      paymentNoGrace: noGraceMap.get(m) ?? 0,
      paymentPartialGrace: partialGraceMap.get(m) ?? 0,
      paymentFullGrace: fullGraceMap.get(m) ?? 0,
    });
  });

  const builtInDiscount = inputs.marketValue - inputs.contractPrice;
  const ltvContract =
    inputs.contractPrice > 0 ? (effectiveMortgageAmount / inputs.contractPrice) * 100 : 0;
  const ltvMarket =
    inputs.marketValue > 0 ? (effectiveMortgageAmount / inputs.marketValue) * 100 : 0;

  const daycareEndYM = addMonthsYM(daycareAnchorYM, inputs.tempExpenseMonths);
  const daycareEndIdx = diffMonthsYM(firstDrawdownDateYM, daycareEndYM) + 1;
  const daycareEndMonth =
    inputs.tempExpenseEnabled && daycareEndIdx >= 1 && daycareEndIdx <= totalMonths
      ? daycareEndIdx
      : null;
  const daycareEndDateLabel =
    daycareEndMonth !== null ? formatHebrewMonthYear(daycareEndYM, true) : null;

  const firstMajorTrancheMs = computedMilestones.find((m) => m.clause === '2.2.3');
  const firstMajorTrancheDateLabel = isContractMode
    ? firstMajorTrancheMs?.dateLabel ?? null
    : null;

  return {
    rows,
    effectiveConstructionMonths,
    effectiveRentalMonths,
    totalMonths,
    totalYears,
    computedMilestones,
    totalAutoMadad,
    effectiveAncillaryCosts,
    upfront20PercentRequired,
    upfrontEquityGap,
    handoverSoftnessProfitImpact,
    firstDrawdownDateYM,
    keyHandoverDateYM,
    keyHandoverDateLabel: formatHebrewMonthYear(keyHandoverDateYM, false),
    handoverDateDisplay: isContractMode
      ? formatDateISODotted(handoverDateISO)
      : formatHebrewMonthYear(keyHandoverDateYM, false),
    exitDateYM,
    exitDateLabel: formatHebrewMonthYear(exitDateYM, false),
    earliestExemptDateYM,
    earliestExemptDateLabel: formatHebrewMonthYear(earliestExemptDateYM, false),
    legalSaleRuleTriggered,
    daycareEndMonth,
    daycareEndDateLabel,
    firstMajorTrancheDateLabel,
    effectiveMortgageAmount,
    effectiveInitialEquity,
    cushionMonthlyPaymentDelta,
    builtInDiscount,
    ltvContract,
    ltvMarket,
    ltvMarketWarning: ltvMarket > 75,
    expectedSalePrice,
    impliedAnnualAppreciation,
    breakEvenSalePrice,
    safetyMarginPercent,
    remainingBalanceAtExit,
    capitalGainsTax,
    cashFromSale,
    totalConstructionInterest,
    totalConstructionMortgagePaid,
    totalConstructionInsurance,
    totalRentalMortgagePaid,
    totalRentalInsurance,
    totalNetRentReceived,
    totalRentalNetGap,
    monthlyRentalNetGap,
    fullMonthlyMortgagePayment,
    peakConstructionPayment,
    totalMortgageAndInsurancePaid,
    totalOutOfPocket: cumulativeOutOfPocket,
    netProfit,
    totalRoiPercent,
    annualizedIrrPercent,
    effectiveBankIncome,
    dtiPercent,
    actualDtiPercent,
    dtiStatus,
    minDisposableCashFlow: Number.isFinite(minDisposableCashFlow) ? minDisposableCashFlow : 0,
    minDisposableMonth,
    minDisposableDateLabel,
    trancheComparison,
    declaredExpensesTotal,
    totalMonthlyHouseholdExpenses,
    rentTaxWarning: inputs.expectedRent > 5_650,
    exemptMonthsWarning: inputs.capitalGainsTaxExempt && effectiveRentalMonths < 18,
  };
}

/**
 * Part 2: "Hold vs. Sell" Engine ("מכירה מיד מול המשך החזקה")
 * Simulates holding the apartment past legal exit up to 30 years post-handover (360 months),
 * comparing cumulative Net Profit against selling at legal exit and investing the proceeds
 * (plus avoided monthly shortfalls) into Tab 2's Capital Market portfolio.
 */
export function simulateHoldVsSell(
  reInputs: RealEstateInputs,
  reSummary: RealEstateSummary,
  invInputs: InvestmentInputs
): HoldVsSellSummary {
  const maxHoldYears = 30;
  const maxHoldMonths = maxHoldYears * 12; // 360 months from handover
  const handoverYear = parseYM(reSummary.keyHandoverDateYM).year;
  const legalExitMonthsFromHandover = Math.max(1, reSummary.effectiveRentalMonths);
  const legalExitYear = parseYM(reSummary.exitDateYM).year;

  const monthlyRate = reInputs.annualInterestRate / 100 / 12;
  const baseEffectiveMonthlyRent = reInputs.expectedRent * (1 - reInputs.vacancyRate / 100);
  const rentGrowth = Math.max(0, reInputs.holdRentGrowthRate ?? 2.5);
  const appreciationRate = reSummary.impliedAnnualAppreciation / 100;
  const fixedSpitzer = reSummary.fullMonthlyMortgagePayment;

  // Start state right at handover (end of construction)
  const endConstRow = reSummary.rows[reSummary.effectiveConstructionMonths - 1];
  let balance = endConstRow ? endConstRow.remainingBalance : reSummary.effectiveMortgageAmount;
  let cumRentalMortgageAndIns = 0;
  let cumNetRent = 0;

  const constructionSunkCost =
    reSummary.effectiveInitialEquity +
    reSummary.effectiveAncillaryCosts +
    reSummary.totalConstructionMortgagePaid +
    reSummary.totalConstructionInsurance;

  const taxBasis =
    reInputs.contractPrice + reSummary.effectiveAncillaryCosts + reInputs.sellingCosts;

  // Track monthly rental net cash flows for every month 1..360 post-handover
  const monthlyHoldSnapshots: {
    rentalMonth: number;
    propertyValue: number;
    remainingMortgage: number;
    monthlyRent: number;
    monthlyMortgageAndIns: number;
    holdNetProfit: number;
    netRentalFlow: number;
  }[] = [];

  let cashFlowCrossoverYear: number | null = null;
  let cashFlowCrossoverYearsFromHandover: number | null = null;

  for (let rm = 1; rm <= maxHoldMonths; rm++) {
    const interest = balance > 0.01 ? balance * monthlyRate : 0;
    const mortgagePayment = balance > 0.01 ? Math.min(balance + interest, fixedSpitzer) : 0;
    const principalPaid = Math.max(0, mortgagePayment - interest);
    balance = Math.max(0, balance - principalPaid);
    const insurance = balance > 0.01 ? reInputs.monthlyInsurance : 0;

    const monthlyRent = computeRentalMonthEffectiveRent(
      rm,
      baseEffectiveMonthlyRent,
      reInputs,
      rentGrowth
    );
    const monthlyMortgageAndIns = mortgagePayment + insurance;
    const netRentalFlow = monthlyRent - monthlyMortgageAndIns;

    if (cashFlowCrossoverYear === null && rm > 24 && monthlyRent >= monthlyMortgageAndIns) {
      cashFlowCrossoverYearsFromHandover = Math.ceil(rm / 12);
      cashFlowCrossoverYear = handoverYear + cashFlowCrossoverYearsFromHandover;
    }

    cumRentalMortgageAndIns += monthlyMortgageAndIns;
    cumNetRent += monthlyRent;

    const totalYearsFromStart = (reSummary.effectiveConstructionMonths + rm) / 12;
    const propertyValue = reInputs.marketValue * Math.pow(1 + appreciationRate, totalYearsFromStart);

    let tax = 0;
    if (!reInputs.capitalGainsTaxExempt) {
      tax = Math.max(0, propertyValue - taxBasis) * 0.25;
    }
    const cashIfSold = propertyValue - balance - reInputs.sellingCosts - tax;
    const holdNetProfit = cashIfSold + cumNetRent - (constructionSunkCost + cumRentalMortgageAndIns);

    monthlyHoldSnapshots.push({
      rentalMonth: rm,
      propertyValue,
      remainingMortgage: balance,
      monthlyRent,
      monthlyMortgageAndIns,
      holdNetProfit,
      netRentalFlow,
    });
  }

  // Helper: compute "Sell at Legal Exit & Invest Proceeds in Tab 2 Track" net profit at target rentalMonth
  const computeSellAndInvestProfitAt = (targetRentalMonth: number): number => {
    if (targetRentalMonth <= legalExitMonthsFromHandover) {
      return reSummary.netProfit;
    }
    const extraMonths = targetRentalMonth - legalExitMonthsFromHandover;
    const flows: number[] = new Array(extraMonths + 1).fill(0);
    flows[0] = Math.max(0, reSummary.cashFromSale);

    // Avoided monthly shortfall is invested; foregone monthly surplus is withdrawn
    let extraOutOfPocketInvested = 0;
    for (let k = 1; k <= extraMonths; k++) {
      const snap = monthlyHoldSnapshots[legalExitMonthsFromHandover + k - 1];
      const avoidedOutflow = -snap.netRentalFlow; // positive when apartment had shortfall
      flows[k] = avoidedOutflow;
      extraOutOfPocketInvested += avoidedOutflow;
    }

    const invested = simulateCashFlowPortfolio(
      flows,
      invInputs.expectedAnnualReturn,
      invInputs.annualManagementFee,
      invInputs.depositFee,
      invInputs.taxTrack,
      invInputs.annualInflation
    );

    // Total cumulative net profit = Legal Exit profit + net investment gain from holding cash in market
    const marketGain = invested.netFinalBalanceNominal - (flows[0] + extraOutOfPocketInvested);
    return reSummary.netProfit + marketGain;
  };

  // Build comparison table rows: Legal Exit, 10y, 15y, 20y, 30y
  const buildRow = (
    key: HoldHorizonRow['key'],
    label: string,
    targetMonths: number
  ): HoldHorizonRow => {
    const safeMonth = Math.min(maxHoldMonths, Math.max(1, targetMonths));
    const snap = monthlyHoldSnapshots[safeMonth - 1];
    const sellProfit =
      key === 'exit' ? reSummary.netProfit : computeSellAndInvestProfitAt(safeMonth);
    const holdProfit = key === 'exit' ? reSummary.netProfit : snap.holdNetProfit;

    return {
      key,
      label,
      yearsFromHandover: Number((safeMonth / 12).toFixed(1)),
      calendarYear: handoverYear + Math.round(safeMonth / 12),
      propertyValue: key === 'exit' ? reSummary.expectedSalePrice : snap.propertyValue,
      remainingMortgage: key === 'exit' ? reSummary.remainingBalanceAtExit : snap.remainingMortgage,
      monthlyRentAtHorizon: snap.monthlyRent,
      monthlyNetCashFlowAtHorizon: snap.netRentalFlow,
      cumulativeHoldNetProfit: holdProfit,
      sellAndInvestNetProfit: sellProfit,
      differenceHoldMinusSell: holdProfit - sellProfit,
    };
  };

  const rows: HoldHorizonRow[] = [
    buildRow('exit', `מכירה מיד (${reSummary.exitDateLabel})`, legalExitMonthsFromHandover),
    buildRow('y10', 'החזקה 10 שנים', 120),
    buildRow('y15', 'החזקה 15 שנים', 180),
    buildRow('y20', 'החזקה 20 שנים', 240),
    buildRow('y30', 'עד סיום משכנתא (30 שנה)', 360),
  ];

  // Build yearly chart points up to selected holdHorizonYears (10 | 15 | 20 | 30)
  const selectedHorizon = reInputs.holdHorizonYears || 20;
  const chartPoints: HoldChartPoint[] = [];
  const exitYearFromHandover = Math.max(1, Math.round(legalExitMonthsFromHandover / 12));

  for (let y = 1; y <= selectedHorizon; y++) {
    const mIdx = y * 12;
    const snap = monthlyHoldSnapshots[mIdx - 1];
    const sellProfit =
      mIdx <= legalExitMonthsFromHandover
        ? snap.holdNetProfit
        : computeSellAndInvestProfitAt(mIdx);

    chartPoints.push({
      yearFromHandover: y,
      calendarYear: handoverYear + y,
      label: String(handoverYear + y),
      holdNetWealth: Math.round(snap.holdNetProfit),
      sellAndInvestNetWealth: Math.round(sellProfit),
      monthlyRent: Math.round(snap.monthlyRent),
      monthlyMortgageAndIns: Math.round(snap.monthlyMortgageAndIns),
      isLegalExit: y === exitYearFromHandover,
      isCrossover: cashFlowCrossoverYearsFromHandover === y,
    });
  }

  const selectedKeyMap: Record<number, HoldHorizonRow['key']> = {
    10: 'y10',
    15: 'y15',
    20: 'y20',
    30: 'y30',
  };
  const selectedHorizonRow =
    rows.find((r) => r.key === selectedKeyMap[selectedHorizon]) ?? rows[3];

  return {
    rows,
    chartPoints,
    cashFlowCrossoverYear,
    cashFlowCrossoverYearsFromHandover,
    legalExitYear,
    selectedHorizonRow,
  };
}
