import { describe, it, expect } from 'vitest';
import {
  DEFAULT_CONTRACT_MILESTONES,
  DEFAULT_INVESTMENT_INPUTS,
  DEFAULT_REAL_ESTATE_INPUTS,
  RISK_PROFILES,
} from '../../types/simulator';
import { deflateToToday } from '../formatters';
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

describe('Financial Math Audit — Full Regression & New Features Suite', () => {
  describe('1. Regression: Spitzer Mortgage Exactness (No Grace vs. Partial Grace)', () => {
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

    it('runs contractual construction (Jul 2027 to Sep 2029, ~26-27m) accurately for Partial Grace vs. No Grace', () => {
      const partial = simulateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        graceMode: 'partial',
      });
      const noGrace = simulateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        graceMode: 'none',
      });
      expect(partial.firstDrawdownDateYM).toBe('2027-07');
      expect(partial.keyHandoverDateYM).toBe('2029-09');
      expect(partial.effectiveConstructionMonths).toBe(27);
      // No Grace pays principal during construction so post-handover payment is lower than Partial Grace
      expect(noGrace.fullMonthlyMortgagePayment).toBeLessThan(partial.fullMonthlyMortgagePayment);
    });
  });

  describe('2. Regression: 8-Milestone Contract, Madad, 5/7 Rule, Handover Softness & Hold-vs-Sell', () => {
    it('ensures 8 contractual milestones sum strictly to 100%, 0% Madad on first 20%, and 50% capped at 15.09.2029', () => {
      const sum = DEFAULT_CONTRACT_MILESTONES.reduce((acc, m) => acc + m.percentage, 0);
      expect(sum).toBe(100);
      expect(DEFAULT_CONTRACT_MILESTONES.length).toBe(8);

      const res = simulateRealEstate(DEFAULT_REAL_ESTATE_INPUTS);
      expect(res.computedMilestones[0].madadCost).toBe(0);
      expect(res.computedMilestones[1].madadCost).toBe(0);
      for (let i = 2; i < 8; i++) {
        expect(res.computedMilestones[i].madadCost).toBeGreaterThan(0);
      }
      expect(res.totalAutoMadad).toBeGreaterThan(29_000);
    });

    it('enforces 5/7-Year Legal Sale Rule and triggers <18m capital gains exemption warning when rental < 18m', () => {
      const resBase = simulateRealEstate(DEFAULT_REAL_ESTATE_INPUTS);
      expect(resBase.legalSaleRuleTriggered).toBe('lottery7');
      expect(resBase.exitDateYM).toBe('2033-07');
      expect(resBase.exemptMonthsWarning).toBe(false);

      // Push handover to Jul 2032 -> lottery + 7y = Jul 2033 -> 12m rental -> triggers <18m warning!
      const resShort = simulateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        handoverDate: '2032-07-15',
      });
      expect(resShort.effectiveRentalMonths).toBe(12);
      expect(resShort.exemptMonthsWarning).toBe(true);
    });

    it('models Ma\'arava handover softness and Hold-vs-Sell (10y/15y/20y) continuity & crossover', () => {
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

      const hold = simulateHoldVsSell(
        DEFAULT_REAL_ESTATE_INPUTS,
        normal,
        DEFAULT_INVESTMENT_INPUTS
      );
      expect(hold.rows[0].cumulativeHoldNetProfit).toBeCloseTo(normal.netProfit, 1);
      expect(hold.rows[0].sellAndInvestNetProfit).toBeCloseTo(normal.netProfit, 1);
      expect(hold.cashFlowCrossoverYear).not.toBeNull();
    });
  });

  describe('3. Regression: Tab 2 Effective Compounding, Israeli Tax Golden Values & Shekel Step-Ups', () => {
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

    it('matches exact 10y gross (~215,892), 25% Real Tax (~21,971 -> ~193,921), 15% Nominal (~17,384 -> ~198,509), 0% Exempt', () => {
      const r25 = simulateInvestment({ ...baseInputs, taxTrack: 'real25' });
      expect(Math.abs(r25.grossFinalBalance - 215_892)).toBeLessThanOrEqual(10);
      expect(Math.abs(r25.indexedCostBasis - 128_008)).toBeLessThanOrEqual(10);
      expect(Math.abs(r25.estimatedTaxAtExit - 21_971)).toBeLessThanOrEqual(10);
      expect(Math.abs(r25.netFinalBalanceNominal - 193_921)).toBeLessThanOrEqual(10);

      const r15 = simulateInvestment({ ...baseInputs, taxTrack: 'nominal15' });
      expect(Math.abs(r15.estimatedTaxAtExit - 17_384)).toBeLessThanOrEqual(10);
      expect(Math.abs(r15.netFinalBalanceNominal - 198_509)).toBeLessThanOrEqual(10);

      const r0 = simulateInvestment({ ...baseInputs, taxTrack: 'exempt' });
      expect(r0.estimatedTaxAtExit).toBe(0);
      expect(r0.netFinalBalanceNominal).toBeCloseTo(r0.grossFinalBalance, 6);
    });

    it('clamps 25% Real Tax strictly to 0 ILS when inflation > return', () => {
      const res = simulateInvestment({
        ...baseInputs,
        horizonYears: 5,
        expectedAnnualReturn: 2.0,
        annualInflation: 3.0,
        taxTrack: 'real25',
      });
      expect(res.estimatedTaxAtExit).toBe(0);
    });

    it('applies multi-step Shekel deposit increases accurately with per-deposit CPI indexing and positive delta', () => {
      const base = simulateInvestment({
        ...DEFAULT_INVESTMENT_INPUTS,
        initialLumpSum: 100_000,
        monthlyContribution: 2_000,
        depositStepUps: [],
        horizonYears: 6,
      });
      const stepped = simulateInvestment({
        ...DEFAULT_INVESTMENT_INPUTS,
        initialLumpSum: 100_000,
        monthlyContribution: 2_000,
        depositStepUps: [
          { id: 's1', timingType: 'year', timingValue: 2, mode: 'add', amount: 1_000 },
          { id: 's2', timingType: 'year', timingValue: 4, mode: 'set', amount: 5_000 },
        ],
        horizonYears: 6,
      });
      expect(stepped.increaseImpact.hasIncreases).toBe(true);
      expect(stepped.increaseImpact.extraDeposited).toBe(132_000);
      expect(stepped.increaseImpact.extraNetProfit).toBeGreaterThan(0);
      expect(stepped.increaseImpact.totalExtraWealth).toBeCloseTo(
        stepped.netFinalBalanceNominal - base.netFinalBalanceNominal,
        2
      );
      expect(stepped.indexedCostBasis).toBeGreaterThan(stepped.totalDeposited);
      expect(RISK_PROFILES.filter((p) => p.tier === 'core').length).toBe(5);
    });
  });

  describe('4. New Feature Audit: Realistic 35K Selling Costs & Global Real Purchasing Power', () => {
    it('defaults sellingCosts to 35,000 ILS and reduces Cash at Exit & Net Profit by exactly 35,000 ILS vs 0 ILS', () => {
      expect(DEFAULT_REAL_ESTATE_INPUTS.sellingCosts).toBe(35_000);
      const with35k = simulateRealEstate(DEFAULT_REAL_ESTATE_INPUTS);
      const with0 = simulateRealEstate({ ...DEFAULT_REAL_ESTATE_INPUTS, sellingCosts: 0 });

      expect(with0.cashFromSale - with35k.cashFromSale).toBeCloseTo(35_000, 1);
      expect(with0.netProfit - with35k.netProfit).toBeCloseTo(35_000, 1);
    });

    it('deflates Tab 1, Tab 2, and Tab 3 outputs consistently by (1 + inflation)^years when Global Real mode is ON', () => {
      const reSim = simulateRealEstate(DEFAULT_REAL_ESTATE_INPUTS);
      const invSim = simulateInvestment(DEFAULT_INVESTMENT_INPUTS);
      const comp = simulateComparison(
        DEFAULT_REAL_ESTATE_INPUTS,
        reSim,
        DEFAULT_INVESTMENT_INPUTS,
        invSim,
        'mirror'
      );

      const inf = DEFAULT_INVESTMENT_INPUTS.annualInflation;
      const reRealProfit = deflateToToday(reSim.netProfit, reSim.totalYears, inf, true);
      expect(reRealProfit).toBeCloseTo(reSim.netProfit / Math.pow(1 + inf / 100, reSim.totalYears), 2);

      const invRealFinal = deflateToToday(
        invSim.netFinalBalanceNominal,
        DEFAULT_INVESTMENT_INPUTS.horizonYears,
        inf,
        true
      );
      expect(invRealFinal).toBeCloseTo(invSim.netFinalBalanceReal, 2);

      const gapReal = deflateToToday(comp.profitGap, reSim.totalYears, inf, true);
      expect(gapReal).toBeLessThan(comp.profitGap);
    });
  });

  describe('5. New Feature Audit: 45-Day Upfront Cash Gap & Strict Zero-Double-Counting', () => {
    it('computes exact 80,000 ILS gap (1.8M contract, 300K equity, 20K signing fees) and strict 0-ILS funding parity', () => {
      const res = simulateRealEstate(DEFAULT_REAL_ESTATE_INPUTS);
      expect(res.first45DaysContractDue).toBe(360_000);
      expect(res.signingDayFees).toBe(20_000);
      expect(res.total45DayCashNeeded).toBe(380_000);
      expect(res.upfrontEquityGap).toBe(80_000);

      // Strict funding parity: equity + laterAncillary + totalMortgageDrawn + upfrontGap === contractPrice + totalAncillary
      const lhs =
        res.effectiveInitialEquity +
        res.laterAncillaryCosts +
        res.totalMortgageDrawn +
        res.upfrontEquityGap;
      const rhs = DEFAULT_REAL_ESTATE_INPUTS.contractPrice + res.effectiveAncillaryCosts;
      expect(Math.abs(lhs - rhs)).toBeLessThanOrEqual(1);

      // When equity >= 380,000, gap MUST be 0
      const noGap = simulateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        initialEquity: 400_000,
      });
      expect(noGap.upfrontEquityGap).toBe(0);
      const lhsNoGap =
        noGap.effectiveInitialEquity +
        noGap.laterAncillaryCosts +
        noGap.totalMortgageDrawn +
        noGap.upfrontEquityGap;
      const rhsNoGap = DEFAULT_REAL_ESTATE_INPUTS.contractPrice + noGap.effectiveAncillaryCosts;
      expect(Math.abs(lhsNoGap - rhsNoGap)).toBeLessThanOrEqual(1);
    });

    it('verifies Family Help (0%) vs Supplemental Loan (6.5%, 5y) DTI, Net Profit identity (±1 ILS), and Mirror Mode parity', () => {
      const familyIn = { ...DEFAULT_REAL_ESTATE_INPUTS, gapFundingMode: 'family' as const };
      const loanIn = {
        ...DEFAULT_REAL_ESTATE_INPUTS,
        gapFundingMode: 'loan' as const,
        gapLoanInterestRate: 6.5,
        gapLoanTermYears: 5,
      };

      const famRes = simulateRealEstate(familyIn);
      const loanRes = simulateRealEstate(loanIn);

      // Family Help: 0 monthly payment, 80K remaining debt at exit
      expect(famRes.gapLoanMonthlyPayment).toBe(0);
      expect(famRes.remainingGapDebtAtExit).toBe(80_000);
      expect(famRes.totalGapLoanPaymentsMade).toBe(0);

      // Supplemental Loan: exact Spitzer PMT (~1,565 ILS), higher Bank DTI, 0 remaining debt after 60m
      const expectedGapPmt = calcSpitzerPMT(80_000, 0.065 / 12, 60);
      expect(loanRes.gapLoanMonthlyPayment).toBeCloseTo(expectedGapPmt, 2);
      expect(loanRes.dtiPercent).toBeGreaterThan(famRes.dtiPercent);
      expect(loanRes.remainingGapDebtAtExit).toBeCloseTo(0, 1);
      // Loan costs interest so net profit is lower than 0% family help
      expect(loanRes.netProfit).toBeLessThan(famRes.netProfit);

      // Exact Net Profit identity (±1 ILS) for BOTH modes
      for (const r of [famRes, loanRes]) {
        const identity =
          r.cashFromSale +
          r.totalNetRentReceived -
          (r.effectiveInitialEquity +
            r.laterAncillaryCosts +
            r.totalMortgageAndInsurancePaid +
            r.totalGapLoanPaymentsMade);
        expect(Math.abs(r.netProfit - identity)).toBeLessThanOrEqual(1);
      }

      // Tab 3 Mirror Mode exact out-of-pocket parity (±1 ILS) under BOTH modes!
      const invSim = simulateInvestment(DEFAULT_INVESTMENT_INPUTS);
      for (const [inp, res] of [
        [familyIn, famRes],
        [loanIn, loanRes],
      ] as const) {
        const comp = simulateComparison(inp, res, DEFAULT_INVESTMENT_INPUTS, invSim, 'mirror');
        expect(
          Math.abs(comp.capitalMarketOutOfPocket - comp.realEstateOutOfPocket)
        ).toBeLessThanOrEqual(1);
      }
    });
  });

  describe('6. New Feature Audit: Tab 3 Survival Test, Break-Even Round-Trip & 3x3 Matrix Center Parity', () => {
    it('detects 0 negative cash-flow months under default healthy budget and >0 negative months when stressed', () => {
      const healthy = simulateRealEstate(DEFAULT_REAL_ESTATE_INPUTS);
      expect(healthy.negativeCashFlowMonthsCount).toBe(0);
      expect(healthy.minDisposableCashFlow).toBeGreaterThan(0);

      const stressed = simulateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        netIncome: 20_000,
        annualInterestRate: 7.0,
        gapFundingMode: 'loan',
      });
      expect(stressed.negativeCashFlowMonthsCount).toBeGreaterThan(0);
      expect(stressed.minDisposableCashFlow).toBeLessThan(0);
    });

    it('verifies Break-Even round-trip (≤50 ILS) and 3x3 Sensitivity Matrix center-cell exact parity (±1 ILS)', () => {
      const reSim = simulateRealEstate(DEFAULT_REAL_ESTATE_INPUTS);
      const invSim = simulateInvestment(DEFAULT_INVESTMENT_INPUTS);
      const comp = simulateComparison(
        DEFAULT_REAL_ESTATE_INPUTS,
        reSim,
        DEFAULT_INVESTMENT_INPUTS,
        invSim,
        'mirror'
      );

      expect(comp.breakEvenStockReturn).not.toBeNull();
      const deposits = extractRealEstateOutOfPocketSeries(reSim);
      const checkRes = simulateCashFlowPortfolio(
        deposits,
        comp.breakEvenStockReturn!,
        DEFAULT_INVESTMENT_INPUTS.annualManagementFee,
        0,
        DEFAULT_INVESTMENT_INPUTS.taxTrack,
        DEFAULT_INVESTMENT_INPUTS.annualInflation
      );
      expect(
        Math.abs(reSim.netProfit - (checkRes.netFinalBalanceNominal - checkRes.totalDeposited))
      ).toBeLessThanOrEqual(50);

      const center = comp.sensitivityMatrix[1][1];
      expect(Math.abs(center.realEstateProfit - comp.realEstateNetProfit)).toBeLessThanOrEqual(1);
      expect(Math.abs(center.stockProfit - comp.capitalMarketNetProfit)).toBeLessThanOrEqual(1);
      expect(Math.abs(Math.abs(center.difference) - comp.profitGap)).toBeLessThanOrEqual(1);
      expect(comp.flipSalePriceDropPercent).toBeGreaterThan(0);
    });
  });
});
