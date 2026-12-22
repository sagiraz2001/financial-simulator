export type GraceMode = 'none' | 'partial' | 'full';
export type SalePriceMode = 'appreciation' | 'manual';
export type TaxTrack = 'real25' | 'nominal15' | 'exempt';
export type RiskProfileId = 'solid' | 'balanced' | 'sp500' | 'aggressive' | 'custom';
export type ComparisonMode = 'mirror' | 'custom';
export type ActiveTab = 'realEstate' | 'investment' | 'comparison';
export type LegalSaleRuleTriggered = 'lottery7' | 'key5' | 'manual';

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

export interface AncillaryBreakdown {
  indexCost: number;
  legalAdvisorCost: number;
  acEquipmentCost: number;
}

export interface RealEstateInputs {
  // Section A: Deal & Mortgage
  firstDrawdownDate: string; // YYYY-MM (default 2027-07)
  contractPrice: number;
  marketValue: number;
  initialEquity: number;
  mortgageAmount: number;
  syncEquityMortgage: boolean;
  cashCushion: number; // Feature 4: signing-day liquid cash cushion (0, 30K, 40K, custom)
  annualInterestRate: number; // %
  loanTermYears: number;
  monthlyInsurance: number;
  graceMode: GraceMode;
  gradualDrawdown: boolean;
  constructionMonths: number;
  numTranches: number;

  // Section B: Household Cash Flow
  netIncome: number; // Actual cash-flow net income (default 27,000)
  separateBankIncome: boolean; // Feature 5 (default ON)
  bankRecognizedIncome: number; // Bank DTI income (default 22,000)
  futureIncomeRaise: number;
  futureIncomeRaiseMonth: number;
  expenses: HouseholdExpenses;
  tempExpenseEnabled: boolean;
  tempExpenseAmount: number;
  tempExpenseMonths: number;
  otherLoans: number;

  // Section C: Rental, Ancillary & Exit
  lotteryDate: string; // YYYY-MM (default 2026-07)
  autoLegalSaleRule: boolean; // Feature 2: 5/7-year rule auto calculator (default ON)
  rentalMonths: number;
  expectedRent: number;
  vacancyRate: number; // %
  ancillaryCosts: number;
  ancillaryBreakdown: AncillaryBreakdown;
  useAncillaryBreakdown: boolean;
  salePriceMode: SalePriceMode;
  annualAppreciation: number; // %
  manualSalePrice: number;
  sellingCosts: number;
  capitalGainsTaxExempt: boolean;
}

export interface InvestmentInputs {
  initialLumpSum: number;
  monthlyContribution: number;
  futureStepUpAmount: number;
  futureStepUpMonth: number;
  horizonYears: number;
  riskProfile: RiskProfileId;
  expectedAnnualReturn: number; // %
  volatilityRange: number; // +/- %
  annualManagementFee: number; // %
  depositFee: number; // %
  taxTrack: TaxTrack;
  annualInflation: number; // %
  showRealValues: boolean;
}

export interface SimulatorState {
  realEstate: RealEstateInputs;
  investment: InvestmentInputs;
  comparisonMode: ComparisonMode;
}

export interface SavedScenario {
  id: string;
  name: string;
  savedAt: string;
  state: SimulatorState;
}

export interface RealEstateMonthRow {
  month: number;
  dateYM: string; // e.g., '2027-07'
  dateLabel: string; // e.g., 'יול׳ 27'
  dateFullLabel: string; // e.g., 'יול׳ 2027'
  phase: 'construction' | 'rental';
  trancheDrawn: number;
  cumulativeDrawn: number;
  interestPaid: number;
  principalPaid: number;
  mortgagePayment: number;
  insurancePaid: number;
  effectiveRent: number;
  householdIncome: number;
  householdExpenses: number;
  disposableCashFlow: number;
  remainingBalance: number;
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

export interface RealEstateSummary {
  rows: RealEstateMonthRow[];
  effectiveRentalMonths: number;
  totalMonths: number;
  totalYears: number;
  // Calendar Milestones
  firstDrawdownDateYM: string;
  keyHandoverDateYM: string;
  keyHandoverDateLabel: string;
  exitDateYM: string;
  exitDateLabel: string;
  earliestExemptDateYM: string;
  earliestExemptDateLabel: string;
  legalSaleRuleTriggered: LegalSaleRuleTriggered;
  daycareEndMonth: number | null;
  daycareEndDateLabel: string | null;
  // Deal & Cushion Metrics
  effectiveMortgageAmount: number;
  effectiveInitialEquity: number;
  cushionMonthlyPaymentDelta: number;
  builtInDiscount: number;
  ltvContract: number; // %
  ltvMarket: number; // %
  ltvMarketWarning: boolean; // > 75% BOI limit
  expectedSalePrice: number;
  impliedAnnualAppreciation: number; // %
  // Break-Even & Safety Margin (Feature 3)
  breakEvenSalePrice: number;
  safetyMarginPercent: number;
  // Exit & Cash Flow
  remainingBalanceAtExit: number;
  capitalGainsTax: number;
  cashFromSale: number;
  totalConstructionInterest: number;
  totalConstructionMortgagePaid: number;
  totalConstructionInsurance: number;
  totalRentalMortgagePaid: number;
  totalRentalInsurance: number;
  totalNetRentReceived: number;
  totalRentalNetGap: number;
  monthlyRentalNetGap: number;
  fullMonthlyMortgagePayment: number;
  peakConstructionPayment: number;
  totalMortgageAndInsurancePaid: number;
  totalOutOfPocket: number;
  netProfit: number;
  totalRoiPercent: number;
  annualizedIrrPercent: number;
  // Bank vs Actual DTI (Feature 5)
  effectiveBankIncome: number;
  dtiPercent: number; // Bank DTI (primary)
  actualDtiPercent: number; // Actual income DTI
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
  cumulativeDeposited: number;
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
  cumulativeDeposited: number;
  grossBalance: number;
  netBalanceNominal: number;
  netBalanceReal: number;
  netProfitNominal: number;
  netProfitReal: number;
  estimatedTaxAtExit: number;
}

export interface InvestmentSummary {
  years: InvestmentYearRow[];
  months: InvestmentMonthPoint[];
  totalDeposited: number;
  grossFinalBalance: number;
  totalFeesPaid: number;
  estimatedTaxAtExit: number;
  netFinalBalanceNominal: number;
  netFinalBalanceReal: number;
  netProfitNominal: number;
  netProfitReal: number;
  compoundingSharePercent: number;
  pessimisticFinalNet: number;
  optimisticFinalNet: number;
  annualizedNetCagr: number;
}

export interface ComparisonPoint {
  month: number;
  dateLabel: string;
  yearLabel: string;
  realEstateNetProfit: number;
  capitalMarketNetProfit: number;
}

export interface SensitivityCell {
  appreciationRate: number;
  stockReturnRate: number;
  realEstateProfit: number;
  stockProfit: number;
  difference: number;
  winner: 'realEstate' | 'capitalMarket' | 'tie';
}

export interface ComparisonSummary {
  mode: ComparisonMode;
  realEstateNetProfit: number;
  capitalMarketNetProfit: number;
  winner: 'realEstate' | 'capitalMarket' | 'tie';
  profitGap: number;
  breakEvenStockReturn: number | null;
  realEstateOutOfPocket: number;
  capitalMarketOutOfPocket: number;
  realEstateExitValue: number;
  capitalMarketExitValue: number;
  realEstateIrr: number;
  capitalMarketIrr: number;
  realEstateTax: number;
  capitalMarketTax: number;
  timeline: ComparisonPoint[];
  sensitivityMatrix: SensitivityCell[][];
  appreciationRates: number[];
  stockReturnRates: number[];
}

export const DEFAULT_REAL_ESTATE_INPUTS: RealEstateInputs = {
  firstDrawdownDate: '2027-07',
  contractPrice: 1_800_000,
  marketValue: 2_300_000,
  initialEquity: 300_000,
  mortgageAmount: 1_500_000,
  syncEquityMortgage: true,
  cashCushion: 0,
  annualInterestRate: 4.7,
  loanTermYears: 30,
  monthlyInsurance: 200,
  graceMode: 'partial',
  gradualDrawdown: true,
  constructionMonths: 36,
  numTranches: 7,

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
  vacancyRate: 5,
  ancillaryCosts: 130_000,
  ancillaryBreakdown: {
    indexCost: 65_000,
    legalAdvisorCost: 35_000,
    acEquipmentCost: 30_000,
  },
  useAncillaryBreakdown: false,
  salePriceMode: 'appreciation',
  annualAppreciation: 2.0,
  manualSalePrice: 2_590_000,
  sellingCosts: 0,
  capitalGainsTaxExempt: true,
};

export const DEFAULT_INVESTMENT_INPUTS: InvestmentInputs = {
  initialLumpSum: 300_000,
  monthlyContribution: 2_500,
  futureStepUpAmount: 0,
  futureStepUpMonth: 24,
  horizonYears: 6,
  riskProfile: 'sp500',
  expectedAnnualReturn: 8.5,
  volatilityRange: 3.5,
  annualManagementFee: 0.2,
  depositFee: 0,
  taxTrack: 'real25',
  annualInflation: 2.5,
  showRealValues: false,
};

export const DEFAULT_SIMULATOR_STATE: SimulatorState = {
  realEstate: DEFAULT_REAL_ESTATE_INPUTS,
  investment: DEFAULT_INVESTMENT_INPUTS,
  comparisonMode: 'mirror',
};

export interface RiskProfilePreset {
  id: RiskProfileId;
  label: string;
  subtitle: string;
  returnRate: number;
  volatility: number;
}

export const RISK_PROFILES: RiskProfilePreset[] = [
  {
    id: 'solid',
    label: 'סולידי / פיקדון / קרן כספית',
    subtitle: 'סיכון נמוך, תנודתיות מינימלית',
    returnRate: 4.2,
    volatility: 0.5,
  },
  {
    id: 'balanced',
    label: 'מאוזן (60/40)',
    subtitle: 'שילוב מניות ואג"ח',
    returnRate: 6.5,
    volatility: 2.0,
  },
  {
    id: 'sp500',
    label: 'מניות גלובלי / S&P 500',
    subtitle: 'מדדי מניות רחבים לטווח בינוני-ארוך',
    returnRate: 8.5,
    volatility: 3.5,
  },
  {
    id: 'aggressive',
    label: 'מנייתי אגרסיבי / טכנולוגיה',
    subtitle: 'פוטנציאל תשואה גבוה ותנודתיות גבוהה',
    returnRate: 10.5,
    volatility: 5.0,
  },
  {
    id: 'custom',
    label: 'מותאם אישית',
    subtitle: 'שליטה ידנית מלאה בתשואה ובסיכון',
    returnRate: 8.5,
    volatility: 3.5,
  },
];
