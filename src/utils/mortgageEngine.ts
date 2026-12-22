import {
  GraceMode,
  LegalSaleRuleTriggered,
  RealEstateInputs,
  RealEstateMonthRow,
  RealEstateSummary,
  TrancheComparisonRow,
} from '../types/simulator';
import { addMonthsYM, diffMonthsYM, formatHebrewMonthYear } from './formatters';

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
 * Compute tranche release months (1-based) spaced evenly across constructionMonths.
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
    low = -0.2;
    high = 0.5;
    npvLow = npv(low);
    npvHigh = npv(high);
    if (npvLow * npvHigh > 0) return 0;
  }

  for (let i = 0; i < 80; i++) {
    const mid = (low + high) / 2;
    const npvMid = npv(mid);
    if (Math.abs(npvMid) < 1e-4) {
      return (Math.pow(1 + mid, 12) - 1) * 100;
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
  return (Math.pow(1 + finalMonthly, 12) - 1) * 100;
}

function simulateConstructionForGrace(
  effectiveMortgageAmount: number,
  annualInterestRate: number,
  loanTermYears: number,
  constructionMonths: number,
  numTranches: number,
  gradualDrawdown: boolean,
  graceMode: GraceMode
): Map<number, number> {
  const monthlyRate = annualInterestRate / 100 / 12;
  const loanTermMonths = Math.max(12, Math.round(loanTermYears * 12));
  const trancheMap = getTrancheSchedule(
    effectiveMortgageAmount,
    constructionMonths,
    numTranches,
    gradualDrawdown
  );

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

export function simulateRealEstate(inputs: RealEstateInputs): RealEstateSummary {
  const constructionMonths = Math.max(0, Math.round(inputs.constructionMonths));
  const firstDrawdownDateYM = inputs.firstDrawdownDate || '2027-07';
  const lotteryDateYM = inputs.lotteryDate || '2026-07';
  const keyHandoverDateYM = addMonthsYM(firstDrawdownDateYM, constructionMonths);

  // Feature 2: Automatic 5/7-Year Legal Sale Rule Calculator
  let effectiveRentalMonths = Math.max(0, Math.round(inputs.rentalMonths));
  let legalSaleRuleTriggered: LegalSaleRuleTriggered = 'manual';

  if (inputs.autoLegalSaleRule) {
    const lotteryPlus7YM = addMonthsYM(lotteryDateYM, 84); // 7 years from lottery
    const keyPlus5YM = addMonthsYM(keyHandoverDateYM, 60); // 5 years from key handover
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

  const totalMonths = Math.max(1, constructionMonths + effectiveRentalMonths);
  const totalYears = totalMonths / 12;

  // Feature 4: Signing-Day Liquid Cash Cushion
  const cashCushion = Math.max(0, inputs.cashCushion || 0);
  const effectiveMortgageAmount = Math.max(0, inputs.mortgageAmount + cashCushion);
  const effectiveInitialEquity = Math.max(0, inputs.initialEquity - cashCushion);

  const monthlyRate = inputs.annualInterestRate / 100 / 12;
  const loanTermMonths = Math.max(12, Math.round(inputs.loanTermYears * 12));

  const effectiveAncillary = inputs.useAncillaryBreakdown
    ? inputs.ancillaryBreakdown.indexCost +
      inputs.ancillaryBreakdown.legalAdvisorCost +
      inputs.ancillaryBreakdown.acEquipmentCost
    : inputs.ancillaryCosts;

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

  const trancheMap = getTrancheSchedule(
    effectiveMortgageAmount,
    constructionMonths,
    inputs.numTranches,
    inputs.gradualDrawdown
  );

  const rows: RealEstateMonthRow[] = [];
  let balance = 0;
  let cumulativeDrawn = 0;
  let totalConstructionInterest = 0;
  let totalConstructionMortgagePaid = 0;
  let totalConstructionInsurance = 0;
  let totalRentalMortgagePaid = 0;
  let totalRentalInsurance = 0;
  let totalNetRentReceived = 0;
  let peakConstructionPayment = 0;
  let fullMonthlyMortgagePayment = 0;

  let cumulativeOutOfPocket = effectiveInitialEquity + effectiveAncillary;
  const irrCashFlows: number[] = [-(effectiveInitialEquity + effectiveAncillary)];

  const effectiveMonthlyRent = inputs.expectedRent * (1 - inputs.vacancyRate / 100);

  let minDisposableCashFlow = Number.POSITIVE_INFINITY;
  let minDisposableMonth = 1;
  let minDisposableDateLabel = formatHebrewMonthYear(firstDrawdownDateYM, true);

  if (constructionMonths === 0) {
    balance = effectiveMortgageAmount;
    cumulativeDrawn = effectiveMortgageAmount;
  }

  let fixedRentalSpitzer = 0;

  for (let m = 1; m <= totalMonths; m++) {
    const dateYM = addMonthsYM(firstDrawdownDateYM, m - 1);
    const dateLabel = formatHebrewMonthYear(dateYM, true);
    const dateFullLabel = formatHebrewMonthYear(dateYM, false);
    const isConstruction = m <= constructionMonths;

    // Feature 5: Cash flow ALWAYS uses actual net income (+ optional future raise)
    const householdIncome =
      inputs.netIncome + (m >= inputs.futureIncomeRaiseMonth ? inputs.futureIncomeRaise : 0);
    const tempExtra =
      inputs.tempExpenseEnabled && m <= inputs.tempExpenseMonths ? inputs.tempExpenseAmount : 0;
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
      if (m === constructionMonths + 1) {
        const remainingTerm = Math.max(1, loanTermMonths - constructionMonths);
        fixedRentalSpitzer = calcSpitzerPMT(balance, monthlyRate, remainingTerm);
        fullMonthlyMortgagePayment = fixedRentalSpitzer;
      }

      const interest = balance * monthlyRate;
      mortgagePayment = Math.min(balance + interest, fixedRentalSpitzer);
      interestPaid = interest;
      principalPaid = Math.max(0, mortgagePayment - interestPaid);
      balance = Math.max(0, balance - principalPaid);

      rentForMonth = effectiveMonthlyRent;
      totalRentalMortgagePaid += mortgagePayment;
      totalRentalInsurance += insurancePaid;
      totalNetRentReceived += rentForMonth;
    }

    const netCashFlowToDeal = rentForMonth - mortgagePayment - insurancePaid;
    if (netCashFlowToDeal < 0) {
      cumulativeOutOfPocket += -netCashFlowToDeal;
    }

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
    const remainingTerm = Math.max(1, loanTermMonths - constructionMonths);
    fullMonthlyMortgagePayment = calcSpitzerPMT(balance, monthlyRate, remainingTerm);
  }

  // Monthly payment delta attributable purely to the cash cushion
  const remainingTermPostConstruction = Math.max(1, loanTermMonths - constructionMonths);
  const cushionMonthlyPaymentDelta =
    cashCushion > 0
      ? calcSpitzerPMT(cashCushion, monthlyRate, remainingTermPostConstruction)
      : 0;

  const remainingBalanceAtExit = balance;

  // Expected Sale Price & Implied Appreciation
  let expectedSalePrice = inputs.marketValue;
  let impliedAnnualAppreciation = inputs.annualAppreciation;

  if (inputs.salePriceMode === 'appreciation') {
    expectedSalePrice =
      inputs.marketValue * Math.pow(1 + inputs.annualAppreciation / 100, totalYears);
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

  // Capital Gains Tax (מס שבח)
  const taxBasis = inputs.contractPrice + effectiveAncillary + inputs.sellingCosts;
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

  // True Net Profit (Zero Double-Counting)
  const totalCostsExcludingSale =
    effectiveInitialEquity +
    effectiveAncillary +
    totalMortgageAndInsurancePaid -
    totalNetRentReceived;

  const netProfit =
    expectedSalePrice -
    remainingBalanceAtExit -
    inputs.sellingCosts -
    capitalGainsTax -
    totalCostsExcludingSale;

  // Feature 3: Break-Even Sale Price & Neighborhood Flood Safety Margin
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

  // Feature 5: Separate Bank-Recognized Income vs Actual Income DTI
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

  // Tranche Comparison across all 3 grace modes
  const noGraceMap = simulateConstructionForGrace(
    effectiveMortgageAmount,
    inputs.annualInterestRate,
    inputs.loanTermYears,
    constructionMonths,
    inputs.numTranches,
    inputs.gradualDrawdown,
    'none'
  );
  const partialGraceMap = simulateConstructionForGrace(
    effectiveMortgageAmount,
    inputs.annualInterestRate,
    inputs.loanTermYears,
    constructionMonths,
    inputs.numTranches,
    inputs.gradualDrawdown,
    'partial'
  );
  const fullGraceMap = simulateConstructionForGrace(
    effectiveMortgageAmount,
    inputs.annualInterestRate,
    inputs.loanTermYears,
    constructionMonths,
    inputs.numTranches,
    inputs.gradualDrawdown,
    'full'
  );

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

  const daycareEndMonth =
    inputs.tempExpenseEnabled && inputs.tempExpenseMonths > 0 && inputs.tempExpenseMonths < totalMonths
      ? inputs.tempExpenseMonths + 1
      : null;
  const daycareEndDateLabel =
    daycareEndMonth !== null
      ? formatHebrewMonthYear(addMonthsYM(firstDrawdownDateYM, daycareEndMonth - 1), true)
      : null;

  return {
    rows,
    effectiveRentalMonths,
    totalMonths,
    totalYears,
    firstDrawdownDateYM,
    keyHandoverDateYM,
    keyHandoverDateLabel: formatHebrewMonthYear(keyHandoverDateYM, false),
    exitDateYM,
    exitDateLabel: formatHebrewMonthYear(exitDateYM, false),
    earliestExemptDateYM,
    earliestExemptDateLabel: formatHebrewMonthYear(earliestExemptDateYM, false),
    legalSaleRuleTriggered,
    daycareEndMonth,
    daycareEndDateLabel,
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
