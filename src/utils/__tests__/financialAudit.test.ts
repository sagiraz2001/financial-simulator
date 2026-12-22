import { describe, it, expect } from 'vitest';
import {
  DEFAULT_CONTRACT_MILESTONES,
  DEFAULT_INVESTMENT_INPUTS,
  DEFAULT_REAL_ESTATE_INPUTS,
  RISK_PROFILES,
} from '../../types/simulator';
import {
  calcSpitzerPMT,
  simulateHoldVsSell,
  simulateRealEstate,
} from '../mortgageEngine';
import {
  buildInvestmentDepositsSeries,
  simulateCashFlowPortfolio,
  simulateInvestment,
} from '../investmentEngine';
import {
  extractRealEstateOutOfPocketSeries,
  simulateComparison,
} from '../comparisonEngine';

describe('Financial Math Audit — Golden Reference Suite', () => {
  describe('1. Spitzer Mortgage Exactness', () => {
    it('computes 1,500,000 ILS, 4.7%, 30y (360m) No Grace payment within ±5 ILS of 7,780 ILS', () => {
      const pmt = calcSpitzerPMT(1_500_000, 0.047 / 12, 360);
      expect(Math.abs(pmt - 7780)).toBeLessThanOrEqual(5);

      const res = simulateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        scheduleMode: 'even',
        graceMode: 'none',
        gradualDrawdown: false,
      });
      expect(Math.abs(res.fullMonthlyMortgagePayment - 7780)).toBeLessThanOrEqual(5);
    });

    it('computes 1,500,000 ILS, 4.7%, 30y with 36m Partial Grace (324m remaining) within ±5 ILS of 8,180 ILS', () => {
      const res = simulateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        scheduleMode: 'even',
        graceMode: 'partial',
        constructionMonths: 36,
      });
      expect(Math.abs(res.fullMonthlyMortgagePayment - 8180)).toBeLessThanOrEqual(5);
    });

    it('increases post-construction balance strictly above 1,500,000 ILS under Full Grace due to capitalized interest', () => {
      const res = simulateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        graceMode: 'full',
      });
      const endOfConstructionRow = res.rows[res.effectiveConstructionMonths - 1];
      expect(endOfConstructionRow.remainingBalance).toBeGreaterThan(1_500_000);
      expect(res.fullMonthlyMortgagePayment).toBeGreaterThan(8180);
    });
  });

  describe('2. Compound Interest & Israeli Tax Exactness (Golden Values)', () => {
    const baseInputs = {
      ...DEFAULT_INVESTMENT_INPUTS,
      initialLumpSum: 100_000,
      monthlyContribution: 0,
      depositStepUps: [],
      annualEscalatorPercent: 0,
      futureStepUpAmount: 0,
      horizonYears: 10,
      expectedAnnualReturn: 8.0,
      annualManagementFee: 0,
      depositFee: 0,
      annualInflation: 2.5,
    };

    it('matches exact 10-year gross balance (~215,892 ILS) and 25% Real Tax (~21,971 ILS -> Net ~193,921 ILS)', () => {
      const res = simulateInvestment({ ...baseInputs, taxTrack: 'real25' });
      expect(Math.abs(res.grossFinalBalance - 215_892)).toBeLessThanOrEqual(10);
      expect(Math.abs(res.indexedCostBasis - 128_008)).toBeLessThanOrEqual(10);
      expect(Math.abs(res.estimatedTaxAtExit - 21_971)).toBeLessThanOrEqual(10);
      expect(Math.abs(res.netFinalBalanceNominal - 193_921)).toBeLessThanOrEqual(10);
      const expectedReal = res.netFinalBalanceNominal / Math.pow(1.025, 10);
      expect(Math.abs(res.netFinalBalanceReal - expectedReal)).toBeLessThanOrEqual(1);
    });

    it('matches exact 15% Nominal Tax (~17,384 ILS -> Net ~198,509 ILS)', () => {
      const res = simulateInvestment({ ...baseInputs, taxTrack: 'nominal15' });
      expect(Math.abs(res.estimatedTaxAtExit - 17_384)).toBeLessThanOrEqual(10);
      expect(Math.abs(res.netFinalBalanceNominal - 198_509)).toBeLessThanOrEqual(10);
    });

    it('computes 0 ILS tax and Net === Gross (~215,892 ILS) for 0% Exempt (Hishtalmut)', () => {
      const res = simulateInvestment({ ...baseInputs, taxTrack: 'exempt' });
      expect(res.estimatedTaxAtExit).toBe(0);
      expect(res.netFinalBalanceNominal).toBeCloseTo(res.grossFinalBalance, 6);
      expect(Math.abs(res.netFinalBalanceNominal - 215_892)).toBeLessThanOrEqual(10);
    });

    it('returns strictly 0 ILS tax when 2.0% return < 3.0% inflation over 5 years under 25% Real Tax', () => {
      const res = simulateInvestment({
        ...baseInputs,
        horizonYears: 5,
        expectedAnnualReturn: 2.0,
        annualInflation: 3.0,
        taxTrack: 'real25',
      });
      expect(res.estimatedTaxAtExit).toBe(0);
      expect(res.netFinalBalanceNominal).toBeCloseTo(res.grossFinalBalance, 6);
    });
  });

  describe('3. Tab 2 Multi-Period Deposit Increases, Annual Escalator & Per-Deposit CPI Indexing', () => {
    it('indexes each monthly deposit individually by holding duration', () => {
      const res = simulateInvestment({
        ...DEFAULT_INVESTMENT_INPUTS,
        initialLumpSum: 0,
        monthlyContribution: 2_500,
        depositStepUps: [],
        annualEscalatorPercent: 0,
        horizonYears: 6,
        expectedAnnualReturn: 8.0,
        annualManagementFee: 0,
        depositFee: 0,
        annualInflation: 2.5,
        taxTrack: 'real25',
      });
      const totalDeposited = 180_000;
      const upperBoundFull6Years = totalDeposited * Math.pow(1.025, 6);
      expect(res.totalDeposited).toBe(totalDeposited);
      expect(res.indexedCostBasis).toBeGreaterThan(totalDeposited);
      expect(res.indexedCostBasis).toBeLessThan(upperBoundFull6Years);
    });

    it('applies multi-step (+₪ and =₪) rules and annual % escalator accurately with strictly positive impact vs baseline', () => {
      const baseline = simulateInvestment({
        ...DEFAULT_INVESTMENT_INPUTS,
        initialLumpSum: 100_000,
        monthlyContribution: 2_000,
        depositStepUps: [],
        annualEscalatorPercent: 0,
        horizonYears: 6,
      });

      const stepped = simulateInvestment({
        ...DEFAULT_INVESTMENT_INPUTS,
        initialLumpSum: 100_000,
        monthlyContribution: 2_000,
        depositStepUps: [
          { id: 's1', timingType: 'year', timingValue: 2, mode: 'add', amount: 1_000 }, // month 13 -> 3,000
          { id: 's2', timingType: 'month', timingValue: 37, mode: 'set', amount: 5_000 }, // year 4 -> 5,000
        ],
        annualEscalatorPercent: 5,
        horizonYears: 6,
      });

      expect(stepped.increaseImpact.hasIncreases).toBe(true);
      expect(stepped.increaseImpact.extraDeposited).toBeGreaterThan(0);
      expect(stepped.increaseImpact.extraNetProfit).toBeGreaterThan(0);
      expect(stepped.increaseImpact.totalExtraWealth).toBeCloseTo(
        stepped.netFinalBalanceNominal - baseline.netFinalBalanceNominal,
        2
      );
      expect(stepped.increaseImpact.stepUpYears).toEqual([2, 4]);
      expect(stepped.indexedCostBasis).toBeGreaterThan(stepped.totalDeposited);
    });
  });

  describe('4. Tab 1 Contractual Schedule, Handover Softness & Hold-vs-Sell Engine', () => {
    it('ensures total contractual milestone percentages sum to 100%, enforces equity waterfall & Madad rules', () => {
      const sum = DEFAULT_CONTRACT_MILESTONES.reduce((acc, m) => acc + m.percentage, 0);
      expect(sum).toBe(100);

      const resExact20 = simulateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        initialEquity: 360_000,
        mortgageAmount: 1_440_000,
      });
      expect(resExact20.upfrontEquityGap).toBe(0);
      expect(resExact20.computedMilestones[0].madadCost).toBe(0);
      expect(resExact20.computedMilestones[1].madadCost).toBe(0);
      expect(resExact20.firstDrawdownDateYM).toBe('2027-07');

      const resGap = simulateRealEstate(DEFAULT_REAL_ESTATE_INPUTS);
      expect(resGap.upfrontEquityGap).toBe(60_000);
      expect(resGap.totalAutoMadad).toBeGreaterThan(25_000);
    });

    it('models Ma\'arava handover softness accurately (reduces first-24m rent & net profit cleanly)', () => {
      const normal = simulateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        handoverSoftnessEnabled: false,
      });
      const soft = simulateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        handoverSoftnessEnabled: true,
        handoverSoftnessDiscountPercent: 15,
        handoverSoftnessExtraVacantMonths: 1,
      });

      expect(soft.handoverSoftnessProfitImpact).toBeGreaterThan(15_000);
      expect(normal.netProfit - soft.netProfit).toBeCloseTo(soft.handoverSoftnessProfitImpact, 1);
      expect(Number.isFinite(soft.annualizedIrrPercent)).toBe(true);
    });

    it('simulates Hold vs. Sell (10y/15y/20y/30y) with continuity at Legal Exit and detects Cash-Flow Crossover year', () => {
      const reSummary = simulateRealEstate(DEFAULT_REAL_ESTATE_INPUTS);
      const hold = simulateHoldVsSell(
        DEFAULT_REAL_ESTATE_INPUTS,
        reSummary,
        DEFAULT_INVESTMENT_INPUTS
      );

      expect(hold.rows.length).toBe(5); // exit, 10y, 15y, 20y, 30y
      // Continuity at Legal Exit: hold === sell === reSummary.netProfit
      expect(hold.rows[0].cumulativeHoldNetProfit).toBeCloseTo(reSummary.netProfit, 1);
      expect(hold.rows[0].sellAndInvestNetProfit).toBeCloseTo(reSummary.netProfit, 1);
      // Mortgage declines to 0 by 30y
      expect(hold.rows[4].remainingMortgage).toBeCloseTo(0, 1);
      // Cash-flow crossover detected cleanly with 2.5% annual rent growth
      expect(hold.cashFlowCrossoverYear).not.toBeNull();
      expect(hold.cashFlowCrossoverYear!).toBeGreaterThan(2029);
      expect(hold.cashFlowCrossoverYear!).toBeLessThanOrEqual(2059);
    });
  });

  describe('5. Tab 3 Dedicated Bug-Hunt Verification (Mirror Parity, Custom Step-Ups, Break-Even & 3x3 Matrix)', () => {
    it('enforces Mirror Mode exact cash-outflow parity (±1 ILS) across all grace modes, Cash Cushion, and Handover Softness', () => {
      const variants = [
        { ...DEFAULT_REAL_ESTATE_INPUTS, graceMode: 'none' as const },
        { ...DEFAULT_REAL_ESTATE_INPUTS, graceMode: 'partial' as const },
        { ...DEFAULT_REAL_ESTATE_INPUTS, graceMode: 'full' as const },
        { ...DEFAULT_REAL_ESTATE_INPUTS, graceMode: 'partial' as const, cashCushion: 30_000 },
        { ...DEFAULT_REAL_ESTATE_INPUTS, handoverSoftnessEnabled: true },
      ];

      const invSummary = simulateInvestment(DEFAULT_INVESTMENT_INPUTS);
      for (const reIn of variants) {
        const reSim = simulateRealEstate(reIn);
        const comp = simulateComparison(reIn, reSim, DEFAULT_INVESTMENT_INPUTS, invSummary, 'mirror');
        expect(
          Math.abs(comp.capitalMarketOutOfPocket - comp.realEstateOutOfPocket)
        ).toBeLessThanOrEqual(1);
        expect(Number.isFinite(comp.realEstateIrr)).toBe(true);
        expect(Number.isFinite(comp.capitalMarketIrr)).toBe(true);
      }
    });

    it('syncs Tab 3 Custom Mode accurately with Tab 2 multi-period deposit step-ups and annual escalator', () => {
      const steppedInv = {
        ...DEFAULT_INVESTMENT_INPUTS,
        depositStepUps: [
          { id: 'u1', timingType: 'year' as const, timingValue: 2, mode: 'add' as const, amount: 1_500 },
        ],
        annualEscalatorPercent: 4,
      };
      const reSim = simulateRealEstate(DEFAULT_REAL_ESTATE_INPUTS);
      const invSim = simulateInvestment(steppedInv);
      const comp = simulateComparison(DEFAULT_REAL_ESTATE_INPUTS, reSim, steppedInv, invSim, 'custom');

      expect(comp.capitalMarketOutOfPocket).toBeCloseTo(invSim.totalDeposited, 1);
      expect(comp.capitalMarketNetProfit).toBeCloseTo(invSim.netProfitNominal, 1);
      expect(comp.capitalMarketExitValue).toBeCloseTo(invSim.netFinalBalanceNominal, 1);
    });

    it('verifies Break-Even Stock Return round-trip accuracy (≤ 50 ILS) and 3x3 Sensitivity Matrix center-cell exact parity (±1 ILS)', () => {
      const reSim = simulateRealEstate(DEFAULT_REAL_ESTATE_INPUTS);
      const invSim = simulateInvestment(DEFAULT_INVESTMENT_INPUTS);
      const comp = simulateComparison(
        DEFAULT_REAL_ESTATE_INPUTS,
        reSim,
        DEFAULT_INVESTMENT_INPUTS,
        invSim,
        'mirror'
      );

      // Round-trip Break-Even check
      expect(comp.breakEvenStockReturn).not.toBeNull();
      const deposits = extractRealEstateOutOfPocketSeries(reSim);
      const checkRes = simulateCashFlowPortfolio(
        deposits,
        comp.breakEvenStockReturn!,
        DEFAULT_INVESTMENT_INPUTS.annualManagementFee,
        DEFAULT_INVESTMENT_INPUTS.depositFee,
        DEFAULT_INVESTMENT_INPUTS.taxTrack,
        DEFAULT_INVESTMENT_INPUTS.annualInflation
      );
      const marketProfitAtBreakEven = checkRes.netFinalBalanceNominal - checkRes.totalDeposited;
      expect(Math.abs(reSim.netProfit - marketProfitAtBreakEven)).toBeLessThanOrEqual(50);

      // 3x3 Sensitivity Matrix center cell [1][1] MUST equal main verdict gap within ±1 ILS
      const centerCell = comp.sensitivityMatrix[1][1];
      expect(Math.abs(centerCell.realEstateProfit - comp.realEstateNetProfit)).toBeLessThanOrEqual(1);
      expect(Math.abs(centerCell.stockProfit - comp.capitalMarketNetProfit)).toBeLessThanOrEqual(1);
      expect(Math.abs(Math.abs(centerCell.difference) - comp.profitGap)).toBeLessThanOrEqual(1);
    });

    it('verifies Custom Mode Break-Even round-trip with multi-step deposits and 9 Israeli tracks', () => {
      const steppedInv = {
        ...DEFAULT_INVESTMENT_INPUTS,
        depositStepUps: [
          { id: 'u2', timingType: 'year' as const, timingValue: 3, mode: 'set' as const, amount: 4_500 },
        ],
      };
      const reSim = simulateRealEstate(DEFAULT_REAL_ESTATE_INPUTS);
      const invSim = simulateInvestment(steppedInv);
      const comp = simulateComparison(DEFAULT_REAL_ESTATE_INPUTS, reSim, steppedInv, invSim, 'custom');

      if (comp.breakEvenStockReturn !== null) {
        const { deposits } = buildInvestmentDepositsSeries(steppedInv);
        const checkRes = simulateCashFlowPortfolio(
          deposits,
          comp.breakEvenStockReturn,
          steppedInv.annualManagementFee,
          steppedInv.depositFee,
          steppedInv.taxTrack,
          steppedInv.annualInflation
        );
        const profit = checkRes.netFinalBalanceNominal - checkRes.totalDeposited;
        expect(Math.abs(reSim.netProfit - profit)).toBeLessThanOrEqual(50);
      }

      expect(RISK_PROFILES.length).toBe(9);
      expect(RISK_PROFILES.find((p) => p.id === 'generalEquity')?.label).toBe('מסלול מניות כללי');
    });
  });
});
