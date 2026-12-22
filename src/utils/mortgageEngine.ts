import {
  GraceMode,
  RealEstateInputs,
  RealEstateMonthRow,
  RealEstateSummary,
  TrancheComparisonRow,
} from '../types/simulator';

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
 * Uses robust bisection on NPV(r) = 0.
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

  let low = -0.075; // ~ -60% annualized
  let high = 0.15; // ~ +435% annualized
  let npvLow = npv(low);
  let npvHigh = npv(high);

  if (npvLow * npvHigh > 0) {
    // Expand bounds if needed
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

/**
 * Helper to simulate construction payments for a specific grace mode (used for tranche comparison table).
 */
function simulateConstructionForGrace(
  inputs: RealEstateInputs,
  graceMode: GraceMode
): Map<number, number> {
  const monthlyRate = inputs.annualInterestRate / 100 / 12;
  const loanTermMonths = Math.max(12, Math.round(inputs.loanTermYears * 12));
  const constructionMonths = Math.max(0, Math.round(inputs.constructionMonths));
  const trancheMap = getTrancheSchedule(
    inputs.mortgageAmount,
    constructionMonths,
    inputs.numTranches,
    inputs.gradualDrawdown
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
  const rentalMonths = Math.max(0, Math.round(inputs.rentalMonths));
  const totalMonths = Math.max(1, constructionMonths + rentalMonths);
  const totalYears = totalMonths / 12;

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
    inputs.mortgageAmount,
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

  let cumulativeOutOfPocket = inputs.initialEquity + effectiveAncillary;
  const irrCashFlows: number[] = [-(inputs.initialEquity + effectiveAncillary)];

  const effectiveMonthlyRent = inputs.expectedRent * (1 - inputs.vacancyRate / 100);

  let minDisposableCashFlow = Number.POSITIVE_INFINITY;
  let minDisposableMonth = 1;

  // If constructionMonths === 0, draw full mortgage at month 1 before rental starts
  if (constructionMonths === 0) {
    balance = inputs.mortgageAmount;
    cumulativeDrawn = inputs.mortgageAmount;
  }

  let fixedRentalSpitzer = 0;

  for (let m = 1; m <= totalMonths; m++) {
    const isConstruction = m <= constructionMonths;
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
        // full grace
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
      // Rental Phase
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
    // Out of pocket adds any net cash leaving the household to support the deal
    if (netCashFlowToDeal < 0) {
      cumulativeOutOfPocket += -netCashFlowToDeal;
    }

    const disposableCashFlow =
      householdIncome - householdExpenses - mortgagePayment - insurancePaid + rentForMonth;

    if (disposableCashFlow < minDisposableCashFlow) {
      minDisposableCashFlow = disposableCashFlow;
      minDisposableMonth = m;
    }

    irrCashFlows.push(netCashFlowToDeal);

    rows.push({
      month: m,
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

  // If rentalMonths === 0, compute what full monthly mortgage payment would be post-construction
  if (rentalMonths === 0) {
    const remainingTerm = Math.max(1, loanTermMonths - constructionMonths);
    fullMonthlyMortgagePayment = calcSpitzerPMT(balance, monthlyRate, remainingTerm);
  }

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
  let capitalGainsTax = 0;
  if (!inputs.capitalGainsTaxExempt) {
    const taxableGain = Math.max(
      0,
      expectedSalePrice - inputs.contractPrice - effectiveAncillary - inputs.sellingCosts
    );
    capitalGainsTax = taxableGain * 0.25;
  }

  const cashFromSale =
    expectedSalePrice - remainingBalanceAtExit - inputs.sellingCosts - capitalGainsTax;

  const totalMortgageAndInsurancePaid =
    totalConstructionMortgagePaid +
    totalConstructionInsurance +
    totalRentalMortgagePaid +
    totalRentalInsurance;

  // Zero Double-Counting Net Profit Formula
  const netProfit =
    cashFromSale +
    totalNetRentReceived -
    (inputs.initialEquity + effectiveAncillary + totalMortgageAndInsurancePaid);

  // Add final sale proceeds to last month's IRR cash flow
  irrCashFlows[irrCashFlows.length - 1] += cashFromSale;
  const annualizedIrrPercent = calculateAnnualizedIRR(irrCashFlows);

  const totalRoiPercent =
    cumulativeOutOfPocket > 0 ? (netProfit / cumulativeOutOfPocket) * 100 : 0;

  const totalRentalNetGap =
    totalNetRentReceived - totalRentalMortgagePaid - totalRentalInsurance;
  const monthlyRentalNetGap = rentalMonths > 0 ? totalRentalNetGap / rentalMonths : 0;

  // Bank DTI (יחס החזר)
  const dtiPercent =
    inputs.netIncome > 0
      ? ((fullMonthlyMortgagePayment + inputs.otherLoans) / inputs.netIncome) * 100
      : 0;

  let dtiStatus: 'green' | 'yellow' | 'orange' | 'red' = 'green';
  if (dtiPercent > 40) dtiStatus = 'red';
  else if (dtiPercent > 38) dtiStatus = 'orange';
  else if (dtiPercent > 33) dtiStatus = 'yellow';

  // Tranche Comparison across all 3 grace modes
  const noGraceMap = simulateConstructionForGrace(inputs, 'none');
  const partialGraceMap = simulateConstructionForGrace(inputs, 'partial');
  const fullGraceMap = simulateConstructionForGrace(inputs, 'full');

  const trancheComparison: TrancheComparisonRow[] = [];
  const sortedTrancheMonths = Array.from(trancheMap.keys()).sort((a, b) => a - b);
  let runningDrawn = 0;
  sortedTrancheMonths.forEach((m, idx) => {
    runningDrawn += trancheMap.get(m) ?? 0;
    trancheComparison.push({
      trancheIndex: idx + 1,
      month: m,
      cumulativeDrawn: runningDrawn,
      paymentNoGrace: noGraceMap.get(m) ?? 0,
      paymentPartialGrace: partialGraceMap.get(m) ?? 0,
      paymentFullGrace: fullGraceMap.get(m) ?? 0,
    });
  });

  const builtInDiscount = inputs.marketValue - inputs.contractPrice;
  const ltvContract =
    inputs.contractPrice > 0 ? (inputs.mortgageAmount / inputs.contractPrice) * 100 : 0;
  const ltvMarket =
    inputs.marketValue > 0 ? (inputs.mortgageAmount / inputs.marketValue) * 100 : 0;

  return {
    rows,
    totalMonths,
    totalYears,
    builtInDiscount,
    ltvContract,
    ltvMarket,
    expectedSalePrice,
    impliedAnnualAppreciation,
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
    dtiPercent,
    dtiStatus,
    minDisposableCashFlow: Number.isFinite(minDisposableCashFlow) ? minDisposableCashFlow : 0,
    minDisposableMonth,
    trancheComparison,
    declaredExpensesTotal,
    totalMonthlyHouseholdExpenses,
    rentTaxWarning: inputs.expectedRent > 5_650,
    exemptMonthsWarning: inputs.capitalGainsTaxExempt && rentalMonths < 18,
  };
}
