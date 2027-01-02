import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockDoc = vi.fn((_db, ...segments: string[]) => ({
  path: segments.join('/'),
  id: segments[segments.length - 1],
}));
const mockCollection = vi.fn((_db, ...segments: string[]) => ({
  path: segments.join('/'),
}));
const mockGetDoc = vi.fn();
const mockGetDocs = vi.fn();
const mockSetDoc = vi.fn();
const mockDeleteDoc = vi.fn();
const mockServerTimestamp = vi.fn(() => ({ __serverTimestamp: true }));

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    doc: (...args: unknown[]) => mockDoc(...(args as [unknown, ...string[]])),
    collection: (...args: unknown[]) => mockCollection(...(args as [unknown, ...string[]])),
    getDoc: (...args: unknown[]) => mockGetDoc(...args),
    getDocs: (...args: unknown[]) => mockGetDocs(...args),
    setDoc: (...args: unknown[]) => mockSetDoc(...args),
    deleteDoc: (...args: unknown[]) => mockDeleteDoc(...args),
    serverTimestamp: () => mockServerTimestamp(),
  };
});

import type { Firestore } from 'firebase/firestore';
import {
  auth,
  db,
  getFirebaseConfigFromEnv,
  googleProvider,
  isFirebaseConfigured,
  mapFirebaseAuthError,
  mapFirestoreError,
} from '../../lib/firebase';
import {
  deleteCloudScenario,
  hasNonDefaultLocalState,
  loadCloudScenarios,
  loadCloudState,
  mergeLocalAndCloudScenarios,
  sanitizeForFirestore,
  sanitizeScenarioId,
  saveCloudScenario,
  saveCloudState,
} from '../../lib/firestoreSync';
import { mergeWithDefaults, normalizeViewState } from '../../hooks/useSimulatorStorage';
import {
  DEFAULT_CONTRACT_MILESTONES,
  DEFAULT_GLOBAL_SETTINGS,
  DEFAULT_REAL_ESTATE_EXPENSE_FIELDS,
  DEFAULT_SIMULATOR_STATE,
  DEFAULT_VIEW_STATE,
  SavedScenario,
  SimulatorState,
  ViewState,
} from '../../types/simulator';
import {
  DEFAULT_RE_MARKET_BENCHMARKS_2026,
  getRiskProfileDefaults,
  ISRAELI_CAPITAL_GAINS_TAX,
  ISRAELI_MACRO,
} from '../../config/israeliBenchmarks';
import { calculateRealEstate } from '../mortgageEngine';
import { calculateCapitalMarket } from '../investmentEngine';
import { calculateComparison } from '../comparisonEngine';

function assertNoUndefinedOrNonFinite(val: unknown, path = 'root'): void {
  expect(val, `Unexpected undefined at ${path}`).not.toBeUndefined();
  if (typeof val === 'number') {
    expect(Number.isFinite(val), `Non-finite number at ${path}: ${val}`).toBe(true);
  } else if (Array.isArray(val)) {
    val.forEach((item, idx) => assertNoUndefinedOrNonFinite(item, `${path}[${idx}]`));
  } else if (val !== null && typeof val === 'object') {
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      assertNoUndefinedOrNonFinite(v, `${path}.${k}`);
    }
  }
}

describe('Firebase Safe Initialization, Migration, Sanitization & SSOT Hydration Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('falls back gracefully to guest mode when VITE_FIREBASE_* env vars are absent', () => {
    expect(isFirebaseConfigured).toBe(false);
    expect(auth).toBeNull();
    expect(db).toBeNull();
    expect(googleProvider).toBeNull();

    expect(getFirebaseConfigFromEnv({})).toBeNull();
    expect(
      getFirebaseConfigFromEnv({
        VITE_FIREBASE_API_KEY: 'abc',
        VITE_FIREBASE_PROJECT_ID: 'proj',
      })
    ).toBeNull();
    expect(
      getFirebaseConfigFromEnv({
        VITE_FIREBASE_API_KEY: '   ',
        VITE_FIREBASE_AUTH_DOMAIN: 'a.firebaseapp.com',
        VITE_FIREBASE_PROJECT_ID: 'a',
        VITE_FIREBASE_STORAGE_BUCKET: 'a.appspot.com',
        VITE_FIREBASE_MESSAGING_SENDER_ID: '123',
        VITE_FIREBASE_APP_ID: '1:123:web:abc',
      })
    ).toBeNull();
  });

  it('parses and trims complete 6-key Vite Firebase env config cleanly', () => {
    const cfg = getFirebaseConfigFromEnv({
      VITE_FIREBASE_API_KEY: ' AIzaTestKey ',
      VITE_FIREBASE_AUTH_DOMAIN: ' my-app.firebaseapp.com ',
      VITE_FIREBASE_PROJECT_ID: ' my-app ',
      VITE_FIREBASE_STORAGE_BUCKET: ' my-app.firebasestorage.app ',
      VITE_FIREBASE_MESSAGING_SENDER_ID: ' 987654321 ',
      VITE_FIREBASE_APP_ID: ' 1:987654321:web:abcdef ',
    });
    expect(cfg).toEqual({
      apiKey: 'AIzaTestKey',
      authDomain: 'my-app.firebaseapp.com',
      projectId: 'my-app',
      storageBucket: 'my-app.firebasestorage.app',
      messagingSenderId: '987654321',
      appId: '1:987654321:web:abcdef',
    });
  });

  it('maps Firebase Auth and Firestore errors to clear Hebrew user messages', () => {
    expect(mapFirebaseAuthError({ code: 'auth/unauthorized-domain' })).toBe(
      'הדומיין לא מאושר בהגדרות Firebase'
    );
    expect(mapFirebaseAuthError({ code: 'auth/popup-closed-by-user' })).toBeNull();
    expect(mapFirebaseAuthError({ code: 'auth/cancelled-popup-request' })).toBeNull();
    expect(mapFirebaseAuthError({ code: 'auth/network-request-failed' })).toContain('שגיאת רשת');
    expect(mapFirebaseAuthError({ code: 'auth/web-storage-unsupported' })).toContain('אחסון');
    expect(mapFirebaseAuthError(new Error('unknown'))).toContain('שגיאה בהתחברות');

    expect(mapFirestoreError({ code: 'permission-denied' })).toContain('permission-denied');
    expect(mapFirestoreError({ code: 'unavailable' })).toContain('שמורים מקומית');
    expect(mapFirestoreError({ code: 'unauthenticated' })).toContain('התחבר מחדש');
  });

  it('detects non-default guest state accurately regardless of object key order', () => {
    expect(hasNonDefaultLocalState(DEFAULT_SIMULATOR_STATE, mergeWithDefaults)).toBe(false);

    // Extra legacy unknown keys or reordered milestone keys must NOT falsely trigger migration
    const reorderedWithLegacy = {
      ...DEFAULT_SIMULATOR_STATE,
      realEstate: {
        ...DEFAULT_SIMULATOR_STATE.realEstate,
        signingDayFees: 27_320,
        contractMilestones: DEFAULT_CONTRACT_MILESTONES.map((m) => ({
          note: m.note,
          indexationRate: m.indexationRate,
          dateISO: m.dateISO,
          percentage: m.percentage,
          label: m.label,
          clause: m.clause,
          id: m.id,
        })),
      },
    } as SimulatorState;
    expect(hasNonDefaultLocalState(reorderedWithLegacy, mergeWithDefaults)).toBe(false);

    const modified: SimulatorState = {
      ...DEFAULT_SIMULATOR_STATE,
      realEstate: {
        ...DEFAULT_SIMULATOR_STATE.realEstate,
        contractPrice: 1_950_000,
      },
    };
    expect(hasNonDefaultLocalState(modified, mergeWithDefaults)).toBe(true);
  });

  it('merges local and cloud scenarios non-destructively without overwriting cloud copies', () => {
    const cloudVersion: SavedScenario = {
      id: 'shared-1',
      name: 'מערבא ענן',
      savedAt: '2026-12-20T10:00:00.000Z',
      state: {
        ...DEFAULT_SIMULATOR_STATE,
        realEstate: { ...DEFAULT_SIMULATOR_STATE.realEstate, contractPrice: 2_050_000 },
      },
    };
    const localConflict: SavedScenario = {
      id: 'shared-1',
      name: 'מערבא מקומי ישן',
      savedAt: '2026-12-19T10:00:00.000Z',
      state: DEFAULT_SIMULATOR_STATE,
    };
    const localOnly: SavedScenario = {
      id: 'local-only-2',
      name: 'תרחיש שמרני מקומי',
      savedAt: '2026-12-25T10:00:00.000Z',
      state: {
        ...DEFAULT_SIMULATOR_STATE,
        investment: { ...DEFAULT_SIMULATOR_STATE.investment, expectedAnnualReturn: 7.5 },
      },
    };

    const { merged, localOnlyToUpload } = mergeLocalAndCloudScenarios(
      [localConflict, localOnly],
      [cloudVersion],
      mergeWithDefaults
    );

    expect(merged.length).toBe(2);
    const shared = merged.find((s) => s.id === 'shared-1');
    expect(shared?.name).toBe('מערבא ענן');
    expect(shared?.state.realEstate.contractPrice).toBe(2_050_000);
    expect(localOnlyToUpload.map((s) => s.id)).toEqual(['local-only-2']);
    expect(merged[0].id).toBe('local-only-2');
  });

  it('round-trips EVERY SINGLE RealEstateInputs, InvestmentInputs, and Global field through sanitizeForFirestore -> mergeWithDefaults', () => {
    const customState: SimulatorState = {
      realEstate: {
        scheduleMode: 'even',
        contractSigningDate: '2027-01-15',
        handoverDate: '2030-03-01',
        contractMilestones: DEFAULT_CONTRACT_MILESTONES.map((m, idx) => ({
          ...m,
          percentage: idx === 0 ? 10 : idx === 1 ? 10 : m.percentage,
          note: `custom-${idx}`,
        })),
        firstDrawdownDate: '2027-09',
        constructionMonths: 30,
        numTranches: 5,
        gradualDrawdown: false,
        contractPrice: 2_250_000,
        marketValue: 2_750_000,
        initialEquity: 450_000,
        mortgageAmount: 1_800_000,
        syncEquityMortgage: false,
        cashCushion: 45_000,
        annualInterestRate: 5.15,
        loanTermYears: 25,
        monthlyInsurance: 260,
        graceMode: 'none',
        apartmentRooms: 4.5,
        apartmentBuiltSqm: 112,
        apartmentBalconySqm: 18,
        apartmentParkingSpots: 2,
        apartmentHasStorage: false,
        gapFundingMode: 'loan',
        gapLoanInterestRate: 7.25,
        gapLoanTermYears: 7,
        isSingleHome: false,
        purchaseTaxAuto: false,
        purchaseTaxManual: 180_000,
        buyerLawyerMode: 'fixed',
        buyerLawyerPercent: 0.75,
        buyerLawyerIncludeVat: false,
        buyerLawyerFixed: 15_000,
        contractorLawyerCost: 6_500,
        mortgageAdvisorCost: 8_500,
        bankAppraisalNotaryCost: 4_200,
        autoCalculateMadad: false,
        annualMadadRate: 3.1,
        manualMadadCost: 44_000,
        utilitiesConnectionCost: 6_100,
        homeInspectionCost: 2_700,
        rentalFitOutCost: 48_000,
        ancillaryCosts: 120_000,
        ancillaryBreakdown: {
          indexCost: 44_000,
          legalAdvisorCost: 30_000,
          acEquipmentCost: 48_000,
        },
        useAncillaryBreakdown: false,
        netIncome: 31_500,
        separateBankIncome: false,
        bankRecognizedIncome: 25_000,
        futureIncomeRaise: 3_000,
        futureIncomeRaiseMonth: 18,
        expenses: {
          currentRent: 6_500,
          vaadBayit: 750,
          arnona: 850,
          electricity: 500,
          water: 180,
          daycare: 4_100,
          groceries: 2_200,
          fuel: 950,
          privateInsurance: 450,
          miscExpenses: 4_200,
        },
        tempExpenseEnabled: false,
        tempExpenseAmount: 2_800,
        tempExpenseMonths: 6,
        otherLoans: 1_200,
        lotteryDate: '2026-09',
        autoLegalSaleRule: false,
        rentalMonths: 48,
        expectedRent: 7_200,
        vacancyRate: 7,
        autoRentalTax: false,
        manualMonthlyRentalTax: 350,
        handoverSoftnessEnabled: true,
        handoverSoftnessDiscountPercent: 18,
        handoverSoftnessExtraVacantMonths: 2,
        salePriceWaveDiscountPercent: 6,
        holdRentGrowthRate: 3.25,
        holdHorizonYears: 15,
        salePriceMode: 'manual',
        annualAppreciation: 3.5,
        manualSalePrice: 3_150_000,
        sellingCosts: 42_000,
        capitalGainsTaxExempt: false,
        capitalGainsTaxAuto: false,
        capitalGainsTaxManual: 85_000,
      },
      investment: {
        initialLumpSum: 220_000,
        monthlyContribution: 4_200,
        depositStepUps: [
          { id: 'st1', timingType: 'year', timingValue: 3, mode: 'add', amount: 1_500 },
          { id: 'st2', timingType: 'month', timingValue: 49, mode: 'set', amount: 6_500 },
        ],
        annualEscalatorPercent: 2,
        futureStepUpAmount: 500,
        futureStepUpMonth: 30,
        horizonYears: 12,
        riskProfile: 'generalEquity',
        expectedAnnualReturn: 8.2,
        volatilityRange: 5.5,
        annualManagementFee: 0.45,
        tradingFeePercent: 0.12,
        depositFee: 0.05,
        taxTrack: 'nominal15',
        customTaxRateEnabled: true,
        customTaxRatePercent: 20,
        customTaxIsReal: false,
        annualInflation: 2.9,
        showRealValues: true,
      },
      comparisonMode: 'custom',
      showRealValues: true,
    };

    const sanitized = sanitizeForFirestore(customState);
    assertNoUndefinedOrNonFinite(sanitized);

    const roundTripped = mergeWithDefaults(sanitized);
    expect(roundTripped).toEqual(customState);
  });

  it('resists null, NaN, Infinity, arrays, and corrupted nested docs without throwing', () => {
    const corrupted = {
      realEstate: {
        contractPrice: null,
        annualInterestRate: Number.NaN,
        gapLoanInterestRate: Number.POSITIVE_INFINITY,
        graceMode: 'bogusGrace',
        expenses: null,
        ancillaryBreakdown: 'invalid',
        contractMilestones: [null, { percentage: Number.NaN, dateISO: 'bad-date' }],
      },
      investment: {
        expectedAnnualReturn: null,
        riskProfile: 'msciWorld',
        depositStepUps: [null, { timingType: 'month', timingValue: 13, mode: 'add', amount: 500 }],
        showRealValues: true,
      },
      comparisonMode: 'invalidMode',
    };

    const hydrated = mergeWithDefaults(corrupted);
    assertNoUndefinedOrNonFinite(hydrated);
    expect(hydrated.realEstate.contractPrice).toBe(DEFAULT_SIMULATOR_STATE.realEstate.contractPrice);
    expect(hydrated.realEstate.graceMode).toBe(DEFAULT_SIMULATOR_STATE.realEstate.graceMode);
    expect(hydrated.investment.riskProfile).toBe('generalEquity');
    expect(hydrated.investment.depositStepUps.length).toBe(1);
    expect(hydrated.showRealValues).toBe(true);
    expect(hydrated.investment.showRealValues).toBe(true);
    expect(mergeWithDefaults([]).realEstate.contractPrice).toBe(1_800_000);

    // sanitizeForFirestore must eliminate undefined and Infinity/NaN
    const dirty = sanitizeForFirestore({
      a: 1,
      b: undefined,
      c: Number.NaN,
      d: Number.POSITIVE_INFINITY,
      nested: { x: undefined, y: Number.NEGATIVE_INFINITY, arr: [1, undefined, Number.NaN] },
    });
    expect('b' in dirty).toBe(false);
    expect(dirty.c).toBe(0);
    expect(dirty.d).toBe(0);
    expect('x' in dirty.nested).toBe(false);
    expect(dirty.nested.y).toBe(0);
    expect(dirty.nested.arr).toEqual([1, 0]);
  });

  it('writes & reads strictly under users/{uid}/state/current and users/{uid}/scenarios/{id} via mocked Firestore', async () => {
    const fakeDb = {} as Firestore;
    const uid = 'uid_user_123';
    mockSetDoc.mockResolvedValue(undefined);
    mockDeleteDoc.mockResolvedValue(undefined);

    const stateToSave: SimulatorState = {
      ...DEFAULT_SIMULATOR_STATE,
      realEstate: {
        ...DEFAULT_SIMULATOR_STATE.realEstate,
        contractPrice: 2_120_000,
        signingDayFees: undefined,
      },
      showRealValues: true,
      investment: { ...DEFAULT_SIMULATOR_STATE.investment, showRealValues: true },
    };

    // 1. Save state atomically (NO { merge: true }, zero undefined/NaN)
    await saveCloudState(fakeDb, uid, stateToSave, 'מערבא בדיקה');
    expect(mockDoc).toHaveBeenCalledWith(fakeDb, 'users', uid, 'state', 'current');
    expect(mockSetDoc).toHaveBeenCalledTimes(1);
    const [refArg, payloadArg, optionsArg] = mockSetDoc.mock.calls[0];
    expect(refArg.path).toBe(`users/${uid}/state/current`);
    expect(optionsArg).toBeUndefined();
    assertNoUndefinedOrNonFinite(payloadArg);
    expect(payloadArg.activeScenarioName).toBe('מערבא בדיקה');
    expect(payloadArg.updatedAt).toEqual({ __serverTimestamp: true });

    // 2. Load state round-trip
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({
        state: payloadArg.state,
        activeScenarioName: payloadArg.activeScenarioName,
      }),
    });
    const loaded = await loadCloudState(fakeDb, uid, mergeWithDefaults);
    expect(loaded.exists).toBe(true);
    expect(loaded.activeScenarioName).toBe('מערבא בדיקה');
    expect(loaded.state?.realEstate.contractPrice).toBe(2_120_000);
    expect(loaded.state?.showRealValues).toBe(true);

    // 3. Scenario create vs update preserves createdAt and sanitizes IDs containing '/'
    expect(sanitizeScenarioId('bad/id/with/slashes')).toBe('bad_id_with_slashes');
    expect(sanitizeScenarioId('   ')).toMatch(/^scn_/);

    const scenario: SavedScenario = {
      id: 'bad/id',
      name: 'תרחיש ראשון',
      savedAt: '2026-12-26T10:00:00.000Z',
      state: stateToSave,
    };
    await saveCloudScenario(fakeDb, uid, scenario, false);
    const createCall = mockSetDoc.mock.calls[1];
    expect(createCall[0].path).toBe(`users/${uid}/scenarios/bad_id`);
    expect(createCall[1].createdAt).toEqual({ __serverTimestamp: true });
    expect(createCall[2]).toBeUndefined();

    await saveCloudScenario(fakeDb, uid, scenario, true);
    const updateCall = mockSetDoc.mock.calls[2];
    expect(updateCall[0].path).toBe(`users/${uid}/scenarios/bad_id`);
    expect('createdAt' in updateCall[1]).toBe(false);
    expect(updateCall[2]).toEqual({ mergeFields: ['name', 'savedAt', 'state', 'updatedAt'] });

    // 4. Load & delete scenarios
    mockGetDocs.mockResolvedValueOnce([
      {
        id: 'bad_id',
        data: () => ({
          name: 'תרחיש ראשון',
          savedAt: '2026-12-26T10:00:00.000Z',
          state: payloadArg.state,
        }),
      },
    ]);
    const scenarios = await loadCloudScenarios(fakeDb, uid, mergeWithDefaults);
    expect(scenarios.length).toBe(1);
    expect(scenarios[0].id).toBe('bad_id');

    await deleteCloudScenario(fakeDb, uid, 'bad/id');
    expect(mockDeleteDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: `users/${uid}/scenarios/bad_id` })
    );
  });

  it('hydrates partial/legacy cloud state via mergeWithDefaults without corrupting SSOT math', () => {
    const partialCloudPayload = {
      realEstate: {
        contractPrice: 2_100_000,
        expectedRent: 6_200,
      },
      investment: {
        riskProfile: 'msciWorld' as never,
        horizonYears: 10,
      },
      showRealValues: true,
    } as unknown as Partial<SimulatorState>;

    const hydrated = mergeWithDefaults(partialCloudPayload);

    expect(hydrated.investment.riskProfile).toBe('generalEquity');
    expect(hydrated.realEstate.contractMilestones.length).toBe(8);
    expect(hydrated.showRealValues).toBe(true);

    const globalSettings = {
      ...DEFAULT_GLOBAL_SETTINGS,
      showRealValues: hydrated.showRealValues,
      annualInflation: hydrated.investment.annualInflation,
    };
    const reRes = calculateRealEstate(hydrated.realEstate, globalSettings);
    const invRes = calculateCapitalMarket(
      { ...hydrated.investment, showRealValues: hydrated.showRealValues },
      globalSettings
    );
    const compCustom = calculateComparison(
      reRes,
      invRes,
      hydrated.realEstate,
      { ...hydrated.investment, showRealValues: hydrated.showRealValues },
      'custom',
      globalSettings
    );

    expect(Number.isFinite(reRes.netProfit)).toBe(true);
    expect(Number.isFinite(invRes.netProfitNominal)).toBe(true);
    expect(compCustom.realEstateNetProfit).toBe(reRes.netProfit);
    expect(compCustom.realEstateNetProfitReal).toBe(reRes.netProfitReal);
    expect(compCustom.capitalMarketNetProfit).toBe(invRes.netProfitNominal);
    expect(compCustom.capitalMarketNetProfitReal).toBe(invRes.netProfitReal);
  });

  it('persists per-parameter & section resets to Firestore immediately without touching personal inputs', async () => {
    const fakeDb = {} as Firestore;
    const uid = 'uid-reset-audit';
    mockSetDoc.mockReset();
    mockSetDoc.mockResolvedValue(undefined);

    // 1. User customizes BOTH personal inputs AND market/expense/tax benchmarks
    const editedState: SimulatorState = {
      ...DEFAULT_SIMULATOR_STATE,
      realEstate: {
        ...DEFAULT_SIMULATOR_STATE.realEstate,
        // Personal inputs (MUST NOT be touched by benchmark/expense resets)
        contractPrice: 2_150_000,
        marketValue: 2_650_000,
        initialEquity: 450_000,
        netIncome: 33_500,
        expectedRent: 6_300,
        // Benchmark & statutory expense overrides (SHOULD reset cleanly)
        annualInterestRate: 5.8,
        gapLoanInterestRate: 8.25,
        gapLoanTermYears: 7,
        annualAppreciation: 4.5,
        autoCalculateMadad: false,
        annualMadadRate: 4.0,
        manualMadadCost: 75_000,
        monthlyInsurance: 380,
        purchaseTaxAuto: false,
        isSingleHome: false,
        purchaseTaxManual: 172_000,
        buyerLawyerMode: 'fixed',
        buyerLawyerFixed: 25_000,
        contractorLawyerCost: 9_000,
        utilitiesConnectionCost: 8_500,
        homeInspectionCost: 3_500,
        mortgageAdvisorCost: 11_000,
        bankAppraisalNotaryCost: 6_000,
        rentalFitOutCost: 55_000,
        sellingCosts: 60_000,
        capitalGainsTaxAuto: false,
        capitalGainsTaxExempt: false,
        capitalGainsTaxManual: 45_000,
        vacancyRate: 12,
        autoRentalTax: false,
        manualMonthlyRentalTax: 650,
        holdRentGrowthRate: 4.0,
        handoverSoftnessDiscountPercent: 22,
      },
      investment: {
        ...DEFAULT_SIMULATOR_STATE.investment,
        // Personal inputs (MUST NOT be touched by Tab 2 track/tax reset)
        initialLumpSum: 420_000,
        monthlyContribution: 4_500,
        horizonYears: 12,
        depositStepUps: [
          { id: 's1', timingType: 'year', timingValue: 3, mode: 'add', amount: 1_500 },
        ],
        // Benchmark & tax overrides (SHOULD reset to active track defaults)
        riskProfile: 'general',
        expectedAnnualReturn: 11.2,
        volatilityRange: 6.5,
        annualManagementFee: 1.4,
        tradingFeePercent: 0.35,
        annualInflation: 4.1,
        taxTrack: 'nominal15',
        customTaxRateEnabled: true,
        customTaxRatePercent: 30,
        customTaxIsReal: false,
      },
    };

    // Save edited state to cloud
    await saveCloudState(fakeDb, uid, editedState, 'תרחיש ערוך');
    const editedPayload = mockSetDoc.mock.calls[0][1];
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({ state: editedPayload.state, activeScenarioName: editedPayload.activeScenarioName }),
    });
    const loadedEdited = await loadCloudState(fakeDb, uid, mergeWithDefaults);
    expect(loadedEdited.state?.realEstate.annualInterestRate).toBe(5.8);
    expect(loadedEdited.state?.investment.expectedAnnualReturn).toBe(11.2);

    // 2. Apply Tab 1 section & financing benchmark resets + Tab 2 track & tax reset
    const generalDefaults = getRiskProfileDefaults('general');
    const afterResetState: SimulatorState = {
      ...editedState,
      realEstate: {
        ...editedState.realEstate,
        ...DEFAULT_REAL_ESTATE_EXPENSE_FIELDS,
        annualInterestRate: DEFAULT_RE_MARKET_BENCHMARKS_2026.defaultMortgageRatePercent,
        gapLoanInterestRate: DEFAULT_RE_MARKET_BENCHMARKS_2026.gapLoanInterestRate,
        gapLoanTermYears: DEFAULT_RE_MARKET_BENCHMARKS_2026.gapLoanTermYears,
        annualAppreciation: DEFAULT_RE_MARKET_BENCHMARKS_2026.annualAppreciation,
        vacancyRate: DEFAULT_RE_MARKET_BENCHMARKS_2026.vacancyRate,
        holdRentGrowthRate: DEFAULT_RE_MARKET_BENCHMARKS_2026.holdRentGrowthRate,
        handoverSoftnessDiscountPercent:
          DEFAULT_RE_MARKET_BENCHMARKS_2026.handoverSoftnessDiscountPercent,
      },
      investment: {
        ...editedState.investment,
        expectedAnnualReturn: generalDefaults.returnRate,
        volatilityRange: generalDefaults.volatility,
        annualManagementFee: generalDefaults.managementFee,
        tradingFeePercent: ISRAELI_CAPITAL_GAINS_TAX.defaultTradingFeePercent,
        annualInflation: ISRAELI_MACRO.defaultInflationPercent,
        taxTrack: generalDefaults.defaultTaxTrack,
        customTaxRateEnabled: false,
        customTaxRatePercent: 25,
        customTaxIsReal: true,
      },
    };

    // Immediately persist reset state to Firestore & verify zero undefined/non-finite
    await saveCloudState(fakeDb, uid, afterResetState, 'תרחיש ערוך');
    const resetPayload = mockSetDoc.mock.calls[1][1];
    expect(resetPayload).toBeDefined();
    assertNoUndefinedOrNonFinite(resetPayload);

    // 3. Reload/hydrate from Firestore and verify defaults persist & personal data stayed intact
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({ state: resetPayload.state, activeScenarioName: resetPayload.activeScenarioName }),
    });
    const reloaded = await loadCloudState(fakeDb, uid, mergeWithDefaults);
    expect(reloaded.exists).toBe(true);
    const h = reloaded.state!;

    // Personal inputs untouched
    expect(h.realEstate.contractPrice).toBe(2_150_000);
    expect(h.realEstate.marketValue).toBe(2_650_000);
    expect(h.realEstate.initialEquity).toBe(450_000);
    expect(h.realEstate.netIncome).toBe(33_500);
    expect(h.realEstate.expectedRent).toBe(6_300);
    expect(h.investment.initialLumpSum).toBe(420_000);
    expect(h.investment.monthlyContribution).toBe(4_500);
    expect(h.investment.horizonYears).toBe(12);
    expect(h.investment.depositStepUps).toHaveLength(1);

    // Benchmarks & taxes restored to canonical defaults
    expect(h.realEstate.annualInterestRate).toBe(4.7);
    expect(h.realEstate.gapLoanInterestRate).toBe(6.5);
    expect(h.realEstate.gapLoanTermYears).toBe(5);
    expect(h.realEstate.annualAppreciation).toBe(2.0);
    expect(h.realEstate.autoCalculateMadad).toBe(true);
    expect(h.realEstate.annualMadadRate).toBe(2.5);
    expect(h.realEstate.monthlyInsurance).toBe(200);
    expect(h.realEstate.purchaseTaxAuto).toBe(true);
    expect(h.realEstate.isSingleHome).toBe(true);
    expect(h.realEstate.contractorLawyerCost).toBe(6_200);
    expect(h.realEstate.utilitiesConnectionCost).toBe(5_000);
    expect(h.realEstate.homeInspectionCost).toBe(2_000);
    expect(h.realEstate.mortgageAdvisorCost).toBe(7_000);
    expect(h.realEstate.bankAppraisalNotaryCost).toBe(3_500);
    expect(h.realEstate.rentalFitOutCost).toBe(35_000);
    expect(h.realEstate.sellingCosts).toBe(35_000);
    expect(h.realEstate.capitalGainsTaxAuto).toBe(true);
    expect(h.realEstate.capitalGainsTaxExempt).toBe(true);
    expect(h.realEstate.autoRentalTax).toBe(true);
    expect(h.realEstate.vacancyRate).toBe(5);
    expect(h.realEstate.holdRentGrowthRate).toBe(2.5);
    expect(h.realEstate.handoverSoftnessDiscountPercent).toBe(15);

    expect(h.investment.expectedAnnualReturn).toBe(6.8);
    expect(h.investment.volatilityRange).toBe(2.0);
    expect(h.investment.annualManagementFee).toBe(0.6);
    expect(h.investment.tradingFeePercent).toBe(0);
    expect(h.investment.annualInflation).toBe(2.5);
    expect(h.investment.taxTrack).toBe('real25');
    expect(h.investment.customTaxRateEnabled).toBe(false);
  });

  it('validates ViewState against strict allow-lists and falls back safely on corruption', () => {
    const validView: ViewState = {
      activeTab: 'comparison',
      comparisonChartMode: 'paper',
      comparisonDetailView: 'matrix',
      realEstateChartView: 'holdVsSell',
      investmentChartView: 'risk',
    };
    expect(normalizeViewState(validView)).toEqual(validView);

    const corrupted = normalizeViewState({
      activeTab: 'unknownTab',
      comparisonChartMode: 123,
      comparisonDetailView: null,
      realEstateChartView: 'bad',
      investmentChartView: 'invalid',
    });
    expect(corrupted).toEqual(DEFAULT_VIEW_STATE);
    expect(normalizeViewState(null)).toEqual(DEFAULT_VIEW_STATE);
    expect(normalizeViewState(['not-an-object'])).toEqual(DEFAULT_VIEW_STATE);
  });

  it('round-trips viewState, nullable activeScenarioId/Name, clientUpdatedAt, and comparisonChartMode without undefined', async () => {
    const fakeDb = {} as Firestore;
    const uid = 'uid_view_roundtrip';
    mockSetDoc.mockResolvedValue(undefined);

    const viewToSave: ViewState = {
      activeTab: 'comparison',
      comparisonChartMode: 'paper',
      comparisonDetailView: 'matrix',
      realEstateChartView: 'tranches',
      investmentChartView: 'table',
    };

    await saveCloudState(fakeDb, uid, DEFAULT_SIMULATOR_STATE, 'תרחיש 1', {
      activeScenarioId: 'scn_1',
      viewState: viewToSave,
      clientUpdatedAt: 1798000001234,
    });

    const [, savedPayload] = mockSetDoc.mock.calls[0];
    assertNoUndefinedOrNonFinite(savedPayload);
    expect(savedPayload.activeScenarioId).toBe('scn_1');
    expect(savedPayload.activeScenarioName).toBe('תרחיש 1');
    expect(savedPayload.viewState).toEqual(viewToSave);
    expect(savedPayload.clientUpdatedAt).toBe(1798000001234);

    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => savedPayload,
    });

    const hydrated = await loadCloudState(fakeDb, uid, mergeWithDefaults);
    expect(hydrated.exists).toBe(true);
    expect(hydrated.activeScenarioId).toBe('scn_1');
    expect(hydrated.activeScenarioName).toBe('תרחיש 1');
    expect(hydrated.viewState).toEqual(viewToSave);
    expect(hydrated.clientUpdatedAt).toBe(1798000001234);

    // Null active scenario (fresh/reset) strips legacy default name and stores null cleanly
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({
        state: DEFAULT_SIMULATOR_STATE,
        activeScenarioId: null,
        activeScenarioName: 'תרחיש ברירת מחדל',
      }),
    });
    const legacyDefaultHydrated = await loadCloudState(fakeDb, uid, mergeWithDefaults);
    expect(legacyDefaultHydrated.activeScenarioId).toBeNull();
    expect(legacyDefaultHydrated.activeScenarioName).toBeNull();

    // mergeLocalAndCloudScenarios preserves comparisonChartMode
    const { merged, localOnlyToUpload } = mergeLocalAndCloudScenarios(
      [
        {
          id: 'scn_local',
          name: 'מקומי על הנייר',
          savedAt: '2026-12-26T10:00:00.000Z',
          state: DEFAULT_SIMULATOR_STATE,
          comparisonChartMode: 'paper',
        },
      ],
      [],
      mergeWithDefaults
    );
    expect(merged).toHaveLength(1);
    expect(localOnlyToUpload).toHaveLength(1);
    expect(merged[0].comparisonChartMode).toBe('paper');
  });

  it('round-trips gapFundingMode: mortgage cleanly through Firestore state/scenarios and preserves legacy/invalid fallbacks', async () => {
    const fakeDb = {} as Firestore;
    const uid = 'uid_mortgage_roundtrip';
    mockSetDoc.mockResolvedValue(undefined);

    const mortgageState: SimulatorState = {
      ...DEFAULT_SIMULATOR_STATE,
      realEstate: {
        ...DEFAULT_SIMULATOR_STATE.realEstate,
        gapFundingMode: 'mortgage',
      },
    };
    const sanitized = sanitizeForFirestore(mortgageState);
    assertNoUndefinedOrNonFinite(sanitized);
    const hydrated = mergeWithDefaults(sanitized);
    expect(hydrated.realEstate.gapFundingMode).toBe('mortgage');

    // Full mocked Firestore state round-trip
    await saveCloudState(fakeDb, uid, mortgageState, 'תרחיש תוספת למשכנתא', {
      activeScenarioId: 'scn_mtg',
      clientUpdatedAt: 1798000005555,
    });
    const [, savedStatePayload] = mockSetDoc.mock.calls[mockSetDoc.mock.calls.length - 1];
    assertNoUndefinedOrNonFinite(savedStatePayload);
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => savedStatePayload,
    });
    const cloudLoadedState = await loadCloudState(fakeDb, uid, mergeWithDefaults);
    expect(cloudLoadedState.exists).toBe(true);
    expect(cloudLoadedState.state?.realEstate.gapFundingMode).toBe('mortgage');

    // Full mocked Firestore scenario round-trip
    await saveCloudScenario(
      fakeDb,
      uid,
      {
        id: 'scn_mtg',
        name: 'תרחיש תוספת למשכנתא',
        savedAt: '2026-12-26T12:00:00.000Z',
        state: mortgageState,
        comparisonChartMode: 'realized',
      },
      false
    );
    const [, savedScnPayload] = mockSetDoc.mock.calls[mockSetDoc.mock.calls.length - 1];
    assertNoUndefinedOrNonFinite(savedScnPayload);
    mockGetDocs.mockResolvedValueOnce({
      forEach: (cb: (docSnap: { id: string; data: () => unknown }) => void) => {
        cb({ id: 'scn_mtg', data: () => savedScnPayload });
      },
    });
    const cloudLoadedScenarios = await loadCloudScenarios(fakeDb, uid, mergeWithDefaults);
    expect(cloudLoadedScenarios).toHaveLength(1);
    expect(cloudLoadedScenarios[0].state.realEstate.gapFundingMode).toBe('mortgage');

    // Legacy document missing gapFundingMode falls back cleanly to 'family'
    const legacy = {
      ...DEFAULT_SIMULATOR_STATE,
      realEstate: { ...DEFAULT_SIMULATOR_STATE.realEstate },
    } as Record<string, unknown>;
    delete (legacy.realEstate as Record<string, unknown>).gapFundingMode;
    expect(mergeWithDefaults(legacy).realEstate.gapFundingMode).toBe('family');

    // Invalid/corrupted gapFundingMode falls back cleanly to 'family'
    const corruptedMode = {
      ...DEFAULT_SIMULATOR_STATE,
      realEstate: {
        ...DEFAULT_SIMULATOR_STATE.realEstate,
        gapFundingMode: 'invalid_mode' as unknown as 'family',
      },
    };
    expect(mergeWithDefaults(corruptedMode).realEstate.gapFundingMode).toBe('family');
  });
});

