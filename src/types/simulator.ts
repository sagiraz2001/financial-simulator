import {
  DEFAULT_APARTMENT_SPECS_2026,
  DEFAULT_RE_EXPENSES_2026,
  DEFAULT_RE_MARKET_BENCHMARKS_2026,
  ISRAELI_CAPITAL_GAINS_TAX,
  ISRAELI_MACRO,
  ISRAELI_RISK_PROFILES_2026,
  MACRO_BENCHMARK_SNAPSHOT,
  RentalTaxTrackUsed,
  RiskProfilePreset,
} from '../config/israeliBenchmarks';

export { MACRO_BENCHMARK_SNAPSHOT };
export type { RentalTaxTrackUsed, RiskProfilePreset };

export type GraceMode = 'none' | 'partial' | 'full';
export type SalePriceMode = 'appreciation' | 'manual';
export type TaxTrack = 'real25' | 'nominal15' | 'exempt';
export type ScheduleMode = 'contract' | 'even';
export type GapFundingMode = 'family' | 'loan' | 'mortgage';
export type BuyerLawyerMode = 'percent' | 'fixed';
export type HoldHorizonYears = 10 | 15 | 20 | 30;
export type DepositStepTimingType = 'year' | 'month';
export type DepositStepMode = 'add' | 'set';
export type RiskProfileId =
  | 'moneyMarket'
  | 'bonds25'
  | 'general'
  | 'halacha'
  | 'generalEquity'
  | 'sp500'
  | 'nasdaq100'
  | 'custom';
export type ComparisonMode = 'mirror' | 'custom';
export type ActiveTab = 'realEstate' | 'investment' | 'comparison';
export type ComparisonChartMode = 'realized' | 'paper';
export type ComparisonDetailView = 'table' | 'matrix';
export type RealEstateChartView = 'cashflow' | 'breakdown' | 'tranches' | 'holdVsSell';
export type InvestmentChartView = 'growth' | 'risk' | 'table';
export type LegalSaleRuleTriggered = 'lottery7' | 'key5' | 'manual';

export interface ViewState {
  activeTab: ActiveTab;
  comparisonChartMode: ComparisonChartMode;
  comparisonDetailView: ComparisonDetailView;
  realEstateChartView: RealEstateChartView;
  investmentChartView: InvestmentChartView;
}

export const DEFAULT_VIEW_STATE: ViewState = {
  activeTab: 'realEstate',
  comparisonChartMode: 'realized',
  comparisonDetailView: 'table',
  realEstateChartView: 'cashflow',
  investmentChartView: 'growth',
};

export interface GlobalSimulationSettings {
  showRealValues: boolean;
  annualInflation: number;
}

export const DEFAULT_GLOBAL_SETTINGS: GlobalSimulationSettings = {
  showRealValues: false,
  annualInflation: ISRAELI_MACRO.defaultInflationPercent,
};

export interface DepositStepUpRule {
  id: string;
  timingType: DepositStepTimingType;
  timingValue: number;
  mode: DepositStepMode;
  amount: number;
}

export interface ContractMilestone {
  id: string;
  clause: string;
  label: string;
  percentage: number;
  dateISO: string;
  indexationRate: number;
  note?: string;
}

export interface ComputedMilestoneRow {
  id: string;
  clause: string;
  label: string;
  dateISO: string;
  dateDisplay: string;
  dateYM: string;
  dateLabel: string;
  percentage: number;
  indexationRate: number;
  totalAmount: number;
  equityPortion: number;
  gapPortion: number;
  mortgageDrawdown: number;
  cumulativeMortgage: number;
  paymentPartialGrace: number;
  paymentNoGrace: number;
  madadCost: number;
  note?: string;
}

export interface HouseholdExpenses {
  currentRent: number;
  vaadBayit: number;
  arnona: number;
  electricity: number;
  water: number;
  daycare: number;
  groceries: number;
  fuel: number;
  privateInsurance: number;
  miscExpenses: number;
}

/**
 * Legacy grouped breakdown retained for backward compatibility with older saved scenarios.
 */
export interface AncillaryBreakdown {
  indexCost: number;
  legalAdvisorCost: number;
  acEquipmentCost: number;
}

export interface RealEstateInputs {
  scheduleMode: ScheduleMode;
  contractSigningDate: string;
  handoverDate: string;
  contractMilestones: ContractMilestone[];

  firstDrawdownDate: string;
  constructionMonths: number;
  numTranches: number;
  gradualDrawdown: boolean;

  contractPrice: number;
  marketValue: number;
  initialEquity: number;
  mortgageAmount: number;
  syncEquityMortgage: boolean;
  cashCushion: number;
  annualInterestRate: number;
  loanTermYears: number;
  monthlyInsurance: number;
  graceMode: GraceMode;

  // Reference-only Apartment Specifications (for Neighborhood Benchmark; never auto-alter math)
  apartmentRooms: number; // 3 | 3.5 | 4 | 4.5 | 5 | 5.5 | 6 (default 5)
  apartmentBuiltSqm: number; // 60–220 (default 125)
  apartmentBalconySqm: number; // 0–100 (default 15)
  apartmentParkingSpots: number; // 0 | 1 | 2 (default 1)
  apartmentHasStorage: boolean; // default true

  // 45-Day Upfront Cash Gap Funding
  gapFundingMode: GapFundingMode; // 'family' (default) | 'loan' | 'mortgage'
  gapLoanInterestRate: number; // default 6.5%
  gapLoanTermYears: number; // default 5 years (60 months)

  // Itemized Purchase & Signing Fees (counted ONCE in 45-day cash requirement)
  isSingleHome: boolean; // default true (2026 single-home Purchase Tax brackets)
  purchaseTaxAuto: boolean; // default true
  purchaseTaxManual: number; // manual override ILS when purchaseTaxAuto=false
  buyerLawyerMode: BuyerLawyerMode; // 'percent' (default 0.5% + 18% VAT) | 'fixed'
  buyerLawyerPercent: number; // default 0.5 (%)
  buyerLawyerIncludeVat: boolean; // default true (+18% VAT)
  buyerLawyerFixed: number; // editable fixed ILS when buyerLawyerMode='fixed'
  contractorLawyerCost: number; // default 6,200 ILS (incl. 18% VAT)
  mortgageAdvisorCost: number; // default 7,000 ILS
  bankAppraisalNotaryCost: number; // default 3,500 ILS (appraisal, bank file, notary, Tabu/pledge)

  // Itemized Handover & Later Ancillary Costs (counted ONCE in laterAncillaryCosts)
  autoCalculateMadad: boolean; // default true
  annualMadadRate: number; // default 2.5%
  manualMadadCost: number; // manual override ILS when autoCalculateMadad=false
  utilitiesConnectionCost: number; // default 5,000 ILS (electricity, water, gas meters)
  homeInspectionCost: number; // default 2,000 ILS (בדק בית)
  rentalFitOutCost: number; // default 35,000 ILS (AC, screens, lighting, showers)

  // Legacy fields retained only for backwards compatibility on saved scenarios
  signingDayFees?: number;
  ancillaryCosts: number;
  ancillaryBreakdown: AncillaryBreakdown;
  useAncillaryBreakdown: boolean;

  // Household Cash Flow
  netIncome: number;
  separateBankIncome: boolean;
  bankRecognizedIncome: number;
  futureIncomeRaise: number;
  futureIncomeRaiseMonth: number;
  expenses: HouseholdExpenses;
  tempExpenseEnabled: boolean;
  tempExpenseAmount: number;
  tempExpenseMonths: number;
  otherLoans: number;

  // Rental, Rental Tax & Exit
  lotteryDate: string;
  autoLegalSaleRule: boolean;
  rentalMonths: number;
  expectedRent: number;
  vacancyRate: number;
  autoRentalTax: boolean; // default true (Israeli 5,654 ceiling optimal min(10% flat, partial 31%))
  manualMonthlyRentalTax: number; // manual override ILS/month when autoRentalTax=false
  handoverSoftnessEnabled: boolean;
  handoverSoftnessDiscountPercent: number;
  handoverSoftnessExtraVacantMonths: number;
  salePriceWaveDiscountPercent: number;
  holdRentGrowthRate: number;
  holdHorizonYears: HoldHorizonYears;
  salePriceMode: SalePriceMode;
  annualAppreciation: number;
  manualSalePrice: number;
  sellingCosts: number; // default 35,000 ILS
  capitalGainsTaxExempt: boolean; // default true (single home >= 18m post-key)
  capitalGainsTaxAuto: boolean; // default true (25% real tax on net gain when not exempt)
  capitalGainsTaxManual: number; // manual override ILS when capitalGainsTaxAuto=false
}

export interface InvestmentInputs {
  initialLumpSum: number;
  monthlyContribution: number;
  depositStepUps: DepositStepUpRule[];
  annualEscalatorPercent: number; // kept at 0 internally
  futureStepUpAmount: number;
  futureStepUpMonth: number;
  horizonYears: number;
  riskProfile: RiskProfileId;
  expectedAnnualReturn: number;
  volatilityRange: number;
  annualManagementFee: number;
  tradingFeePercent: number; // default 0% (editable for self-directed trading accounts)
  depositFee: number; // legacy alias kept at 0 internally
  taxTrack: TaxTrack;
  customTaxRateEnabled: boolean; // default false (uses legal taxTrack); true allows custom %
  customTaxRatePercent: number; // default 25%
  customTaxIsReal: boolean; // default true (CPI-indexed)
  annualInflation: number;
  showRealValues: boolean; // synced with global showRealValues
}

export interface SimulatorState {
  realEstate: RealEstateInputs;
  investment: InvestmentInputs;
  comparisonMode: ComparisonMode;
  showRealValues: boolean;
}

export interface SavedScenario {
  id: string;
  name: string;
  savedAt: string;
  state: SimulatorState;
  comparisonChartMode?: ComparisonChartMode;
}

export interface RealEstateMonthRow {
  month: number;
  dateYM: string;
  dateLabel: string;
  dateFullLabel: string;
  phase: 'construction' | 'rental';
  trancheDrawn: number;
  cumulativeDrawn: number;
  interestPaid: number;
  principalPaid: number;
  mortgagePayment: number;
  insurancePaid: number;
  gapLoanPayment: number;
  gapLoanInterestPaid: number;
  grossRentBeforeVacancy: number;
  vacancyAndSoftnessLoss: number;
  rentalTaxPaid: number;
  effectiveRent: number; // net rent AFTER vacancy, softness & rental tax
  householdIncome: number;
  householdExpenses: number;
  disposableCashFlow: number;
  remainingBalance: number;
  remainingGapBalance: number;
  cumulativeOutOfPocket: number;
  netCashFlowToDeal: number;
}

export interface TrancheComparisonRow {
  trancheIndex: number;
  month: number;
  dateLabel: string;
  cumulativeDrawn: number;
  paymentNoGrace: number;
  paymentPartialGrace: number;
  paymentFullGrace: number;
}

export interface HoldHorizonRow {
  key: 'exit' | 'y10' | 'y15' | 'y20' | 'y30';
  label: string;
  yearsFromHandover: number;
  exactYearsFromHandover: number;
  totalYearsFromStart: number;
  calendarYear: number;
  propertyValue: number;
  remainingMortgage: number;
  monthlyRentAtHorizon: number;
  monthlyNetCashFlowAtHorizon: number;
  cumulativeHoldNetProfit: number;
  sellAndInvestNetProfit: number;
  differenceHoldMinusSell: number;
}

export interface HoldChartPoint {
  yearFromHandover: number;
  calendarYear: number;
  label: string;
  holdNetWealth: number;
  sellAndInvestNetWealth: number;
  monthlyRent: number;
  monthlyMortgageAndIns: number;
  isLegalExit: boolean;
  isCrossover: boolean;
}

export interface HoldVsSellSummary {
  rows: HoldHorizonRow[];
  chartPoints: HoldChartPoint[];
  cashFlowCrossoverYear: number | null;
  cashFlowCrossoverYearsFromHandover: number | null;
  legalExitYear: number;
  selectedHorizonRow: HoldHorizonRow;
}

export interface RealEstateDeductionsBreakdown {
  purchaseTax: number;
  buyerLawyerCost: number;
  contractorLawyerCost: number;
  mortgageAdvisorCost: number;
  bankAppraisalNotaryCost: number;
  totalUpfrontSigningFees: number;
  madadCost: number;
  utilitiesConnectionCost: number;
  homeInspectionCost: number;
  rentalFitOutCost: number;
  totalLaterAncillaryCosts: number;
  totalAncillaryCosts: number;
  totalConstructionInterest: number;
  totalRentalMortgageInterest: number;
  totalMortgageInterest: number;
  totalMortgageInsurance: number;
  totalGapLoanInterest: number;
  totalRentalVacancyAndMaintenance: number;
  totalRentalIncomeTax: number;
  sellingCosts: number;
  capitalGainsTax: number;
  totalAllExpensesAndTaxes: number;
}

export interface RealEstateSummary {
  rows: RealEstateMonthRow[];
  effectiveConstructionMonths: number;
  effectiveRentalMonths: number;
  totalMonths: number;
  totalYears: number;
  computedMilestones: ComputedMilestoneRow[];
  totalAutoMadad: number;
  effectiveMadadCost: number;
  effectiveAncillaryCosts: number;
  signingDayFees: number; // exact sum of upfront purchase/signing fees (zero double-count)
  laterAncillaryCosts: number; // exact sum of Madad + utilities + inspection + fit-out
  deductions: RealEstateDeductionsBreakdown;
  // 45-Day Cash Gap Metrics
  first45DaysContractDue: number;
  total45DayCashNeeded: number;
  upfront20PercentRequired: number;
  upfrontEquityGap: number;
  maxLegalMortgage: number;
  mortgageGapAdded: number;
  uncoveredGap: number;
  nonMortgageGap: number;
  valuationConstructionYears: number;
  gapFundingMode: GapFundingMode;
  gapLoanMonthlyPayment: number;
  totalGapLoanPaymentsMade: number;
  totalGapLoanInterestPaid: number;
  remainingGapDebtAtExit: number;
  totalMortgageDrawn: number;
  // Survival Metrics
  negativeCashFlowMonthsCount: number;
  handoverSoftnessProfitImpact: number;
  firstDrawdownDateYM: string;
  keyHandoverDateYM: string;
  keyHandoverDateLabel: string;
  handoverDateDisplay: string;
  exitDateYM: string;
  exitDateLabel: string;
  earliestExemptDateYM: string;
  earliestExemptDateLabel: string;
  legalSaleRuleTriggered: LegalSaleRuleTriggered;
  daycareEndMonth: number | null;
  daycareEndDateLabel: string | null;
  firstMajorTrancheDateLabel: string | null;
  effectiveMortgageAmount: number;
  effectiveInitialEquity: number;
  equityUsedUpfront: number;
  cushionMonthlyPaymentDelta: number;
  builtInDiscount: number;
  ltvContract: number;
  ltvMarket: number;
  ltvMarketWarning: boolean;
  expectedSalePrice: number;
  impliedAnnualAppreciation: number;
  breakEvenSalePrice: number;
  safetyMarginPercent: number;
  remainingBalanceAtExit: number;
  capitalGainsTax: number;
  cashFromSale: number;
  totalConstructionInterest: number;
  totalRentalMortgageInterest: number;
  totalConstructionMortgagePaid: number;
  totalConstructionInsurance: number;
  totalRentalMortgagePaid: number;
  totalRentalInsurance: number;
  totalGrossRentBeforeVacancy: number;
  totalRentalVacancyAndMaintenance: number;
  totalRentalTaxPaid: number;
  monthlyRentalTaxAverage: number;
  rentalTaxTrackUsed: RentalTaxTrackUsed;
  totalNetRentReceived: number; // strictly AFTER vacancy, softness & rental tax
  totalRentalNetGap: number;
  monthlyRentalNetGap: number;
  fullMonthlyMortgagePayment: number;
  peakConstructionPayment: number;
  totalMortgageAndInsurancePaid: number;
  totalOutOfPocket: number;
  cumPositiveRentalSurplus: number;
  totalNetCashEnding: number;
  totalNetCashEndingReal: number;
  additionalCashOutOfPocket: number;
  additionalCashOutOfPocketReal: number;
  equityUsedUpfrontReal: number;
  totalGrossCashOutOfPocket: number;
  netProfit: number; // Nominal true NET profit after EVERY expense & tax
  netProfitReal: number; // Deflated to 2026 purchasing power
  totalRoiPercent: number;
  annualizedIrrPercent: number;
  effectiveBankIncome: number;
  dtiPercent: number;
  actualDtiPercent: number;
  dtiStatus: 'green' | 'yellow' | 'orange' | 'red';
  minDisposableCashFlow: number;
  minDisposableMonth: number;
  minDisposableDateLabel: string;
  trancheComparison: TrancheComparisonRow[];
  declaredExpensesTotal: number;
  totalMonthlyHouseholdExpenses: number;
  rentTaxWarning: boolean;
  exemptMonthsWarning: boolean;
}

export interface InvestmentYearRow {
  year: number;
  annualDeposits: number;
  monthlyContributionAtYearEnd: number;
  cumulativeDeposited: number;
  indexedCostBasis: number;
  grossBalance: number;
  annualGain: number;
  estimatedTaxAtExit: number;
  netBalanceNominal: number;
  netBalanceReal: number;
  pessimisticNetNominal: number;
  pessimisticNetReal: number;
  optimisticNetNominal: number;
  optimisticNetReal: number;
  netProfitNominal: number;
  netProfitReal: number;
}

export interface InvestmentMonthPoint {
  month: number;
  monthlyDeposit: number;
  cumulativeDeposited: number;
  indexedCostBasis: number;
  grossBalance: number;
  netBalanceNominal: number;
  netBalanceReal: number;
  netProfitNominal: number;
  netProfitReal: number;
  estimatedTaxAtExit: number;
}

export interface DepositIncreaseImpact {
  hasIncreases: boolean;
  extraDeposited: number;
  extraNetProfit: number;
  totalExtraWealth: number;
  stepUpYears: number[];
}

export interface InvestmentDeductionsBreakdown {
  directManagementFeesPaid: number;
  managementFeeDrag: number; // exact cumulative fee drag vs. 0% management fee baseline
  tradingFeesPaid: number; // buy + sell trading/brokerage commissions
  tradingFeeDrag: number; // exact drag vs 0% trading fee baseline
  estimatedTaxAtExit: number;
  totalFeeAndTaxDeductions: number; // managementFeeDrag + tradingFeeDrag + estimatedTaxAtExit (or direct + tax)
  totalDirectFeesAndTax: number; // directManagementFeesPaid + tradingFeesPaid + estimatedTaxAtExit
  taxTrackLabel: string;
}

export interface InvestmentSummary {
  years: InvestmentYearRow[];
  months: InvestmentMonthPoint[];
  totalDeposited: number;
  indexedCostBasis: number;
  grossFinalBalance: number;
  grossZeroFeeBalance: number;
  totalFeesPaid: number; // direct management fees + trading fees
  managementFeesPaid: number;
  managementFeeDrag: number; // exact compounding drag vs. 0% management fee baseline
  tradingFeesPaid: number;
  tradingFeeDrag: number;
  estimatedTaxAtExit: number;
  deductions: InvestmentDeductionsBreakdown;
  netFinalBalanceNominal: number;
  netFinalBalanceReal: number;
  netProfitNominal: number;
  netProfitReal: number;
  compoundingSharePercent: number;
  pessimisticFinalNet: number;
  optimisticFinalNet: number;
  annualizedNetCagr: number;
  hishtalmutShortHorizonWarning: boolean;
  increaseImpact: DepositIncreaseImpact;
}

export interface ComparisonPoint {
  month: number;
  dateLabel: string;
  yearLabel: string;
  phase: 'construction' | 'rental' | 'sale';
  // Realized P&L ("מימוש בפועל" — default view)
  realizedRealEstatePnl: number;
  realizedRealEstatePnlReal: number;
  cumRealizedExpenses: number;
  cumRealizedExpensesReal: number;
  cumNetRent: number;
  cumNetRentReal: number;
  realizedSaleGain: number;
  realizedSaleGainReal: number;
  // Paper mark-to-market ("שווי על הנייר")
  realEstateNetProfit: number;
  capitalMarketNetProfit: number;
  realEstateNetProfitReal: number;
  capitalMarketNetProfitReal: number;
}

export interface SensitivityCell {
  appreciationRate: number;
  stockReturnRate: number;
  realEstateProfit: number;
  stockProfit: number;
  difference: number;
  winner: 'realEstate' | 'capitalMarket' | 'tie';
  realEstateProfitReal: number;
  stockProfitReal: number;
  differenceReal: number;
  winnerReal: 'realEstate' | 'capitalMarket' | 'tie';
}

export interface ComparisonSummary {
  mode: ComparisonMode;
  realEstateNetProfit: number; // SSOT exact match with RealEstateSummary.netProfit
  realEstateNetProfitReal: number; // SSOT exact match with RealEstateSummary.netProfitReal
  capitalMarketNetProfit: number; // SSOT exact match with InvestmentSummary.netProfitNominal in custom mode
  capitalMarketNetProfitReal: number; // SSOT exact match with InvestmentSummary.netProfitReal in custom mode
  winner: 'realEstate' | 'capitalMarket' | 'tie';
  winnerReal: 'realEstate' | 'capitalMarket' | 'tie';
  profitGap: number;
  profitGapReal: number;
  breakEvenStockReturn: number | null;
  breakEvenStockReturnReal: number | null;
  flipSalePriceDropPercent: number;
  flipSalePriceDropPercentReal: number;
  realEstateOutOfPocket: number;
  capitalMarketOutOfPocket: number;
  realEstateExitValue: number;
  capitalMarketExitValue: number;
  realEstateIrr: number;
  capitalMarketIrr: number;
  realEstateTax: number;
  realEstateTotalExpensesAndTaxes: number;
  capitalMarketTax: number;
  capitalMarketManagementFeeDrag: number;
  capitalMarketTradingFees: number;
  capitalMarketTotalDeductions: number;
  handoverMonth: number;
  handoverDateLabel: string;
  saleMonth: number;
  saleDateLabel: string;
  realizedTroughAtHandover: number;
  realizedTroughAtHandoverReal: number;
  timeline: ComparisonPoint[];
  sensitivityMatrix: SensitivityCell[][];
  appreciationRates: number[];
  stockReturnRates: number[];
}

export const DEFAULT_CONTRACT_MILESTONES: ContractMilestone[] = [
  {
    id: 'm1',
    clause: '2.2.1',
    label: 'חתימה + 2 ימי עסקים',
    percentage: 7,
    dateISO: '2026-12-24',
    indexationRate: 0,
    note: 'פטור ממדד',
  },
  {
    id: 'm2',
    clause: '2.2.2',
    label: 'חתימה + 45 יום',
    percentage: 13,
    dateISO: '2027-02-05',
    indexationRate: 0,
    note: 'פטור ממדד',
  },
  {
    id: 'm3',
    clause: '2.2.3',
    label: 'פעימה 3 (בכפוף להיתר בנייה)',
    percentage: 14,
    dateISO: '2027-07-26',
    indexationRate: 0.5,
    note: '50% צמוד מדד',
  },
  {
    id: 'm4',
    clause: '2.2.4',
    label: 'פעימה 4',
    percentage: 14,
    dateISO: '2028-01-26',
    indexationRate: 0.5,
    note: '50% צמוד מדד',
  },
  {
    id: 'm5',
    clause: '2.2.5',
    label: 'פעימה 5',
    percentage: 14,
    dateISO: '2028-06-26',
    indexationRate: 0.5,
    note: '50% צמוד מדד',
  },
  {
    id: 'm6',
    clause: '2.2.6',
    label: 'פעימה 6',
    percentage: 14,
    dateISO: '2028-11-26',
    indexationRate: 0.5,
    note: '50% צמוד מדד',
  },
  {
    id: 'm7',
    clause: '2.2.7',
    label: 'פעימה 7',
    percentage: 14,
    dateISO: '2029-04-26',
    indexationRate: 0.5,
    note: '50% צמוד מדד',
  },
  {
    id: 'm8',
    clause: '2.2.8',
    label: '7 ימים לפני מסירה',
    percentage: 10,
    dateISO: '2029-09-08',
    indexationRate: 0.5,
    note: '50% צמוד מדד (מסירה 15.09.2029)',
  },
];

export const DEFAULT_REAL_ESTATE_EXPENSE_FIELDS = {
  isSingleHome: DEFAULT_RE_EXPENSES_2026.isSingleHome,
  purchaseTaxAuto: DEFAULT_RE_EXPENSES_2026.purchaseTaxAuto,
  purchaseTaxManual: DEFAULT_RE_EXPENSES_2026.purchaseTaxManual,
  buyerLawyerMode: DEFAULT_RE_EXPENSES_2026.buyerLawyerMode,
  buyerLawyerPercent: DEFAULT_RE_EXPENSES_2026.buyerLawyerPercent,
  buyerLawyerIncludeVat: DEFAULT_RE_EXPENSES_2026.buyerLawyerIncludeVat,
  buyerLawyerFixed: DEFAULT_RE_EXPENSES_2026.buyerLawyerFixed,
  contractorLawyerCost: DEFAULT_RE_EXPENSES_2026.contractorLawyerCost,
  mortgageAdvisorCost: DEFAULT_RE_EXPENSES_2026.mortgageAdvisorCost,
  bankAppraisalNotaryCost: DEFAULT_RE_EXPENSES_2026.bankAppraisalNotaryCost,
  autoCalculateMadad: DEFAULT_RE_MARKET_BENCHMARKS_2026.autoCalculateMadad,
  annualMadadRate: DEFAULT_RE_MARKET_BENCHMARKS_2026.annualMadadRate,
  manualMadadCost: 31_500,
  utilitiesConnectionCost: DEFAULT_RE_EXPENSES_2026.utilitiesConnectionCost,
  homeInspectionCost: DEFAULT_RE_EXPENSES_2026.homeInspectionCost,
  rentalFitOutCost: DEFAULT_RE_EXPENSES_2026.rentalFitOutCost,
  autoRentalTax: DEFAULT_RE_EXPENSES_2026.autoRentalTax,
  manualMonthlyRentalTax: DEFAULT_RE_EXPENSES_2026.manualMonthlyRentalTax,
  sellingCosts: DEFAULT_RE_EXPENSES_2026.sellingCosts,
  capitalGainsTaxExempt: true,
  capitalGainsTaxAuto: true,
  capitalGainsTaxManual: 0,
  monthlyInsurance: DEFAULT_RE_MARKET_BENCHMARKS_2026.monthlyInsurance,
} as const;

export const DEFAULT_REAL_ESTATE_INPUTS: RealEstateInputs = {
  scheduleMode: 'contract',
  contractSigningDate: '2026-12-22',
  handoverDate: '2029-09-15',
  contractMilestones: DEFAULT_CONTRACT_MILESTONES,

  firstDrawdownDate: '2027-07',
  constructionMonths: 36,
  numTranches: 7,
  gradualDrawdown: true,

  contractPrice: 1_800_000,
  marketValue: 2_300_000,
  initialEquity: 300_000,
  mortgageAmount: 1_500_000,
  syncEquityMortgage: true,
  cashCushion: 0,
  annualInterestRate: DEFAULT_RE_MARKET_BENCHMARKS_2026.defaultMortgageRatePercent,
  loanTermYears: 30,
  graceMode: 'partial',

  ...DEFAULT_APARTMENT_SPECS_2026,

  gapFundingMode: 'family',
  gapLoanInterestRate: DEFAULT_RE_MARKET_BENCHMARKS_2026.gapLoanInterestRate,
  gapLoanTermYears: DEFAULT_RE_MARKET_BENCHMARKS_2026.gapLoanTermYears,

  ...DEFAULT_REAL_ESTATE_EXPENSE_FIELDS,

  ancillaryCosts: 100_742,
  ancillaryBreakdown: {
    indexCost: 31_500,
    legalAdvisorCost: 27_320,
    acEquipmentCost: 42_000,
  },
  useAncillaryBreakdown: true,

  netIncome: 27_000,
  separateBankIncome: true,
  bankRecognizedIncome: 22_000,
  futureIncomeRaise: 0,
  futureIncomeRaiseMonth: 24,
  expenses: {
    currentRent: 6_000,
    vaadBayit: 600,
    arnona: 700,
    electricity: 400,
    water: 125,
    daycare: 3_700,
    groceries: 1_700,
    fuel: 800,
    privateInsurance: 300,
    miscExpenses: 5_000,
  },
  tempExpenseEnabled: true,
  tempExpenseAmount: 3_300,
  tempExpenseMonths: 2,
  otherLoans: 0,

  lotteryDate: '2026-07',
  autoLegalSaleRule: true,
  rentalMonths: 36,
  expectedRent: 5_500,
  vacancyRate: DEFAULT_RE_MARKET_BENCHMARKS_2026.vacancyRate,
  handoverSoftnessEnabled: false,
  handoverSoftnessDiscountPercent: DEFAULT_RE_MARKET_BENCHMARKS_2026.handoverSoftnessDiscountPercent,
  handoverSoftnessExtraVacantMonths: 1,
  salePriceWaveDiscountPercent: 0,
  holdRentGrowthRate: DEFAULT_RE_MARKET_BENCHMARKS_2026.holdRentGrowthRate,
  holdHorizonYears: 20,
  salePriceMode: 'appreciation',
  annualAppreciation: DEFAULT_RE_MARKET_BENCHMARKS_2026.annualAppreciation,
  manualSalePrice: 2_590_000,
};

export const DEFAULT_INVESTMENT_INPUTS: InvestmentInputs = {
  initialLumpSum: 300_000,
  monthlyContribution: 2_500,
  depositStepUps: [],
  annualEscalatorPercent: 0,
  futureStepUpAmount: 0,
  futureStepUpMonth: 24,
  horizonYears: 6,
  riskProfile: 'sp500',
  expectedAnnualReturn: 9.0,
  volatilityRange: 4.0,
  annualManagementFee: 0.25,
  tradingFeePercent: ISRAELI_CAPITAL_GAINS_TAX.defaultTradingFeePercent,
  depositFee: 0,
  taxTrack: 'real25',
  customTaxRateEnabled: false,
  customTaxRatePercent: 25,
  customTaxIsReal: true,
  annualInflation: ISRAELI_MACRO.defaultInflationPercent,
  showRealValues: false,
};

export const DEFAULT_SIMULATOR_STATE: SimulatorState = {
  realEstate: DEFAULT_REAL_ESTATE_INPUTS,
  investment: DEFAULT_INVESTMENT_INPUTS,
  comparisonMode: 'mirror',
  showRealValues: false,
};

export const RISK_PROFILES: RiskProfilePreset[] = ISRAELI_RISK_PROFILES_2026;
