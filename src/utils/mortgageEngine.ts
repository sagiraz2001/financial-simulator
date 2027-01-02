import {
  calculateIsraeliMonthlyRentalTax,
  calculateIsraeliPurchaseTax,
  DEFAULT_RE_EXPENSES_2026,
  ISRAELI_MACRO,
  ISRAELI_RENTAL_TAX_2026,
  RentalTaxTrackUsed,
} from '../config/israeliBenchmarks';
import {
  ComputedMilestoneRow,
  DEFAULT_CONTRACT_MILESTONES,
  DEFAULT_GLOBAL_SETTINGS,
  GlobalSimulationSettings,
  GraceMode,
  HoldChartPoint,
  HoldHorizonRow,
  HoldVsSellSummary,
  InvestmentInputs,
  LegalSaleRuleTriggered,
  RealEstateDeductionsBreakdown,
  RealEstateInputs,
  RealEstateMonthRow,
  RealEstateSummary,
  TrancheComparisonRow,
} from '../types/simulator';
import {
  addMonthsYM,
  dateISOToYM,
  daysBetweenISO,
  deflateToToday,
  diffMonthsYM,
  formatDateISODotted,
  formatHebrewMonthYear,
  minDateISO,
  parseYM,
  signedDaysBetweenISO,
} from './formatters';
import {
  getCustomTaxConfig,
  getEffectiveTradingFeePercent,
  simulateCashFlowPortfolio,
} from './investmentEngine';
import { calculateAnnualizedIRR } from './irr';

export { calculateAnnualizedIRR };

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
 * Compute evenly spaced tranche release months (1-based) for legacy/test 'even' mode.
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
 * Helper to compute itemized buyer's lawyer fee (either % + 18% VAT or fixed ILS).
 */
export function computeBuyerLawyerCost(inputs: RealEstateInputs): number {
  if (inputs.buyerLawyerMode === 'fixed') {
    return Math.max(0, inputs.buyerLawyerFixed ?? 0);
  }
  const pct = Math.max(0, inputs.buyerLawyerPercent ?? DEFAULT_RE_EXPENSES_2026.buyerLawyerPercent);
  const vatMult =
    inputs.buyerLawyerIncludeVat !== false ? 1 + ISRAELI_MACRO.vatRatePercent / 100 : 1;
  return Math.round(Math.max(0, inputs.contractPrice) * (pct / 100) * vatMult);
}

/**
 * Helper to compute effective Purchase Tax (auto 2026 Israeli brackets or manual override).
 */
export function computeEffectivePurchaseTax(inputs: RealEstateInputs): number {
  if (inputs.purchaseTaxAuto === false) {
    return Math.max(0, inputs.purchaseTaxManual ?? 0);
  }
  return calculateIsraeliPurchaseTax(inputs.contractPrice, inputs.isSingleHome !== false);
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

function computeRentalMonthEffectiveRentBeforeTax(
  rentalMonthIndex: number,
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

function computeMonthlyRentalTaxForAmount(
  rentCollectedThisMonth: number,
  inputs: RealEstateInputs
): { tax: number; track: RentalTaxTrackUsed } {
  if (inputs.autoRentalTax === false) {
    const manual = Math.min(
      Math.max(0, rentCollectedThisMonth),
      Math.max(0, inputs.manualMonthlyRentalTax ?? 0)
    );
    return { tax: manual, track: 'manual' };
  }
  const res = calculateIsraeliMonthlyRentalTax(rentCollectedThisMonth);
  return { tax: res.monthlyTax, track: res.trackUsed };
}

/**
 * Canonical Real Estate & Mortgage calculation engine (SSOT).
 * Enforces strict zero-double-counting and full all-in net profit after EVERY expense & tax.
 */
export function calculateRealEstate(
  inputs: RealEstateInputs,
  globalSettings: GlobalSimulationSettings = DEFAULT_GLOBAL_SETTINGS
): RealEstateSummary {
  const annualInflation = globalSettings.annualInflation ?? ISRAELI_MACRO.defaultInflationPercent;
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

  const monthlyRate = Math.max(0, inputs.annualInterestRate) / 100 / 12;
  const loanTermMonths = Math.max(12, Math.round(inputs.loanTermYears * 12));

  // 1. Contractual Madad Pre-Calculation (0% on first 20%, 50% on last 80%, capped at handoverDate)
  const rawRoundedAmounts = milestonesSource.map((ms) =>
    Math.round(inputs.contractPrice * (ms.percentage / 100))
  );
  const totalMilestonePct = milestonesSource.reduce((s, m) => s + m.percentage, 0);
  if (rawRoundedAmounts.length > 0 && Math.abs(totalMilestonePct - 100) < 0.01) {
    const sumRounded = rawRoundedAmounts.reduce((s, a) => s + a, 0);
    const remainder = Math.round(inputs.contractPrice) - sumRounded;
    rawRoundedAmounts[rawRoundedAmounts.length - 1] = Math.max(
      0,
      rawRoundedAmounts[rawRoundedAmounts.length - 1] + remainder
    );
  }

  let totalAutoMadad = 0;
  const milestoneMadads = milestonesSource.map((ms, idx) => {
    const totalAmount = rawRoundedAmounts[idx];
    let madadCost = 0;
    if (ms.indexationRate > 0 && inputs.annualMadadRate > 0) {
      const cappedDate = minDateISO(ms.dateISO, handoverDateISO);
      const elapsedYears = daysBetweenISO(signingDateISO, cappedDate) / 365.25;
      const indexedPortion = totalAmount * ms.indexationRate;
      madadCost = indexedPortion * (Math.pow(1 + inputs.annualMadadRate / 100, elapsedYears) - 1);
    }
    totalAutoMadad += madadCost;
    return { totalAmount, madadCost };
  });

  // 2. Itemized Purchase/Signing Fees (counted ONCE in 45-day cash requirement)
  const purchaseTax = computeEffectivePurchaseTax(inputs);
  const buyerLawyerCost = computeBuyerLawyerCost(inputs);
  const contractorLawyerCost = Math.max(
    0,
    inputs.contractorLawyerCost ?? DEFAULT_RE_EXPENSES_2026.contractorLawyerCost
  );
  const mortgageAdvisorCost = Math.max(
    0,
    inputs.mortgageAdvisorCost ?? DEFAULT_RE_EXPENSES_2026.mortgageAdvisorCost
  );
  const bankAppraisalNotaryCost = Math.max(
    0,
    inputs.bankAppraisalNotaryCost ?? DEFAULT_RE_EXPENSES_2026.bankAppraisalNotaryCost
  );
  const totalUpfrontSigningFees =
    purchaseTax +
    buyerLawyerCost +
    contractorLawyerCost +
    mortgageAdvisorCost +
    bankAppraisalNotaryCost;

  // 3. Itemized Handover & Later Ancillary Costs (counted ONCE in laterAncillaryCosts)
  const effectiveMadadCost =
    isContractMode && inputs.autoCalculateMadad
      ? totalAutoMadad
      : Math.max(0, inputs.manualMadadCost ?? 0);
  const utilitiesConnectionCost = Math.max(
    0,
    inputs.utilitiesConnectionCost ?? DEFAULT_RE_EXPENSES_2026.utilitiesConnectionCost
  );
  const homeInspectionCost = Math.max(
    0,
    inputs.homeInspectionCost ?? DEFAULT_RE_EXPENSES_2026.homeInspectionCost
  );
  const rentalFitOutCost = Math.max(
    0,
    inputs.rentalFitOutCost ?? DEFAULT_RE_EXPENSES_2026.rentalFitOutCost
  );
  const totalLaterAncillaryCosts =
    effectiveMadadCost + utilitiesConnectionCost + homeInspectionCost + rentalFitOutCost;

  const effectiveAncillaryCosts = totalUpfrontSigningFees + totalLaterAncillaryCosts;

  // 4. Strict Zero-Double-Counting Allocation for 45-Day Upfront Cash Gap
  // In contract mode: upfront signing fees are paid within the first 45 days alongside the 20% contract milestones.
  // In legacy even mode: equity goes straight to contractPrice, and all ancillary costs sit in laterAncillaryCosts.
  const signingDayFees = isContractMode ? totalUpfrontSigningFees : 0;
  const laterAncillaryCosts = isContractMode ? totalLaterAncillaryCosts : effectiveAncillaryCosts;

  // First 45 days contract due = exact sum of milestones due within first 60 days (2.2.1 = 7% + 2.2.2 = 13% => 20%)
  const first45DaysContractDue = isContractMode
    ? milestonesSource.reduce((sum, ms, idx) => {
        const rawDays = signedDaysBetweenISO(signingDateISO, ms.dateISO);
        const isFirst45 = rawDays >= 0 && rawDays <= 60;
        return sum + (isFirst45 ? milestoneMadads[idx].totalAmount : 0);
      }, 0)
    : Math.round(inputs.contractPrice * 0.2);

  const gapFundingMode = inputs.gapFundingMode ?? 'family';
  const total45DayCashNeeded = first45DaysContractDue + signingDayFees;
  const upfrontEquityGap = isContractMode
    ? Math.max(0, total45DayCashNeeded - effectiveInitialEquity)
    : 0;

  // Cap equity used upfront at (contractPrice + signingDayFees) so excess equity beyond 100% cash purchase isn't overcharged
  const totalContractMilestonesSum = milestoneMadads.reduce((s, m) => s + m.totalAmount, 0);
  const equityUsedUpfront = isContractMode
    ? Math.min(effectiveInitialEquity, totalContractMilestonesSum + signingDayFees)
    : effectiveInitialEquity;

  // Bank of Israel Mehir Matara regulatory caps (closing costs CANNOT be mortgaged; min 100K own equity to contractor)
  const maxLegalMortgage = Math.max(
    0,
    Math.min(
      inputs.contractPrice * 0.9,
      inputs.marketValue * 0.75,
      inputs.contractPrice - 100_000
    )
  );
  const baseMortgagePrincipal = isContractMode
    ? Math.max(0, totalContractMilestonesSum - first45DaysContractDue)
    : Math.max(0, inputs.mortgageAmount + Math.min(cashCushion, inputs.initialEquity));
  const equityForContractor = Math.max(0, equityUsedUpfront - signingDayFees);
  const day45ContractorShortfall = isContractMode
    ? Math.max(0, first45DaysContractDue - equityForContractor)
    : 0;
  const mortgageGapAdded =
    isContractMode && gapFundingMode === 'mortgage' && upfrontEquityGap > 0
      ? Math.max(0, Math.min(day45ContractorShortfall, maxLegalMortgage - baseMortgagePrincipal))
      : 0;
  const uncoveredGap =
    isContractMode && gapFundingMode === 'mortgage' && upfrontEquityGap > 0
      ? Math.max(0, upfrontEquityGap - mortgageGapAdded)
      : 0;
  const nonMortgageGap =
    gapFundingMode === 'mortgage' ? uncoveredGap : upfrontEquityGap;

  // Cash pool for contract milestones after signingDayFees are paid from (equityUsedUpfront + nonMortgageGap)
  const totalUpfrontPoolForMilestones = Math.max(
    0,
    equityUsedUpfront + nonMortgageGap - signingDayFees
  );
  let remainingEquityForMilestones = equityForContractor;
  let remainingGapForMilestones = Math.max(
    0,
    totalUpfrontPoolForMilestones - remainingEquityForMilestones
  );
  let runningMortgage = 0;

  const rawMilestones = milestonesSource.map((ms, idx) => {
    const { totalAmount, madadCost } = milestoneMadads[idx];
    const equityPortion = Math.min(remainingEquityForMilestones, totalAmount);
    remainingEquityForMilestones = Math.max(0, remainingEquityForMilestones - equityPortion);

    const afterEquity = Math.max(0, totalAmount - equityPortion);
    const gapPortion = Math.min(remainingGapForMilestones, afterEquity);
    remainingGapForMilestones = Math.max(0, remainingGapForMilestones - gapPortion);

    const mortgageDrawdown = Math.max(0, afterEquity - gapPortion);
    runningMortgage += mortgageDrawdown;

    const dateYM = dateISOToYM(ms.dateISO, '2027-07');
    return {
      ...ms,
      dateYM,
      dateDisplay: formatDateISODotted(ms.dateISO),
      dateLabel: formatHebrewMonthYear(dateYM, true),
      totalAmount,
      equityPortion,
      gapPortion,
      mortgageDrawdown,
      cumulativeMortgage: runningMortgage,
      madadCost,
    };
  });

  const effectiveCushion = Math.min(cashCushion, inputs.initialEquity);
  const totalMortgageDrawn = isContractMode
    ? runningMortgage
    : Math.max(0, inputs.mortgageAmount + effectiveCushion);
  const effectiveMortgageAmount = totalMortgageDrawn;

  let firstDrawdownDateYM: string;
  let keyHandoverDateYM: string;
  let effectiveConstructionMonths: number;
  let projectConstructionMonths: number;
  let trancheMap: Map<number, number>;

  if (isContractMode) {
    // Anchor contract valuation horizon to first indexed construction milestone (independent of equity/gap mode)
    // so neither raising initialEquity nor choosing 'mortgage' gap mode creates a phantom appreciation jump!
    const firstConstructionMs =
      rawMilestones.find((m) => m.indexationRate > 0) ?? rawMilestones[2] ?? rawMilestones[0];
    const firstMortgageMs = rawMilestones.find((m) => m.mortgageDrawdown > 0.01);
    const projectTimelineStartYM = firstConstructionMs ? firstConstructionMs.dateYM : '2027-07';
    firstDrawdownDateYM =
      firstMortgageMs && firstMortgageMs.dateYM < projectTimelineStartYM
        ? firstMortgageMs.dateYM
        : projectTimelineStartYM;
    keyHandoverDateYM = handoverYMFromContract;
    projectConstructionMonths = Math.max(
      1,
      diffMonthsYM(projectTimelineStartYM, keyHandoverDateYM) + 1
    );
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
    projectConstructionMonths = effectiveConstructionMonths;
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

  const totalMonths = effectiveConstructionMonths + effectiveRentalMonths;
  const totalYears = totalMonths / 12;
  const valuationConstructionYears = projectConstructionMonths / 12;
  const valuationYears = (projectConstructionMonths + effectiveRentalMonths) / 12;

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

  // 5. Supplemental Gap Loan Parameters (only when gapFundingMode === 'loan')
  const hasGapLoan = nonMortgageGap > 0 && gapFundingMode === 'loan';
  const gapLoanTermMonths = Math.max(12, Math.round((inputs.gapLoanTermYears || 5) * 12));
  const gapMonthlyRate = Math.max(0, inputs.gapLoanInterestRate ?? 6.5) / 100 / 12;
  const gapLoanMonthlyPayment = hasGapLoan
    ? calcSpitzerPMT(nonMortgageGap, gapMonthlyRate, gapLoanTermMonths)
    : 0;
  let remainingGapBalance = nonMortgageGap;
  let totalGapLoanPaymentsMade = 0;
  let totalGapLoanInterestPaid = 0;

  // 6. Month-by-Month Simulation
  const rows: RealEstateMonthRow[] = [];
  let balance = 0;
  let cumulativeDrawn = 0;
  let totalConstructionInterest = 0;
  let totalRentalMortgageInterest = 0;
  let totalConstructionMortgagePaid = 0;
  let totalConstructionInsurance = 0;
  let totalRentalMortgagePaid = 0;
  let totalRentalInsurance = 0;
  let totalGrossRentBeforeVacancy = 0;
  let totalRentalVacancyAndMaintenance = 0;
  let totalRentalTaxPaid = 0;
  let totalNetRentReceived = 0;
  let totalRentWithoutSoftness = 0;
  let peakConstructionPayment = 0;
  let fullMonthlyMortgagePayment = 0;
  let negativeCashFlowMonthsCount = 0;
  let rentalTaxTrackUsed: RentalTaxTrackUsed = inputs.autoRentalTax === false ? 'manual' : 'exempt';

  // Day-0 out of pocket = equityUsedUpfront + laterAncillaryCosts
  let cumulativeOutOfPocket = equityUsedUpfront + laterAncillaryCosts;
  let peakOutOfPocket = cumulativeOutOfPocket;
  const irrCashFlows: number[] = [-(equityUsedUpfront + laterAncillaryCosts)];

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
    let insurancePaid = 0;
    let grossRentBeforeVacancy = 0;
    let vacancyAndSoftnessLoss = 0;
    let rentalTaxPaid = 0;
    let rentForMonth = 0;

    if (isConstruction) {
      trancheDrawn = trancheMap.get(m) ?? 0;
      balance += trancheDrawn;
      cumulativeDrawn += trancheDrawn;
      insurancePaid = balance > 0.01 || trancheDrawn > 0.01 ? inputs.monthlyInsurance : 0;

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

      insurancePaid = balance > 0.01 ? inputs.monthlyInsurance : 0;
      const interest = balance * monthlyRate;
      mortgagePayment = Math.min(balance + interest, fixedRentalSpitzer);
      interestPaid = interest;
      principalPaid = Math.max(0, mortgagePayment - interestPaid);
      balance = Math.max(0, balance - principalPaid);

      grossRentBeforeVacancy = inputs.expectedRent;
      const rentCollectedBeforeTax = computeRentalMonthEffectiveRentBeforeTax(
        rentalMonthIdx,
        baseEffectiveMonthlyRent,
        inputs,
        0
      );
      vacancyAndSoftnessLoss = Math.max(0, grossRentBeforeVacancy - rentCollectedBeforeTax);

      const { tax: monthTax, track: monthTrack } = computeMonthlyRentalTaxForAmount(
        rentCollectedBeforeTax,
        inputs
      );
      rentalTaxPaid = monthTax;
      if (monthTrack !== 'exempt' || rentalTaxTrackUsed === 'exempt') {
        rentalTaxTrackUsed = monthTrack;
      }
      rentForMonth = Math.max(0, rentCollectedBeforeTax - rentalTaxPaid);

      const baseNoSoftTax = computeMonthlyRentalTaxForAmount(baseEffectiveMonthlyRent, inputs).tax;
      totalRentWithoutSoftness += Math.max(0, baseEffectiveMonthlyRent - baseNoSoftTax);

      totalRentalMortgageInterest += interestPaid;
      totalRentalMortgagePaid += mortgagePayment;
      totalRentalInsurance += insurancePaid;
      totalGrossRentBeforeVacancy += grossRentBeforeVacancy;
      totalRentalVacancyAndMaintenance += vacancyAndSoftnessLoss;
      totalRentalTaxPaid += rentalTaxPaid;
      totalNetRentReceived += rentForMonth;
    }

    // Supplemental Gap Loan Payment (starts Month 1 through min(loanTerm, exitMonth))
    let gapLoanPayment = 0;
    let gapLoanInterestPaid = 0;
    if (hasGapLoan && m >= 1 && remainingGapBalance > 0.01) {
      const gapInterest = remainingGapBalance * gapMonthlyRate;
      gapLoanPayment = Math.min(remainingGapBalance + gapInterest, gapLoanMonthlyPayment);
      gapLoanInterestPaid = gapInterest;
      const gapPrincipal = Math.max(0, gapLoanPayment - gapInterest);
      remainingGapBalance = Math.max(0, remainingGapBalance - gapPrincipal);
      totalGapLoanPaymentsMade += gapLoanPayment;
      totalGapLoanInterestPaid += gapLoanInterestPaid;
    }

    const netCashFlowToDeal = rentForMonth - mortgagePayment - insurancePaid - gapLoanPayment;
    cumulativeOutOfPocket = Math.max(0, cumulativeOutOfPocket - netCashFlowToDeal);
    if (cumulativeOutOfPocket > peakOutOfPocket) {
      peakOutOfPocket = cumulativeOutOfPocket;
    }

    const disposableCashFlow =
      householdIncome -
      householdExpenses -
      mortgagePayment -
      insurancePaid -
      gapLoanPayment +
      rentForMonth;

    if (disposableCashFlow < -0.5) {
      negativeCashFlowMonthsCount += 1;
    }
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
      gapLoanPayment,
      gapLoanInterestPaid,
      grossRentBeforeVacancy,
      vacancyAndSoftnessLoss,
      rentalTaxPaid,
      effectiveRent: rentForMonth,
      householdIncome,
      householdExpenses,
      disposableCashFlow,
      remainingBalance: balance,
      remainingGapBalance,
      cumulativeOutOfPocket,
      netCashFlowToDeal,
    });
  }

  if (rows.length === 0) {
    minDisposableCashFlow = inputs.netIncome - totalMonthlyHouseholdExpenses;
  }

  if (effectiveRentalMonths === 0) {
    const remainingTerm = Math.max(1, loanTermMonths - effectiveConstructionMonths);
    fullMonthlyMortgagePayment = calcSpitzerPMT(balance, monthlyRate, remainingTerm);
  }

  // Compute exact monthly mortgage payment delta attributable to cashCushion
  // (exact across mortgage-gap threshold crossings, full grace capitalization, and no-grace amortization)
  const cushionMonthlyPaymentDelta =
    effectiveCushion > 0
      ? Math.max(
          0,
          fullMonthlyMortgagePayment -
            calculateRealEstate({ ...inputs, cashCushion: 0 }, globalSettings)
              .fullMonthlyMortgagePayment
        )
      : 0;

  const remainingBalanceAtExit = balance;
  const remainingGapDebtAtExit = remainingGapBalance;
  const handoverSoftnessProfitImpact = Math.max(0, totalRentWithoutSoftness - totalNetRentReceived);

  const waveDiscount = Math.min(50, Math.max(0, inputs.salePriceWaveDiscountPercent || 0));
  let expectedSalePrice = inputs.marketValue;
  let impliedAnnualAppreciation = inputs.annualAppreciation;

  if (inputs.salePriceMode === 'appreciation') {
    const baseMarketAppreciated =
      inputs.marketValue * Math.pow(1 + inputs.annualAppreciation / 100, valuationYears);
    expectedSalePrice = baseMarketAppreciated * (1 - waveDiscount / 100);
    impliedAnnualAppreciation = inputs.annualAppreciation;
  } else {
    expectedSalePrice = inputs.manualSalePrice;
    if (inputs.marketValue > 0 && valuationYears > 0 && expectedSalePrice > 0) {
      impliedAnnualAppreciation =
        (Math.pow(expectedSalePrice / inputs.marketValue, 1 / valuationYears) - 1) * 100;
    } else {
      impliedAnnualAppreciation = 0;
    }
  }

  // 7. Capital Gains Tax (מס שבח): 0 if exempt single home, else 25% real tax on net gain above CPI-indexed basis (or manual override)
  // Uses valuationYears so CGT never shifts artificially when switching gapFundingMode ('family' vs 'mortgage').
  const sellingCosts = Math.max(0, inputs.sellingCosts || 0);
  const nominalPurchaseBasis = inputs.contractPrice + effectiveAncillaryCosts;
  const indexedPurchaseBasis =
    nominalPurchaseBasis * Math.pow(1 + Math.max(0, annualInflation) / 100, valuationYears);
  const effectiveCapitalGainsTaxBasis = Math.max(nominalPurchaseBasis, indexedPurchaseBasis) + sellingCosts;

  let capitalGainsTax = 0;
  if (inputs.capitalGainsTaxAuto === false) {
    capitalGainsTax = Math.max(0, inputs.capitalGainsTaxManual ?? 0);
  } else if (!inputs.capitalGainsTaxExempt) {
    const taxableRealGain = Math.max(0, expectedSalePrice - effectiveCapitalGainsTaxBasis);
    capitalGainsTax = taxableRealGain * 0.25;
  }

  const cashFromSale =
    expectedSalePrice -
    remainingBalanceAtExit -
    remainingGapDebtAtExit -
    sellingCosts -
    capitalGainsTax;

  const totalMortgagePayments = totalConstructionMortgagePaid + totalRentalMortgagePaid;
  const totalMortgageInsurance = totalConstructionInsurance + totalRentalInsurance;
  const totalMortgageAndInsurancePaid = totalMortgagePayments + totalMortgageInsurance;

  const totalCostsExcludingSale =
    equityUsedUpfront +
    laterAncillaryCosts +
    totalMortgageAndInsurancePaid +
    totalGapLoanPaymentsMade -
    totalNetRentReceived;

  const netProfit = cashFromSale - totalCostsExcludingSale;
  const netProfitReal = deflateToToday(netProfit, totalYears, annualInflation, true);

  // Feature 1: Canonical Cash-in-Hand & Reconciliation Fields
  // Identity (exact to <= 0.01 ILS in both Nominal & Real 2026):
  //   totalNetCashEnding - equityUsedUpfront - additionalCashOutOfPocket === netProfit
  const cumPositiveRentalSurplus = rows.reduce(
    (s, r) => s + Math.max(0, r.netCashFlowToDeal),
    0
  );
  const totalMonthlyCashDeficits = rows.reduce(
    (s, r) => s + Math.max(0, -r.netCashFlowToDeal),
    0
  );
  const totalNetCashEnding = cashFromSale + cumPositiveRentalSurplus;
  const totalNetCashEndingReal = deflateToToday(
    totalNetCashEnding,
    totalYears,
    annualInflation,
    true
  );
  const additionalCashOutOfPocket = laterAncillaryCosts + totalMonthlyCashDeficits;
  const additionalCashOutOfPocketReal = deflateToToday(
    additionalCashOutOfPocket,
    totalYears,
    annualInflation,
    true
  );
  const equityUsedUpfrontReal = deflateToToday(
    equityUsedUpfront,
    totalYears,
    annualInflation,
    true
  );
  const totalGrossCashOutOfPocket = equityUsedUpfront + additionalCashOutOfPocket;

  const baseBreakEven =
    remainingBalanceAtExit +
    remainingGapDebtAtExit +
    sellingCosts +
    totalCostsExcludingSale;

  let breakEvenSalePrice = baseBreakEven;
  if (inputs.capitalGainsTaxAuto === false) {
    breakEvenSalePrice = baseBreakEven + capitalGainsTax;
  } else if (!inputs.capitalGainsTaxExempt && baseBreakEven > effectiveCapitalGainsTaxBasis) {
    breakEvenSalePrice = (baseBreakEven - 0.25 * effectiveCapitalGainsTaxBasis) / 0.75;
  }

  const safetyMarginPercent =
    expectedSalePrice > 0
      ? ((expectedSalePrice - breakEvenSalePrice) / expectedSalePrice) * 100
      : 0;

  if (irrCashFlows.length >= 2) {
    irrCashFlows[irrCashFlows.length - 1] += cashFromSale;
  } else {
    irrCashFlows.push(cashFromSale);
  }
  const annualizedIrrPercent = calculateAnnualizedIRR(irrCashFlows);

  const totalRoiPercent =
    peakOutOfPocket > 0 ? (netProfit / peakOutOfPocket) * 100 : 0;

  const totalRentalNetGap =
    totalNetRentReceived - totalRentalMortgagePaid - totalRentalInsurance;
  const monthlyRentalNetGap =
    effectiveRentalMonths > 0 ? totalRentalNetGap / effectiveRentalMonths : 0;
  const monthlyRentalTaxAverage =
    effectiveRentalMonths > 0 ? totalRentalTaxPaid / effectiveRentalMonths : 0;

  const effectiveBankIncome = inputs.separateBankIncome
    ? inputs.bankRecognizedIncome
    : inputs.netIncome;

  const dtiDebtMonthly =
    fullMonthlyMortgagePayment + inputs.otherLoans + (hasGapLoan ? gapLoanMonthlyPayment : 0);

  const dtiPercent =
    effectiveBankIncome > 0
      ? (dtiDebtMonthly / effectiveBankIncome) * 100
      : dtiDebtMonthly > 0
        ? 100
        : 0;

  const actualDtiPercent =
    inputs.netIncome > 0
      ? (dtiDebtMonthly / inputs.netIncome) * 100
      : dtiDebtMonthly > 0
        ? 100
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
    const mIdx = Math.max(
      1,
      Math.min(effectiveConstructionMonths, diffMonthsYM(firstDrawdownDateYM, ms.dateYM) + 1)
    );
    const hasMortgage = ms.cumulativeMortgage > 0.01 && effectiveConstructionMonths >= 1;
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
      gapPortion: ms.gapPortion,
      mortgageDrawdown: ms.mortgageDrawdown,
      cumulativeMortgage: ms.cumulativeMortgage,
      paymentPartialGrace: hasMortgage ? partialGraceMap.get(mIdx) ?? 0 : 0,
      paymentNoGrace: hasMortgage ? noGraceMap.get(mIdx) ?? 0 : 0,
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

  const totalMortgageInterest = totalConstructionInterest + totalRentalMortgageInterest;
  const deductions: RealEstateDeductionsBreakdown = {
    purchaseTax,
    buyerLawyerCost,
    contractorLawyerCost,
    mortgageAdvisorCost,
    bankAppraisalNotaryCost,
    totalUpfrontSigningFees,
    madadCost: effectiveMadadCost,
    utilitiesConnectionCost,
    homeInspectionCost,
    rentalFitOutCost,
    totalLaterAncillaryCosts,
    totalAncillaryCosts: effectiveAncillaryCosts,
    totalConstructionInterest,
    totalRentalMortgageInterest,
    totalMortgageInterest,
    totalMortgageInsurance,
    totalGapLoanInterest: totalGapLoanInterestPaid,
    totalRentalVacancyAndMaintenance,
    totalRentalIncomeTax: totalRentalTaxPaid,
    sellingCosts,
    capitalGainsTax,
    totalAllExpensesAndTaxes:
      effectiveAncillaryCosts +
      totalMortgageInterest +
      totalMortgageInsurance +
      totalGapLoanInterestPaid +
      totalRentalVacancyAndMaintenance +
      totalRentalTaxPaid +
      sellingCosts +
      capitalGainsTax,
  };

  return {
    rows,
    effectiveConstructionMonths,
    effectiveRentalMonths,
    totalMonths,
    totalYears,
    computedMilestones,
    totalAutoMadad,
    effectiveMadadCost,
    effectiveAncillaryCosts,
    signingDayFees,
    laterAncillaryCosts,
    deductions,
    first45DaysContractDue,
    total45DayCashNeeded,
    upfront20PercentRequired: first45DaysContractDue,
    upfrontEquityGap,
    maxLegalMortgage,
    mortgageGapAdded,
    uncoveredGap,
    nonMortgageGap,
    valuationConstructionYears,
    gapFundingMode,
    gapLoanMonthlyPayment,
    totalGapLoanPaymentsMade,
    totalGapLoanInterestPaid,
    remainingGapDebtAtExit,
    totalMortgageDrawn,
    negativeCashFlowMonthsCount,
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
    equityUsedUpfront,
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
    totalRentalMortgageInterest,
    totalConstructionMortgagePaid,
    totalConstructionInsurance,
    totalRentalMortgagePaid,
    totalRentalInsurance,
    totalGrossRentBeforeVacancy,
    totalRentalVacancyAndMaintenance,
    totalRentalTaxPaid,
    monthlyRentalTaxAverage,
    rentalTaxTrackUsed,
    totalNetRentReceived,
    totalRentalNetGap,
    monthlyRentalNetGap,
    fullMonthlyMortgagePayment,
    peakConstructionPayment,
    totalMortgageAndInsurancePaid,
    totalOutOfPocket: cumulativeOutOfPocket,
    cumPositiveRentalSurplus,
    totalNetCashEnding,
    totalNetCashEndingReal,
    additionalCashOutOfPocket,
    additionalCashOutOfPocketReal,
    equityUsedUpfrontReal,
    totalGrossCashOutOfPocket,
    netProfit,
    netProfitReal,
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
    rentTaxWarning:
      inputs.expectedRent > ISRAELI_RENTAL_TAX_2026.monthlyExemptionCeiling ||
      totalRentalTaxPaid > 0,
    exemptMonthsWarning:
      inputs.capitalGainsTaxAuto !== false &&
      inputs.capitalGainsTaxExempt &&
      effectiveRentalMonths < DEFAULT_RE_EXPENSES_2026.capitalGainsExemptMinMonths,
  };
}

/**
 * Backwards-compatible alias for calculateRealEstate.
 */
export function simulateRealEstate(
  inputs: RealEstateInputs,
  globalSettings: GlobalSimulationSettings = DEFAULT_GLOBAL_SETTINGS
): RealEstateSummary {
  return calculateRealEstate(inputs, globalSettings);
}

/**
 * "Hold vs. Sell" Engine ("מכירה מיד מול המשך החזקה")
 */
export function calculateHoldVsSell(
  reInputs: RealEstateInputs,
  reSummary: RealEstateSummary,
  invInputs: InvestmentInputs,
  globalSettings: GlobalSimulationSettings = {
    showRealValues: invInputs.showRealValues,
    annualInflation: invInputs.annualInflation,
  }
): HoldVsSellSummary {
  const maxHoldYears = 30;
  const maxHoldMonths = maxHoldYears * 12;
  const handoverYear = parseYM(reSummary.keyHandoverDateYM).year;
  const legalExitMonthsFromHandover = Math.max(0, reSummary.effectiveRentalMonths);
  const legalExitYear = parseYM(reSummary.exitDateYM).year;
  const annualInflation = globalSettings.annualInflation ?? invInputs.annualInflation;

  const monthlyRate = reInputs.annualInterestRate / 100 / 12;
  const baseEffectiveMonthlyRent = reInputs.expectedRent * (1 - reInputs.vacancyRate / 100);
  const rentGrowth = Math.max(0, reInputs.holdRentGrowthRate ?? 2.5);
  const appreciationRate = reSummary.impliedAnnualAppreciation / 100;
  const waveDiscount = Math.min(50, Math.max(0, reInputs.salePriceWaveDiscountPercent || 0));
  const fixedSpitzer = reSummary.fullMonthlyMortgagePayment;

  const endConstRow = reSummary.rows[reSummary.effectiveConstructionMonths - 1];
  let balance = endConstRow ? endConstRow.remainingBalance : reSummary.effectiveMortgageAmount;
  let gapBal = endConstRow ? endConstRow.remainingGapBalance : reSummary.nonMortgageGap;
  const hasGapLoan = reSummary.nonMortgageGap > 0 && reSummary.gapFundingMode === 'loan';
  const gapRate = Math.max(0, reInputs.gapLoanInterestRate ?? 6.5) / 100 / 12;

  let cumRentalMortgageAndIns = 0;
  let cumGapLoanPostHandover = 0;
  let cumNetRent = 0;

  let constructionGapPaid = 0;
  for (let i = 0; i < reSummary.effectiveConstructionMonths && i < reSummary.rows.length; i++) {
    constructionGapPaid += reSummary.rows[i].gapLoanPayment;
  }

  const constructionSunkCost =
    reSummary.equityUsedUpfront +
    reSummary.laterAncillaryCosts +
    reSummary.totalConstructionMortgagePaid +
    reSummary.totalConstructionInsurance +
    constructionGapPaid;

  const nominalPurchaseBasis = reInputs.contractPrice + reSummary.effectiveAncillaryCosts;
  const sellingCosts = Math.max(0, reInputs.sellingCosts || 0);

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
    // Match calculateRealEstate: charge insurance BEFORE subtracting principal on payoff month
    const insurance = balance > 0.01 ? reInputs.monthlyInsurance : 0;
    const interest = balance > 0.01 ? balance * monthlyRate : 0;
    const mortgagePayment = balance > 0.01 ? Math.min(balance + interest, fixedSpitzer) : 0;
    const principalPaid = Math.max(0, mortgagePayment - interest);
    balance = Math.max(0, balance - principalPaid);

    let gapPmt = 0;
    if (hasGapLoan && gapBal > 0.01) {
      const gi = gapBal * gapRate;
      gapPmt = Math.min(gapBal + gi, reSummary.gapLoanMonthlyPayment);
      gapBal = Math.max(0, gapBal - (gapPmt - gi));
      cumGapLoanPostHandover += gapPmt;
    }

    // Match calculateRealEstate exactly during pre-exit months; apply holdRentGrowthRate post-exit
    const postExitYears =
      rm > legalExitMonthsFromHandover
        ? Math.floor((rm - legalExitMonthsFromHandover - 1) / 12) + 1
        : 0;
    const grownBaseRent =
      postExitYears > 0 && rentGrowth > 0
        ? baseEffectiveMonthlyRent * Math.pow(1 + rentGrowth / 100, postExitYears)
        : baseEffectiveMonthlyRent;
    const monthlyRentBeforeTax = computeRentalMonthEffectiveRentBeforeTax(
      rm,
      grownBaseRent,
      reInputs,
      0
    );
    const { tax: monthlyRentTax } = computeMonthlyRentalTaxForAmount(
      monthlyRentBeforeTax,
      reInputs
    );
    const monthlyRent = Math.max(0, monthlyRentBeforeTax - monthlyRentTax);

    const monthlyMortgageAndIns = mortgagePayment + insurance + gapPmt;
    const netRentalFlow = monthlyRent - monthlyMortgageAndIns;

    if (cashFlowCrossoverYear === null && monthlyRent >= monthlyMortgageAndIns) {
      cashFlowCrossoverYearsFromHandover = Math.ceil(rm / 12);
      cashFlowCrossoverYear = parseYM(addMonthsYM(reSummary.keyHandoverDateYM, rm)).year;
    }

    cumRentalMortgageAndIns += mortgagePayment + insurance;
    cumNetRent += monthlyRent;

    const appraisalYears = reSummary.valuationConstructionYears + rm / 12;
    const basePropertyValue =
      reInputs.marketValue * Math.pow(1 + appreciationRate, appraisalYears);
    // Apply wave discount consistently at/before legal exit (holding long-term avoids the exit-wave flood)
    const propertyValue =
      rm <= legalExitMonthsFromHandover && reInputs.salePriceMode === 'appreciation'
        ? basePropertyValue * (1 - waveDiscount / 100)
        : basePropertyValue;

    let tax = 0;
    if (reInputs.capitalGainsTaxAuto === false) {
      tax = Math.max(0, reInputs.capitalGainsTaxManual ?? 0);
    } else if (!reInputs.capitalGainsTaxExempt) {
      const indexedBasis =
        nominalPurchaseBasis * Math.pow(1 + Math.max(0, annualInflation) / 100, appraisalYears);
      const effBasis = Math.max(nominalPurchaseBasis, indexedBasis) + sellingCosts;
      tax = Math.max(0, propertyValue - effBasis) * 0.25;
    }

    const cashIfSold = propertyValue - balance - gapBal - sellingCosts - tax;
    const holdNetProfit =
      cashIfSold +
      cumNetRent -
      (constructionSunkCost + cumRentalMortgageAndIns + cumGapLoanPostHandover);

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

  const tradingFeePercent = getEffectiveTradingFeePercent(invInputs);
  const customTax = getCustomTaxConfig(invInputs);

  const computeSellAndInvestProfitAt = (targetRentalMonth: number): number => {
    if (targetRentalMonth <= legalExitMonthsFromHandover) {
      return reSummary.netProfit;
    }
    const extraMonths = targetRentalMonth - legalExitMonthsFromHandover;
    const flows: number[] = new Array(extraMonths + 1).fill(0);
    flows[0] = Math.max(0, reSummary.cashFromSale);

    for (let k = 1; k <= extraMonths; k++) {
      const snap = monthlyHoldSnapshots[legalExitMonthsFromHandover + k - 1];
      flows[k] = -snap.netRentalFlow;
    }

    const invested = simulateCashFlowPortfolio(
      flows,
      invInputs.expectedAnnualReturn,
      invInputs.annualManagementFee,
      tradingFeePercent,
      invInputs.taxTrack,
      annualInflation,
      customTax
    );

    // Use invested.netProfitNominal directly so withdrawal taxes, sell fees, and portfolio depletion are exact
    return reSummary.netProfit + invested.netProfitNominal;
  };

  const buildRow = (
    key: HoldHorizonRow['key'],
    label: string,
    targetMonths: number
  ): HoldHorizonRow => {
    const safeMonth =
      key === 'exit'
        ? Math.min(maxHoldMonths, Math.max(0, targetMonths))
        : Math.min(maxHoldMonths, Math.max(1, targetMonths));
    const snap = safeMonth === 0 ? null : monthlyHoldSnapshots[safeMonth - 1];
    const holdProfit = key === 'exit' ? reSummary.netProfit : snap!.holdNetProfit;
    const sellProfit =
      key === 'exit'
        ? reSummary.netProfit
        : safeMonth <= legalExitMonthsFromHandover
          ? snap!.holdNetProfit
          : computeSellAndInvestProfitAt(safeMonth);

    const exactYearsFromHandover = safeMonth / 12;
    const totalYearsFromStart =
      key === 'exit'
        ? reSummary.totalYears
        : (reSummary.effectiveConstructionMonths + safeMonth) / 12;

    const fallbackRentBeforeTax = computeRentalMonthEffectiveRentBeforeTax(
      1,
      baseEffectiveMonthlyRent,
      reInputs,
      0
    );
    const fallbackRent = Math.max(
      0,
      fallbackRentBeforeTax - computeMonthlyRentalTaxForAmount(fallbackRentBeforeTax, reInputs).tax
    );
    const fallbackIns = reSummary.remainingBalanceAtExit > 0.01 ? reInputs.monthlyInsurance : 0;
    const fallbackGapPmt =
      hasGapLoan && reSummary.remainingGapDebtAtExit > 0.01 ? reSummary.gapLoanMonthlyPayment : 0;
    const fallbackNetFlow = fallbackRent - fixedSpitzer - fallbackIns - fallbackGapPmt;

    return {
      key,
      label,
      yearsFromHandover: Number(exactYearsFromHandover.toFixed(1)),
      exactYearsFromHandover,
      totalYearsFromStart,
      calendarYear: handoverYear + Math.round(exactYearsFromHandover),
      propertyValue: key === 'exit' ? reSummary.expectedSalePrice : snap!.propertyValue,
      remainingMortgage: key === 'exit' ? reSummary.remainingBalanceAtExit : snap!.remainingMortgage,
      monthlyRentAtHorizon: snap ? snap.monthlyRent : fallbackRent,
      monthlyNetCashFlowAtHorizon: snap ? snap.netRentalFlow : fallbackNetFlow,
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

export const simulateHoldVsSell = calculateHoldVsSell;
