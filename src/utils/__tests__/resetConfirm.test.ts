import { describe, it, expect, vi } from 'vitest';
import type { Firestore } from 'firebase/firestore';

const mockSetDoc = vi.fn();
const mockGetDoc = vi.fn();
const mockDoc = vi.fn((_db: unknown, ...segments: string[]) => ({ path: segments.join('/') }));
const mockServerTimestamp = vi.fn(() => ({ __serverTimestamp: true }));

vi.mock('firebase/firestore', () => ({
  doc: (...args: unknown[]) => mockDoc(args[0], ...(args.slice(1) as string[])),
  getDoc: (...args: unknown[]) => mockGetDoc(...args),
  setDoc: (...args: unknown[]) => mockSetDoc(...args),
  collection: vi.fn(),
  getDocs: vi.fn(),
  deleteDoc: vi.fn(),
  serverTimestamp: () => mockServerTimestamp(),
}));

import {
  DEFAULT_REAL_ESTATE_INPUTS,
  DEFAULT_SIMULATOR_STATE,
  SavedScenario,
  SimulatorState,
} from '../../types/simulator';
import { mergeWithDefaults } from '../../hooks/useSimulatorStorage';
import { saveCloudState } from '../../lib/firestoreSync';

/**
 * Simulates the Reset Confirmation Modal flow:
 * - Opening the modal does NOT alter state, scenarios, or Firestore.
 * - Canceling ("לא" / Escape / backdrop click) leaves state, scenarios, and Firestore untouched.
 * - Confirming ("כן") resets all canonical SSOT fields (including 4.7% mortgage rate & 5 apartment specs),
 *   preserves saved scenarios, and immediately persists to Firestore.
 */
describe('Main Reset-to-Default Confirmation Flow & Persistence', () => {
  it('leaves state, saved scenarios, and Firestore untouched on open/cancel ("לא" or Escape), and resets + persists on confirm ("כן")', async () => {
    const fakeDb = {} as Firestore;
    const uid = 'uid-confirm-reset';
    mockSetDoc.mockReset();
    mockSetDoc.mockResolvedValue(undefined);

    let isModalOpen = false;
    let activeState: SimulatorState = {
      ...DEFAULT_SIMULATOR_STATE,
      showRealValues: true,
      comparisonMode: 'custom',
      realEstate: {
        ...DEFAULT_REAL_ESTATE_INPUTS,
        contractPrice: 2_250_000,
        annualInterestRate: 5.9,
        apartmentRooms: 3,
        apartmentBuiltSqm: 85,
        apartmentHasStorage: false,
      },
      investment: {
        ...DEFAULT_SIMULATOR_STATE.investment,
        monthlyContribution: 4_500,
        expectedAnnualReturn: 10.5,
      },
    };
    const savedScenarios: SavedScenario[] = [
      {
        id: 'scen-1',
        name: 'תרחיש שמור שלי',
        savedAt: '2026-12-26T10:00:00.000Z',
        state: activeState,
      },
    ];

    const openResetModal = () => {
      isModalOpen = true;
    };
    const cancelResetModal = () => {
      isModalOpen = false;
    };
    const confirmResetModal = async () => {
      isModalOpen = false;
      activeState = mergeWithDefaults(null);
      await saveCloudState(fakeDb, uid, activeState, 'תרחיש בסיס (מערבא)');
    };

    // 1. Clicking "איפוס לברירת מחדל" opens modal WITHOUT resetting state or writing to Firestore
    openResetModal();
    expect(isModalOpen).toBe(true);
    expect(activeState.realEstate.annualInterestRate).toBe(5.9);
    expect(activeState.realEstate.contractPrice).toBe(2_250_000);
    expect(mockSetDoc).not.toHaveBeenCalled();

    // 2. Clicking "לא" / Escape closes modal with ZERO changes
    cancelResetModal();
    expect(isModalOpen).toBe(false);
    expect(activeState.realEstate.annualInterestRate).toBe(5.9);
    expect(activeState.realEstate.apartmentRooms).toBe(3);
    expect(activeState.investment.monthlyContribution).toBe(4_500);
    expect(savedScenarios).toHaveLength(1);
    expect(mockSetDoc).not.toHaveBeenCalled();

    // 3. Re-open & click "כן" -> resets all canonical SSOT fields (incl. 4.7% & specs), keeps scenarios, saves to Firestore
    openResetModal();
    await confirmResetModal();
    expect(isModalOpen).toBe(false);
    expect(activeState.realEstate.annualInterestRate).toBe(4.7);
    expect(activeState.realEstate.contractPrice).toBe(1_800_000);
    expect(activeState.realEstate.apartmentRooms).toBe(5);
    expect(activeState.realEstate.apartmentBuiltSqm).toBe(125);
    expect(activeState.realEstate.apartmentHasStorage).toBe(true);
    expect(activeState.investment.monthlyContribution).toBe(2_500);
    expect(activeState.showRealValues).toBe(false);
    expect(activeState.comparisonMode).toBe('mirror');
    expect(savedScenarios).toHaveLength(1);
    expect(savedScenarios[0].name).toBe('תרחיש שמור שלי');

    expect(mockSetDoc).toHaveBeenCalledTimes(1);
    const [refArg, payloadArg] = mockSetDoc.mock.calls[0];
    expect(refArg.path).toBe(`users/${uid}/state/current`);
    expect(payloadArg.state.realEstate.annualInterestRate).toBe(4.7);
  });
});
