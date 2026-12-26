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
  DEFAULT_APARTMENT_SPECS_2026,
  NEIGHBORHOOD_BENCHMARKS_2026,
} from '../../config/israeliBenchmarks';
import {
  DEFAULT_GLOBAL_SETTINGS,
  DEFAULT_INVESTMENT_INPUTS,
  DEFAULT_REAL_ESTATE_INPUTS,
  DEFAULT_SIMULATOR_STATE,
  SimulatorState,
} from '../../types/simulator';
import { calculateNeighborhoodBenchmark } from '../neighborhoodBenchmark';
import { calculateRealEstate } from '../mortgageEngine';
import { calculateCapitalMarket } from '../investmentEngine';
import { calculateComparison } from '../comparisonEngine';
import { mergeWithDefaults } from '../../hooks/useSimulatorStorage';
import { loadCloudState, saveCloudState } from '../../lib/firestoreSync';

describe('Parametric Neighborhood Benchmark Engine (Dec 2026 Carmi Gat & HaPrachim)', () => {
  it('computes exact verified Dec 2026 numbers for default 5-room 125m² + 15m² balcony + 1 parking + storage', () => {
    const res = calculateNeighborhoodBenchmark({
      rooms: DEFAULT_APARTMENT_SPECS_2026.apartmentRooms,
      builtSqm: DEFAULT_APARTMENT_SPECS_2026.apartmentBuiltSqm,
      balconySqm: DEFAULT_APARTMENT_SPECS_2026.apartmentBalconySqm,
      parkingSpots: DEFAULT_APARTMENT_SPECS_2026.apartmentParkingSpots,
      hasStorage: DEFAULT_APARTMENT_SPECS_2026.apartmentHasStorage,
    });

    // Carmi Gat
    expect(res.carmiGat.saleMid).toBe(2_300_000);
    expect(res.carmiGat.saleRange).toEqual([2_160_000, 2_415_000]);
    expect(res.carmiGat.rentMid).toBe(5_750);
    expect(res.carmiGat.rentRange).toEqual([5_350, 6_150]);

    // HaPrachim Modern (2015+)
    expect(res.haPrachimModern.saleMid).toBe(2_390_000);
    expect(res.haPrachimModern.saleRange).toEqual([2_245_000, 2_510_000]);
    expect(res.haPrachimModern.rentMid).toBe(5_850);
    expect(res.haPrachimModern.rentRange).toEqual([5_400, 6_250]);

    // Combined 50/50
    expect(res.combinedSaleMid).toBe(2_345_000);
    expect(res.combinedSaleRange).toEqual([2_205_000, 2_460_000]);
    expect(res.combinedRentMid).toBe(5_800);
    expect(res.combinedRentRange).toEqual([5_400, 6_200]);
    expect(res.impliedGrossYieldPct).toBeCloseTo(2.968, 2);
  });

  it('interpolates half-rooms (3.5, 4.5, 5.5) linearly and scales monotonically across all room tiers', () => {
    const roomsList = [3, 3.5, 4, 4.5, 5, 5.5, 6];
    const results = roomsList.map((r, idx) =>
      calculateNeighborhoodBenchmark({
        rooms: r,
        builtSqm: 85 + idx * 12,
        balconySqm: 12,
        parkingSpots: 1,
        hasStorage: true,
      })
    );

    // Linear interpolation check on per-m² rate at 3.5 rooms
    const r3 = NEIGHBORHOOD_BENCHMARKS_2026.carmiGat.salePerBuiltSqmByRooms[3];
    const r4 = NEIGHBORHOOD_BENCHMARKS_2026.carmiGat.salePerBuiltSqmByRooms[4];
    expect(results[1].carmiGat.salePerBuiltSqm).toBeCloseTo((r3 + r4) / 2, 4);

    // Strictly monotonic combined sale & rent as size + rooms grow together
    for (let i = 1; i < results.length; i++) {
      expect(results[i].combinedSaleMid).toBeGreaterThan(results[i - 1].combinedSaleMid);
      expect(results[i].combinedRentMid).toBeGreaterThan(results[i - 1].combinedRentMid);
    }
  });

  it('applies exact parking (0/1/2), storage (50,000 ILS spread), and clamped balcony adjustments', () => {
    const p0 = calculateNeighborhoodBenchmark({
      rooms: 4,
      builtSqm: 105,
      balconySqm: 12,
      parkingSpots: 0,
      hasStorage: false,
    });
    const p1 = calculateNeighborhoodBenchmark({
      rooms: 4,
      builtSqm: 105,
      balconySqm: 12,
      parkingSpots: 1,
      hasStorage: false,
    });
    const p2 = calculateNeighborhoodBenchmark({
      rooms: 4,
      builtSqm: 105,
      balconySqm: 12,
      parkingSpots: 2,
      hasStorage: false,
    });
    const p1WithStorage = calculateNeighborhoodBenchmark({
      rooms: 4,
      builtSqm: 105,
      balconySqm: 12,
      parkingSpots: 1,
      hasStorage: true,
    });

    // Parking deltas: -70K (0) vs 0 (1) vs +60K (2)
    expect(p1.carmiGat.rawSale - p0.carmiGat.rawSale).toBe(70_000);
    expect(p2.carmiGat.rawSale - p1.carmiGat.rawSale).toBe(60_000);
    expect(p1.carmiGat.rawRent - p0.carmiGat.rawRent).toBe(250);
    expect(p2.carmiGat.rawRent - p1.carmiGat.rawRent).toBe(200);

    // Storage spread: exactly 50,000 ILS sale & 200 ILS/mo rent
    expect(p1WithStorage.carmiGat.rawSale - p1.carmiGat.rawSale).toBe(50_000);
    expect(p1WithStorage.carmiGat.rawRent - p1.carmiGat.rawRent).toBe(200);

    // Balcony variations (0, 12, 15, 30, 80) — rent adjustment clamped at +30 m² delta (+450 ILS)
    const b0 = calculateNeighborhoodBenchmark({ rooms: 5, builtSqm: 125, balconySqm: 0, parkingSpots: 1, hasStorage: true });
    const b12 = calculateNeighborhoodBenchmark({ rooms: 5, builtSqm: 125, balconySqm: 12, parkingSpots: 1, hasStorage: true });
    const b42 = calculateNeighborhoodBenchmark({ rooms: 5, builtSqm: 125, balconySqm: 42, parkingSpots: 1, hasStorage: true });
    const b80 = calculateNeighborhoodBenchmark({ rooms: 5, builtSqm: 125, balconySqm: 80, parkingSpots: 1, hasStorage: true });

    expect(b0.carmiGat.balconyRentAdj).toBe(-180); // -12 * 15
    expect(b12.carmiGat.balconyRentAdj).toBe(0);
    expect(b42.carmiGat.balconyRentAdj).toBe(450); // +30 * 15
    expect(b80.carmiGat.balconyRentAdj).toBe(450); // clamped at +30
    expect(b80.carmiGat.balconySaleAdj).toBeGreaterThan(b42.carmiGat.balconySaleAdj);
  });

  it('ISOLATION GUARANTEE: changing any of the 5 apartment specs produces 0 ILS change in Tab 1, Tab 2, or Tab 3 until explicitly applied', () => {
    const baseRe = calculateRealEstate(DEFAULT_REAL_ESTATE_INPUTS, DEFAULT_GLOBAL_SETTINGS);
    const baseInv = calculateCapitalMarket(DEFAULT_INVESTMENT_INPUTS, DEFAULT_GLOBAL_SETTINGS);
    const baseCompMirror = calculateComparison(
      baseRe,
      baseInv,
      DEFAULT_REAL_ESTATE_INPUTS,
      DEFAULT_INVESTMENT_INPUTS,
      'mirror',
      DEFAULT_GLOBAL_SETTINGS
    );

    const modifiedSpecsInputs = {
      ...DEFAULT_REAL_ESTATE_INPUTS,
      apartmentRooms: 3,
      apartmentBuiltSqm: 85,
      apartmentBalconySqm: 40,
      apartmentParkingSpots: 2,
      apartmentHasStorage: false,
    };

    const modRe = calculateRealEstate(modifiedSpecsInputs, DEFAULT_GLOBAL_SETTINGS);
    const modCompMirror = calculateComparison(
      modRe,
      baseInv,
      modifiedSpecsInputs,
      DEFAULT_INVESTMENT_INPUTS,
      'mirror',
      DEFAULT_GLOBAL_SETTINGS
    );

    expect(modRe.netProfit).toBe(baseRe.netProfit);
    expect(modRe.netProfitReal).toBe(baseRe.netProfitReal);
    expect(modRe.expectedSalePrice).toBe(baseRe.expectedSalePrice);
    expect(modRe.fullMonthlyMortgagePayment).toBe(baseRe.fullMonthlyMortgagePayment);
    expect(modCompMirror.realEstateNetProfit).toBe(baseCompMirror.realEstateNetProfit);
    expect(modCompMirror.capitalMarketNetProfit).toBe(baseCompMirror.capitalMarketNetProfit);
  });

  it('round-trips the 5 apartment spec fields through Firestore and safely falls back on legacy cloud docs', async () => {
    const fakeDb = {} as Firestore;
    const uid = 'uid-specs-test';
    mockSetDoc.mockReset();
    mockSetDoc.mockResolvedValue(undefined);

    const customState: SimulatorState = {
      ...DEFAULT_SIMULATOR_STATE,
      realEstate: {
        ...DEFAULT_SIMULATOR_STATE.realEstate,
        apartmentRooms: 4.5,
        apartmentBuiltSqm: 114,
        apartmentBalconySqm: 22,
        apartmentParkingSpots: 2,
        apartmentHasStorage: false,
      },
    };

    await saveCloudState(fakeDb, uid, customState, 'מפרט מותאם');
    const savedPayload = mockSetDoc.mock.calls[0][1];
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({ state: savedPayload.state, activeScenarioName: savedPayload.activeScenarioName }),
    });

    const loaded = await loadCloudState(fakeDb, uid, mergeWithDefaults);
    expect(loaded.state?.realEstate.apartmentRooms).toBe(4.5);
    expect(loaded.state?.realEstate.apartmentBuiltSqm).toBe(114);
    expect(loaded.state?.realEstate.apartmentBalconySqm).toBe(22);
    expect(loaded.state?.realEstate.apartmentParkingSpots).toBe(2);
    expect(loaded.state?.realEstate.apartmentHasStorage).toBe(false);

    // Backward compatibility: legacy cloud doc missing all 5 apartment spec fields
    const legacyHydrated = mergeWithDefaults({
      realEstate: {
        contractPrice: 1_950_000,
      },
    } as unknown as Partial<SimulatorState>);
    expect(legacyHydrated.realEstate.contractPrice).toBe(1_950_000);
    expect(legacyHydrated.realEstate.apartmentRooms).toBe(5);
    expect(legacyHydrated.realEstate.apartmentBuiltSqm).toBe(125);
    expect(legacyHydrated.realEstate.apartmentBalconySqm).toBe(15);
    expect(legacyHydrated.realEstate.apartmentParkingSpots).toBe(1);
    expect(legacyHydrated.realEstate.apartmentHasStorage).toBe(true);
  });
});
