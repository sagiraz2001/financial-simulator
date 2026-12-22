export type GraceMode = 'none' | 'partial' | 'full';
export type SalePriceMode = 'appreciation' | 'manual';
export type TaxTrack = 'real25' | 'nominal15' | 'exempt';
export type RiskProfileId = 'solid' | 'balanced' | 'sp500' | 'aggressive' | 'custom';
export type ComparisonMode = 'mirror' | 'custom';
export type ActiveTab = 'realEstate' | 'investment' | 'comparison';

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
  contractPrice: number;
  marketValue: number;
  initialEquity: number;
  mortgageAmount: number;
  syncEquityMortgage: boolean;
  annualInterestRate: number; // %
  loanTermYears: number;
  monthlyInsurance: number;
  graceMode: GraceMode;
  gradualDrawdown: boolean;
  constructionMonths: number;
  numTranches: number;

  // Section B: Household Cash Flow
  netIncome: number;
  futureIncomeRaise: number;
  futureIncomeRaiseMonth: number;
  expenses: HouseholdExpenses;
  tempExpenseEnabled: boolean;
  tempExpenseAmount: number;
  tempExpenseMonths: number;
  otherLoans: number;

  // Section C: Rental, Ancillary & Exit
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
  netCashFlowToDeal: number; // negative = out of pocket, positive = net rent surplus
}

export interface TrancheComparisonRow {
  trancheIndex: number;
  month: number;
  cumulativeDrawn: number;
  paymentNoGrace: number;
  paymentPartialGrace: number;
  paymentFullGrace: number;
}

export interface RealEstateSummary {
  rows: RealEstateMonthRow[];
  totalMonths: number;
  totalYears: number;
  builtInDiscount: number;
  ltvContract: number; // %
  ltvMarket: number; // %
  expectedSalePrice: number;
  impliedAnnualAppreciation: number; // %
  remainingBalanceAtExit: number;
  capitalGainsTax: number;
  cashFromSale: number;
  totalConstructionInterest: number;
  totalConstructionMortgagePaid: number;
  totalConstructionInsurance: number;
  totalRentalMortgagePaid: number;
  totalRentalInsurance: number;
  totalNetRentReceived: number;
  totalRentalNetGap: number; // Rent - (Mortgage + Insurance) over rental period
  monthlyRentalNetGap: number; // Average monthly gap during rental
  fullMonthlyMortgagePayment: number;
  peakConstructionPayment: number;
  totalMortgageAndInsurancePaid: number;
  totalOutOfPocket: number; // Equity + Ancillary + Construction Payments + Out-of-pocket rental gap
  netProfit: number;
  totalRoiPercent: number;
  annualizedIrrPercent: number;
  dtiPercent: number;
  dtiStatus: 'green' | 'yellow' | 'orange' | 'red';
  minDisposableCashFlow: number;
  minDisposableMonth: number;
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
  yearLabel: string;
  realEstateNetProfit: number;
  capitalMarketNetProfit: number;
}

export interface SensitivityCell {
  appreciationRate: number;
  stockReturnRate: number;
  realEstateProfit: number;
  stockProfit: number;
  difference: number; // positive = Real Estate wins
  winner: 'realEstate' | 'capitalMarket' | 'tie';
}

export interface ComparisonSummary {
  mode: ComparisonMode;
  realEstateNetProfit: number;
  capitalMarketNetProfit: number;
  winner: 'realEstate' | 'capitalMarket' | 'tie';
  profitGap: number;
  breakEvenStockReturn: number | null; // % annual return needed for capital market to match RE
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
  contractPrice: 1_800_000,
  marketValue: 2_300_000,
  initialEquity: 300_000,
  mortgageAmount: 1_500_000,
  syncEquityMortgage: true,
  annualInterestRate: 4.7,
  loanTermYears: 30,
  monthlyInsurance: 200,
  graceMode: 'partial',
  gradualDrawdown: true,
  constructionMonths: 36,
  numTranches: 7,

  netIncome: 27_000,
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
