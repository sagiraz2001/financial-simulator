import {
  DEFAULT_APARTMENT_SPECS_2026,
  NEIGHBORHOOD_BENCHMARKS_2026,
} from '../config/israeliBenchmarks';

export interface ApartmentSpecsInput {
  rooms?: number;
  builtSqm?: number;
  balconySqm?: number;
  parkingSpots?: number;
  hasStorage?: boolean;
}

export interface NeighborhoodValuation {
  id: 'carmiGat' | 'haPrachimModern';
  nameHe: string;
  salePerBuiltSqm: number;
  rentPerBuiltSqm: number;
  baseSale: number;
  balconySaleAdj: number;
  parkingSaleAdj: number;
  storageSaleAdj: number;
  rawSale: number;
  saleMid: number;
  saleRange: [number, number];
  baseRent: number;
  balconyRentAdj: number;
  parkingRentAdj: number;
  storageRentAdj: number;
  rawRent: number;
  rentMid: number;
  rentRange: [number, number];
}

export interface NeighborhoodBenchmarkResult {
  normalizedSpecs: {
    rooms: number;
    builtSqm: number;
    balconySqm: number;
    parkingSpots: 0 | 1 | 2;
    hasStorage: boolean;
  };
  carmiGat: NeighborhoodValuation;
  haPrachimModern: NeighborhoodValuation;
  combinedSaleMid: number;
  combinedSaleRange: [number, number];
  combinedRentMid: number;
  combinedRentRange: [number, number];
  impliedGrossYieldPct: number;
  combinedBreakdown: {
    avgSalePerBuiltSqm: number;
    avgBaseSale: number;
    avgBalconySaleAdj: number;
    parkingSaleAdj: number;
    storageSaleAdj: number;
    avgRentPerBuiltSqm: number;
    avgBaseRent: number;
    balconyRentAdj: number;
    parkingRentAdj: number;
    storageRentAdj: number;
  };
}

function roundToNearest(value: number, step: number): number {
  if (!Number.isFinite(value) || step <= 0) return 0;
  return Math.round(value / step) * step;
}

function interpolateRoomMetric(
  table: Record<3 | 4 | 5 | 6, number>,
  rooms: number
): number {
  const r = Math.min(6, Math.max(3, rooms));
  const lo = Math.floor(r) as 3 | 4 | 5 | 6;
  const hi = Math.ceil(r) as 3 | 4 | 5 | 6;
  if (lo === hi) return table[lo];
  const frac = r - lo;
  return table[lo] + (table[hi] - table[lo]) * frac;
}

function evaluateSingleNeighborhood(
  id: 'carmiGat' | 'haPrachimModern',
  nameHe: string,
  saleTable: Record<3 | 4 | 5 | 6, number>,
  rentTable: Record<3 | 4 | 5 | 6, number>,
  specs: NeighborhoodBenchmarkResult['normalizedSpecs']
): NeighborhoodValuation {
  const cfg = NEIGHBORHOOD_BENCHMARKS_2026;
  const adj = cfg.adjustments;

  const salePerBuiltSqm = interpolateRoomMetric(saleTable, specs.rooms);
  const rentPerBuiltSqm = interpolateRoomMetric(rentTable, specs.rooms);

  const balconyDelta = specs.balconySqm - cfg.baselineBalconySqm;

  const baseSale = specs.builtSqm * salePerBuiltSqm;
  const balconySaleAdj = balconyDelta * (salePerBuiltSqm * adj.balconySaleFactorOfBuiltSqm);
  const parkingSaleAdj = adj.parkingSaleDelta[specs.parkingSpots];
  const storageSaleAdj = specs.hasStorage ? adj.storageSaleDeltaTrue : adj.storageSaleDeltaFalse;
  const rawSale = Math.max(0, baseSale + balconySaleAdj + parkingSaleAdj + storageSaleAdj);

  const saleMid = roundToNearest(rawSale, cfg.rounding.saleStep);
  const saleRange: [number, number] = [
    roundToNearest(rawSale * cfg.rangeMultipliers.saleLow, cfg.rounding.saleStep),
    roundToNearest(rawSale * cfg.rangeMultipliers.saleHigh, cfg.rounding.saleStep),
  ];

  const baseRent = specs.builtSqm * rentPerBuiltSqm;
  const clampedBalconyDeltaForRent = Math.min(
    adj.balconyRentDeltaMax,
    Math.max(adj.balconyRentDeltaMin, balconyDelta)
  );
  const balconyRentAdj = clampedBalconyDeltaForRent * adj.balconyRentPerSqm;
  const parkingRentAdj = adj.parkingRentDelta[specs.parkingSpots];
  const storageRentAdj = specs.hasStorage ? adj.storageRentDeltaTrue : adj.storageRentDeltaFalse;
  const rawRent = Math.max(0, baseRent + balconyRentAdj + parkingRentAdj + storageRentAdj);

  const rentMid = roundToNearest(rawRent, cfg.rounding.rentStep);
  const rentRange: [number, number] = [
    roundToNearest(rawRent * cfg.rangeMultipliers.rentLow, cfg.rounding.rentStep),
    roundToNearest(rawRent * cfg.rangeMultipliers.rentHigh, cfg.rounding.rentStep),
  ];

  return {
    id,
    nameHe,
    salePerBuiltSqm,
    rentPerBuiltSqm,
    baseSale,
    balconySaleAdj,
    parkingSaleAdj,
    storageSaleAdj,
    rawSale,
    saleMid,
    saleRange,
    baseRent,
    balconyRentAdj,
    parkingRentAdj,
    storageRentAdj,
    rawRent,
    rentMid,
    rentRange,
  };
}

/**
 * Pure, deterministic Parametric Market Benchmark Engine (Dec 2026 Carmi Gat & HaPrachim Modern 2015+).
 * Strictly reference-only: never alters Tab 1/2/3 engine calculations automatically.
 */
export function calculateNeighborhoodBenchmark(
  specs: ApartmentSpecsInput
): NeighborhoodBenchmarkResult {
  const cfg = NEIGHBORHOOD_BENCHMARKS_2026;
  const rawRooms = Number.isFinite(specs.rooms) ? Number(specs.rooms) : DEFAULT_APARTMENT_SPECS_2026.apartmentRooms;
  const rawBuilt = Number.isFinite(specs.builtSqm) ? Number(specs.builtSqm) : DEFAULT_APARTMENT_SPECS_2026.apartmentBuiltSqm;
  const rawBalcony = Number.isFinite(specs.balconySqm) ? Number(specs.balconySqm) : DEFAULT_APARTMENT_SPECS_2026.apartmentBalconySqm;
  const rawParking = Number.isFinite(specs.parkingSpots) ? Math.round(Number(specs.parkingSpots)) : DEFAULT_APARTMENT_SPECS_2026.apartmentParkingSpots;

  const normalizedSpecs: NeighborhoodBenchmarkResult['normalizedSpecs'] = {
    rooms: Math.min(6, Math.max(3, Math.round(rawRooms * 2) / 2)),
    builtSqm: Math.min(220, Math.max(60, Math.round(rawBuilt))),
    balconySqm: Math.min(100, Math.max(0, Math.round(rawBalcony))),
    parkingSpots: (rawParking <= 0 ? 0 : rawParking >= 2 ? 2 : 1) as 0 | 1 | 2,
    hasStorage: typeof specs.hasStorage === 'boolean' ? specs.hasStorage : DEFAULT_APARTMENT_SPECS_2026.apartmentHasStorage,
  };

  const carmiGat = evaluateSingleNeighborhood(
    cfg.carmiGat.id,
    cfg.carmiGat.nameHe,
    cfg.carmiGat.salePerBuiltSqmByRooms,
    cfg.carmiGat.rentPerBuiltSqmByRooms,
    normalizedSpecs
  );

  const haPrachimModern = evaluateSingleNeighborhood(
    cfg.haPrachimModern.id,
    cfg.haPrachimModern.nameHe,
    cfg.haPrachimModern.salePerBuiltSqmByRooms,
    cfg.haPrachimModern.rentPerBuiltSqmByRooms,
    normalizedSpecs
  );

  const wC = cfg.carmiGat.weight;
  const wH = cfg.haPrachimModern.weight;

  const combinedRawSale = carmiGat.rawSale * wC + haPrachimModern.rawSale * wH;
  const combinedSaleMid = roundToNearest(combinedRawSale, cfg.rounding.saleStep);
  const combinedSaleRange: [number, number] = [
    roundToNearest(combinedRawSale * cfg.rangeMultipliers.saleLow, cfg.rounding.saleStep),
    roundToNearest(combinedRawSale * cfg.rangeMultipliers.saleHigh, cfg.rounding.saleStep),
  ];

  const combinedRawRent = carmiGat.rawRent * wC + haPrachimModern.rawRent * wH;
  const combinedRentMid = roundToNearest(combinedRawRent, cfg.rounding.rentStep);
  const combinedRentRange: [number, number] = [
    roundToNearest(combinedRawRent * cfg.rangeMultipliers.rentLow, cfg.rounding.rentStep),
    roundToNearest(combinedRawRent * cfg.rangeMultipliers.rentHigh, cfg.rounding.rentStep),
  ];

  const impliedGrossYieldPct =
    combinedSaleMid > 0 ? ((combinedRentMid * 12) / combinedSaleMid) * 100 : 0;

  return {
    normalizedSpecs,
    carmiGat,
    haPrachimModern,
    combinedSaleMid,
    combinedSaleRange,
    combinedRentMid,
    combinedRentRange,
    impliedGrossYieldPct,
    combinedBreakdown: {
      avgSalePerBuiltSqm: carmiGat.salePerBuiltSqm * wC + haPrachimModern.salePerBuiltSqm * wH,
      avgBaseSale: carmiGat.baseSale * wC + haPrachimModern.baseSale * wH,
      avgBalconySaleAdj: carmiGat.balconySaleAdj * wC + haPrachimModern.balconySaleAdj * wH,
      parkingSaleAdj: carmiGat.parkingSaleAdj,
      storageSaleAdj: carmiGat.storageSaleAdj,
      avgRentPerBuiltSqm: carmiGat.rentPerBuiltSqm * wC + haPrachimModern.rentPerBuiltSqm * wH,
      avgBaseRent: carmiGat.baseRent * wC + haPrachimModern.baseRent * wH,
      balconyRentAdj: carmiGat.balconyRentAdj,
      parkingRentAdj: carmiGat.parkingRentAdj,
      storageRentAdj: carmiGat.storageRentAdj,
    },
  };
}
