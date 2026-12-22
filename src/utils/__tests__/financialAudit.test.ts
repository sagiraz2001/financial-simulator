import { describe, it, expect } from 'vitest';
import {
  DEFAULT_CONTRACT_MILESTONES,
  DEFAULT_INVESTMENT_INPUTS,
  DEFAULT_REAL_ESTATE_INPUTS,
  RISK_PROFILES,
} from '../../types/simulator';
import { calcSpitzerPMT, simulateRealEstate } from '../mortgageEngine';
import { simulateInvestment } from '../investmentEngine';
import { simulateComparison } from '../comparisonEngine';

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
  });

  describe('3. Israeli Tax Edge Case (Inflation > Return)', () => {
    it('returns strictly 0 ILS tax when 2.0% return < 3.0% inflation over 5 years under 25% Real Tax', () => {
      const res = simulateInvestment({
        ...DEFAULT_INVESTMENT_INPUTS,
        initialLumpSum: 100_000,
        monthlyContribution: 0,
        futureStepUpAmount: 0,
        horizonYears: 5,
        expectedAnnualReturn: 2.0,
        annualManagementFee: 0,
        depositFee: 0,
        annualInflation: 3.0,
        taxTrack: 'real25',
      });
      expect(res.estimatedTaxAtExit).toBe(0);
      expect(res.netFinalBalanceNominal).toBeCloseTo(res.grossFinalBalance, 6);
    });
  });

  describe('4. Per-Deposit Monthly Inflation Indexing Verification', () => {
    it('indexes each monthly deposit individually by holding duration (totalDeposited < indexedBasis < totalDeposited * 1.025^6)', () => {
      const res = simulateInvestment({
        ...DEFAULT_INVESTMENT_INPUTS,
        initialLumpSum: 0,
        monthlyContribution: 2_500,
        futureStepUpAmount: 0,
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
  });

  describe('5. Exact Contractual Payment Schedule, Waterfall & Madad Rules', () => {
    it('ensures total contractual milestone percentages strictly sum to 100%', () => {
      const sum = DEFAULT_CONTRACT_MILESTONES.reduce((acc, m) => acc + m.percentage, 0);
      expect(sum).toBe(100);
      expect(DEFAULT_CONTRACT_MILESTONES.length).toBe(8);
    });

    it('allocates first 20% (7%+13%) fully to equity when equity >= 20% and flags exact gap when equity < 20%', () => {
      // Equity = 360,000 (exactly 20% of 1.8M)
      const resExact20 = simulateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        initialEquity: 360_000,
        mortgageAmount: 1_440_000,
      });
      expect(resExact20.upfrontEquityGap).toBe(0);
      expect(resExact20.computedMilestones[0].equityPortion).toBe(126_000);
      expect(resExact20.computedMilestones[0].mortgageDrawdown).toBe(0);
      expect(resExact20.computedMilestones[1].equityPortion).toBe(234_000);
      expect(resExact20.computedMilestones[1].mortgageDrawdown).toBe(0);
      expect(resExact20.firstDrawdownDateYM).toBe('2027-07');

      // Default equity = 300,000 (< 360,000) -> 60,000 gap flagged
      const resGap = simulateRealEstate(DEFAULT_REAL_ESTATE_INPUTS);
      expect(resGap.upfront20PercentRequired).toBe(360_000);
      expect(resGap.upfrontEquityGap).toBe(60_000);
      expect(resGap.computedMilestones[1].mortgageDrawdown).toBe(60_000);
    });

    it('computes strictly 0 ILS Madad for milestones 2.2.1 & 2.2.2 and 50% indexed capped at handover for 2.2.3-2.2.8', () => {
      const res = simulateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        annualMadadRate: 2.5,
        autoCalculateMadad: true,
      });
      expect(res.computedMilestones[0].madadCost).toBe(0);
      expect(res.computedMilestones[1].madadCost).toBe(0);

      for (let i = 2; i < 8; i++) {
        expect(res.computedMilestones[i].madadCost).toBeGreaterThan(0);
      }

      // Verify cap at handoverDate (if milestone date is pushed past handoverDate, Madad stays capped)
      const pushedMilestones = DEFAULT_CONTRACT_MILESTONES.map((m, idx) =>
        idx === 7 ? { ...m, dateISO: '2030-12-31' } : m
      );
      const resCapped = simulateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        contractMilestones: pushedMilestones,
        annualMadadRate: 2.5,
      });
      const resAtHandover = simulateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        contractMilestones: DEFAULT_CONTRACT_MILESTONES.map((m, idx) =>
          idx === 7 ? { ...m, dateISO: '2029-09-15' } : m
        ),
        annualMadadRate: 2.5,
      });
      expect(resCapped.computedMilestones[7].madadCost).toBeCloseTo(
        resAtHandover.computedMilestones[7].madadCost,
        4
      );
    });

    it('runs construction from Jul 2027 to Sep 2029 (~26-27 months) and preserves exact netProfit identity across all 3 grace modes', () => {
      // With 20% equity (360K), first mortgage drawdown is Jul 2027 -> handover Sep 2029
      const res20 = simulateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        initialEquity: 360_000,
        mortgageAmount: 1_440_000,
      });
      expect(res20.firstDrawdownDateYM).toBe('2027-07');
      expect(res20.keyHandoverDateYM).toBe('2029-09');
      expect(res20.effectiveConstructionMonths).toBeGreaterThanOrEqual(26);
      expect(res20.effectiveConstructionMonths).toBeLessThanOrEqual(27);

      const configs = [
        { ...DEFAULT_REAL_ESTATE_INPUTS, graceMode: 'none' as const },
        { ...DEFAULT_REAL_ESTATE_INPUTS, graceMode: 'partial' as const },
        { ...DEFAULT_REAL_ESTATE_INPUTS, graceMode: 'full' as const },
        { ...DEFAULT_REAL_ESTATE_INPUTS, graceMode: 'partial' as const, cashCushion: 30_000 },
      ];

      for (const cfg of configs) {
        const res = simulateRealEstate(cfg);
        const identityProfit =
          res.cashFromSale +
          res.totalNetRentReceived -
          (res.effectiveInitialEquity + res.effectiveAncillaryCosts + res.totalMortgageAndInsurancePaid);
        expect(Math.abs(res.netProfit - identityProfit)).toBeLessThanOrEqual(1);
      }
    });
  });

  describe('6. Mirror Comparison & Track Naming', () => {
    it('matches Tab 3 Mirror Mode totalOutOfPocket with Tab 1 and responds accurately to 0% vs 4% appreciation', () => {
      const reBase = simulateRealEstate(DEFAULT_REAL_ESTATE_INPUTS);
      const invBase = simulateInvestment(DEFAULT_INVESTMENT_INPUTS);
      const compBase = simulateComparison(
        DEFAULT_REAL_ESTATE_INPUTS,
        reBase,
        DEFAULT_INVESTMENT_INPUTS,
        invBase,
        'mirror'
      );
      expect(
        Math.abs(compBase.capitalMarketOutOfPocket - compBase.realEstateOutOfPocket)
      ).toBeLessThanOrEqual(1);

      const re0 = simulateRealEstate({ ...DEFAULT_REAL_ESTATE_INPUTS, annualAppreciation: 0 });
      const re4 = simulateRealEstate({ ...DEFAULT_REAL_ESTATE_INPUTS, annualAppreciation: 4 });
      const comp0 = simulateComparison(
        { ...DEFAULT_REAL_ESTATE_INPUTS, annualAppreciation: 0 },
        re0,
        DEFAULT_INVESTMENT_INPUTS,
        invBase,
        'mirror'
      );
      const comp4 = simulateComparison(
        { ...DEFAULT_REAL_ESTATE_INPUTS, annualAppreciation: 4 },
        re4,
        DEFAULT_INVESTMENT_INPUTS,
        invBase,
        'mirror'
      );

      expect(comp4.realEstateNetProfit).toBeGreaterThan(compBase.realEstateNetProfit);
      expect(compBase.realEstateNetProfit).toBeGreaterThan(comp0.realEstateNetProfit);
    });

    it('includes all 9 Israeli investment tracks with Track #6 named "מסלול מניות כללי"', () => {
      expect(RISK_PROFILES.length).toBe(9);
      const track6 = RISK_PROFILES.find((p) => p.id === 'generalEquity');
      expect(track6?.label).toBe('מסלול מניות כללי');
    });
  });
});
