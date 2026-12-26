import { describe, it, expect } from 'vitest';
import {
  auth,
  db,
  getFirebaseConfigFromEnv,
  googleProvider,
  isFirebaseConfigured,
  mapFirebaseAuthError,
} from '../../lib/firebase';
import {
  hasNonDefaultLocalState,
  mergeLocalAndCloudScenarios,
} from '../../lib/firestoreSync';
import { mergeWithDefaults } from '../../hooks/useSimulatorStorage';
import {
  DEFAULT_GLOBAL_SETTINGS,
  DEFAULT_SIMULATOR_STATE,
  SavedScenario,
  SimulatorState,
} from '../../types/simulator';
import { calculateRealEstate } from '../mortgageEngine';
import { calculateCapitalMarket } from '../investmentEngine';
import { calculateComparison } from '../comparisonEngine';

describe('Firebase Safe Initialization, Migration & SSOT Hydration Tests', () => {
  it('falls back gracefully to guest mode when VITE_FIREBASE_* env vars are absent', () => {
    expect(isFirebaseConfigured).toBe(false);
    expect(auth).toBeNull();
    expect(db).toBeNull();
    expect(googleProvider).toBeNull();

    // Missing or partially populated env objects strictly return null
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

  it('maps Firebase Auth errors to clear Hebrew user messages and silences manual popup close', () => {
    expect(mapFirebaseAuthError({ code: 'auth/unauthorized-domain' })).toBe(
      'הדומיין לא מאושר בהגדרות Firebase'
    );
    expect(mapFirebaseAuthError({ code: 'auth/popup-closed-by-user' })).toBeNull();
    expect(mapFirebaseAuthError({ code: 'auth/network-request-failed' })).toContain('שגיאת רשת');
    expect(mapFirebaseAuthError(new Error('unknown'))).toContain('שגיאה בהתחברות');
  });

  it('detects non-default guest state accurately for first-login migration prompts', () => {
    expect(hasNonDefaultLocalState(DEFAULT_SIMULATOR_STATE, mergeWithDefaults)).toBe(false);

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
    // Cloud version wins on ID collision
    const shared = merged.find((s) => s.id === 'shared-1');
    expect(shared?.name).toBe('מערבא ענן');
    expect(shared?.state.realEstate.contractPrice).toBe(2_050_000);
    // Local-only scenario is queued for upload and sorted newest-first
    expect(localOnlyToUpload.map((s) => s.id)).toEqual(['local-only-2']);
    expect(merged[0].id).toBe('local-only-2');
  });

  it('hydrates partial/legacy cloud state via mergeWithDefaults without corrupting SSOT math', () => {
    const partialCloudPayload = {
      realEstate: {
        contractPrice: 2_100_000,
        expectedRent: 6_200,
      },
      investment: {
        riskProfile: 'msciWorld' as never, // legacy v1 risk profile ID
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
});
