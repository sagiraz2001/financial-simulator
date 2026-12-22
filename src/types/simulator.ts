export type GraceMode = 'none' | 'partial' | 'full';
export type SalePriceMode = 'appreciation' | 'manual';
export type TaxTrack = 'real25' | 'nominal15' | 'exempt';
export type ScheduleMode = 'contract' | 'even';
export type RiskProfileId =
  | 'moneyMarket'
  | 'bonds25'
  | 'general'
  | 'halacha'
  | 'msciWorld'
  | 'generalEquity'
  | 'sp500'
  | 'nasdaq100'
  | 'custom';
export type ComparisonMode = 'mirror' | 'custom';
export type ActiveTab = 'realEstate' | 'investment' | 'comparison';
export type LegalSaleRuleTriggered = 'lottery7' | 'key5' | 'manual';

export interface ContractMilestone {
  id: string;
  clause: string; // e.g., '2.2.1'
  label: string;
  percentage: number; // e.g., 7, 13, 14, 10 (sums to 100)
  dateISO: string; // YYYY-MM-DD
  indexationRate: number; // 0 for exempt, 0.5 for 50% indexed
  note?: string;
}

export interface ComputedMilestoneRow {
  id: string;
  clause: string;
  label: string;
  dateISO: string;
  dateDisplay: string; // DD.MM.YYYY
  dateYM: string; // YYYY-MM
  dateLabel: string; // יול׳ 27
  percentage: number;
  indexationRate: number;
  totalAmount: number;
  equityPortion: number;
  mortgageDrawdown: number;
  cumulativeMortgage: number;
  paymentPartialGrace: number;
  paymentNoGrace: number;
  paymentFullGrace: number;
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

export interface AncillaryBreakdown {
  indexCost: number;
  legalAdvisorCost: number;
  acEquipmentCost: number;
}

export interface RealEstateInputs {
  // Schedule Mode & Exact Contract Dates
  scheduleMode: ScheduleMode; // 'contract' (default) | 'even'
  contractSigningDate: string; // YYYY-MM-DD (default '2026-12-22')
  handoverDate: string; // YYYY-MM-DD (default '2029-09-15')
  contractMilestones: ContractMilestone[];

  // Even-tranches fallback fields
  firstDrawdownDate: string; // YYYY-MM
  constructionMonths: number;
  numTranches: number;
  gradualDrawdown: boolean;

  // Deal & Mortgage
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

  // Rental, Madad, Ancillary & Exit
  lotteryDate: string;
  autoLegalSaleRule: boolean;
  rentalMonths: number;
  expectedRent: number;
  vacancyRate: number;
  autoCalculateMadad: boolean; // default ON
  annualMadadRate: number; // default 2.5%
  ancillaryCosts: number;
  ancillaryBreakdown: AncillaryBreakdown;
  useAncillaryBreakdown: boolean;
  salePriceMode: SalePriceMode;
  annualAppreciation: number;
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
  expectedAnnualReturn: number;
  volatilityRange: number;
  annualManagementFee: number;
  depositFee: number;
  taxTrack: TaxTrack;
  annualInflation: number;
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
  effectiveConstructionMonths: number;
  effectiveRentalMonths: number;
  totalMonths: number;
  totalYears: number;
  // Contractual Schedule & Madad
  computedMilestones: ComputedMilestoneRow[];
  totalAutoMadad: number;
  effectiveAncillaryCosts: number;
  upfront20PercentRequired: number;
  upfrontEquityGap: number; // > 0 if effectiveInitialEquity < 20% of contractPrice
  // Calendar Milestones
  firstDrawdownDateYM: string;
  keyHandoverDateYM: string;
  keyHandoverDateLabel: string;
  handoverDateDisplay: string; // e.g., '15.09.2029'
  exitDateYM: string;
  exitDateLabel: string;
  earliestExemptDateYM: string;
  earliestExemptDateLabel: string;
  legalSaleRuleTriggered: LegalSaleRuleTriggered;
  daycareEndMonth: number | null;
  daycareEndDateLabel: string | null;
  firstMajorTrancheDateLabel: string | null;
  // Deal & Cushion Metrics
  effectiveMortgageAmount: number;
  effectiveInitialEquity: number;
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
  cumulativeDeposited: number;
  indexedCostBasis: number;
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
  indexedCostBasis: number;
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
  annualInterestRate: 4.7,
  loanTermYears: 30,
  monthlyInsurance: 200,
  graceMode: 'partial',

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
  autoCalculateMadad: true,
  annualMadadRate: 2.5,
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
  expectedAnnualReturn: 9.0,
  volatilityRange: 4.0,
  annualManagementFee: 0.25,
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
  shortLabel: string;
  returnRate: number;
  volatility: number;
  managementFee: number;
  defaultTaxTrack: TaxTrack;
  taxNote?: string;
  basisTooltip: string;
}

export const RISK_PROFILES: RiskProfilePreset[] = [
  {
    id: 'moneyMarket',
    label: 'קרן כספית / פיקדון שקלי (סולידי מאוד)',
    shortLabel: 'קרן כספית / פיקדון',
    returnRate: 3.3,
    volatility: 0.5,
    managementFee: 0.15,
    defaultTaxTrack: 'real25',
    taxNote: 'בקרן כספית המס הוא 25% ריאלי מעל האינפלציה; בפיקדון בנקאי לא צמוד 15% נומינלי.',
    basisTooltip:
      'נגזר מריבית בנק ישראל (3.25%, דצמבר 2026) בניכוי דמי ניהול אופייניים.',
  },
  {
    id: 'bonds25',
    label: 'סולידי — אג"ח / אשראי ואג"ח (עד 25% מניות)',
    shortLabel: 'סולידי (עד 25% מניות)',
    returnRate: 4.5,
    volatility: 1.5,
    managementFee: 0.55,
    defaultTaxTrack: 'real25',
    basisTooltip:
      'מבוסס נתוני גמל-נט (נובמבר 2026): מסלולי אשראי ואג"ח הניבו כ-3.3% שנתי ב-5 שנים, ומסלולי אג"ח עם עד 25% מניות סביב 4.5%–5% לטווח ארוך.',
  },
  {
    id: 'general',
    label: 'מסלול כללי (גמל להשקעה / השתלמות / פוליסת חיסכון)',
    shortLabel: 'מסלול כללי',
    returnRate: 6.8,
    volatility: 2.0,
    managementFee: 0.6,
    defaultTaxTrack: 'real25',
    basisTooltip:
      'המסלול הנפוץ בישראל (~35%–45% מניות + אג"ח). ממוצע 5 שנים בגמל-נט (נוב׳ 2026): כ-7.0%–7.4% שנתי (40% מצטבר); הנחת תכנון שמרנית: 6.8%.',
  },
  {
    id: 'halacha',
    label: 'מסלול הלכה (כשר)',
    shortLabel: 'מסלול הלכה (כשר)',
    returnRate: 6.3,
    volatility: 2.2,
    managementFee: 0.6,
    defaultTaxTrack: 'real25',
    basisTooltip:
      'מבוסס נתוני גמל-נט (נוב׳ 2026): ממוצע 5 שנים בקופות גמל להשקעה מסלול הלכה ~6.3% שנתי (35.7% מצטבר).',
  },
  {
    id: 'msciWorld',
    label: 'עוקב מדד עולמי (MSCI World / ACWI)',
    shortLabel: 'מדד עולמי (MSCI)',
    returnRate: 8.0,
    volatility: 3.5,
    managementFee: 0.2,
    defaultTaxTrack: 'real25',
    basisTooltip:
      'מדד מניות גלובלי מפוזר (ארה"ב, אירופה ושווקים מפותחים); ממוצע היסטורי ארוך טווח ~8%–8.5% נומינלי.',
  },
  {
    id: 'generalEquity',
    label: 'מסלול מניות כללי',
    shortLabel: 'מסלול מניות כללי',
    returnRate: 8.8,
    volatility: 3.5,
    managementFee: 0.6,
    defaultTaxTrack: 'real25',
    basisTooltip:
      'הנחת תכנון ארוכת טווח שמרנית למניות מנוהל (ממוצע 5 השנים האחרונות החזקות בגמל-נט נוב׳ 2026 היה 10.6%–10.8% שנתי, ~66% מצטבר).',
  },
  {
    id: 'sp500',
    label: 'עוקב מדד S&P 500',
    shortLabel: 'עוקב S&P 500',
    returnRate: 9.0,
    volatility: 4.0,
    managementFee: 0.25,
    defaultTaxTrack: 'real25',
    basisTooltip:
      '500 החברות הגדולות בארה"ב (חשוף לשער דולר/שקל). ממוצע היסטורי רב-שנתי ~9%–10% נומינלי (ב-5 שנים בגמל-נט נוב׳ 2026: ~12% שנתי).',
  },
  {
    id: 'nasdaq100',
    label: 'נאסד"ק 100 / טכנולוגיה (אגרסיבי)',
    shortLabel: 'נאסד"ק 100 / טכנולוגיה',
    returnRate: 10.5,
    volatility: 5.5,
    managementFee: 0.3,
    defaultTaxTrack: 'real25',
    basisTooltip:
      'חשיפה מרוכזת לחברות צמיחה וטכנולוגיה. פוטנציאל תשואה גבוה לצד תנודתיות וירידות חדות במיוחד.',
  },
  {
    id: 'custom',
    label: 'מותאם אישית',
    shortLabel: 'מותאם אישית',
    returnRate: 9.0,
    volatility: 4.0,
    managementFee: 0.25,
    defaultTaxTrack: 'real25',
    basisTooltip: 'שליטה ידנית מלאה בתשואה, בתנודתיות, בדמי הניהול ובמסלול המס.',
  },
];

export const MACRO_BENCHMARK_SNAPSHOT = {
  updatedLabel: 'דצמבר 2026',
  boiRate: '3.25%',
  primeRate: '4.75%',
  inflationTarget: '1%–3% (ברירת מחדל: 2.5%)',
  gemelNetDate: 'גמל-נט נובמבר 2026',
};
