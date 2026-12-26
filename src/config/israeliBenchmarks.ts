import type { RiskProfileId, TaxTrack } from '../types/simulator';

/**
 * Single Source of Truth for Israeli Macro, Tax, Statutory Fee & Investment Benchmarks.
 * Verified against Bank of Israel & Israel Tax Authority publications (December 2026).
 */

export interface TaxBracket {
  upTo: number; // Infinity for top bracket
  rate: number; // decimal, e.g. 0.035 for 3.5%
}

export interface BenchmarkMetadata {
  asOf: string;
  updatedLabelHe: string;
  sources: {
    boi: string;
    taxAuthorityPurchaseTax: string;
    taxAuthorityRentalTax: string;
    vat: string;
    gemelNet: string;
  };
}

export const BENCHMARK_METADATA: BenchmarkMetadata = {
  asOf: '2026-12',
  updatedLabelHe: 'דצמבר 2026',
  sources: {
    boi: 'בנק ישראל — סביבת ריבית ופריים (נוב׳ 2026, פריים 4.75%)',
    taxAuthorityPurchaseTax:
      'רשות המסים — הוראת ביצוע מיסוי מקרקעין 1/2026 (מדרגות מוקפאות 16.01.2025–15.01.2028)',
    taxAuthorityRentalTax:
      'רשות המסים — לוח עזר 2026, תקרת פטור שכירות חודשית 5,654 ₪ (מוקפאת עד 2027)',
    vat: 'רשות המסים — שיעור מע"מ 18% (החל מ-01.01.2025)',
    gemelNet: 'גמל-נט (נובמבר 2026) — תשואות רב-שנתיות ותכנון שמרני',
  },
};

export const ISRAELI_MACRO = {
  boiBaseRatePercent: 3.25,
  primeRatePercent: 4.75,
  defaultMortgageRatePercent: 4.7,
  vatRatePercent: 18,
  defaultInflationPercent: 2.5,
  defaultMadadRatePercent: 2.5,
  inflationTargetLabel: '1%–3% (ברירת מחדל: 2.5%)',
} as const;

export const DEFAULT_RE_MARKET_BENCHMARKS_2026 = {
  defaultMortgageRatePercent: ISRAELI_MACRO.defaultMortgageRatePercent,
  gapLoanInterestRate: 6.5,
  gapLoanTermYears: 5,
  annualAppreciation: 2.0,
  autoCalculateMadad: true,
  annualMadadRate: ISRAELI_MACRO.defaultMadadRatePercent,
  monthlyInsurance: 200,
  vacancyRate: 5,
  holdRentGrowthRate: 2.5,
  handoverSoftnessDiscountPercent: 15,
} as const;

/**
 * 2026 Israeli Purchase Tax (מס רכישה) brackets — Single Residential Home (דירה יחידה).
 * Frozen from 16.01.2025 through 15.01.2028 per Israel Tax Authority Instruction 1/2026.
 */
export const PURCHASE_TAX_SINGLE_HOME_BRACKETS_2026: readonly TaxBracket[] = [
  { upTo: 1_978_745, rate: 0 },
  { upTo: 2_347_040, rate: 0.035 },
  { upTo: 6_055_070, rate: 0.05 },
  { upTo: 20_183_565, rate: 0.08 },
  { upTo: Number.POSITIVE_INFINITY, rate: 0.1 },
] as const;

/**
 * 2026 Israeli Purchase Tax (מס רכישה) brackets — Additional / Investor Home (דירה נוספת).
 * 8% from first shekel up to 6,055,070 ILS; 10% above.
 */
export const PURCHASE_TAX_INVESTOR_BRACKETS_2026: readonly TaxBracket[] = [
  { upTo: 6_055_070, rate: 0.08 },
  { upTo: Number.POSITIVE_INFINITY, rate: 0.1 },
] as const;

/**
 * Computes exact Israeli Purchase Tax (מס רכישה) using progressive 2026 statutory brackets.
 */
export function calculateIsraeliPurchaseTax(
  propertyPrice: number,
  isSingleHome: boolean
): number {
  const price = Math.max(0, propertyPrice);
  if (price <= 0) return 0;

  const brackets = isSingleHome
    ? PURCHASE_TAX_SINGLE_HOME_BRACKETS_2026
    : PURCHASE_TAX_INVESTOR_BRACKETS_2026;

  let tax = 0;
  let lowerBound = 0;
  for (const bracket of brackets) {
    if (price <= lowerBound) break;
    const upperBound = Math.min(price, bracket.upTo);
    const slice = Math.max(0, upperBound - lowerBound);
    tax += slice * bracket.rate;
    lowerBound = bracket.upTo;
  }
  return Math.round(tax);
}

/**
 * 2026 Israeli Residential Rental Income Tax constants & optimal track solver.
 * - Full exemption up to 5,654 ILS/month.
 * - Above ceiling: legally optimal minimum of:
 *   (a) 10% flat track from first shekel (Section 122), or
 *   (b) Partial exemption track: adjusted exemption = max(0, ceiling - excess),
 *       taxable = rent - adjustedExemption, taxed at statutory passive marginal floor (31%).
 */
export const ISRAELI_RENTAL_TAX_2026 = {
  monthlyExemptionCeiling: 5_654,
  flatTrackRate: 0.1,
  partialExemptionMarginalRate: 0.31,
} as const;

export type RentalTaxTrackUsed = 'exempt' | 'partial' | 'flat10' | 'manual';

export interface RentalTaxCalculation {
  monthlyTax: number;
  trackUsed: Exclude<RentalTaxTrackUsed, 'manual'>;
  flat10Tax: number;
  partialExemptionTax: number;
}

export function calculateIsraeliMonthlyRentalTax(
  monthlyRent: number
): RentalTaxCalculation {
  const rent = Math.max(0, monthlyRent);
  const { monthlyExemptionCeiling, flatTrackRate, partialExemptionMarginalRate } =
    ISRAELI_RENTAL_TAX_2026;

  if (rent <= monthlyExemptionCeiling) {
    return {
      monthlyTax: 0,
      trackUsed: 'exempt',
      flat10Tax: rent * flatTrackRate,
      partialExemptionTax: 0,
    };
  }

  const flat10Tax = rent * flatTrackRate;
  const excess = rent - monthlyExemptionCeiling;
  const adjustedExemption = Math.max(0, monthlyExemptionCeiling - excess);
  const taxablePartial = Math.max(0, rent - adjustedExemption);
  const partialExemptionTax = taxablePartial * partialExemptionMarginalRate;

  if (partialExemptionTax <= flat10Tax) {
    return {
      monthlyTax: partialExemptionTax,
      trackUsed: 'partial',
      flat10Tax,
      partialExemptionTax,
    };
  }

  return {
    monthlyTax: flat10Tax,
    trackUsed: 'flat10',
    flat10Tax,
    partialExemptionTax,
  };
}

/**
 * Default Real Estate Purchase, Closing, Handover & Exit Expenses (Israel, Dec 2026).
 * Every single item is user-editable in Tab 1 while pre-loaded with these statutory/market defaults.
 */
export const DEFAULT_RE_EXPENSES_2026 = {
  isSingleHome: true,
  purchaseTaxAuto: true,
  purchaseTaxManual: 0,
  // Buyer's lawyer: standard 0.5% + 18% VAT (= 0.59% of contract price)
  buyerLawyerMode: 'percent' as const,
  buyerLawyerPercent: 0.5,
  buyerLawyerIncludeVat: true,
  buyerLawyerFixed: Math.round(1_800_000 * 0.005 * (1 + ISRAELI_MACRO.vatRatePercent / 100)), // 10,620 ILS
  // Contractor's lawyer: statutory Sale Law cap (~5,254 + 18% VAT = 6,200 ILS)
  contractorLawyerCost: 6_200,
  // Infrastructure & utilities connections (electricity, water, gas meters)
  utilitiesConnectionCost: 5_000,
  // Pre-handover home inspection engineer (בדק בית)
  homeInspectionCost: 2_000,
  // Mortgage advisor
  mortgageAdvisorCost: 7_000,
  // Bank file opening, appraisal, notary, Tabu/pledge registration
  bankAppraisalNotaryCost: 3_500,
  // Rental fit-out essentials (AC units, screens, lighting, shower enclosures)
  rentalFitOutCost: 35_000,
  // Selling costs (seller lawyer, brokerage / light refresh)
  sellingCosts: 35_000,
  // Capital gains tax (מס שבח)
  capitalGainsTaxRatePercent: 25,
  capitalGainsExemptMinMonths: 18,
  // Auto rental tax
  autoRentalTax: true,
  manualMonthlyRentalTax: 0,
} as const;

export const ISRAELI_CAPITAL_GAINS_TAX = {
  real25Rate: 0.25,
  nominal15Rate: 0.15,
  exemptRate: 0,
  hishtalmutMinYearsForExemption: 6,
  defaultTradingFeePercent: 0,
} as const;

export interface RiskProfilePreset {
  id: RiskProfileId;
  tier: 'core' | 'secondary';
  label: string;
  shortLabel: string;
  returnRate: number;
  volatility: number;
  managementFee: number;
  defaultTaxTrack: TaxTrack;
  taxNote?: string;
  basisTooltip: string;
}

export const ISRAELI_RISK_PROFILES_2026: RiskProfilePreset[] = [
  // 5 Core Cards
  {
    id: 'moneyMarket',
    tier: 'core',
    label: 'קרן כספית / סולידי',
    shortLabel: 'קרן כספית / סולידי',
    returnRate: 3.3,
    volatility: 0.5,
    managementFee: 0.15,
    defaultTaxTrack: 'real25',
    taxNote: 'בקרן כספית המס הוא 25% ריאלי מעל האינפלציה; בפיקדון בנקאי לא צמוד 15% נומינלי.',
    basisTooltip: 'נגזר מתשואת הקרנות הכספיות השקליות (דצמבר 2026); דמי הניהול מנוכים בנוסף בחישוב הנטו.',
  },
  {
    id: 'general',
    tier: 'core',
    label: 'מסלול כללי',
    shortLabel: 'מסלול כללי',
    returnRate: 6.8,
    volatility: 2.0,
    managementFee: 0.6,
    defaultTaxTrack: 'real25',
    basisTooltip:
      'המסלול הנפוץ בישראל (~35%–45% מניות + אג"ח). ממוצע 5 שנים בגמל-נט (נוב׳ 2026): כ-7.0%–7.4% שנתי; הנחת תכנון שמרנית: 6.8%.',
  },
  {
    id: 'generalEquity',
    tier: 'core',
    label: 'מניות כללי / עולמי',
    shortLabel: 'מניות כללי / עולמי',
    returnRate: 8.5,
    volatility: 3.5,
    managementFee: 0.35,
    defaultTaxTrack: 'real25',
    basisTooltip:
      'שילוב בנצ׳מרק מניות מנוהל ומדד מניות עולמי מפוזר (MSCI World / ACWI). ממוצע תכנון ארוך טווח ~8.5% נומינלי.',
  },
  {
    id: 'sp500',
    tier: 'core',
    label: 'S&P 500',
    shortLabel: 'S&P 500',
    returnRate: 9.0,
    volatility: 4.0,
    managementFee: 0.25,
    defaultTaxTrack: 'real25',
    basisTooltip:
      '500 החברות הגדולות בארה"ב (חשוף לדולר/שקל). ממוצע היסטורי רב-שנתי ~9%–10% נומינלי (גמל-נט נוב׳ 2026: ~12% שנתי ב-5 שנים).',
  },
  {
    id: 'custom',
    tier: 'core',
    label: 'מותאם אישית',
    shortLabel: 'מותאם אישית',
    returnRate: 9.0,
    volatility: 4.0,
    managementFee: 0.25,
    defaultTaxTrack: 'real25',
    basisTooltip: 'שליטה ידנית מלאה בתשואה, בתנודתיות, בדמי הניהול, בעמלות ובמסלול המס.',
  },
  // 3 Niche Secondary Tracks
  {
    id: 'bonds25',
    tier: 'secondary',
    label: 'סולידי אג"ח (עד 25% מניות)',
    shortLabel: 'סולידי אג"ח',
    returnRate: 4.5,
    volatility: 1.5,
    managementFee: 0.55,
    defaultTaxTrack: 'real25',
    basisTooltip:
      'מבוסס נתוני גמל-נט (נובמבר 2026): מסלולי אג"ח עם עד 25% מניות סביב 4.5%–5% לטווח ארוך.',
  },
  {
    id: 'halacha',
    tier: 'secondary',
    label: 'מסלול הלכה (כשר)',
    shortLabel: 'מסלול הלכה',
    returnRate: 6.3,
    volatility: 2.2,
    managementFee: 0.6,
    defaultTaxTrack: 'real25',
    basisTooltip:
      'מבוסס נתוני גמל-נט (נוב׳ 2026): ממוצע 5 שנים בקופות גמל להשקעה מסלול הלכה ~6.3% שנתי.',
  },
  {
    id: 'nasdaq100',
    tier: 'secondary',
    label: 'נאסד"ק 100 / טכנולוגיה',
    shortLabel: 'נאסד"ק 100',
    returnRate: 10.5,
    volatility: 5.5,
    managementFee: 0.3,
    defaultTaxTrack: 'real25',
    basisTooltip:
      'חשיפה מרוכזת לחברות צמיחה וטכנולוגיה. פוטנציאל תשואה גבוה לצד תנודתיות וירידות חדות במיוחד.',
  },
];

export function getRiskProfileDefaults(profileId: RiskProfileId): RiskProfilePreset {
  return (
    ISRAELI_RISK_PROFILES_2026.find((p) => p.id === profileId) ??
    ISRAELI_RISK_PROFILES_2026.find((p) => p.id === 'sp500')!
  );
}

export const MACRO_BENCHMARK_SNAPSHOT = {
  updatedLabel: BENCHMARK_METADATA.updatedLabelHe,
  defaultMortgageRate: `${ISRAELI_MACRO.defaultMortgageRatePercent}%`,
  primeRate: `${ISRAELI_MACRO.primeRatePercent}%`,
  vatRate: `${ISRAELI_MACRO.vatRatePercent}%`,
  purchaseTaxSingleExemptCeiling: '1,978,745 ₪',
  rentalTaxExemptionCeiling: '5,654 ₪/חודש',
  inflationTarget: ISRAELI_MACRO.inflationTargetLabel,
  gemelNetDate: 'גמל-נט נובמבר 2026',
} as const;

export const DEFAULT_APARTMENT_SPECS_2026 = {
  apartmentRooms: 5,
  apartmentBuiltSqm: 125,
  apartmentBalconySqm: 15,
  apartmentParkingSpots: 1,
  apartmentHasStorage: true,
} as const;

/**
 * Verified December 2026 Parametric Market Benchmark Anchor Data (Kiryat Gat):
 * - Carmi Gat (Yadata / Yad2 / Doortodoor / Dorin.app, Nov–Dec 2026)
 * - HaPrachim Modern 2015+ (Israel Tax Authority / Bizportal 2025–2026 deals + Doortodoor / Yad2 Dec 2026)
 * Baseline includes 1 parking spot & 12 m² sun balcony.
 */
export const NEIGHBORHOOD_BENCHMARKS_2026 = {
  asOfLabelHe: 'דצמבר 2026',
  baselineBalconySqm: 12,
  baselineParkingSpots: 1,
  carmiGat: {
    id: 'carmiGat' as const,
    nameHe: 'כרמי גת',
    weight: 0.5,
    salePerBuiltSqmByRooms: {
      3: 19_100,
      4: 18_950,
      5: 18_050,
      6: 18_000,
    } as Record<3 | 4 | 5 | 6, number>,
    rentPerBuiltSqmByRooms: {
      3: 47,
      4: 47,
      5: 45,
      6: 43,
    } as Record<3 | 4 | 5 | 6, number>,
  },
  haPrachimModern: {
    id: 'haPrachimModern' as const,
    nameHe: 'הפרחים (בנייה חדשה 2015+)',
    weight: 0.5,
    salePerBuiltSqmByRooms: {
      3: 18_800,
      4: 18_800,
      5: 18_750,
      6: 18_500,
    } as Record<3 | 4 | 5 | 6, number>,
    rentPerBuiltSqmByRooms: {
      3: 45,
      4: 45,
      5: 45.5,
      6: 43.5,
    } as Record<3 | 4 | 5 | 6, number>,
  },
  adjustments: {
    balconySaleFactorOfBuiltSqm: 0.35,
    balconyRentPerSqm: 15,
    balconyRentDeltaMin: -12,
    balconyRentDeltaMax: 30,
    parkingSaleDelta: {
      0: -70_000,
      1: 0,
      2: 60_000,
    } as Record<0 | 1 | 2, number>,
    parkingRentDelta: {
      0: -250,
      1: 0,
      2: 200,
    } as Record<0 | 1 | 2, number>,
    storageSaleDeltaTrue: 25_000,
    storageSaleDeltaFalse: -25_000,
    storageRentDeltaTrue: 100,
    storageRentDeltaFalse: -100,
  },
  rangeMultipliers: {
    saleLow: 0.94,
    saleHigh: 1.05,
    rentLow: 0.93,
    rentHigh: 1.07,
  },
  rounding: {
    saleStep: 5_000,
    rentStep: 50,
  },
} as const;
