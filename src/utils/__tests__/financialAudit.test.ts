import { describe, it, expect } from 'vitest';
import {
  BENCHMARK_METADATA,
  calculateIsraeliMonthlyRentalTax,
  calculateIsraeliPurchaseTax,
  DEFAULT_RE_MARKET_BENCHMARKS_2026,
  ISRAELI_MACRO,
  ISRAELI_RENTAL_TAX_2026,
  MACRO_BENCHMARK_SNAPSHOT,
} from '../../config/israeliBenchmarks';
import {
  DEFAULT_CONTRACT_MILESTONES,
  DEFAULT_GLOBAL_SETTINGS,
  DEFAULT_INVESTMENT_INPUTS,
  DEFAULT_REAL_ESTATE_INPUTS,
  DEFAULT_SIMULATOR_STATE,
  GapFundingMode,
  GlobalSimulationSettings,
  GraceMode,
  RISK_PROFILES,
  TaxTrack,
} from '../../types/simulator';
import { deflateToToday, formatCompactILS, formatILS, formatPercent } from '../formatters';
import {
  calcSpitzerPMT,
  calculateAnnualizedIRR,
  calculateHoldVsSell,
  calculateRealEstate,
  simulateRealEstate,
} from '../mortgageEngine';
import {
  calculateCapitalMarket,
  simulateCashFlowPortfolio,
  simulateInvestment,
} from '../investmentEngine';
import {
  calculateComparison,
  extractRealEstateOutOfPocketSeries,
  findBreakEvenStockReturn,
} from '../comparisonEngine';
import { buildSimulationWorkbook } from '../exportExcel';

describe('4-Agent Financial Math, Tax & SSOT Audit Suite', () => {
  // =========================================================================
  // QA AGENT 1: Real Estate, Closing Costs, Purchase/Rental/Capital Gains Tax
  // =========================================================================
  describe('QA Agent 1 — Real Estate, Closing Costs & Israeli Tax Auditor', () => {
    it('verifies centralized Dec 2026 Israeli benchmarks metadata & statutory values', () => {
      expect(BENCHMARK_METADATA.asOf).toBe('2026-12');
      expect(ISRAELI_MACRO.boiBaseRatePercent).toBe(3.25);
      expect(ISRAELI_MACRO.primeRatePercent).toBe(4.75);
      expect(ISRAELI_MACRO.defaultMortgageRatePercent).toBe(4.7);
      expect(DEFAULT_RE_MARKET_BENCHMARKS_2026.defaultMortgageRatePercent).toBe(4.7);
      expect(DEFAULT_REAL_ESTATE_INPUTS.annualInterestRate).toBe(4.7);
      expect(MACRO_BENCHMARK_SNAPSHOT.defaultMortgageRate).toBe('4.7%');
      expect(JSON.stringify(MACRO_BENCHMARK_SNAPSHOT)).not.toContain('3.25');
      expect(BENCHMARK_METADATA.sources.boi).not.toContain('3.25');
      expect(ISRAELI_MACRO.vatRatePercent).toBe(18);
      expect(ISRAELI_RENTAL_TAX_2026.monthlyExemptionCeiling).toBe(5_654);
    });

    it('computes exact 2026 Israeli Purchase Tax brackets (single home vs. additional apartment)', () => {
      // Single home below ceiling (1,800,000 <= 1,978,745) -> 0 ILS
      expect(calculateIsraeliPurchaseTax(1_800_000, true)).toBe(0);
      expect(calculateIsraeliPurchaseTax(1_978_745, true)).toBe(0);

      // Single home in 3.5% bracket (2,200,000): (2,200,000 - 1,978,745) * 3.5% = 7,744 ILS
      expect(calculateIsraeliPurchaseTax(2_200_000, true)).toBe(7_744);

      // Single home crossing into 5% bracket (2,400,000):
      // (2,347,040 - 1,978,745)*3.5% = 12,890.325 + (2,400,000 - 2,347,040)*5% = 2,648 => 15,538 ILS
      expect(calculateIsraeliPurchaseTax(2_400_000, true)).toBe(15_538);

      // Investor / additional apartment: 8% from first shekel up to 6,055,070
      expect(calculateIsraeliPurchaseTax(1_800_000, false)).toBe(144_000);
      expect(calculateIsraeliPurchaseTax(7_000_000, false)).toBe(
        Math.round(6_055_070 * 0.08 + (7_000_000 - 6_055_070) * 0.1)
      );
    });

    it('computes optimal Israeli Monthly Rental Income Tax (0 <= 5,654; min of 10% flat vs partial 31% above)', () => {
      expect(calculateIsraeliMonthlyRentalTax(5_500).monthlyTax).toBe(0);
      expect(calculateIsraeliMonthlyRentalTax(5_654).monthlyTax).toBe(0);

      // Just above ceiling (5,900 ILS): excess=246, taxable=492, 31%=152.52 vs 10% flat=590 -> partial wins!
      const slightlyAbove = calculateIsraeliMonthlyRentalTax(5_900);
      expect(slightlyAbove.trackUsed).toBe('partial');
      expect(slightlyAbove.monthlyTax).toBeCloseTo(2 * (5_900 - 5_654) * 0.31, 2);

      // Well above ceiling (8,000 ILS): 10% flat=800 vs partial=1,454.52 -> flat 10% wins!
      const highRent = calculateIsraeliMonthlyRentalTax(8_000);
      expect(highRent.trackUsed).toBe('flat10');
      expect(highRent.monthlyTax).toBeCloseTo(800, 2);
    });

    it('verifies Spitzer mortgage exactness (No Grace vs. Partial Grace vs. Contractual)', () => {
      expect(Math.abs(calcSpitzerPMT(1_500_000, 0.047 / 12, 360) - 7780)).toBeLessThanOrEqual(5);

      const noGraceEven = simulateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        scheduleMode: 'even',
        graceMode: 'none',
        gradualDrawdown: false,
      });
      expect(Math.abs(noGraceEven.fullMonthlyMortgagePayment - 7780)).toBeLessThanOrEqual(5);

      const partialEven = simulateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        scheduleMode: 'even',
        graceMode: 'partial',
        constructionMonths: 36,
      });
      expect(Math.abs(partialEven.fullMonthlyMortgagePayment - 8180)).toBeLessThanOrEqual(5);

      const partial = calculateRealEstate({ ...DEFAULT_REAL_ESTATE_INPUTS, graceMode: 'partial' });
      const noGrace = calculateRealEstate({ ...DEFAULT_REAL_ESTATE_INPUTS, graceMode: 'none' });
      expect(partial.firstDrawdownDateYM).toBe('2027-07');
      expect(partial.keyHandoverDateYM).toBe('2029-09');
      expect(partial.effectiveConstructionMonths).toBe(27);
      expect(noGrace.fullMonthlyMortgagePayment).toBeLessThan(partial.fullMonthlyMortgagePayment);
    });

    it('verifies all default itemized purchase, handover & exit costs and zero-double-counting identities', () => {
      const res = calculateRealEstate(DEFAULT_REAL_ESTATE_INPUTS, DEFAULT_GLOBAL_SETTINGS);
      const d = res.deductions;

      // Exact default upfront signing fees at 1.8M single home:
      // 0 (purchaseTax) + 10,620 (buyerLawyer 0.5%+18%VAT) + 6,200 (contractorLawyer) + 7,000 (advisor) + 3,500 (bank/appraisal) = 27,320
      expect(d.purchaseTax).toBe(0);
      expect(d.buyerLawyerCost).toBe(10_620);
      expect(d.contractorLawyerCost).toBe(6_200);
      expect(d.mortgageAdvisorCost).toBe(7_000);
      expect(d.bankAppraisalNotaryCost).toBe(3_500);
      expect(d.totalUpfrontSigningFees).toBe(27_320);
      expect(res.signingDayFees).toBe(27_320);

      // Exact default later handover fees:
      expect(d.utilitiesConnectionCost).toBe(5_000);
      expect(d.homeInspectionCost).toBe(2_000);
      expect(d.rentalFitOutCost).toBe(35_000);
      expect(d.madadCost).toBeGreaterThan(29_000);
      expect(res.laterAncillaryCosts).toBeCloseTo(d.madadCost + 42_000, 2);

      // Exact 45-day cash gap: 360,000 (20%) + 27,320 = 387,320 -> gap = 87,320 ILS with 300K equity
      expect(res.first45DaysContractDue).toBe(360_000);
      expect(res.total45DayCashNeeded).toBe(387_320);
      expect(res.upfrontEquityGap).toBe(87_320);

      // Funding parity: equityUsedUpfront + upfrontEquityGap + totalMortgageDrawn + laterAncillaryCosts === contractPrice + effectiveAncillaryCosts
      const fundingLhs =
        res.equityUsedUpfront +
        res.upfrontEquityGap +
        res.totalMortgageDrawn +
        res.laterAncillaryCosts;
      const fundingRhs = DEFAULT_REAL_ESTATE_INPUTS.contractPrice + res.effectiveAncillaryCosts;
      expect(Math.abs(fundingLhs - fundingRhs)).toBeLessThanOrEqual(0.5);

      // Cash-Flow Net Profit Identity === Economic P&L Identity === res.netProfit (within 0.05 ILS!)
      const cashFlowIdentity =
        res.expectedSalePrice -
        res.remainingBalanceAtExit -
        res.remainingGapDebtAtExit -
        DEFAULT_REAL_ESTATE_INPUTS.sellingCosts -
        res.capitalGainsTax +
        res.totalNetRentReceived -
        (res.equityUsedUpfront +
          res.laterAncillaryCosts +
          res.totalMortgageAndInsurancePaid +
          res.totalGapLoanPaymentsMade);
      expect(Math.abs(res.netProfit - cashFlowIdentity)).toBeLessThanOrEqual(0.05);

      const economicPnlIdentity =
        res.expectedSalePrice -
        DEFAULT_REAL_ESTATE_INPUTS.contractPrice +
        res.totalGrossRentBeforeVacancy -
        d.totalAllExpensesAndTaxes;
      expect(Math.abs(res.netProfit - economicPnlIdentity)).toBeLessThanOrEqual(0.05);
    });

    it('verifies 8-milestone contract sum, 0% Madad on first 20%, 50% on last 80%, 5/7 rule & <18m alert', () => {
      const sum = DEFAULT_CONTRACT_MILESTONES.reduce((acc, m) => acc + m.percentage, 0);
      expect(sum).toBe(100);
      expect(DEFAULT_CONTRACT_MILESTONES.length).toBe(8);

      const resBase = calculateRealEstate(DEFAULT_REAL_ESTATE_INPUTS);
      expect(resBase.computedMilestones[0].madadCost).toBe(0);
      expect(resBase.computedMilestones[1].madadCost).toBe(0);
      for (let i = 2; i < 8; i++) {
        expect(resBase.computedMilestones[i].madadCost).toBeGreaterThan(0);
      }
      expect(resBase.legalSaleRuleTriggered).toBe('lottery7');
      expect(resBase.exitDateYM).toBe('2033-07');
      expect(resBase.exemptMonthsWarning).toBe(false);

      const resShort = calculateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        handoverDate: '2032-07-15',
      });
      expect(resShort.effectiveRentalMonths).toBe(12);
      expect(resShort.exemptMonthsWarning).toBe(true);
    });

    it('audits ALL Real Estate scenario combinations for zero-double-counting & economic P&L parity', () => {
      const graceModes: GraceMode[] = ['none', 'partial', 'full'];
      const gapModes: GapFundingMode[] = ['family', 'loan'];
      const equities = [300_000, 450_000, 2_200_000]; // gap, no gap, >100% cash purchase
      const prices = [1_800_000, 2_400_000]; // below & above 2026 purchase tax ceiling
      const rents = [5_500, 7_500]; // below & above 5,654 rental tax ceiling
      const cgExempts = [true, false];
      const softnessOpts = [false, true];

      let checkedCount = 0;
      for (const graceMode of graceModes) {
        for (const gapFundingMode of gapModes) {
          for (const initialEquity of equities) {
            for (const contractPrice of prices) {
              for (const expectedRent of rents) {
                for (const capitalGainsTaxExempt of cgExempts) {
                  for (const handoverSoftnessEnabled of softnessOpts) {
                    const inp = {
                      ...DEFAULT_REAL_ESTATE_INPUTS,
                      contractPrice,
                      marketValue: contractPrice + 500_000,
                      initialEquity,
                      mortgageAmount: Math.max(0, contractPrice - initialEquity),
                      graceMode,
                      gapFundingMode,
                      expectedRent,
                      capitalGainsTaxExempt,
                      handoverSoftnessEnabled,
                    };
                    const r = calculateRealEstate(inp, DEFAULT_GLOBAL_SETTINGS);

                    // 1. Finite check (no NaN / Infinity)
                    expect(Number.isFinite(r.netProfit)).toBe(true);
                    expect(Number.isFinite(r.annualizedIrrPercent)).toBe(true);
                    expect(Number.isFinite(r.breakEvenSalePrice)).toBe(true);

                    // 2. Funding parity
                    const fLhs =
                      r.equityUsedUpfront +
                      r.upfrontEquityGap +
                      r.totalMortgageDrawn +
                      r.laterAncillaryCosts;
                    const fRhs = contractPrice + r.effectiveAncillaryCosts;
                    expect(Math.abs(fLhs - fRhs)).toBeLessThanOrEqual(1);

                    // 3. Cash-flow identity === Economic P&L === r.netProfit
                    const econ =
                      r.expectedSalePrice -
                      contractPrice +
                      r.totalGrossRentBeforeVacancy -
                      r.deductions.totalAllExpensesAndTaxes;
                    expect(Math.abs(r.netProfit - econ)).toBeLessThanOrEqual(1);

                    // 4. Rental tax strictly > 0 when 7,500 ILS rent and no softness wipes it below ceiling
                    if (expectedRent === 7_500 && !handoverSoftnessEnabled) {
                      expect(r.totalRentalTaxPaid).toBeGreaterThan(0);
                    }
                    // 5. Purchase tax strictly > 0 when contractPrice === 2,400,000
                    if (contractPrice === 2_400_000) {
                      expect(r.deductions.purchaseTax).toBe(15_538);
                    }
                    checkedCount += 1;
                  }
                }
              }
            }
          }
        }
      }
      expect(checkedCount).toBe(288);
    });

    it('verifies Hold-vs-Sell continuity (10y/15y/20y) and handover softness impact', () => {
      const normal = calculateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        handoverSoftnessEnabled: false,
      });
      const soft = calculateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        handoverSoftnessEnabled: true,
        handoverSoftnessDiscountPercent: 15,
        handoverSoftnessExtraVacantMonths: 1,
      });
      expect(soft.handoverSoftnessProfitImpact).toBeGreaterThan(15_000);
      expect(normal.netProfit - soft.netProfit).toBeCloseTo(soft.handoverSoftnessProfitImpact, 1);

      const hold = calculateHoldVsSell(
        DEFAULT_REAL_ESTATE_INPUTS,
        normal,
        DEFAULT_INVESTMENT_INPUTS,
        DEFAULT_GLOBAL_SETTINGS
      );
      expect(hold.rows[0].cumulativeHoldNetProfit).toBeCloseTo(normal.netProfit, 1);
      expect(hold.rows[0].sellAndInvestNetProfit).toBeCloseTo(normal.netProfit, 1);
      expect(hold.rows.length).toBe(5);
      expect(hold.cashFlowCrossoverYear).not.toBeNull();
    });
  });

  // =========================================================================
  // QA AGENT 2: Capital Market, Management Fee Drag, Trading Fees & Tax
  // =========================================================================
  describe('QA Agent 2 — Capital Market, Fees & Redemption Tax Auditor', () => {
    const goldenBase = {
      ...DEFAULT_INVESTMENT_INPUTS,
      initialLumpSum: 100_000,
      monthlyContribution: 0,
      depositStepUps: [],
      annualEscalatorPercent: 0,
      futureStepUpAmount: 0,
      horizonYears: 10,
      expectedAnnualReturn: 8.0,
      annualManagementFee: 0,
      tradingFeePercent: 0,
      depositFee: 0,
      annualInflation: 2.5,
    };

    it('matches Golden Reference 10y gross (~215,892), 25% Real Tax (~21,971), 15% Nominal (~17,384), 0% Exempt', () => {
      const r25 = calculateCapitalMarket({ ...goldenBase, taxTrack: 'real25' });
      expect(Math.abs(r25.grossFinalBalance - 215_892)).toBeLessThanOrEqual(10);
      expect(Math.abs(r25.indexedCostBasis - 128_008)).toBeLessThanOrEqual(10);
      expect(Math.abs(r25.estimatedTaxAtExit - 21_971)).toBeLessThanOrEqual(10);
      expect(Math.abs(r25.netFinalBalanceNominal - 193_921)).toBeLessThanOrEqual(10);
      expect(r25.managementFeeDrag).toBe(0);

      const r15 = calculateCapitalMarket({ ...goldenBase, taxTrack: 'nominal15' });
      expect(Math.abs(r15.estimatedTaxAtExit - 17_384)).toBeLessThanOrEqual(10);
      expect(Math.abs(r15.netFinalBalanceNominal - 198_509)).toBeLessThanOrEqual(10);

      const r0 = calculateCapitalMarket({ ...goldenBase, taxTrack: 'exempt' });
      expect(r0.estimatedTaxAtExit).toBe(0);
      expect(r0.netFinalBalanceNominal).toBeCloseTo(r0.grossFinalBalance, 6);
      expect(r0.hishtalmutShortHorizonWarning).toBe(false);
    });

    it('triggers Keren Hishtalmut amber alert strictly when exempt track & horizon < 6 years', () => {
      const short = calculateCapitalMarket({
        ...DEFAULT_INVESTMENT_INPUTS,
        taxTrack: 'exempt',
        horizonYears: 5,
      });
      expect(short.hishtalmutShortHorizonWarning).toBe(true);

      const exact6 = calculateCapitalMarket({
        ...DEFAULT_INVESTMENT_INPUTS,
        taxTrack: 'exempt',
        horizonYears: 6,
      });
      expect(exact6.hishtalmutShortHorizonWarning).toBe(false);
    });

    it('clamps 25% Real Tax strictly to 0 ILS when inflation > return', () => {
      const res = calculateCapitalMarket({
        ...goldenBase,
        horizonYears: 5,
        expectedAnnualReturn: 2.0,
        annualInflation: 3.0,
        taxTrack: 'real25',
      });
      expect(res.estimatedTaxAtExit).toBe(0);
    });

    it('computes exact cumulative management fee drag vs 0% baseline and optional trading fees', () => {
      const withFee = calculateCapitalMarket({
        ...goldenBase,
        annualManagementFee: 0.7,
        taxTrack: 'real25',
      });
      const zeroFee = calculateCapitalMarket({
        ...goldenBase,
        annualManagementFee: 0,
        taxTrack: 'real25',
      });
      expect(withFee.managementFeeDrag).toBeCloseTo(
        zeroFee.grossFinalBalance - withFee.grossFinalBalance,
        2
      );
      // Cumulative drag including lost compounding > direct fees deducted
      expect(withFee.managementFeeDrag).toBeGreaterThan(withFee.managementFeesPaid);
      expect(withFee.netFinalBalanceNominal).toBeLessThan(zeroFee.netFinalBalanceNominal);

      // Optional trading fee (0.1%) reduces net profit cleanly
      const withTrading = calculateCapitalMarket({
        ...DEFAULT_INVESTMENT_INPUTS,
        tradingFeePercent: 0.1,
      });
      const withoutTrading = calculateCapitalMarket({
        ...DEFAULT_INVESTMENT_INPUTS,
        tradingFeePercent: 0,
      });
      expect(withTrading.tradingFeesPaid).toBeGreaterThan(0);
      expect(withTrading.tradingFeeDrag).toBeGreaterThan(0);
      expect(withTrading.netProfitNominal).toBeLessThan(withoutTrading.netProfitNominal);
    });

    it('verifies all 5 core + 3 secondary tracks, Shekel step-ups, and Real deflation parity', () => {
      expect(RISK_PROFILES.filter((p) => p.tier === 'core').length).toBe(5);
      expect(RISK_PROFILES.filter((p) => p.tier === 'secondary').length).toBe(3);

      for (const profile of RISK_PROFILES) {
        const res = calculateCapitalMarket({
          ...DEFAULT_INVESTMENT_INPUTS,
          riskProfile: profile.id,
          expectedAnnualReturn: profile.returnRate,
          volatilityRange: profile.volatility,
          annualManagementFee: profile.managementFee,
          taxTrack: profile.defaultTaxTrack,
        });
        expect(Number.isFinite(res.netFinalBalanceNominal)).toBe(true);
        expect(Number.isFinite(res.netProfitReal)).toBe(true);
        expect(res.netProfitReal).toBeCloseTo(
          deflateToToday(
            res.netProfitNominal,
            DEFAULT_INVESTMENT_INPUTS.horizonYears,
            DEFAULT_INVESTMENT_INPUTS.annualInflation,
            true
          ),
          2
        );
      }

      // Multi-step Shekel deposit increases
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
    });
  });

  // =========================================================================
  // QA AGENT 3: Strict SSOT & Tab 3 Combinatorial Stress Auditor
  // =========================================================================
  describe('QA Agent 3 — Strict SSOT & Tab 3 Combinatorial Stress Auditor', () => {
    it('enforces 0-ILS SSOT parity across 48 combinatorial permutations (Nominal & Real, Mirror & Custom)', () => {
      const graceModes: GraceMode[] = ['none', 'partial'];
      const gapModes: GapFundingMode[] = ['family', 'loan'];
      const taxTracks: TaxTrack[] = ['real25', 'nominal15', 'exempt'];
      const showReals = [false, true];
      const tradingFees = [0, 0.1];

      let checked = 0;
      for (const graceMode of graceModes) {
        for (const gapFundingMode of gapModes) {
          for (const taxTrack of taxTracks) {
            for (const showRealValues of showReals) {
              for (const tradingFeePercent of tradingFees) {
                const reInputs = {
                  ...DEFAULT_REAL_ESTATE_INPUTS,
                  graceMode,
                  gapFundingMode,
                  expectedRent: gapFundingMode === 'loan' ? 6_500 : 5_500,
                  contractPrice: graceMode === 'none' ? 2_100_000 : 1_800_000,
                };
                const invInputs = {
                  ...DEFAULT_INVESTMENT_INPUTS,
                  taxTrack,
                  tradingFeePercent,
                  showRealValues,
                };
                const globalSettings: GlobalSimulationSettings = {
                  showRealValues,
                  annualInflation: invInputs.annualInflation,
                };

                const reRes = calculateRealEstate(reInputs, globalSettings);
                const invRes = calculateCapitalMarket(invInputs, globalSettings);
                const compMirror = calculateComparison(
                  reRes,
                  invRes,
                  reInputs,
                  invInputs,
                  'mirror',
                  globalSettings
                );
                const compCustom = calculateComparison(
                  reRes,
                  invRes,
                  reInputs,
                  invInputs,
                  'custom',
                  globalSettings
                );

                // 1. Tab 3 Real Estate Net Profit === Tab 1 Net Profit (EXACT 0 ILS diff!)
                expect(compMirror.realEstateNetProfit).toBe(reRes.netProfit);
                expect(compMirror.realEstateNetProfitReal).toBe(reRes.netProfitReal);
                expect(compCustom.realEstateNetProfit).toBe(reRes.netProfit);
                expect(compCustom.realEstateNetProfitReal).toBe(reRes.netProfitReal);

                // 2. Tab 3 Custom Mode Market Net Profit === Tab 2 Net Profit (EXACT 0 ILS diff!)
                expect(compCustom.capitalMarketNetProfit).toBe(invRes.netProfitNominal);
                expect(compCustom.capitalMarketNetProfitReal).toBe(invRes.netProfitReal);

                // 3. Tab 3 Mirror Mode out-of-pocket === Tab 1 out-of-pocket (within ±1 ILS)
                expect(
                  Math.abs(compMirror.capitalMarketOutOfPocket - compMirror.realEstateOutOfPocket)
                ).toBeLessThanOrEqual(1);

                // 4. 3x3 Sensitivity Matrix center cell === main verdict gap (within ±1 ILS)
                for (const c of [compMirror, compCustom]) {
                  const center = c.sensitivityMatrix[1][1];
                  expect(Math.abs(center.realEstateProfit - c.realEstateNetProfit)).toBeLessThanOrEqual(1);
                  expect(Math.abs(center.stockProfit - c.capitalMarketNetProfit)).toBeLessThanOrEqual(1);
                  expect(Math.abs(Math.abs(center.difference) - c.profitGap)).toBeLessThanOrEqual(1);
                }

                checked += 1;
              }
            }
          }
        }
      }
      expect(checked).toBe(48);
    });

    it('verifies Break-Even Return solver round-trip accuracy (within ±50 ILS) including trading fees', () => {
      for (const tradingFeePercent of [0, 0.1]) {
        const reRes = calculateRealEstate(DEFAULT_REAL_ESTATE_INPUTS, DEFAULT_GLOBAL_SETTINGS);
        const invIn = { ...DEFAULT_INVESTMENT_INPUTS, tradingFeePercent };
        const invRes = calculateCapitalMarket(invIn, DEFAULT_GLOBAL_SETTINGS);
        const comp = calculateComparison(
          reRes,
          invRes,
          DEFAULT_REAL_ESTATE_INPUTS,
          invIn,
          'mirror',
          DEFAULT_GLOBAL_SETTINGS
        );

        expect(comp.breakEvenStockReturn).not.toBeNull();
        const deposits = extractRealEstateOutOfPocketSeries(reRes);
        const checkRes = simulateCashFlowPortfolio(
          deposits,
          comp.breakEvenStockReturn!,
          invIn.annualManagementFee,
          tradingFeePercent,
          invIn.taxTrack,
          invIn.annualInflation
        );
        expect(
          Math.abs(reRes.netProfit - (checkRes.netFinalBalanceNominal - checkRes.totalDeposited))
        ).toBeLessThanOrEqual(50);
      }
    });

    it('verifies default Real Estate survival test & realistic stress test', () => {
      const healthy = calculateRealEstate(DEFAULT_REAL_ESTATE_INPUTS, DEFAULT_GLOBAL_SETTINGS);
      expect(healthy.negativeCashFlowMonthsCount).toBe(0);
      expect(healthy.minDisposableCashFlow).toBeGreaterThan(0);

      const stressed = calculateRealEstate(
        {
          ...DEFAULT_REAL_ESTATE_INPUTS,
          netIncome: 20_000,
          annualInterestRate: 7.0,
          gapFundingMode: 'loan',
        },
        DEFAULT_GLOBAL_SETTINGS
      );
      expect(stressed.negativeCashFlowMonthsCount).toBeGreaterThan(0);
      expect(stressed.minDisposableCashFlow).toBeLessThan(0);
    });

    // =========================================================================
    // QA REGRESSION SUITE (Bugs Caught & Fixed Across Agents 1, 2, and 3)
    // =========================================================================
    it('QA Agent 1 regressions: 0% gap loan, 100% cash zero insurance, cashCushion delta & HoldVsSell continuity', () => {
      // 1. gapLoanInterestRate = 0 must produce 0 interest & lower PMT than 6.5%
      const gapZero = calculateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        gapFundingMode: 'loan',
        gapLoanInterestRate: 0,
      });
      const gapDefault = calculateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        gapFundingMode: 'loan',
        gapLoanInterestRate: 6.5,
      });
      expect(gapZero.deductions.totalGapLoanInterest).toBeCloseTo(0, 2);
      expect(gapZero.gapLoanMonthlyPayment).toBeLessThan(gapDefault.gapLoanMonthlyPayment);

      // 2. 100% cash purchase (0 mortgage) must charge 0 ILS mortgage insurance
      const cashOnly = calculateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        initialEquity: 2_000_000,
        mortgageAmount: 0,
      });
      expect(cashOnly.totalMortgageDrawn).toBe(0);
      expect(cashOnly.deductions.totalMortgageInsurance).toBe(0);

      // 3. cashCushion > 0 when already in a 45-day gap must not change mortgage drawn -> delta === 0
      const withCushion = calculateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        cashCushion: 50_000,
      });
      expect(withCushion.cushionMonthlyPaymentDelta).toBe(0);

      // 4. HoldVsSell with exit-wave discount enabled stays continuous at earliest exit
      const waveInputs = {
        ...DEFAULT_REAL_ESTATE_INPUTS,
        salePriceWaveDiscountPercent: 8,
      };
      const waveRes = calculateRealEstate(waveInputs, DEFAULT_GLOBAL_SETTINGS);
      const holdWave = calculateHoldVsSell(
        waveInputs,
        waveRes,
        DEFAULT_INVESTMENT_INPUTS,
        DEFAULT_GLOBAL_SETTINGS
      );
      expect(holdWave.rows[0].cumulativeHoldNetProfit).toBeCloseTo(waveRes.netProfit, 1);
      expect(holdWave.rows[0].sellAndInvestNetProfit).toBeCloseTo(waveRes.netProfit, 1);
      expect(holdWave.rows[1].cumulativeHoldNetProfit).toBeGreaterThan(
        holdWave.rows[0].cumulativeHoldNetProfit
      );
    });

    it('QA Agent 2 regressions: edge inputs, custom tax override, step-down, and exact zero-all-fee accounting', () => {
      // 1. Zero deposits + trading fee -> finite zeros
      const zeroDep = calculateCapitalMarket({
        ...DEFAULT_INVESTMENT_INPUTS,
        initialLumpSum: 0,
        monthlyContribution: 0,
        depositStepUps: [],
        tradingFeePercent: 0.1,
      });
      expect(zeroDep.netFinalBalanceNominal).toBe(0);
      expect(zeroDep.netProfitNominal).toBe(0);
      expect(Number.isFinite(zeroDep.annualizedNetCagr)).toBe(true);

      // 2. 0% return + fees -> negative net profit, strictly 0 tax
      const flatZero = calculateCapitalMarket({
        ...DEFAULT_INVESTMENT_INPUTS,
        expectedAnnualReturn: 0,
        annualManagementFee: 0.6,
        tradingFeePercent: 0.1,
      });
      expect(flatZero.netProfitNominal).toBeLessThan(0);
      expect(flatZero.estimatedTaxAtExit).toBe(0);

      // 3. Extreme deflation (-2% and -100%) and 100% fee cap -> finite, no NaN/Infinity
      for (const annualInflation of [-2, -100]) {
        const extreme = calculateCapitalMarket({
          ...DEFAULT_INVESTMENT_INPUTS,
          annualInflation,
        });
        expect(Number.isFinite(extreme.netFinalBalanceNominal)).toBe(true);
        expect(Number.isFinite(extreme.netFinalBalanceReal)).toBe(true);
        expect(Number.isFinite(extreme.estimatedTaxAtExit)).toBe(true);
      }
      const capFee = calculateCapitalMarket({
        ...DEFAULT_INVESTMENT_INPUTS,
        annualManagementFee: 100,
      });
      expect(Number.isFinite(capFee.netFinalBalanceNominal)).toBe(true);
      expect(capFee.netFinalBalanceNominal).toBeGreaterThanOrEqual(0);

      // 4. Custom tax override (0%, 15% nominal, 30% real)
      const overrideZero = calculateCapitalMarket({
        ...DEFAULT_INVESTMENT_INPUTS,
        customTaxRateEnabled: true,
        customTaxRatePercent: 0,
        customTaxIsReal: true,
      });
      expect(overrideZero.estimatedTaxAtExit).toBe(0);

      const override15Nom = calculateCapitalMarket({
        ...DEFAULT_INVESTMENT_INPUTS,
        customTaxRateEnabled: true,
        customTaxRatePercent: 15,
        customTaxIsReal: false,
      });
      const standard15Nom = calculateCapitalMarket({
        ...DEFAULT_INVESTMENT_INPUTS,
        taxTrack: 'nominal15',
      });
      expect(override15Nom.estimatedTaxAtExit).toBeCloseTo(standard15Nom.estimatedTaxAtExit, 2);

      const override30 = calculateCapitalMarket({
        ...DEFAULT_INVESTMENT_INPUTS,
        customTaxRateEnabled: true,
        customTaxRatePercent: 30,
        customTaxIsReal: true,
      });
      const base25 = calculateCapitalMarket(DEFAULT_INVESTMENT_INPUTS);
      expect(override30.estimatedTaxAtExit).toBeGreaterThan(base25.estimatedTaxAtExit);

      // 5. Step-down ('set' lower than monthlyContribution) & month-based step-up
      const stepDown = calculateCapitalMarket({
        ...DEFAULT_INVESTMENT_INPUTS,
        monthlyContribution: 3_000,
        depositStepUps: [
          { id: 'sd1', timingType: 'month', timingValue: 13, mode: 'set', amount: 1_500 },
        ],
      });
      expect(stepDown.increaseImpact.hasIncreases).toBe(true);
      expect(stepDown.increaseImpact.extraDeposited).toBeLessThan(0);

      // 6. Exact zero-all-fee identity when BOTH mgmtFee and tradingFee are active
      const bothFees = calculateCapitalMarket({
        ...DEFAULT_INVESTMENT_INPUTS,
        annualManagementFee: 0.7,
        tradingFeePercent: 0.2,
      });
      const zeroAllFees = calculateCapitalMarket({
        ...DEFAULT_INVESTMENT_INPUTS,
        annualManagementFee: 0,
        tradingFeePercent: 0,
        depositFee: 0,
      });
      const reconstructedNet =
        zeroAllFees.grossFinalBalance - bothFees.deductions.totalFeeAndTaxDeductions;
      expect(Math.abs(reconstructedNet - bothFees.netFinalBalanceNominal)).toBeLessThanOrEqual(1);
    });

    it('QA Agent 3 regressions: Custom+Real different horizons, Mirror positive surplus withdrawals & piecewise CGT flip price', () => {
      // 1. Custom + Real mode with different horizons (RE ~6.08y vs Market 15y)
      const invLong = {
        ...DEFAULT_INVESTMENT_INPUTS,
        horizonYears: 15,
        showRealValues: true,
      };
      const globalReal: GlobalSimulationSettings = {
        showRealValues: true,
        annualInflation: invLong.annualInflation,
      };
      const reRes = calculateRealEstate(DEFAULT_REAL_ESTATE_INPUTS, globalReal);
      const invRes = calculateCapitalMarket(invLong, globalReal);
      const comp = calculateComparison(
        reRes,
        invRes,
        DEFAULT_REAL_ESTATE_INPUTS,
        invLong,
        'custom',
        globalReal
      );

      const center = comp.sensitivityMatrix[1][1];
      expect(Math.abs(center.differenceReal - (reRes.netProfitReal - invRes.netProfitReal))).toBeLessThanOrEqual(1);
      expect(center.winnerReal).toBe(comp.winnerReal);
      expect(Math.abs(Math.abs(center.differenceReal) - comp.profitGapReal)).toBeLessThanOrEqual(1);
      expect(comp.breakEvenStockReturnReal).not.toBeNull();
      expect(comp.flipSalePriceDropPercentReal).not.toBeNull();

      // 2. Mirror Mode with positive monthly rent surplus (high rent, low mortgage) -> unclamped withdrawals
      const highSurplusReInputs = {
        ...DEFAULT_REAL_ESTATE_INPUTS,
        initialEquity: 1_400_000,
        mortgageAmount: 400_000,
        expectedRent: 9_000,
      };
      const highSurplusRe = calculateRealEstate(highSurplusReInputs, DEFAULT_GLOBAL_SETTINGS);
      const mirrorSurplus = calculateComparison(
        highSurplusRe,
        calculateCapitalMarket(DEFAULT_INVESTMENT_INPUTS, DEFAULT_GLOBAL_SETTINGS),
        highSurplusReInputs,
        DEFAULT_INVESTMENT_INPUTS,
        'mirror',
        DEFAULT_GLOBAL_SETTINGS
      );
      expect(Number.isFinite(mirrorSurplus.capitalMarketNetProfit)).toBe(true);
      expect(Number.isFinite(mirrorSurplus.capitalMarketIrr)).toBe(true);
      expect(mirrorSurplus.capitalMarketNetProfit).toBeGreaterThan(0);

      // 3. Taxable RE (capitalGainsTaxExempt: false) exact piecewise CGT flip sale price drop
      const taxableInputs = {
        ...DEFAULT_REAL_ESTATE_INPUTS,
        capitalGainsTaxExempt: false,
      };
      const taxableRe = calculateRealEstate(taxableInputs, DEFAULT_GLOBAL_SETTINGS);
      const baseInv = calculateCapitalMarket(DEFAULT_INVESTMENT_INPUTS, DEFAULT_GLOBAL_SETTINGS);
      const taxableComp = calculateComparison(
        taxableRe,
        baseInv,
        taxableInputs,
        DEFAULT_INVESTMENT_INPUTS,
        'mirror',
        DEFAULT_GLOBAL_SETTINGS
      );
      expect(taxableComp.flipSalePriceDropPercent).not.toBeNull();
      const flipDrop = taxableComp.flipSalePriceDropPercent!;
      const atFlipInputs = {
        ...taxableInputs,
        marketValue: taxableInputs.marketValue * (1 - flipDrop / 100),
      };
      const reAtFlip = calculateRealEstate(atFlipInputs, DEFAULT_GLOBAL_SETTINGS);
      expect(
        Math.abs(reAtFlip.netProfit - taxableComp.capitalMarketNetProfit)
      ).toBeLessThanOrEqual(50);
    });

    it('Zero-Tolerance QA2 regressions: HoldVsSell 30y/depletion/Row0 Real/crossover/payoff, equity monotonicity, IRR wipeouts, DTI, ROI & formatters', () => {
      // 1. Equity monotonicity: raising initialEquity never creates a -108K totalYears cliff
      const salePrices = [300_000, 900_000, 1_800_000, 1_827_320, 2_000_000].map(
        (eq) =>
          calculateRealEstate({
            ...DEFAULT_REAL_ESTATE_INPUTS,
            initialEquity: eq,
            mortgageAmount: Math.max(0, 1_800_000 - eq),
          }).expectedSalePrice
      );
      for (const sp of salePrices) {
        expect(sp).toBeCloseTo(salePrices[0], 2);
      }

      // 2. calculateAnnualizedIRR handles total wipeout (-100%), -99% loss, and +72,800% short gain ((sqrt(3)^12 - 1) * 100)
      expect(calculateAnnualizedIRR([-100_000, 0, 0, 0])).toBe(-100);
      expect(calculateAnnualizedIRR([-100, ...new Array(11).fill(0), 1])).toBeCloseTo(-99.0, 1);
      expect(calculateAnnualizedIRR([-100, 0, 300])).toBeCloseTo(72_800, 0);

      // 3. HoldVsSell default 30y exactness & portfolio depletion (no phantom +1.97M ILS)
      const reDef = calculateRealEstate(DEFAULT_REAL_ESTATE_INPUTS, DEFAULT_GLOBAL_SETTINGS);
      const holdDef = calculateHoldVsSell(
        DEFAULT_REAL_ESTATE_INPUTS,
        reDef,
        DEFAULT_INVESTMENT_INPUTS,
        DEFAULT_GLOBAL_SETTINGS
      );
      expect(holdDef.rows[0].totalYearsFromStart).toBeCloseTo(reDef.totalYears, 8);
      expect(
        deflateToToday(
          holdDef.rows[0].cumulativeHoldNetProfit,
          holdDef.rows[0].totalYearsFromStart,
          DEFAULT_INVESTMENT_INPUTS.annualInflation,
          true
        )
      ).toBeCloseTo(reDef.netProfitReal, 2);

      // Depletion case: low sale proceeds + high growing rent + 3.3% Money Market -> must stay bounded
      const depReIn = {
        ...DEFAULT_REAL_ESTATE_INPUTS,
        marketValue: 1_500_000,
        annualAppreciation: 0,
        expectedRent: 9_000,
        holdRentGrowthRate: 4.0,
      };
      const depRe = calculateRealEstate(depReIn, DEFAULT_GLOBAL_SETTINGS);
      const depInvIn = { ...DEFAULT_INVESTMENT_INPUTS, expectedAnnualReturn: 3.3 };
      const depHold = calculateHoldVsSell(depReIn, depRe, depInvIn, DEFAULT_GLOBAL_SETTINGS);
      expect(depHold.rows[4].sellAndInvestNetProfit).toBeLessThan(100_000);

      // 4. HoldVsSell Year 1 crossover when rent covers mortgage from Month 1
      const highRentIn = { ...DEFAULT_REAL_ESTATE_INPUTS, expectedRent: 9_500 };
      const highRentHold = calculateHoldVsSell(
        highRentIn,
        calculateRealEstate(highRentIn, DEFAULT_GLOBAL_SETTINGS),
        DEFAULT_INVESTMENT_INPUTS,
        DEFAULT_GLOBAL_SETTINGS
      );
      expect(highRentHold.cashFlowCrossoverYearsFromHandover).toBe(1);
      expect(highRentHold.cashFlowCrossoverYear).toBe(2029);

      // 5. HoldVsSell table vs chart parity when manual rentalMonths = 150 (12.5y > 10y)
      const longReIn = {
        ...DEFAULT_REAL_ESTATE_INPUTS,
        autoLegalSaleRule: false,
        rentalMonths: 150,
      };
      const longRe = calculateRealEstate(longReIn, DEFAULT_GLOBAL_SETTINGS);
      const longHold = calculateHoldVsSell(
        longReIn,
        longRe,
        DEFAULT_INVESTMENT_INPUTS,
        DEFAULT_GLOBAL_SETTINGS
      );
      const y10Row = longHold.rows.find((r) => r.key === 'y10')!;
      expect(y10Row.sellAndInvestNetProfit).toBeCloseTo(y10Row.cumulativeHoldNetProfit, 2);

      // 6. HoldVsSell payoff-month insurance timing parity (loanTermYears = 5, rentalMonths = 36)
      const shortLoanIn = {
        ...DEFAULT_REAL_ESTATE_INPUTS,
        loanTermYears: 5,
        autoLegalSaleRule: false,
        rentalMonths: 36,
      };
      const shortLoanRe = calculateRealEstate(shortLoanIn, DEFAULT_GLOBAL_SETTINGS);
      const shortLoanHold = calculateHoldVsSell(
        shortLoanIn,
        shortLoanRe,
        DEFAULT_INVESTMENT_INPUTS,
        DEFAULT_GLOBAL_SETTINGS
      );
      expect(shortLoanHold.chartPoints[2].holdNetWealth).toBe(Math.round(shortLoanRe.netProfit));

      // 7. Zero-income DTI = 100% & 'red', cushion near 100% cash, non-round contractPrice, even 0+0 months
      const zeroInc = calculateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        netIncome: 0,
        bankRecognizedIncome: 0,
      });
      expect(zeroInc.dtiPercent).toBe(100);
      expect(zeroInc.actualDtiPercent).toBe(100);
      expect(zeroInc.dtiStatus).toBe('red');

      const cashCushionExcess = calculateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        initialEquity: 2_000_000,
        cashCushion: 50_000,
      });
      expect(cashCushionExcess.cushionMonthlyPaymentDelta).toBe(0);

      const nonRoundPrice = calculateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        contractPrice: 1_800_003,
      });
      const msSum = nonRoundPrice.computedMilestones.reduce((s, m) => s + m.totalAmount, 0);
      expect(msSum).toBe(1_800_003);

      const evenZero = calculateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        scheduleMode: 'even',
        constructionMonths: 0,
        autoLegalSaleRule: false,
        rentalMonths: 0,
      });
      expect(evenZero.rows.length).toBe(0);
      expect(evenZero.totalMonths).toBe(0);

      // 8. Positive-cashflow totalRoiPercent stability (no 3,179% blowup)
      const highSurplusRoi = calculateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        initialEquity: 1_000_000,
        expectedRent: 12_000,
        autoLegalSaleRule: false,
        rentalMonths: 180,
      });
      expect(highSurplusRoi.totalRoiPercent).toBeLessThan(300);
      expect(highSurplusRoi.totalRoiPercent).toBeGreaterThan(50);

      // 9. Formatter safety guards & BiDi LRI/PDI isolation
      expect(formatILS(Number.NaN)).toBe('—');
      expect(formatCompactILS(999_500)).toBe('\u20661.00M ₪\u2069');
      expect(formatILS(-177_279, true)).toBe('\u2066−177,279 ₪\u2069');
      expect(formatILS(364_690, true)).toBe('\u2066+364,690 ₪\u2069');
      expect(formatPercent(-5.4)).toBe('\u2066−5.4%\u2069');
      expect(Number.isFinite(deflateToToday(100_000, 6, -150, true))).toBe(true);
    });

    it('Zero-Tolerance QA3 regressions: construction unpaid balance timeline, grossed-up Mirror OOP parity, drag/CAGR/deflation & ExcelJS SSOT', () => {
      // 1. Tab 3 construction interim timeline includes unpaidContractBalance (Month 1 ~368K, NOT +1.56M)
      const defRe = calculateRealEstate(DEFAULT_REAL_ESTATE_INPUTS, DEFAULT_GLOBAL_SETTINGS);
      const defInv = calculateCapitalMarket(DEFAULT_INVESTMENT_INPUTS, DEFAULT_GLOBAL_SETTINGS);
      const defComp = calculateComparison(
        defRe,
        defInv,
        DEFAULT_REAL_ESTATE_INPUTS,
        DEFAULT_INVESTMENT_INPUTS,
        'mirror',
        DEFAULT_GLOBAL_SETTINGS
      );
      expect(defComp.timeline[0].realEstateNetProfit).toBeLessThan(500_000);
      expect(defComp.timeline[0].realEstateNetProfit).toBeGreaterThan(250_000);

      // 2. Mirror Mode OOP parity within ±1 ILS across positive rent surplus + taxes + trading fees
      const surplusCases = [
        { initialEquity: 1_900_000, mortgageAmount: 0, expectedRent: 7_000, taxTrack: 'real25' as TaxTrack, tradingFee: 0 },
        { initialEquity: 1_400_000, mortgageAmount: 400_000, expectedRent: 9_000, taxTrack: 'real25' as TaxTrack, tradingFee: 0.2 },
        { initialEquity: 1_400_000, mortgageAmount: 400_000, expectedRent: 9_000, taxTrack: 'nominal15' as TaxTrack, tradingFee: 0.1 },
        { initialEquity: 300_000, mortgageAmount: 1_500_000, expectedRent: 10_000, taxTrack: 'real25' as TaxTrack, tradingFee: 0 },
      ];
      for (const sc of surplusCases) {
        const rIn = {
          ...DEFAULT_REAL_ESTATE_INPUTS,
          initialEquity: sc.initialEquity,
          mortgageAmount: sc.mortgageAmount,
          expectedRent: sc.expectedRent,
        };
        const iIn = {
          ...DEFAULT_INVESTMENT_INPUTS,
          taxTrack: sc.taxTrack,
          tradingFeePercent: sc.tradingFee,
        };
        const rRes = calculateRealEstate(rIn, DEFAULT_GLOBAL_SETTINGS);
        const iRes = calculateCapitalMarket(iIn, DEFAULT_GLOBAL_SETTINGS);
        const cRes = calculateComparison(rRes, iRes, rIn, iIn, 'mirror', DEFAULT_GLOBAL_SETTINGS);
        expect(Math.abs(cRes.capitalMarketOutOfPocket - cRes.realEstateOutOfPocket)).toBeLessThanOrEqual(1);
      }

      // 3. capitalMarketTradingFees equals tradingFeeDrag in Custom & Mirror modes
      const tradeInvIn = {
        ...DEFAULT_INVESTMENT_INPUTS,
        horizonYears: 15,
        annualManagementFee: 0.6,
        tradingFeePercent: 0.5,
      };
      const tradeInv = calculateCapitalMarket(tradeInvIn, DEFAULT_GLOBAL_SETTINGS);
      const tradeComp = calculateComparison(
        defRe,
        tradeInv,
        DEFAULT_REAL_ESTATE_INPUTS,
        tradeInvIn,
        'custom',
        DEFAULT_GLOBAL_SETTINGS
      );
      expect(tradeComp.capitalMarketTradingFees).toBeCloseTo(tradeInv.tradingFeeDrag, 2);
      expect(
        tradeComp.capitalMarketManagementFeeDrag +
          tradeComp.capitalMarketTradingFees +
          tradeComp.capitalMarketTax
      ).toBeCloseTo(tradeComp.capitalMarketTotalDeductions, 1);

      // 4. annualizedNetCagr reflects true flow-weighted IRR & -100% wipeout
      expect(defInv.annualizedNetCagr).toBeGreaterThan(7.0);
      expect(defInv.annualizedNetCagr).toBeLessThan(8.0);
      const wipedOutInv = calculateCapitalMarket({
        ...DEFAULT_INVESTMENT_INPUTS,
        annualManagementFee: 100,
      });
      expect(wipedOutInv.annualizedNetCagr).toBe(-100);

      // 5. findBreakEvenStockReturn returns null on all-zero deposits
      expect(findBreakEvenStockReturn([0, 0, 0], 0, DEFAULT_INVESTMENT_INPUTS, 2.5)).toBeNull();

      // 6. flipSalePriceDropPercentReal accurate under -2% deflation
      const negInfSettings: GlobalSimulationSettings = { showRealValues: true, annualInflation: -2 };
      const negInvIn = { ...DEFAULT_INVESTMENT_INPUTS, horizonYears: 15, annualInflation: -2, showRealValues: true };
      const negRe = calculateRealEstate(DEFAULT_REAL_ESTATE_INPUTS, negInfSettings);
      const negInv = calculateCapitalMarket(negInvIn, negInfSettings);
      const negComp = calculateComparison(
        negRe,
        negInv,
        DEFAULT_REAL_ESTATE_INPUTS,
        negInvIn,
        'custom',
        negInfSettings
      );
      const reAtNegFlip = calculateRealEstate(
        {
          ...DEFAULT_REAL_ESTATE_INPUTS,
          marketValue: DEFAULT_REAL_ESTATE_INPUTS.marketValue * (1 - negComp.flipSalePriceDropPercentReal / 100),
        },
        negInfSettings
      );
      expect(Math.abs(reAtNegFlip.netProfitReal - negInv.netProfitReal)).toBeLessThanOrEqual(50);

      // 7. Programmatic ExcelJS Export Audit (Nominal & Real SSOT parity)
      for (const showReal of [false, true]) {
        const gs: GlobalSimulationSettings = {
          showRealValues: showReal,
          annualInflation: DEFAULT_INVESTMENT_INPUTS.annualInflation,
        };
        const st = {
          ...DEFAULT_SIMULATOR_STATE,
          showRealValues: showReal,
          investment: { ...DEFAULT_INVESTMENT_INPUTS, showRealValues: showReal },
        };
        const reS = calculateRealEstate(st.realEstate, gs);
        const invS = calculateCapitalMarket(st.investment, gs);
        const holdS = calculateHoldVsSell(st.realEstate, reS, st.investment, gs);
        const compS = calculateComparison(reS, invS, st.realEstate, st.investment, st.comparisonMode, gs);
        const wb = buildSimulationWorkbook(st, reS, invS, compS, holdS, 'בדיקת אקסל');

        const ws1 = wb.getWorksheet('סיכום והשוואה')!;
        const ws2 = wb.getWorksheet('נדלן ומשכנתא - תזרים חודשי')!;
        const ws4 = wb.getWorksheet('השוואה ראש בראש')!;

        // Sheet 1 Row 5 = Net Profit KPI (Rows 1-2 banner, Row 3 blank, Row 4 table header)
        const netRow = ws1.getRow(5);
        const expectedRe = Math.round(showReal ? reS.netProfitReal : reS.netProfit);
        const expectedCm = Math.round(
          showReal ? compS.capitalMarketNetProfitReal : compS.capitalMarketNetProfit
        );
        expect(netRow.getCell(2).value).toBe(expectedRe);
        expect(netRow.getCell(3).value).toBe(expectedCm);

        // Sheet 2 Milestone 2.2.2 (index 1 after header) must equal 234,000 in both total & equity+gap
        const msHeaderIdx = ws2
          .getColumn(1)
          .values.findIndex((v) => v === 'סעיף חוזה');
        expect(msHeaderIdx).toBeGreaterThan(0);
        const m2Row = ws2.getRow(msHeaderIdx + 2);
        expect(m2Row.getCell(4).value).toBe(234_000);
        expect(m2Row.getCell(5).value).toBe(234_000); // equityPortion + gapPortion

        // Sheet 2 Hold-vs-Sell Row 0 must equal Sheet 1 Net Profit (0 ILS Real drift!)
        const holdHeaderIdx = ws2
          .getColumn(1)
          .values.findIndex((v) => v === 'אופק החזקה');
        const holdRow0 = ws2.getRow(holdHeaderIdx + 1);
        expect(holdRow0.getCell(7).value).toBe(expectedRe);

        // Sheet 4 timeline last row must equal Sheet 1 Net Profit on both sides
        const lastTimelineRow = ws4.getRow(ws4.rowCount);
        expect(lastTimelineRow.getCell(3).value).toBe(expectedRe);
        expect(lastTimelineRow.getCell(4).value).toBe(expectedCm);
      }
    });

    it('Tab 3 Realized P&L (מימוש בפועל) tracks <= 0 trough through handover and matches Tab 1 Net Profit within ±1 ILS across all combos', () => {
      const combos: Array<{
        graceMode: GraceMode;
        gapFundingMode: GapFundingMode;
        cashCushion: number;
        handoverSoftnessEnabled: boolean;
        contractPrice: number;
        expectedRent: number;
        capitalGainsTaxExempt: boolean;
        rentalMonths: number;
        autoLegalSaleRule: boolean;
      }> = [
        {
          graceMode: 'partial',
          gapFundingMode: 'family',
          cashCushion: 0,
          handoverSoftnessEnabled: false,
          contractPrice: 1_800_000,
          expectedRent: 5_500,
          capitalGainsTaxExempt: true,
          rentalMonths: 36,
          autoLegalSaleRule: true,
        },
        {
          graceMode: 'none',
          gapFundingMode: 'loan',
          cashCushion: 30_000,
          handoverSoftnessEnabled: true,
          contractPrice: 2_150_000,
          expectedRent: 7_200,
          capitalGainsTaxExempt: false,
          rentalMonths: 60,
          autoLegalSaleRule: false,
        },
        {
          graceMode: 'full',
          gapFundingMode: 'loan',
          cashCushion: 40_000,
          handoverSoftnessEnabled: false,
          contractPrice: 1_800_000,
          expectedRent: 5_800,
          capitalGainsTaxExempt: true,
          rentalMonths: 96,
          autoLegalSaleRule: false,
        },
        {
          graceMode: 'partial',
          gapFundingMode: 'family',
          cashCushion: 0,
          handoverSoftnessEnabled: true,
          contractPrice: 2_400_000,
          expectedRent: 6_500,
          capitalGainsTaxExempt: false,
          rentalMonths: 144,
          autoLegalSaleRule: false,
        },
      ];

      for (const c of combos) {
        for (const showReal of [false, true]) {
          const rIn = {
            ...DEFAULT_REAL_ESTATE_INPUTS,
            ...c,
          };
          const gs: GlobalSimulationSettings = {
            showRealValues: showReal,
            annualInflation: DEFAULT_INVESTMENT_INPUTS.annualInflation,
          };
          const rRes = calculateRealEstate(rIn, gs);
          const iRes = calculateCapitalMarket({ ...DEFAULT_INVESTMENT_INPUTS, showRealValues: showReal }, gs);
          const cRes = calculateComparison(rRes, iRes, rIn, DEFAULT_INVESTMENT_INPUTS, 'mirror', gs);

          // 1. Series length matches saleMonth dynamically
          expect(cRes.saleMonth).toBe(rRes.totalMonths);
          expect(cRes.timeline.length).toBe(rRes.totalMonths);

          // 2. During construction (m <= handoverMonth), realized P&L is strictly <= 0 and equals -cumRealizedExpenses
          const constructionPts = cRes.timeline.filter((pt) => pt.month < cRes.handoverMonth);
          for (const pt of constructionPts) {
            expect(pt.realizedRealEstatePnl).toBeLessThanOrEqual(0);
            expect(Math.abs(pt.realizedRealEstatePnl + pt.cumRealizedExpenses)).toBeLessThanOrEqual(1);
            expect(Number.isFinite(pt.realizedRealEstatePnl)).toBe(true);
            expect(Number.isFinite(pt.realizedRealEstatePnlReal)).toBe(true);
          }

          // 3. Handover trough is negative & matches realizedTroughAtHandover
          expect(cRes.realizedTroughAtHandover).toBeLessThan(0);

          // 4. At saleMonth: exact SSOT parity within ±1 ILS (Nominal & Real)
          const salePt = cRes.timeline[cRes.saleMonth - 1];
          expect(salePt.phase).toBe('sale');
          expect(Math.abs(salePt.realizedRealEstatePnl - Math.round(rRes.netProfit))).toBeLessThanOrEqual(1);
          expect(Math.abs(salePt.realizedRealEstatePnlReal - Math.round(rRes.netProfitReal))).toBeLessThanOrEqual(1);
          expect(salePt.capitalMarketNetProfit).toBe(Math.round(cRes.capitalMarketNetProfit));
          expect(salePt.capitalMarketNetProfitReal).toBe(Math.round(cRes.capitalMarketNetProfitReal));
        }
      }
    });

    it('verifies all 8 Tab 3 chart states, parameter-play isolation, and stress scenarios A-E', () => {
      // 1. All 8 states: (Realized/Paper) x (Mirror/Custom) x (Nominal/Real 2026)
      for (const compMode of ['mirror', 'custom'] as const) {
        for (const showReal of [false, true]) {
          const gs: GlobalSimulationSettings = {
            showRealValues: showReal,
            annualInflation: DEFAULT_INVESTMENT_INPUTS.annualInflation,
          };
          const invIn = { ...DEFAULT_INVESTMENT_INPUTS, showRealValues: showReal };
          const rRes = calculateRealEstate(DEFAULT_REAL_ESTATE_INPUTS, gs);
          const iRes = calculateCapitalMarket(invIn, gs);
          const cRes = calculateComparison(rRes, iRes, DEFAULT_REAL_ESTATE_INPUTS, invIn, compMode, gs);

          const lastPt = cRes.timeline[cRes.timeline.length - 1];
          const reEnd = showReal ? lastPt.realizedRealEstatePnlReal : lastPt.realizedRealEstatePnl;
          const paperEnd = showReal ? lastPt.realEstateNetProfitReal : lastPt.realEstateNetProfit;
          const expectedRe = Math.round(showReal ? rRes.netProfitReal : rRes.netProfit);
          expect(Math.abs(reEnd - expectedRe)).toBeLessThanOrEqual(1);
          expect(Math.abs(paperEnd - expectedRe)).toBeLessThanOrEqual(1);

          if (compMode === 'custom') {
            const expectedCm = Math.round(showReal ? iRes.netProfitReal : iRes.netProfitNominal);
            const cmAtExit = cRes.timeline[invIn.horizonYears * 12 - 1];
            const cmVal = showReal ? cmAtExit.capitalMarketNetProfitReal : cmAtExit.capitalMarketNetProfit;
            expect(cmVal).toBe(expectedCm);
          } else {
            const expectedCm = Math.round(showReal ? cRes.capitalMarketNetProfitReal : cRes.capitalMarketNetProfit);
            const cmVal = showReal ? lastPt.capitalMarketNetProfitReal : lastPt.capitalMarketNetProfit;
            expect(cmVal).toBe(expectedCm);
          }
        }
      }

      // 2. Strict Non-Leakage Isolation: Apartment Specs, Household Expenses, & Step-Ups in Mirror Mode
      const baseGs: GlobalSimulationSettings = { showRealValues: false, annualInflation: 2.5 };
      const baseRe = calculateRealEstate(DEFAULT_REAL_ESTATE_INPUTS, baseGs);
      const baseInv = calculateCapitalMarket(DEFAULT_INVESTMENT_INPUTS, baseGs);
      const baseComp = calculateComparison(baseRe, baseInv, DEFAULT_REAL_ESTATE_INPUTS, DEFAULT_INVESTMENT_INPUTS, 'mirror', baseGs);

      const mutatedSpecsRe = {
        ...DEFAULT_REAL_ESTATE_INPUTS,
        apartmentRooms: 6,
        apartmentBuiltSqm: 160,
        apartmentBalconySqm: 40,
        apartmentParkingSpots: 2,
        apartmentHasStorage: false,
        netIncome: 50_000,
        expenses: { ...DEFAULT_REAL_ESTATE_INPUTS.expenses, currentRent: 10_000 },
      };
      const isoRe = calculateRealEstate(mutatedSpecsRe, baseGs);
      expect(isoRe.netProfit).toBe(baseRe.netProfit);
      const isoComp = calculateComparison(isoRe, baseInv, mutatedSpecsRe, DEFAULT_INVESTMENT_INPUTS, 'mirror', baseGs);
      expect(isoComp.realEstateNetProfit).toBe(baseComp.realEstateNetProfit);
      expect(isoComp.capitalMarketNetProfit).toBe(baseComp.capitalMarketNetProfit);

      // Tab 2 step-ups must not leak into Mirror Mode or Real Estate
      const withStepUp = {
        ...DEFAULT_INVESTMENT_INPUTS,
        depositStepUps: [{ id: 's1', timingType: 'year' as const, timingValue: 2, mode: 'add' as const, amount: 3_000 }],
      };
      const stepInv = calculateCapitalMarket(withStepUp, baseGs);
      expect(stepInv.netProfitNominal).toBeGreaterThan(baseInv.netProfitNominal);
      const stepMirror = calculateComparison(baseRe, stepInv, DEFAULT_REAL_ESTATE_INPUTS, withStepUp, 'mirror', baseGs);
      expect(stepMirror.capitalMarketNetProfit).toBe(baseComp.capitalMarketNetProfit);

      // 3. Combined Stress Scenarios A-E (zero NaN/Infinity & ±1 ILS SSOT parity)
      const stressConfigs = [
        // A: Conservative Stress
        {
          re: { ...DEFAULT_REAL_ESTATE_INPUTS, annualInterestRate: 5.8, annualAppreciation: 0.5, gapFundingMode: 'loan' as const, handoverSoftnessEnabled: true },
          inv: DEFAULT_INVESTMENT_INPUTS,
          mode: 'mirror' as const,
          real: false,
        },
        // B: Loss-making RE edge case
        {
          re: { ...DEFAULT_REAL_ESTATE_INPUTS, salePriceMode: 'manual' as const, manualSalePrice: 1_550_000 },
          inv: DEFAULT_INVESTMENT_INPUTS,
          mode: 'mirror' as const,
          real: false,
        },
        // C: 15-year hold, No Grace, 7,000 ILS rent
        {
          re: { ...DEFAULT_REAL_ESTATE_INPUTS, graceMode: 'none' as const, rentalMonths: 154, expectedRent: 7_000 },
          inv: { ...DEFAULT_INVESTMENT_INPUTS, riskProfile: 'generalEquity' as const, expectedAnnualReturn: 8.5 },
          mode: 'mirror' as const,
          real: false,
        },
        // D: Custom Mode with step-ups & 0% Hishtalmut
        {
          re: DEFAULT_REAL_ESTATE_INPUTS,
          inv: { ...withStepUp, initialLumpSum: 250_000, monthlyContribution: 3_000, taxTrack: 'exempt' as const },
          mode: 'custom' as const,
          real: false,
        },
        // E: High Inflation 4.5% in Real 2026 Mode
        {
          re: DEFAULT_REAL_ESTATE_INPUTS,
          inv: { ...DEFAULT_INVESTMENT_INPUTS, annualInflation: 4.5, showRealValues: true },
          mode: 'mirror' as const,
          real: true,
        },
      ];

      for (const sc of stressConfigs) {
        const gs: GlobalSimulationSettings = { showRealValues: sc.real, annualInflation: sc.inv.annualInflation };
        const r = calculateRealEstate(sc.re, gs);
        const i = calculateCapitalMarket(sc.inv, gs);
        const c = calculateComparison(r, i, sc.re, sc.inv, sc.mode, gs);
        const salePt = c.timeline[c.saleMonth - 1];
        const actualRe = sc.real ? salePt.realizedRealEstatePnlReal : salePt.realizedRealEstatePnl;
        const expectedRe = Math.round(sc.real ? r.netProfitReal : r.netProfit);
        expect(Number.isFinite(actualRe)).toBe(true);
        expect(Math.abs(actualRe - expectedRe)).toBeLessThanOrEqual(1);
      }
    });
  });
});



