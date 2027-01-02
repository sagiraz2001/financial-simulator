import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActiveTab,
  BuyerLawyerMode,
  ComparisonChartMode,
  ComparisonDetailView,
  ComparisonMode,
  ContractMilestone,
  DEFAULT_CONTRACT_MILESTONES,
  DEFAULT_INVESTMENT_INPUTS,
  DEFAULT_REAL_ESTATE_INPUTS,
  DEFAULT_SIMULATOR_STATE,
  DEFAULT_VIEW_STATE,
  DepositStepMode,
  DepositStepTimingType,
  DepositStepUpRule,
  GapFundingMode,
  GraceMode,
  HoldHorizonYears,
  InvestmentChartView,
  InvestmentInputs,
  RealEstateChartView,
  RealEstateInputs,
  RISK_PROFILES,
  RiskProfileId,
  SalePriceMode,
  SavedScenario,
  ScheduleMode,
  SimulatorState,
  TaxTrack,
  ViewState,
} from '../types/simulator';
import { db, mapFirestoreError } from '../lib/firebase';
import {
  CloudSyncStatus,
  deleteCloudScenario,
  hasNonDefaultLocalState,
  loadCloudScenarios,
  loadCloudState,
  mergeLocalAndCloudScenarios,
  sanitizeIsoTimestamp,
  sanitizeScenarioId,
  saveCloudScenario,
  saveCloudState,
} from '../lib/firestoreSync';
import { AuthUser } from './useAuth';

export const GUEST_STATE_STORAGE_KEY = 'dira_simulator_state_v2';
export const LEGACY_STATE_STORAGE_KEY = 'dira_simulator_state_v1';
export const GUEST_SCENARIOS_STORAGE_KEY = 'dira_simulator_scenarios_v1';
export const GUEST_ACTIVE_SCENARIO_KEY = 'dira_simulator_active_scenario_v1';
export const GUEST_VIEW_STATE_STORAGE_KEY = 'dira_simulator_view_v1';
export const GUEST_CLIENT_UPDATED_AT_KEY = 'dira_simulator_updated_at_v1';
export const LAST_SESSION_UID_KEY = 'dira_simulator_last_uid_v1';
const LEGACY_DEFAULT_SCENARIO_NAME = 'תרחיש ברירת מחדל';
const AUTOSAVE_DEBOUNCE_MS = 1200;

export interface ActiveScenarioMeta {
  id: string | null;
  name: string | null;
}

function uidStateKey(uid: string): string {
  return `dira_simulator_state_uid_${uid}`;
}
function uidScenariosKey(uid: string): string {
  return `dira_simulator_scenarios_uid_${uid}`;
}
function uidActiveScenarioKey(uid: string): string {
  return `dira_simulator_active_scenario_uid_${uid}`;
}
function uidViewStateKey(uid: string): string {
  return `dira_simulator_view_uid_${uid}`;
}
function uidClientUpdatedAtKey(uid: string): string {
  return `dira_simulator_updated_at_uid_${uid}`;
}

const VALID_RISK_IDS = new Set<string>(RISK_PROFILES.map((p) => p.id));
const VALID_GRACE_MODES = new Set<GraceMode>(['none', 'partial', 'full']);
const VALID_SCHEDULE_MODES = new Set<ScheduleMode>(['contract', 'even']);
const VALID_GAP_MODES = new Set<GapFundingMode>(['family', 'loan', 'mortgage']);
const VALID_LAWYER_MODES = new Set<BuyerLawyerMode>(['percent', 'fixed']);
const VALID_SALE_MODES = new Set<SalePriceMode>(['appreciation', 'manual']);
const VALID_TAX_TRACKS = new Set<TaxTrack>(['real25', 'nominal15', 'exempt']);
const VALID_COMP_MODES = new Set<ComparisonMode>(['mirror', 'custom']);
const VALID_HOLD_HORIZONS = new Set<number>([10, 15, 20, 30]);
const VALID_STEP_TIMING = new Set<DepositStepTimingType>(['year', 'month']);
const VALID_STEP_MODE = new Set<DepositStepMode>(['add', 'set']);
const VALID_ACTIVE_TABS = new Set<ActiveTab>(['realEstate', 'investment', 'comparison']);
const VALID_COMP_CHART_MODES = new Set<ComparisonChartMode>(['realized', 'paper']);
const VALID_COMP_DETAIL_VIEWS = new Set<ComparisonDetailView>(['table', 'matrix']);
const VALID_RE_CHART_VIEWS = new Set<RealEstateChartView>([
  'cashflow',
  'breakdown',
  'tranches',
  'holdVsSell',
]);
const VALID_INV_CHART_VIEWS = new Set<InvestmentChartView>(['growth', 'risk', 'table']);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function finiteNum(val: unknown, fallback: number, min?: number, max?: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  let out = n;
  if (min !== undefined && out < min) out = min;
  if (max !== undefined && out > max) out = max;
  return out;
}

function boolVal(val: unknown, fallback: boolean): boolean {
  return typeof val === 'boolean' ? val : fallback;
}

function strVal(val: unknown, fallback: string): string {
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : fallback;
}

function enumVal<T extends string>(val: unknown, allowed: Set<T>, fallback: T): T {
  return typeof val === 'string' && allowed.has(val as T) ? (val as T) : fallback;
}

function migrateRiskProfile(id: unknown): RiskProfileId {
  if (typeof id === 'string' && VALID_RISK_IDS.has(id)) {
    return id as RiskProfileId;
  }
  if (id === 'solid') return 'moneyMarket';
  if (id === 'balanced') return 'general';
  if (id === 'msciWorld') return 'generalEquity';
  if (id === 'aggressive') return 'nasdaq100';
  return DEFAULT_INVESTMENT_INPUTS.riskProfile;
}

function normalizeMilestones(raw: unknown): ContractMilestone[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_CONTRACT_MILESTONES.map((m) => ({
      id: m.id,
      clause: m.clause,
      label: m.label,
      percentage: m.percentage,
      dateISO: m.dateISO,
      indexationRate: m.indexationRate,
      ...(m.note !== undefined ? { note: m.note } : {}),
    }));
  }

  const parsed: ContractMilestone[] = [];
  raw.forEach((item, idx) => {
    if (!isPlainObject(item)) return;
    const def =
      DEFAULT_CONTRACT_MILESTONES[idx] ??
      DEFAULT_CONTRACT_MILESTONES[DEFAULT_CONTRACT_MILESTONES.length - 1];
    const dateISO =
      typeof item.dateISO === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.dateISO)
        ? item.dateISO
        : def.dateISO;
    const note = typeof item.note === 'string' ? item.note : def.note;
    parsed.push({
      id: strVal(item.id, def.id),
      clause: strVal(item.clause, def.clause),
      label: strVal(item.label, def.label),
      percentage: finiteNum(item.percentage, def.percentage, 0, 100),
      dateISO,
      indexationRate: finiteNum(item.indexationRate, def.indexationRate, 0, 1),
      ...(note !== undefined ? { note } : {}),
    });
  });

  return parsed.length > 0
    ? parsed
    : DEFAULT_CONTRACT_MILESTONES.map((m) => ({
        id: m.id,
        clause: m.clause,
        label: m.label,
        percentage: m.percentage,
        dateISO: m.dateISO,
        indexationRate: m.indexationRate,
        ...(m.note !== undefined ? { note: m.note } : {}),
      }));
}

function normalizeStepUps(raw: unknown): DepositStepUpRule[] {
  if (!Array.isArray(raw)) return [];
  const out: DepositStepUpRule[] = [];
  raw.forEach((item, idx) => {
    if (!isPlainObject(item)) return;
    out.push({
      id: strVal(item.id, `step_${idx + 1}`),
      timingType: enumVal(item.timingType, VALID_STEP_TIMING, 'year'),
      timingValue: Math.round(finiteNum(item.timingValue, 2, 1, 600)),
      mode: enumVal(item.mode, VALID_STEP_MODE, 'add'),
      amount: finiteNum(item.amount, 0, 0, 10_000_000),
    });
  });
  return out;
}

/**
 * Strict, canonical, per-field validator & normalizer.
 * - Always returns a fresh deep-cloned canonical key-ordered object (never the shared default ref).
 * - Rejects null, arrays, primitives, NaN, Infinity, invalid enums, and unknown extra keys.
 * - Enforces `investment.showRealValues === showRealValues`.
 */
export function mergeWithDefaults(parsed: Partial<SimulatorState> | null | unknown): SimulatorState {
  const root = isPlainObject(parsed) ? parsed : {};
  const re = isPlainObject(root.realEstate) ? root.realEstate : {};
  const inv = isPlainObject(root.investment) ? root.investment : {};
  const exp = isPlainObject(re.expenses) ? re.expenses : {};
  const anc = isPlainObject(re.ancillaryBreakdown) ? re.ancillaryBreakdown : {};

  const dRe = DEFAULT_REAL_ESTATE_INPUTS;
  const dInv = DEFAULT_INVESTMENT_INPUTS;

  const resolvedShowRealValues = boolVal(
    root.showRealValues,
    boolVal(inv.showRealValues, DEFAULT_SIMULATOR_STATE.showRealValues)
  );

  const holdHorizonRaw = finiteNum(inv.holdHorizonYears ?? re.holdHorizonYears, dRe.holdHorizonYears);
  const resolvedHoldHorizon: HoldHorizonYears = VALID_HOLD_HORIZONS.has(holdHorizonRaw)
    ? (holdHorizonRaw as HoldHorizonYears)
    : dRe.holdHorizonYears;

  const realEstate: RealEstateInputs = {
    scheduleMode: enumVal(re.scheduleMode, VALID_SCHEDULE_MODES, dRe.scheduleMode),
    contractSigningDate:
      typeof re.contractSigningDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(re.contractSigningDate)
        ? re.contractSigningDate
        : dRe.contractSigningDate,
    handoverDate:
      typeof re.handoverDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(re.handoverDate)
        ? re.handoverDate
        : dRe.handoverDate,
    contractMilestones: normalizeMilestones(re.contractMilestones),

    firstDrawdownDate: strVal(re.firstDrawdownDate, dRe.firstDrawdownDate),
    constructionMonths: finiteNum(re.constructionMonths, dRe.constructionMonths, 0, 120),
    numTranches: finiteNum(re.numTranches, dRe.numTranches, 1, 20),
    gradualDrawdown: boolVal(re.gradualDrawdown, dRe.gradualDrawdown),

    contractPrice: finiteNum(re.contractPrice, dRe.contractPrice, 0),
    marketValue: finiteNum(re.marketValue, dRe.marketValue, 0),
    initialEquity: finiteNum(re.initialEquity, dRe.initialEquity, 0),
    mortgageAmount: finiteNum(re.mortgageAmount, dRe.mortgageAmount, 0),
    syncEquityMortgage: boolVal(re.syncEquityMortgage, dRe.syncEquityMortgage),
    cashCushion: finiteNum(re.cashCushion, dRe.cashCushion, 0),
    annualInterestRate: finiteNum(re.annualInterestRate, dRe.annualInterestRate, 0, 30),
    loanTermYears: finiteNum(re.loanTermYears, dRe.loanTermYears, 1, 50),
    monthlyInsurance: finiteNum(re.monthlyInsurance, dRe.monthlyInsurance, 0),
    graceMode: enumVal(re.graceMode, VALID_GRACE_MODES, dRe.graceMode),

    apartmentRooms: finiteNum(re.apartmentRooms, dRe.apartmentRooms, 3, 6),
    apartmentBuiltSqm: finiteNum(re.apartmentBuiltSqm, dRe.apartmentBuiltSqm, 60, 220),
    apartmentBalconySqm: finiteNum(re.apartmentBalconySqm, dRe.apartmentBalconySqm, 0, 100),
    apartmentParkingSpots: finiteNum(re.apartmentParkingSpots, dRe.apartmentParkingSpots, 0, 2),
    apartmentHasStorage: boolVal(re.apartmentHasStorage, dRe.apartmentHasStorage),

    gapFundingMode: enumVal(re.gapFundingMode, VALID_GAP_MODES, dRe.gapFundingMode),
    gapLoanInterestRate: finiteNum(re.gapLoanInterestRate, dRe.gapLoanInterestRate, 0, 30),
    gapLoanTermYears: finiteNum(re.gapLoanTermYears, dRe.gapLoanTermYears, 1, 30),

    isSingleHome: boolVal(re.isSingleHome, dRe.isSingleHome),
    purchaseTaxAuto: boolVal(re.purchaseTaxAuto, dRe.purchaseTaxAuto),
    purchaseTaxManual: finiteNum(re.purchaseTaxManual, dRe.purchaseTaxManual, 0),
    buyerLawyerMode: enumVal(re.buyerLawyerMode, VALID_LAWYER_MODES, dRe.buyerLawyerMode),
    buyerLawyerPercent: finiteNum(re.buyerLawyerPercent, dRe.buyerLawyerPercent, 0, 20),
    buyerLawyerIncludeVat: boolVal(re.buyerLawyerIncludeVat, dRe.buyerLawyerIncludeVat),
    buyerLawyerFixed: finiteNum(re.buyerLawyerFixed, dRe.buyerLawyerFixed, 0),
    contractorLawyerCost: finiteNum(re.contractorLawyerCost, dRe.contractorLawyerCost, 0),
    mortgageAdvisorCost: finiteNum(re.mortgageAdvisorCost, dRe.mortgageAdvisorCost, 0),
    bankAppraisalNotaryCost: finiteNum(re.bankAppraisalNotaryCost, dRe.bankAppraisalNotaryCost, 0),

    autoCalculateMadad: boolVal(re.autoCalculateMadad, dRe.autoCalculateMadad),
    annualMadadRate: finiteNum(re.annualMadadRate, dRe.annualMadadRate, 0, 25),
    manualMadadCost: finiteNum(re.manualMadadCost, dRe.manualMadadCost, 0),
    utilitiesConnectionCost: finiteNum(re.utilitiesConnectionCost, dRe.utilitiesConnectionCost, 0),
    homeInspectionCost: finiteNum(re.homeInspectionCost, dRe.homeInspectionCost, 0),
    rentalFitOutCost: finiteNum(re.rentalFitOutCost, dRe.rentalFitOutCost, 0),

    ancillaryCosts: finiteNum(re.ancillaryCosts, dRe.ancillaryCosts, 0),
    ancillaryBreakdown: {
      indexCost: finiteNum(anc.indexCost, dRe.ancillaryBreakdown.indexCost, 0),
      legalAdvisorCost: finiteNum(anc.legalAdvisorCost, dRe.ancillaryBreakdown.legalAdvisorCost, 0),
      acEquipmentCost: finiteNum(anc.acEquipmentCost, dRe.ancillaryBreakdown.acEquipmentCost, 0),
    },
    useAncillaryBreakdown: boolVal(re.useAncillaryBreakdown, dRe.useAncillaryBreakdown),

    netIncome: finiteNum(re.netIncome, dRe.netIncome, 0),
    separateBankIncome: boolVal(re.separateBankIncome, dRe.separateBankIncome),
    bankRecognizedIncome: finiteNum(re.bankRecognizedIncome, dRe.bankRecognizedIncome, 0),
    futureIncomeRaise: finiteNum(re.futureIncomeRaise, dRe.futureIncomeRaise, 0),
    futureIncomeRaiseMonth: finiteNum(re.futureIncomeRaiseMonth, dRe.futureIncomeRaiseMonth, 1, 600),
    expenses: {
      currentRent: finiteNum(exp.currentRent, dRe.expenses.currentRent, 0),
      vaadBayit: finiteNum(exp.vaadBayit, dRe.expenses.vaadBayit, 0),
      arnona: finiteNum(exp.arnona, dRe.expenses.arnona, 0),
      electricity: finiteNum(exp.electricity, dRe.expenses.electricity, 0),
      water: finiteNum(exp.water, dRe.expenses.water, 0),
      daycare: finiteNum(exp.daycare, dRe.expenses.daycare, 0),
      groceries: finiteNum(exp.groceries, dRe.expenses.groceries, 0),
      fuel: finiteNum(exp.fuel, dRe.expenses.fuel, 0),
      privateInsurance: finiteNum(exp.privateInsurance, dRe.expenses.privateInsurance, 0),
      miscExpenses: finiteNum(exp.miscExpenses, dRe.expenses.miscExpenses, 0),
    },
    tempExpenseEnabled: boolVal(re.tempExpenseEnabled, dRe.tempExpenseEnabled),
    tempExpenseAmount: finiteNum(re.tempExpenseAmount, dRe.tempExpenseAmount, 0),
    tempExpenseMonths: finiteNum(re.tempExpenseMonths, dRe.tempExpenseMonths, 0, 120),
    otherLoans: finiteNum(re.otherLoans, dRe.otherLoans, 0),

    lotteryDate: strVal(re.lotteryDate, dRe.lotteryDate),
    autoLegalSaleRule: boolVal(re.autoLegalSaleRule, dRe.autoLegalSaleRule),
    rentalMonths: finiteNum(re.rentalMonths, dRe.rentalMonths, 0, 360),
    expectedRent: finiteNum(re.expectedRent, dRe.expectedRent, 0),
    vacancyRate: finiteNum(re.vacancyRate, dRe.vacancyRate, 0, 100),
    autoRentalTax: boolVal(re.autoRentalTax, dRe.autoRentalTax),
    manualMonthlyRentalTax: finiteNum(re.manualMonthlyRentalTax, dRe.manualMonthlyRentalTax, 0),
    handoverSoftnessEnabled: boolVal(re.handoverSoftnessEnabled, dRe.handoverSoftnessEnabled),
    handoverSoftnessDiscountPercent: finiteNum(
      re.handoverSoftnessDiscountPercent,
      dRe.handoverSoftnessDiscountPercent,
      0,
      100
    ),
    handoverSoftnessExtraVacantMonths: finiteNum(
      re.handoverSoftnessExtraVacantMonths,
      dRe.handoverSoftnessExtraVacantMonths,
      0,
      24
    ),
    salePriceWaveDiscountPercent: finiteNum(
      re.salePriceWaveDiscountPercent,
      dRe.salePriceWaveDiscountPercent,
      0,
      50
    ),
    holdRentGrowthRate: finiteNum(re.holdRentGrowthRate, dRe.holdRentGrowthRate, 0, 20),
    holdHorizonYears: resolvedHoldHorizon,
    salePriceMode: enumVal(re.salePriceMode, VALID_SALE_MODES, dRe.salePriceMode),
    annualAppreciation: finiteNum(re.annualAppreciation, dRe.annualAppreciation, -20, 30),
    manualSalePrice: finiteNum(re.manualSalePrice, dRe.manualSalePrice, 0),
    sellingCosts: finiteNum(re.sellingCosts, dRe.sellingCosts, 0),
    capitalGainsTaxExempt: boolVal(re.capitalGainsTaxExempt, dRe.capitalGainsTaxExempt),
    capitalGainsTaxAuto: boolVal(re.capitalGainsTaxAuto, dRe.capitalGainsTaxAuto),
    capitalGainsTaxManual: finiteNum(re.capitalGainsTaxManual, dRe.capitalGainsTaxManual, 0),
  };

  const investment: InvestmentInputs = {
    initialLumpSum: finiteNum(inv.initialLumpSum, dInv.initialLumpSum, 0),
    monthlyContribution: finiteNum(inv.monthlyContribution, dInv.monthlyContribution, 0),
    depositStepUps: normalizeStepUps(inv.depositStepUps),
    annualEscalatorPercent: finiteNum(inv.annualEscalatorPercent, dInv.annualEscalatorPercent, 0, 30),
    futureStepUpAmount: finiteNum(inv.futureStepUpAmount, dInv.futureStepUpAmount, 0),
    futureStepUpMonth: Math.round(finiteNum(inv.futureStepUpMonth, dInv.futureStepUpMonth, 1, 600)),
    horizonYears: Math.round(finiteNum(inv.horizonYears, dInv.horizonYears, 1, 50)),
    riskProfile: migrateRiskProfile(inv.riskProfile),
    expectedAnnualReturn: finiteNum(inv.expectedAnnualReturn, dInv.expectedAnnualReturn, -50, 50),
    volatilityRange: finiteNum(inv.volatilityRange, dInv.volatilityRange, 0, 40),
    annualManagementFee: finiteNum(inv.annualManagementFee, dInv.annualManagementFee, 0, 100),
    tradingFeePercent: finiteNum(inv.tradingFeePercent, dInv.tradingFeePercent, 0, 25),
    depositFee: finiteNum(inv.depositFee, dInv.depositFee, 0, 25),
    taxTrack: enumVal(inv.taxTrack, VALID_TAX_TRACKS, dInv.taxTrack),
    customTaxRateEnabled: boolVal(inv.customTaxRateEnabled, dInv.customTaxRateEnabled),
    customTaxRatePercent: finiteNum(inv.customTaxRatePercent, dInv.customTaxRatePercent, 0, 100),
    customTaxIsReal: boolVal(inv.customTaxIsReal, dInv.customTaxIsReal),
    annualInflation: finiteNum(inv.annualInflation, dInv.annualInflation, -99.99, 50),
    showRealValues: resolvedShowRealValues,
  };

  return {
    realEstate,
    investment,
    comparisonMode: enumVal(root.comparisonMode, VALID_COMP_MODES, DEFAULT_SIMULATOR_STATE.comparisonMode),
    showRealValues: resolvedShowRealValues,
  };
}

export function normalizeViewState(raw: unknown): ViewState {
  const obj = isPlainObject(raw) ? raw : {};
  return {
    activeTab: enumVal(obj.activeTab, VALID_ACTIVE_TABS, DEFAULT_VIEW_STATE.activeTab),
    comparisonChartMode: enumVal(
      obj.comparisonChartMode,
      VALID_COMP_CHART_MODES,
      DEFAULT_VIEW_STATE.comparisonChartMode
    ),
    comparisonDetailView: enumVal(
      obj.comparisonDetailView,
      VALID_COMP_DETAIL_VIEWS,
      DEFAULT_VIEW_STATE.comparisonDetailView
    ),
    realEstateChartView: enumVal(
      obj.realEstateChartView,
      VALID_RE_CHART_VIEWS,
      DEFAULT_VIEW_STATE.realEstateChartView
    ),
    investmentChartView: enumVal(
      obj.investmentChartView,
      VALID_INV_CHART_VIEWS,
      DEFAULT_VIEW_STATE.investmentChartView
    ),
  };
}

function readStateFromKey(key: string, fallbackLegacyKey?: string): SimulatorState {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return mergeWithDefaults(JSON.parse(raw));
    if (fallbackLegacyKey) {
      const rawLegacy = localStorage.getItem(fallbackLegacyKey);
      if (rawLegacy) return mergeWithDefaults(JSON.parse(rawLegacy));
    }
  } catch {
    // ignore storage errors
  }
  return mergeWithDefaults(null);
}

function readGuestState(): SimulatorState {
  return readStateFromKey(GUEST_STATE_STORAGE_KEY, LEGACY_STATE_STORAGE_KEY);
}

function readViewStateFromKey(key: string): ViewState {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return normalizeViewState(JSON.parse(raw));
  } catch {
    // ignore
  }
  return { ...DEFAULT_VIEW_STATE };
}

function readClientUpdatedAt(key: string): number {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const num = Number(raw);
      if (Number.isFinite(num) && num > 0) return num;
    }
  } catch {
    // ignore
  }
  return 0;
}

function readLastSessionUid(): string | null {
  try {
    const raw = localStorage.getItem(LAST_SESSION_UID_KEY);
    if (raw && raw.trim()) return raw.trim();
  } catch {
    // ignore
  }
  return null;
}

function readScenariosFromKey(key: string): SavedScenario[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: SavedScenario[] = [];
    for (const item of parsed) {
      if (!isPlainObject(item) || typeof item.name !== 'string' || !item.name.trim()) continue;
      const chartMode =
        item.comparisonChartMode === 'realized' || item.comparisonChartMode === 'paper'
          ? item.comparisonChartMode
          : undefined;
      valid.push({
        id: sanitizeScenarioId(typeof item.id === 'string' ? item.id : ''),
        name: item.name.trim(),
        savedAt: sanitizeIsoTimestamp(item.savedAt),
        state: mergeWithDefaults(item.state),
        ...(chartMode ? { comparisonChartMode: chartMode } : {}),
      });
    }
    return valid.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  } catch {
    return [];
  }
}

function readActiveScenario(key: string): ActiveScenarioMeta {
  try {
    const raw = localStorage.getItem(key);
    if (!raw || !raw.trim()) return { id: null, name: null };
    if (raw.trim().startsWith('{')) {
      const parsed = JSON.parse(raw) as { id?: unknown; name?: unknown };
      const name =
        typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : null;
      const id =
        name && typeof parsed.id === 'string' && parsed.id.trim()
          ? sanitizeScenarioId(parsed.id)
          : null;
      return name ? { id, name } : { id: null, name: null };
    }
    const legacyName = raw.trim();
    if (legacyName === LEGACY_DEFAULT_SCENARIO_NAME) {
      return { id: null, name: null };
    }
    return { id: null, name: legacyName };
  } catch {
    return { id: null, name: null };
  }
}

function makeFingerprint(
  state: SimulatorState,
  activeScenario: ActiveScenarioMeta,
  viewState: ViewState
): string {
  return JSON.stringify({
    state: mergeWithDefaults(state),
    activeScenarioId: activeScenario.id,
    activeScenarioName: activeScenario.name,
    viewState: normalizeViewState(viewState),
  });
}

export interface PendingLocalMigration {
  hasStateChanges: boolean;
  localScenariosCount: number;
}

export interface UseSimulatorStorageOptions {
  user?: AuthUser | null;
  authLoading?: boolean;
  onNotify?: (type: 'success' | 'error', message: string) => void;
}

export function useSimulatorStorage(options?: UseSimulatorStorageOptions) {
  const user = options?.user ?? null;
  const authLoading = options?.authLoading ?? false;
  const onNotify = options?.onNotify;

  const initialBootUid = useMemo(() => user?.uid ?? readLastSessionUid(), []);

  const [state, setStateInternal] = useState<SimulatorState>(() =>
    initialBootUid
      ? readStateFromKey(uidStateKey(initialBootUid), GUEST_STATE_STORAGE_KEY)
      : readGuestState()
  );
  const [viewState, setViewStateInternal] = useState<ViewState>(() =>
    initialBootUid
      ? readViewStateFromKey(uidViewStateKey(initialBootUid))
      : readViewStateFromKey(GUEST_VIEW_STATE_STORAGE_KEY)
  );
  const [scenarios, setScenarios] = useState<SavedScenario[]>(() =>
    initialBootUid
      ? readScenariosFromKey(uidScenariosKey(initialBootUid))
      : readScenariosFromKey(GUEST_SCENARIOS_STORAGE_KEY)
  );
  const [activeScenario, setActiveScenario] = useState<ActiveScenarioMeta>(() =>
    initialBootUid
      ? readActiveScenario(uidActiveScenarioKey(initialBootUid))
      : readActiveScenario(GUEST_ACTIVE_SCENARIO_KEY)
  );
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>('local');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [pendingLocalMigration, setPendingLocalMigration] =
    useState<PendingLocalMigration | null>(null);
  const [hydrationRetryTick, setHydrationRetryTick] = useState(0);

  const stateRef = useRef(state);
  stateRef.current = state;
  const viewStateRef = useRef(viewState);
  viewStateRef.current = viewState;
  const scenariosRef = useRef(scenarios);
  scenariosRef.current = scenarios;
  const activeScenarioRef = useRef(activeScenario);
  activeScenarioRef.current = activeScenario;
  const userRef = useRef(user);
  userRef.current = user;
  const authLoadingRef = useRef(authLoading);
  authLoadingRef.current = authLoading;
  const clientUpdatedAtRef = useRef<number>(
    initialBootUid
      ? readClientUpdatedAt(uidClientUpdatedAtKey(initialBootUid))
      : readClientUpdatedAt(GUEST_CLIENT_UPDATED_AT_KEY)
  );

  const prevUidRef = useRef<string | null>(initialBootUid);
  const hydratedUidRef = useRef<string | null>(null);
  const lastSyncedFingerprintRef = useRef<string | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const inFlightWritesRef = useRef<number>(0);
  const pendingMigrationRef = useRef<PendingLocalMigration | null>(null);
  pendingMigrationRef.current = pendingLocalMigration;
  const guestMigrationSnapshotRef = useRef<{
    state: SimulatorState;
    viewState: ViewState;
    activeScenario: ActiveScenarioMeta;
    scenarios: SavedScenario[];
  } | null>(null);
  const onNotifyRef = useRef(onNotify);
  onNotifyRef.current = onNotify;

  const resolveStorageUid = useCallback(
    (uidOverride?: string | null): string | null => {
      if (uidOverride !== undefined) return uidOverride;
      if (authLoadingRef.current) return initialBootUid;
      return userRef.current?.uid ?? null;
    },
    [initialBootUid]
  );

  const bumpClientUpdatedAt = useCallback(
    (uidOverride?: string | null) => {
      const nextTs = Math.max(Date.now(), clientUpdatedAtRef.current + 1);
      clientUpdatedAtRef.current = nextTs;
      try {
        const targetUid = resolveStorageUid(uidOverride);
        const tsKey = targetUid ? uidClientUpdatedAtKey(targetUid) : GUEST_CLIENT_UPDATED_AT_KEY;
        localStorage.setItem(tsKey, String(nextTs));
      } catch {
        // ignore quota errors
      }
      return nextTs;
    },
    [resolveStorageUid]
  );

  const persistStateSync = useCallback(
    (nextState: SimulatorState, uidOverride?: string | null) => {
      try {
        const targetUid = resolveStorageUid(uidOverride);
        const key = targetUid ? uidStateKey(targetUid) : GUEST_STATE_STORAGE_KEY;
        localStorage.setItem(key, JSON.stringify(nextState));
      } catch {
        // ignore quota errors
      }
    },
    [resolveStorageUid]
  );

  const persistViewStateSync = useCallback(
    (nextView: ViewState, uidOverride?: string | null) => {
      try {
        const targetUid = resolveStorageUid(uidOverride);
        const key = targetUid ? uidViewStateKey(targetUid) : GUEST_VIEW_STATE_STORAGE_KEY;
        localStorage.setItem(key, JSON.stringify(nextView));
      } catch {
        // ignore quota errors
      }
    },
    [resolveStorageUid]
  );

  const persistActiveScenarioSync = useCallback(
    (meta: ActiveScenarioMeta, uidOverride?: string | null) => {
      try {
        const targetUid = resolveStorageUid(uidOverride);
        const key = targetUid ? uidActiveScenarioKey(targetUid) : GUEST_ACTIVE_SCENARIO_KEY;
        localStorage.setItem(key, JSON.stringify(meta));
      } catch {
        // ignore quota errors
      }
    },
    [resolveStorageUid]
  );

  // Synchronous localStorage-backed state setter so even a refresh 50ms later never loses edits
  const setState = useCallback(
    (updater: SimulatorState | ((prev: SimulatorState) => SimulatorState)) => {
      setStateInternal((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        stateRef.current = next;
        persistStateSync(next);
        bumpClientUpdatedAt();
        return next;
      });
    },
    [persistStateSync, bumpClientUpdatedAt]
  );

  const updateViewState = useCallback(
    (updater: Partial<ViewState> | ((prev: ViewState) => ViewState)) => {
      setViewStateInternal((prev) => {
        const nextRaw =
          typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
        const next = normalizeViewState(nextRaw);
        viewStateRef.current = next;
        persistViewStateSync(next);
        bumpClientUpdatedAt();
        return next;
      });
    },
    [persistViewStateSync, bumpClientUpdatedAt]
  );

  const finalizeWriteStatus = useCallback((uid: string) => {
    if (
      hydratedUidRef.current === uid &&
      inFlightWritesRef.current === 0 &&
      debounceTimerRef.current === null
    ) {
      setSyncStatus('synced');
      setSyncError(null);
    }
  }, []);

  // Backup persistence effects (strictly guarded against authLoading, account transitions, and pre-hydration renders)
  useEffect(() => {
    const currentUid = user?.uid ?? null;
    if (authLoading || prevUidRef.current !== currentUid) return;
    if (currentUid && db && hydratedUidRef.current !== currentUid) return;
    persistStateSync(state, currentUid);
  }, [state, user?.uid, authLoading, persistStateSync]);

  useEffect(() => {
    const currentUid = user?.uid ?? null;
    if (authLoading || prevUidRef.current !== currentUid) return;
    if (currentUid && db && hydratedUidRef.current !== currentUid) return;
    persistViewStateSync(viewState, currentUid);
  }, [viewState, user?.uid, authLoading, persistViewStateSync]);

  useEffect(() => {
    const currentUid = user?.uid ?? null;
    if (authLoading || prevUidRef.current !== currentUid) return;
    if (currentUid && db && hydratedUidRef.current !== currentUid) return;
    try {
      const key = currentUid ? uidScenariosKey(currentUid) : GUEST_SCENARIOS_STORAGE_KEY;
      localStorage.setItem(key, JSON.stringify(scenarios));
    } catch {
      // ignore
    }
  }, [scenarios, user?.uid, authLoading]);

  useEffect(() => {
    const currentUid = user?.uid ?? null;
    if (authLoading || prevUidRef.current !== currentUid) return;
    if (currentUid && db && hydratedUidRef.current !== currentUid) return;
    persistActiveScenarioSync(activeScenario, currentUid);
  }, [activeScenario, user?.uid, authLoading, persistActiveScenarioSync]);

  // Immediate flush helper for pagehide / visibilitychange / sign-out / reset
  const flushPendingCloudSave = useCallback(async () => {
    const activeUser = userRef.current;
    if (!activeUser || !db) return;
    if (hydratedUidRef.current !== activeUser.uid) return;
    if (pendingMigrationRef.current) return;

    const currentFp = makeFingerprint(
      stateRef.current,
      activeScenarioRef.current,
      viewStateRef.current
    );
    const hasPendingTimer = debounceTimerRef.current !== null;
    if (!hasPendingTimer && currentFp === lastSyncedFingerprintRef.current) return;

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const uid = activeUser.uid;
    const stateToWrite = mergeWithDefaults(stateRef.current);
    const activeMetaToWrite = activeScenarioRef.current;
    const viewToWrite = normalizeViewState(viewStateRef.current);
    const tsToWrite = clientUpdatedAtRef.current || bumpClientUpdatedAt(uid);
    const fpToWrite = makeFingerprint(stateToWrite, activeMetaToWrite, viewToWrite);

    let succeeded = false;
    inFlightWritesRef.current += 1;
    setSyncStatus('saving');
    try {
      await saveCloudState(db, uid, stateToWrite, activeMetaToWrite.name, {
        activeScenarioId: activeMetaToWrite.id,
        viewState: viewToWrite,
        clientUpdatedAt: tsToWrite,
      });
      if (hydratedUidRef.current === uid) {
        lastSyncedFingerprintRef.current = fpToWrite;
        const latestFp = makeFingerprint(
          stateRef.current,
          activeScenarioRef.current,
          viewStateRef.current
        );
        if (latestFp === fpToWrite && debounceTimerRef.current !== null) {
          window.clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
      }
      succeeded = true;
    } catch (err) {
      console.error('Flush save to Firestore failed:', err);
      if (hydratedUidRef.current === uid) {
        const msg = mapFirestoreError(err);
        setSyncStatus('error');
        setSyncError(msg);
      }
    } finally {
      inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
      if (succeeded) {
        finalizeWriteStatus(uid);
      }
    }
  }, [finalizeWriteStatus, bumpClientUpdatedAt]);

  // Flush unsaved debounced edits when tab hides or closes
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        void flushPendingCloudSave();
      }
    };
    const handlePageHide = () => {
      void flushPendingCloudSave();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [flushPendingCloudSave]);

  const retryCloudSync = useCallback(() => {
    if (!userRef.current || !db) return;
    setHydrationRetryTick((t) => t + 1);
  }, []);

  // Automatically retry hydration when browser comes back online after a failed load
  useEffect(() => {
    const handleOnline = () => {
      if (userRef.current && db && hydratedUidRef.current !== userRef.current.uid) {
        setHydrationRetryTick((t) => t + 1);
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, []);

  // Cloud hydration on login / account switch & strict isolation on sign-out
  useEffect(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const previousUid = prevUidRef.current;
    prevUidRef.current = user?.uid ?? null;
    hydratedUidRef.current = null;
    lastSyncedFingerprintRef.current = null;
    guestMigrationSnapshotRef.current = null;

    if (!user) {
      if (authLoading) {
        return;
      }
      try {
        localStorage.removeItem(LAST_SESSION_UID_KEY);
      } catch {
        // ignore
      }
      setPendingLocalMigration(null);
      setSyncError(null);
      setSyncStatus('local');
      // Reload guest state when transitioning away from an authenticated user (or if booted from a stale lastUid)
      if (previousUid !== null || initialBootUid !== null) {
        setStateInternal(readGuestState());
        setViewStateInternal(readViewStateFromKey(GUEST_VIEW_STATE_STORAGE_KEY));
        setScenarios(readScenariosFromKey(GUEST_SCENARIOS_STORAGE_KEY));
        setActiveScenario(readActiveScenario(GUEST_ACTIVE_SCENARIO_KEY));
        clientUpdatedAtRef.current = readClientUpdatedAt(GUEST_CLIENT_UPDATED_AT_KEY);
      }
      return;
    }

    try {
      localStorage.setItem(LAST_SESSION_UID_KEY, user.uid);
    } catch {
      // ignore
    }

    // Localhost QA preview mode (no live Firestore instance)
    if (!db) {
      hydratedUidRef.current = user.uid;
      lastSyncedFingerprintRef.current = makeFingerprint(
        stateRef.current,
        activeScenarioRef.current,
        viewStateRef.current
      );
      setSyncError(null);
      setSyncStatus('synced');
      return;
    }

    const firestore = db;
    const uid = user.uid;
    let cancelled = false;

    const guestState = readGuestState();
    const guestViewState = readViewStateFromKey(GUEST_VIEW_STATE_STORAGE_KEY);
    const guestScenarios = readScenariosFromKey(GUEST_SCENARIOS_STORAGE_KEY);
    const guestActiveScenario = readActiveScenario(GUEST_ACTIVE_SCENARIO_KEY);
    const localUidTs = readClientUpdatedAt(uidClientUpdatedAtKey(uid));

    // Immediately show this UID's own cached state when switching accounts to prevent leaking user A's UI
    if (previousUid !== null && previousUid !== uid) {
      const nextCachedState = readStateFromKey(uidStateKey(uid));
      const nextCachedView = readViewStateFromKey(uidViewStateKey(uid));
      setStateInternal(nextCachedState);
      setViewStateInternal(nextCachedView);
      setScenarios(readScenariosFromKey(uidScenariosKey(uid)));
      setActiveScenario(readActiveScenario(uidActiveScenarioKey(uid)));
      clientUpdatedAtRef.current = localUidTs;
    }

    setSyncStatus('loading');
    setSyncError(null);
    setPendingLocalMigration(null);

    Promise.all([
      loadCloudState(firestore, uid, mergeWithDefaults),
      loadCloudScenarios(firestore, uid, mergeWithDefaults),
    ])
      .then(async ([cloudState, cloudScenarios]) => {
        if (cancelled) return;

        if (cloudState.exists && cloudState.state) {
          const cloudTs = cloudState.clientUpdatedAt ?? 0;

          // Anti-Clobber Rule: if local UID cache has a strictly newer clientUpdatedAt timestamp
          // (e.g., user toggled Tab 3 / Real 2026 and refreshed before Firestore write finished),
          // preserve the newer local state and let auto-save push it up to Firestore!
          if (localUidTs > cloudTs) {
            const localState = readStateFromKey(uidStateKey(uid));
            const localView = readViewStateFromKey(uidViewStateKey(uid));
            const localActive = readActiveScenario(uidActiveScenarioKey(uid));
            const localUidScenarios = readScenariosFromKey(uidScenariosKey(uid));
            const { merged: mergedScenarios, localOnlyToUpload } = mergeLocalAndCloudScenarios(
              localUidScenarios,
              cloudScenarios,
              mergeWithDefaults
            );
            lastSyncedFingerprintRef.current = null;
            hydratedUidRef.current = uid;
            clientUpdatedAtRef.current = localUidTs;
            setStateInternal(localState);
            setViewStateInternal(localView);
            setActiveScenario(localActive);
            setScenarios(mergedScenarios);
            setSyncError(null);
            setSyncStatus('saving');
            if (localOnlyToUpload.length > 0) {
              let uploadSucceeded = false;
              inFlightWritesRef.current += 1;
              Promise.all(
                localOnlyToUpload.map((s) => saveCloudScenario(firestore, uid, s, false))
              )
                .then(() => {
                  uploadSucceeded = true;
                })
                .catch((err) => {
                  console.error('Failed to upload unsynced local scenarios:', err);
                  if (hydratedUidRef.current === uid) {
                    const msg = mapFirestoreError(err);
                    setSyncStatus('error');
                    setSyncError(msg);
                  }
                })
                .finally(() => {
                  inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
                  if (uploadSucceeded) {
                    finalizeWriteStatus(uid);
                  }
                });
            }
            return;
          }

          const normalizedState = mergeWithDefaults(cloudState.state);
          const resolvedView = cloudState.viewState
            ? normalizeViewState(cloudState.viewState)
            : readViewStateFromKey(uidViewStateKey(uid));
          const resolvedActive: ActiveScenarioMeta = {
            id: cloudState.activeScenarioId ?? null,
            name: cloudState.activeScenarioName ?? null,
          };

          lastSyncedFingerprintRef.current = makeFingerprint(
            normalizedState,
            resolvedActive,
            resolvedView
          );
          hydratedUidRef.current = uid;

          setStateInternal(normalizedState);
          setViewStateInternal(resolvedView);
          setActiveScenario(resolvedActive);
          setScenarios(cloudScenarios);
          clientUpdatedAtRef.current = Math.max(localUidTs, cloudTs);
          setSyncError(null);
          finalizeWriteStatus(uid);
          onNotifyRef.current?.('success', 'הנתונים נטענו מהחשבון שלך');
          return;
        }

        // No users/{uid}/state/current yet
        const hasGuestChanges = hasNonDefaultLocalState(guestState, mergeWithDefaults);

        if (cloudScenarios.length > 0) {
          setScenarios(cloudScenarios);
          if (hasGuestChanges) {
            guestMigrationSnapshotRef.current = {
              state: guestState,
              viewState: guestViewState,
              activeScenario: guestActiveScenario,
              scenarios: guestScenarios,
            };
            hydratedUidRef.current = uid;
            setPendingLocalMigration({
              hasStateChanges: true,
              localScenariosCount: 0,
            });
            setSyncError(null);
            finalizeWriteStatus(uid);
          } else {
            const defaultState = mergeWithDefaults(null);
            const defaultActive: ActiveScenarioMeta = { id: null, name: null };
            const currentView = viewStateRef.current;
            lastSyncedFingerprintRef.current = makeFingerprint(
              defaultState,
              defaultActive,
              currentView
            );
            setStateInternal(defaultState);
            setActiveScenario(defaultActive);
            hydratedUidRef.current = uid;
            setSyncError(null);
            finalizeWriteStatus(uid);
            onNotifyRef.current?.('success', 'הנתונים נטענו מהחשבון שלך');
          }
          return;
        }

        // Completely fresh cloud account: offer explicit 1-click migration if guest work exists
        if (hasGuestChanges || guestScenarios.length > 0) {
          guestMigrationSnapshotRef.current = {
            state: guestState,
            viewState: guestViewState,
            activeScenario: guestActiveScenario,
            scenarios: guestScenarios,
          };
          hydratedUidRef.current = uid;
          setPendingLocalMigration({
            hasStateChanges: hasGuestChanges,
            localScenariosCount: guestScenarios.length,
          });
          setSyncError(null);
          finalizeWriteStatus(uid);
        } else {
          const defaultState = mergeWithDefaults(null);
          const defaultActive: ActiveScenarioMeta = { id: null, name: null };
          const currentView = viewStateRef.current;
          lastSyncedFingerprintRef.current = makeFingerprint(
            defaultState,
            defaultActive,
            currentView
          );
          setStateInternal(defaultState);
          setActiveScenario(defaultActive);
          setScenarios([]);
          hydratedUidRef.current = uid;
          setSyncError(null);
          finalizeWriteStatus(uid);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Failed to hydrate Firestore state:', err);
        hydratedUidRef.current = null;
        const msg = mapFirestoreError(err);
        setSyncStatus('error');
        setSyncError(msg);
        onNotifyRef.current?.('error', msg);
      });

    return () => {
      cancelled = true;
      hydratedUidRef.current = null;
    };
  }, [user?.uid, authLoading, hydrationRetryTick, finalizeWriteStatus, initialBootUid]);

  // Debounced auto-save to users/{uid}/state/current (1,200ms)
  useEffect(() => {
    if (!user || !db) return;
    if (hydratedUidRef.current !== user.uid) return;
    if (pendingLocalMigration) return;

    const currentFp = makeFingerprint(state, activeScenario, viewState);
    if (currentFp === lastSyncedFingerprintRef.current) {
      if (inFlightWritesRef.current === 0 && debounceTimerRef.current === null) {
        setSyncStatus((prev) => (prev === 'saving' ? 'synced' : prev));
      }
      return;
    }

    const firestore = db;
    const uid = user.uid;

    setSyncStatus('saving');
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      const stateToSave = mergeWithDefaults(stateRef.current);
      const activeToSave = activeScenarioRef.current;
      const viewToSave = normalizeViewState(viewStateRef.current);
      const tsToSave = clientUpdatedAtRef.current || bumpClientUpdatedAt(uid);
      const savedFp = makeFingerprint(stateToSave, activeToSave, viewToSave);

      if (savedFp === lastSyncedFingerprintRef.current) {
        if (hydratedUidRef.current === uid && inFlightWritesRef.current === 0) {
          setSyncStatus((prev) => (prev === 'saving' ? 'synced' : prev));
        }
        return;
      }

      inFlightWritesRef.current += 1;
      saveCloudState(firestore, uid, stateToSave, activeToSave.name, {
        activeScenarioId: activeToSave.id,
        viewState: viewToSave,
        clientUpdatedAt: tsToSave,
      })
        .then(() => {
          if (hydratedUidRef.current === uid) {
            lastSyncedFingerprintRef.current = savedFp;
          }
        })
        .catch((err) => {
          console.error('Auto-save to Firestore failed:', err);
          if (hydratedUidRef.current === uid) {
            const msg = mapFirestoreError(err);
            setSyncStatus('error');
            setSyncError(msg);
          }
        })
        .finally(() => {
          inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
          if (
            hydratedUidRef.current === uid &&
            inFlightWritesRef.current === 0 &&
            debounceTimerRef.current === null
          ) {
            setSyncStatus((prev) => (prev === 'error' ? 'error' : 'synced'));
          }
        });
    }, AUTOSAVE_DEBOUNCE_MS);

    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [state, activeScenario, viewState, user?.uid, pendingLocalMigration, bumpClientUpdatedAt]);

  const migrateLocalToCloud = useCallback(async () => {
    const activeUser = userRef.current;
    if (!activeUser) return;
    const snapshot = guestMigrationSnapshotRef.current;
    guestMigrationSnapshotRef.current = null;

    if (!db) {
      setPendingLocalMigration(null);
      setSyncStatus('synced');
      onNotifyRef.current?.('success', 'הנתונים המקומיים נשמרו בחשבון שלך');
      return;
    }

    const firestore = db;
    const uid = activeUser.uid;
    const stateToMigrate = mergeWithDefaults(snapshot?.state ?? stateRef.current);
    const viewToMigrate = normalizeViewState(snapshot?.viewState ?? viewStateRef.current);
    const activeToMigrate = snapshot?.activeScenario ?? activeScenarioRef.current;
    const { merged, localOnlyToUpload } = mergeLocalAndCloudScenarios(
      snapshot?.scenarios ?? [],
      scenariosRef.current,
      mergeWithDefaults
    );

    const tsToSave = bumpClientUpdatedAt(uid);
    const fpToSave = makeFingerprint(stateToMigrate, activeToMigrate, viewToMigrate);
    let succeeded = false;
    inFlightWritesRef.current += 1;
    setSyncStatus('saving');
    try {
      await Promise.all([
        saveCloudState(firestore, uid, stateToMigrate, activeToMigrate.name, {
          activeScenarioId: activeToMigrate.id,
          viewState: viewToMigrate,
          clientUpdatedAt: tsToSave,
        }),
        ...localOnlyToUpload.map((s) => saveCloudScenario(firestore, uid, s, false)),
      ]);
      if (hydratedUidRef.current === uid) {
        lastSyncedFingerprintRef.current = fpToSave;
        setStateInternal(stateToMigrate);
        setViewStateInternal(viewToMigrate);
        setActiveScenario(activeToMigrate);
        setScenarios(merged);
        setPendingLocalMigration(null);
        setSyncError(null);
        try {
          localStorage.removeItem(GUEST_SCENARIOS_STORAGE_KEY);
          localStorage.removeItem(GUEST_STATE_STORAGE_KEY);
          localStorage.removeItem(GUEST_ACTIVE_SCENARIO_KEY);
        } catch {
          // ignore
        }
        onNotifyRef.current?.('success', 'הנתונים המקומיים נשמרו בהצלחה בחשבון שלך');
      }
      succeeded = true;
    } catch (err) {
      console.error('Failed to migrate local data to cloud:', err);
      guestMigrationSnapshotRef.current = snapshot;
      if (hydratedUidRef.current === uid) {
        const msg = mapFirestoreError(err);
        setSyncStatus('error');
        setSyncError(msg);
        onNotifyRef.current?.('error', msg);
      }
    } finally {
      inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
      if (succeeded) {
        finalizeWriteStatus(uid);
      }
    }
  }, [finalizeWriteStatus, bumpClientUpdatedAt]);

  const dismissLocalMigration = useCallback(() => {
    guestMigrationSnapshotRef.current = null;
    const defaultState = mergeWithDefaults(null);
    const defaultActive: ActiveScenarioMeta = { id: null, name: null };
    lastSyncedFingerprintRef.current = makeFingerprint(
      defaultState,
      defaultActive,
      viewStateRef.current
    );
    setStateInternal(defaultState);
    setActiveScenario(defaultActive);
    setPendingLocalMigration(null);
  }, []);

  const saveScenario = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;

      const existing = scenariosRef.current.find(
        (s) => s.name.trim().toLowerCase() === trimmed.toLowerCase()
      );
      const isUpdate = Boolean(existing);
      const id = existing
        ? sanitizeScenarioId(existing.id)
        : sanitizeScenarioId(`scn_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);

      const newScenario: SavedScenario = {
        id,
        name: trimmed,
        savedAt: new Date().toISOString(),
        state: mergeWithDefaults(stateRef.current),
        comparisonChartMode: viewStateRef.current.comparisonChartMode,
      };

      const prevScenarios = scenariosRef.current;
      const prevActive = activeScenarioRef.current;
      const nextActive: ActiveScenarioMeta = { id, name: trimmed };
      const nextScenarios = [newScenario, ...prevScenarios.filter((s) => s.id !== id)];

      scenariosRef.current = nextScenarios;
      setScenarios(nextScenarios);
      activeScenarioRef.current = nextActive;
      setActiveScenario(nextActive);
      persistActiveScenarioSync(nextActive);
      bumpClientUpdatedAt();

      const activeUser = userRef.current;
      if (!activeUser || !db) {
        onNotifyRef.current?.(
          'success',
          isUpdate ? `התרחיש "${trimmed}" עודכן בהצלחה` : `התרחיש "${trimmed}" נשמר בהצלחה`
        );
        return;
      }

      if (hydratedUidRef.current !== activeUser.uid) {
        onNotifyRef.current?.('error', 'החיבור לענן טרם הושלם — התרחיש נשמר זמנית מקומית בלבד');
        return;
      }

      const uid = activeUser.uid;
      let succeeded = false;
      inFlightWritesRef.current += 1;
      setSyncStatus('saving');
      saveCloudScenario(db, uid, newScenario, isUpdate)
        .then(() => {
          succeeded = true;
          onNotifyRef.current?.(
            'success',
            isUpdate ? `התרחיש "${trimmed}" עודכן בחשבון שלך` : `התרחיש "${trimmed}" נשמר בחשבון שלך`
          );
        })
        .catch((err) => {
          console.error('Failed to save scenario to Firestore:', err);
          if (hydratedUidRef.current === uid) {
            scenariosRef.current = prevScenarios;
            activeScenarioRef.current = prevActive;
            setScenarios(prevScenarios);
            setActiveScenario(prevActive);
            persistActiveScenarioSync(prevActive, uid);
            const msg = mapFirestoreError(err);
            setSyncStatus('error');
            setSyncError(msg);
            onNotifyRef.current?.('error', msg);
          }
        })
        .finally(() => {
          inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
          if (succeeded) {
            finalizeWriteStatus(uid);
          }
        });
    },
    [finalizeWriteStatus, persistActiveScenarioSync, bumpClientUpdatedAt]
  );

  const updateActiveScenario = useCallback(() => {
    const active = activeScenarioRef.current;
    if (!active.id) return;
    const found = scenariosRef.current.find((s) => s.id === active.id);
    if (!found) return;

    const updatedScenario: SavedScenario = {
      id: found.id,
      name: found.name,
      savedAt: new Date().toISOString(),
      state: mergeWithDefaults(stateRef.current),
      comparisonChartMode: viewStateRef.current.comparisonChartMode,
    };

    const prevScenarios = scenariosRef.current;
    const nextScenarios = [updatedScenario, ...prevScenarios.filter((s) => s.id !== found.id)];
    scenariosRef.current = nextScenarios;
    setScenarios(nextScenarios);
    bumpClientUpdatedAt();

    const activeUser = userRef.current;
    if (!activeUser || !db) {
      onNotifyRef.current?.('success', `התרחיש "${found.name}" עודכן בהצלחה`);
      return;
    }

    if (hydratedUidRef.current !== activeUser.uid) {
      onNotifyRef.current?.('error', 'החיבור לענן טרם הושלם — התרחיש עודכן מקומית בלבד');
      return;
    }

    const uid = activeUser.uid;
    let succeeded = false;
    inFlightWritesRef.current += 1;
    setSyncStatus('saving');
    saveCloudScenario(db, uid, updatedScenario, true)
      .then(() => {
        succeeded = true;
        onNotifyRef.current?.('success', `התרחיש "${found.name}" עודכן בחשבון שלך`);
      })
      .catch((err) => {
        console.error('Failed to update active scenario in Firestore:', err);
        if (hydratedUidRef.current === uid) {
          scenariosRef.current = prevScenarios;
          setScenarios(prevScenarios);
          const msg = mapFirestoreError(err);
          setSyncStatus('error');
          setSyncError(msg);
          onNotifyRef.current?.('error', msg);
        }
      })
      .finally(() => {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
        if (succeeded) {
          finalizeWriteStatus(uid);
        }
      });
  }, [finalizeWriteStatus, bumpClientUpdatedAt]);

  const loadScenario = useCallback(
    (id: string) => {
      const found = scenariosRef.current.find((s) => s.id === id);
      if (!found) return;
      const normalized = mergeWithDefaults(found.state);
      const nextActive: ActiveScenarioMeta = { id: found.id, name: found.name };

      stateRef.current = normalized;
      activeScenarioRef.current = nextActive;
      setStateInternal(normalized);
      setActiveScenario(nextActive);
      persistStateSync(normalized);
      persistActiveScenarioSync(nextActive);

      if (found.comparisonChartMode === 'realized' || found.comparisonChartMode === 'paper') {
        const nextView = normalizeViewState({
          ...viewStateRef.current,
          comparisonChartMode: found.comparisonChartMode,
        });
        viewStateRef.current = nextView;
        setViewStateInternal(nextView);
        persistViewStateSync(nextView);
      }

      bumpClientUpdatedAt();
      onNotifyRef.current?.('success', `התרחיש "${found.name}" נטען בהצלחה`);
    },
    [persistStateSync, persistActiveScenarioSync, persistViewStateSync, bumpClientUpdatedAt]
  );

  const deleteScenario = useCallback(
    (id: string) => {
      const target = scenariosRef.current.find((s) => s.id === id);
      if (!target) return;

      const activeUser = userRef.current;
      if (activeUser && db && hydratedUidRef.current !== activeUser.uid) {
        onNotifyRef.current?.('error', 'החיבור לענן טרם הושלם — לא ניתן למחוק מהענן כרגע');
        return;
      }

      const prevScenarios = scenariosRef.current;
      const prevActive = activeScenarioRef.current;
      const nextScenarios = prevScenarios.filter((s) => s.id !== id);

      scenariosRef.current = nextScenarios;
      setScenarios(nextScenarios);
      if (target.id === activeScenarioRef.current.id || target.name === activeScenarioRef.current.name) {
        const cleared: ActiveScenarioMeta = { id: null, name: null };
        activeScenarioRef.current = cleared;
        setActiveScenario(cleared);
        persistActiveScenarioSync(cleared);
        bumpClientUpdatedAt();
      }

      if (!activeUser || !db) {
        onNotifyRef.current?.('success', 'התרחיש נמחק');
        return;
      }

      const uid = activeUser.uid;
      let succeeded = false;
      inFlightWritesRef.current += 1;
      setSyncStatus('saving');
      deleteCloudScenario(db, uid, id)
        .then(() => {
          succeeded = true;
          onNotifyRef.current?.('success', 'התרחיש נמחק');
        })
        .catch((err) => {
          console.error('Failed to delete scenario from Firestore:', err);
          if (hydratedUidRef.current === uid) {
            scenariosRef.current = prevScenarios;
            activeScenarioRef.current = prevActive;
            setScenarios(prevScenarios);
            setActiveScenario(prevActive);
            persistActiveScenarioSync(prevActive, uid);
            const msg = mapFirestoreError(err);
            setSyncStatus('error');
            setSyncError(msg);
            onNotifyRef.current?.('error', msg);
          }
        })
        .finally(() => {
          inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
          if (succeeded) {
            finalizeWriteStatus(uid);
          }
        });
    },
    [finalizeWriteStatus, persistActiveScenarioSync, bumpClientUpdatedAt]
  );

  const resetToDefaults = useCallback(() => {
    const defaultState = mergeWithDefaults(null);
    const clearedActive: ActiveScenarioMeta = { id: null, name: null };
    // Reset analytical modes to canonical defaults while keeping the user's current activeTab intact
    const resetView: ViewState = normalizeViewState({
      ...viewStateRef.current,
      comparisonChartMode: DEFAULT_VIEW_STATE.comparisonChartMode,
      comparisonDetailView: DEFAULT_VIEW_STATE.comparisonDetailView,
    });

    stateRef.current = defaultState;
    activeScenarioRef.current = clearedActive;
    viewStateRef.current = resetView;

    setStateInternal(defaultState);
    setActiveScenario(clearedActive);
    setViewStateInternal(resetView);

    persistStateSync(defaultState);
    persistActiveScenarioSync(clearedActive);
    persistViewStateSync(resetView);
    bumpClientUpdatedAt();

    void flushPendingCloudSave();
  }, [
    flushPendingCloudSave,
    persistStateSync,
    persistActiveScenarioSync,
    persistViewStateSync,
    bumpClientUpdatedAt,
  ]);

  const isActiveScenarioDirty = useMemo(() => {
    if (!activeScenario.id) return false;
    const found = scenarios.find((s) => s.id === activeScenario.id);
    if (!found) return false;
    const stateChanged =
      JSON.stringify(mergeWithDefaults(state)) !== JSON.stringify(mergeWithDefaults(found.state));
    const chartModeChanged =
      found.comparisonChartMode !== undefined &&
      found.comparisonChartMode !== viewState.comparisonChartMode;
    return stateChanged || chartModeChanged;
  }, [activeScenario.id, scenarios, state, viewState.comparisonChartMode]);

  return {
    state,
    setState,
    viewState,
    updateViewState,
    scenarios,
    activeScenarioId: activeScenario.id,
    activeScenarioName: activeScenario.name,
    isActiveScenarioDirty,
    syncStatus,
    syncError,
    pendingLocalMigration,
    migrateLocalToCloud,
    dismissLocalMigration,
    retryCloudSync,
    flushPendingCloudSave,
    saveScenario,
    updateActiveScenario,
    loadScenario,
    deleteScenario,
    resetToDefaults,
  };
}

