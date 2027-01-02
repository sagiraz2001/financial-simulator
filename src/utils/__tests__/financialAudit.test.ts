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
      const gapModes: GapFundingMode[] = ['family', 'loan', 'mortgage'];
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

                    // 2. Funding parity (nonMortgageGap excludes mortgageGapAdded which is inside totalMortgageDrawn)
                    const fLhs =
                      r.equityUsedUpfront +
                      r.nonMortgageGap +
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
      expect(checkedCount).toBe(432);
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

    it('Feature 1 Cash Reconciliation holds to ±1 ILS across 36+ combinations (Nominal & Real 2026, incl. surplus & losses)', () => {
      const gapModes: GapFundingMode[] = ['family', 'loan', 'mortgage'];
      const graceModes: GraceMode[] = ['partial', 'none'];
      const cushions = [0, 30_000, 40_000];
      const softnessOpts = [false, true];
      let casesChecked = 0;

      for (const gapFundingMode of gapModes) {
        for (const graceMode of graceModes) {
          for (const cashCushion of cushions) {
            for (const handoverSoftnessEnabled of softnessOpts) {
              for (const showReal of [false, true]) {
                const gs: GlobalSimulationSettings = { showRealValues: showReal, annualInflation: 2.5 };
                const inp = {
                  ...DEFAULT_REAL_ESTATE_INPUTS,
                  gapFundingMode,
                  graceMode,
                  cashCushion,
                  handoverSoftnessEnabled,
                };
                const r = calculateRealEstate(inp, gs);

                // 1. Cash-in-hand equation at sale
                const expectedCashFromSale =
                  r.expectedSalePrice -
                  r.remainingBalanceAtExit -
                  inp.sellingCosts -
                  r.capitalGainsTax -
                  r.remainingGapDebtAtExit;
                expect(Math.abs(r.cashFromSale - expectedCashFromSale)).toBeLessThanOrEqual(1);

                // 2. Nominal Cash Reconciliation identity
                const reconNom = r.totalNetCashEnding - r.equityUsedUpfront - r.additionalCashOutOfPocket;
                expect(Math.abs(reconNom - r.netProfit)).toBeLessThanOrEqual(1);

                // 3. Real 2026 Cash Reconciliation identity
                const reconReal =
                  r.totalNetCashEndingReal - r.equityUsedUpfrontReal - r.additionalCashOutOfPocketReal;
                expect(Math.abs(reconReal - r.netProfitReal)).toBeLessThanOrEqual(1);

                // 4. Economic P&L identity (Nominal & Real 2026 closing formula bridge)
                const econ =
                  r.expectedSalePrice -
                  inp.contractPrice +
                  r.totalGrossRentBeforeVacancy -
                  r.deductions.totalAllExpensesAndTaxes;
                expect(Math.abs(r.netProfit - econ)).toBeLessThanOrEqual(1);

                const grossCapitalGainDisplay = deflateToToday(
                  r.expectedSalePrice - inp.contractPrice,
                  r.totalYears,
                  gs.annualInflation,
                  showReal
                );
                const grossRentalIncomeDisplay = deflateToToday(
                  r.totalGrossRentBeforeVacancy,
                  r.totalYears,
                  gs.annualInflation,
                  showReal
                );
                const totalExpensesDisplay = deflateToToday(
                  r.deductions.totalAllExpensesAndTaxes,
                  r.totalYears,
                  gs.annualInflation,
                  showReal
                );
                const displayedNetProfit = showReal ? r.netProfitReal : r.netProfit;
                expect(
                  Math.abs(
                    grossCapitalGainDisplay +
                      grossRentalIncomeDisplay -
                      totalExpensesDisplay -
                      displayedNetProfit
                  )
                ).toBeLessThanOrEqual(1);

                // 5. Principal conservation: sum(principalPaid) + remainingBalanceAtExit === totalMortgageDrawn
                const sumPrincipal = r.rows.reduce((s, row) => s + row.principalPaid, 0);
                expect(Math.abs(sumPrincipal + r.remainingBalanceAtExit - r.totalMortgageDrawn)).toBeLessThanOrEqual(1);

                casesChecked += 1;
              }
            }
          }
        }
      }
      expect(casesChecked).toBe(72);

      // High-equity positive rental surplus & loss-making sale reconciliation
      for (const extra of [
        { initialEquity: 1_900_000, mortgageAmount: 0, expectedRent: 8_500 },
        { salePriceMode: 'manual' as const, manualSalePrice: 1_450_000 },
      ]) {
        const inp = { ...DEFAULT_REAL_ESTATE_INPUTS, ...extra };
        const r = calculateRealEstate(inp, { showRealValues: true, annualInflation: 3.0 });
        expect(Math.abs(r.totalNetCashEnding - r.equityUsedUpfront - r.additionalCashOutOfPocket - r.netProfit)).toBeLessThanOrEqual(1);
        expect(Math.abs(r.totalNetCashEndingReal - r.equityUsedUpfrontReal - r.additionalCashOutOfPocketReal - r.netProfitReal)).toBeLessThanOrEqual(1);
      }
    });

    it('Feature 2 (תוספת למשכנתא): enforces BOI Mehir Matara caps, Milestone 2 drawdown, zero valuation jump, DTI, Break-Even & IRR NPV≈0', () => {
      const fam = calculateRealEstate({ ...DEFAULT_REAL_ESTATE_INPUTS, gapFundingMode: 'family' });
      const loan = calculateRealEstate({ ...DEFAULT_REAL_ESTATE_INPUTS, gapFundingMode: 'loan' });
      const mtg = calculateRealEstate({ ...DEFAULT_REAL_ESTATE_INPUTS, gapFundingMode: 'mortgage' });

      // Default 300K equity -> full 87,320 contractor gap rolls into Milestone 2
      expect(mtg.upfrontEquityGap).toBe(87_320);
      expect(mtg.maxLegalMortgage).toBe(1_620_000);
      expect(mtg.mortgageGapAdded).toBe(87_320);
      expect(mtg.uncoveredGap).toBe(0);
      expect(mtg.nonMortgageGap).toBe(0);
      expect(mtg.remainingGapDebtAtExit).toBe(0);
      expect(mtg.gapLoanMonthlyPayment).toBe(0);
      expect(mtg.totalMortgageDrawn).toBe(1_527_320);
      expect(mtg.computedMilestones[1].mortgageDrawdown).toBe(87_320);
      expect(mtg.cushionMonthlyPaymentDelta).toBe(0);

      // Zero phantom appreciation jump!
      expect(mtg.expectedSalePrice).toBeCloseTo(fam.expectedSalePrice, 4);
      expect(mtg.expectedSalePrice).toBeCloseTo(loan.expectedSalePrice, 4);

      // Higher construction interest, higher Spitzer PMT, higher Bank DTI than family
      expect(mtg.totalConstructionInterest).toBeGreaterThan(fam.totalConstructionInterest);
      expect(mtg.fullMonthlyMortgagePayment).toBeGreaterThan(fam.fullMonthlyMortgagePayment);
      expect(mtg.dtiPercent).toBeGreaterThan(fam.dtiPercent);
      expect(mtg.actualDtiPercent).toBeCloseTo(mtg.fullMonthlyMortgagePayment / DEFAULT_REAL_ESTATE_INPUTS.netIncome * 100, 4);

      // HoldVsSell Row 0 exact continuity under 'mortgage'
      const holdMtg = calculateHoldVsSell(
        { ...DEFAULT_REAL_ESTATE_INPUTS, gapFundingMode: 'mortgage' },
        mtg,
        DEFAULT_INVESTMENT_INPUTS,
        DEFAULT_GLOBAL_SETTINGS
      );
      expect(Math.abs(holdMtg.rows[0].cumulativeHoldNetProfit - mtg.netProfit)).toBeLessThanOrEqual(1);
      expect(Math.abs(holdMtg.rows[0].propertyValue - mtg.expectedSalePrice)).toBeLessThanOrEqual(1);

      // BOI 90% contract cap binds at low equities (120K, 80K, 0) & closing fees stay unmortgaged
      for (const [eq, expectedUncovered] of [
        [120_000, 87_320],
        [80_000, 127_320],
        [0, 207_320],
      ] as const) {
        const r = calculateRealEstate({
          ...DEFAULT_REAL_ESTATE_INPUTS,
          initialEquity: eq,
          gapFundingMode: 'mortgage',
        });
        expect(r.maxLegalMortgage).toBe(1_620_000);
        expect(r.mortgageGapAdded).toBe(180_000);
        expect(r.uncoveredGap).toBe(expectedUncovered);
        expect(r.remainingGapDebtAtExit).toBe(expectedUncovered);
        expect(r.totalMortgageDrawn).toBe(1_620_000);
        const fLhs = r.equityUsedUpfront + r.nonMortgageGap + r.totalMortgageDrawn + r.laterAncillaryCosts;
        expect(Math.abs(fLhs - (DEFAULT_REAL_ESTATE_INPUTS.contractPrice + r.effectiveAncillaryCosts))).toBeLessThanOrEqual(1);
      }

      // BOI 75% marketValue cap binds when marketValue = 2,000,000 (max = 1,500,000; headroom = 60,000)
      const lowMv = calculateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        marketValue: 2_000_000,
        gapFundingMode: 'mortgage',
      });
      expect(lowMv.maxLegalMortgage).toBe(1_500_000);
      expect(lowMv.mortgageGapAdded).toBe(60_000);
      expect(lowMv.uncoveredGap).toBe(27_320);

      // Independent closed-form Spitzer PMT proof across rates & terms
      for (const rate of [3.5, 4.7, 6.0]) {
        for (const years of [15, 20, 30]) {
          const P = 1_527_320;
          const r = rate / 100 / 12;
          const n = years * 12;
          const golden = P * (r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
          expect(Math.abs(calcSpitzerPMT(P, r, n) - golden)).toBeLessThan(1e-6);
        }
      }

      // Break-Even Sale Price round-trip within ±50 ILS
      const reAtBe = calculateRealEstate({
        ...DEFAULT_REAL_ESTATE_INPUTS,
        gapFundingMode: 'mortgage',
        salePriceMode: 'manual',
        manualSalePrice: mtg.breakEvenSalePrice,
      });
      expect(Math.abs(reAtBe.netProfit)).toBeLessThanOrEqual(50);

      // IRR NPV-at-IRR ≈ 0
      const irrFlows = [
        -(mtg.equityUsedUpfront + mtg.laterAncillaryCosts),
        ...mtg.rows.map((row) => row.netCashFlowToDeal),
      ];
      irrFlows[irrFlows.length - 1] += mtg.cashFromSale;
      const monthlyIrr = Math.pow(1 + mtg.annualizedIrrPercent / 100, 1 / 12) - 1;
      const npv = irrFlows.reduce((acc, cf, t) => acc + cf / Math.pow(1 + monthlyIrr, t), 0);
      expect(Math.abs(npv)).toBeLessThan(5);

      // 8-state Chart SSOT + Mirror OOP parity + Custom non-leakage WITH 'mortgage' active
      const invDef = calculateCapitalMarket(DEFAULT_INVESTMENT_INPUTS, DEFAULT_GLOBAL_SETTINGS);
      for (const mode of ['mirror', 'custom'] as const) {
        for (const showReal of [false, true]) {
          const gs: GlobalSimulationSettings = { showRealValues: showReal, annualInflation: 2.5 };
          const invIn = { ...DEFAULT_INVESTMENT_INPUTS, showRealValues: showReal };
          const reIn = { ...DEFAULT_REAL_ESTATE_INPUTS, gapFundingMode: 'mortgage' as const };
          const rS = calculateRealEstate(reIn, gs);
          const iS = calculateCapitalMarket(invIn, gs);
          const cS = calculateComparison(rS, iS, reIn, invIn, mode, gs);
          const salePt = cS.timeline[cS.saleMonth - 1];
          const expectedRe = Math.round(showReal ? rS.netProfitReal : rS.netProfit);
          expect(Math.abs((showReal ? salePt.realizedRealEstatePnlReal : salePt.realizedRealEstatePnl) - expectedRe)).toBeLessThanOrEqual(1);
          expect(Math.abs((showReal ? salePt.realEstateNetProfitReal : salePt.realEstateNetProfit) - expectedRe)).toBeLessThanOrEqual(1);
          if (mode === 'mirror') {
            expect(Math.abs(cS.capitalMarketOutOfPocket - cS.realEstateOutOfPocket)).toBeLessThanOrEqual(1);
          } else {
            expect(cS.capitalMarketNetProfit).toBe(invDef.netProfitNominal);
          }
          expect(cS.realEstateExitValue).toBeCloseTo(rS.totalNetCashEnding, 2);
        }
      }

      // ExcelJS export parity under 'mortgage'
      const mtgState = {
        ...DEFAULT_SIMULATOR_STATE,
        realEstate: { ...DEFAULT_REAL_ESTATE_INPUTS, gapFundingMode: 'mortgage' as const },
      };
      const mtgComp = calculateComparison(
        mtg,
        invDef,
        mtgState.realEstate,
        mtgState.investment,
        'mirror',
        DEFAULT_GLOBAL_SETTINGS
      );
      const wb = buildSimulationWorkbook(mtgState, mtg, invDef, mtgComp, holdMtg, 'תוספת למשכנתא');
      const ws1 = wb.getWorksheet('סיכום והשוואה')!;
      expect(ws1.getRow(5).getCell(2).value).toBe(Math.round(mtg.netProfit));
      expect(ws1.getRow(6).getCell(2).value).toBe(Math.round(mtg.totalNetCashEnding));
      expect(String(ws1.getRow(10).getCell(4).value)).toContain('תוספת למשכנתא');
    });

    it('Extreme Edge-Case & Boundary Fuzz Suite: ZERO NaN/Infinity/-0 across all extremes', () => {
      const fuzzCases: Array<{
        re: Partial<typeof DEFAULT_REAL_ESTATE_INPUTS>;
        inv: Partial<typeof DEFAULT_INVESTMENT_INPUTS>;
        inf: number;
        real: boolean;
      }> = [
        { re: { annualInterestRate: 0, annualMadadRate: 0, annualAppreciation: 0 }, inv: { expectedAnnualReturn: 0 }, inf: 0, real: false },
        { re: { initialEquity: 0, gapFundingMode: 'family' }, inv: {}, inf: 2.5, real: false },
        { re: { initialEquity: 0, gapFundingMode: 'loan' }, inv: {}, inf: 2.5, real: false },
        { re: { initialEquity: 0, gapFundingMode: 'mortgage' }, inv: {}, inf: 2.5, real: false },
        { re: { initialEquity: 80_000, gapFundingMode: 'family' }, inv: {}, inf: 2.5, real: true },
        { re: { initialEquity: 80_000, gapFundingMode: 'loan' }, inv: {}, inf: 2.5, real: true },
        { re: { initialEquity: 80_000, gapFundingMode: 'mortgage' }, inv: {}, inf: 2.5, real: true },
        { re: { initialEquity: 120_000, gapFundingMode: 'family' }, inv: {}, inf: 2.5, real: true },
        { re: { initialEquity: 120_000, gapFundingMode: 'loan' }, inv: {}, inf: 2.5, real: true },
        { re: { initialEquity: 120_000, gapFundingMode: 'mortgage' }, inv: {}, inf: 2.5, real: true },
        { re: { initialEquity: 2_500_000, mortgageAmount: 0 }, inv: {}, inf: 2.5, real: false },
        { re: { contractPrice: 2_600_000, marketValue: 3_100_000 }, inv: {}, inf: 2.5, real: false },
        { re: { expectedRent: 7_500 }, inv: {}, inf: 2.5, real: false },
        { re: { salePriceMode: 'manual', manualSalePrice: 1_200_000 }, inv: {}, inf: 2.5, real: false },
        { re: {}, inv: { horizonYears: 5, annualInflation: 5.0 }, inf: 5.0, real: true },
        { re: { autoLegalSaleRule: false, rentalMonths: 213 }, inv: { horizonYears: 20, annualInflation: 5.0 }, inf: 5.0, real: true },
      ];

      for (const fc of fuzzCases) {
        const gs: GlobalSimulationSettings = { showRealValues: fc.real, annualInflation: fc.inf };
        const rIn = { ...DEFAULT_REAL_ESTATE_INPUTS, ...fc.re };
        const iIn = { ...DEFAULT_INVESTMENT_INPUTS, ...fc.inv, annualInflation: fc.inf, showRealValues: fc.real };
        const r = calculateRealEstate(rIn, gs);
        const i = calculateCapitalMarket(iIn, gs);
        const c = calculateComparison(r, i, rIn, iIn, 'mirror', gs);

        for (const num of [
          r.netProfit,
          r.netProfitReal,
          r.cashFromSale,
          r.totalNetCashEnding,
          r.additionalCashOutOfPocket,
          r.annualizedIrrPercent,
          r.breakEvenSalePrice,
          r.dtiPercent,
          i.netProfitNominal,
          i.netProfitReal,
          i.netFinalBalanceNominal,
          c.realEstateNetProfit,
          c.capitalMarketNetProfit,
          c.realEstateExitValue,
          c.capitalMarketExitValue,
        ]) {
          expect(Number.isFinite(num)).toBe(true);
        }
        expect(Object.is(r.netProfit, -0)).toBe(false);
        expect(formatILS(0, true)).not.toContain('−0');
        expect(Math.abs(r.totalNetCashEnding - r.equityUsedUpfront - r.additionalCashOutOfPocket - r.netProfit)).toBeLessThanOrEqual(1);
        expect(Math.abs(i.netFinalBalanceNominal - (i.totalDeposited + i.netProfitNominal))).toBeLessThanOrEqual(0.05);
      }
    });

    it('QA1-QA4 Regression Lock: Normal vs. Early Day-45 Timeline, CGT Invariance, Cushion Delta, M3 Non-Indexed, High IRR, Depleted Mirror OOP & ExcelJS BiDi/-0', () => {
      // 1. Strict Normal Timeline Preservation ('family' & 'loan') vs Early Day-45 Propagation ('mortgage')
      const fam = calculateRealEstate({ ...DEFAULT_REAL_ESTATE_INPUTS, gapFundingMode: 'family' }, DEFAULT_GLOBAL_SETTINGS);
      const loan = calculateRealEstate({ ...DEFAULT_REAL_ESTATE_INPUTS, gapFundingMode: 'loan' }, DEFAULT_GLOBAL_SETTINGS);
      const mtg = calculateRealEstate({ ...DEFAULT_REAL_ESTATE_INPUTS, gapFundingMode: 'mortgage' }, DEFAULT_GLOBAL_SETTINGS);

      expect(fam.firstDrawdownDateYM).toBe('2027-07');
      expect(loan.firstDrawdownDateYM).toBe('2027-07');
      expect(fam.rows[0].dateYM).toBe('2027-07');
      expect(loan.rows[0].dateYM).toBe('2027-07');
      expect(fam.totalMonths).toBe(73);
      expect(loan.totalMonths).toBe(73);

      expect(mtg.firstDrawdownDateYM).toBe('2027-02');
      expect(mtg.rows[0].dateYM).toBe('2027-02');
      expect(mtg.rows[0].trancheDrawn).toBeCloseTo(87_320, 2);
      expect(mtg.totalMonths).toBe(78);
      expect(mtg.totalConstructionInsurance - fam.totalConstructionInsurance).toBeCloseTo(1_000, 2);
      expect(mtg.totalConstructionMortgagePaid - fam.totalConstructionMortgagePaid).toBeGreaterThan(10_500);

      // No-Grace under 'mortgage' amortizes principal starting Month 1 (Feb 2027)
      const mtgNoGrace = calculateRealEstate(
        { ...DEFAULT_REAL_ESTATE_INPUTS, gapFundingMode: 'mortgage', graceMode: 'none' },
        DEFAULT_GLOBAL_SETTINGS
      );
      expect(mtgNoGrace.rows[0].dateYM).toBe('2027-02');
      expect(mtgNoGrace.rows[0].principalPaid).toBeGreaterThan(0);

      // High equity (500K) with 'mortgage' -> 0 gap -> stays strictly at Milestone 3 (2027-07), 0 ILS diff vs family
      const famHighEq = calculateRealEstate(
        { ...DEFAULT_REAL_ESTATE_INPUTS, initialEquity: 500_000, gapFundingMode: 'family' },
        DEFAULT_GLOBAL_SETTINGS
      );
      const mtgHighEq = calculateRealEstate(
        { ...DEFAULT_REAL_ESTATE_INPUTS, initialEquity: 500_000, gapFundingMode: 'mortgage' },
        DEFAULT_GLOBAL_SETTINGS
      );
      expect(mtgHighEq.mortgageGapAdded).toBe(0);
      expect(mtgHighEq.firstDrawdownDateYM).toBe('2027-07');
      expect(Math.abs(mtgHighEq.netProfit - famHighEq.netProfit)).toBeLessThanOrEqual(0.01);

      // 2. Non-exempt CGT invariance across 'family' vs 'mortgage' (same valuationYears basis)
      const famCgt = calculateRealEstate(
        { ...DEFAULT_REAL_ESTATE_INPUTS, gapFundingMode: 'family', capitalGainsTaxExempt: false },
        DEFAULT_GLOBAL_SETTINGS
      );
      const mtgCgt = calculateRealEstate(
        { ...DEFAULT_REAL_ESTATE_INPUTS, gapFundingMode: 'mortgage', capitalGainsTaxExempt: false },
        DEFAULT_GLOBAL_SETTINGS
      );
      expect(famCgt.expectedSalePrice).toBeCloseTo(mtgCgt.expectedSalePrice, 2);
      expect(famCgt.capitalGainsTax).toBeCloseTo(mtgCgt.capitalGainsTax, 2);

      // 3. Exact 1-step cushionMonthlyPaymentDelta across 'mortgage' threshold crossing
      const cushionMtg = calculateRealEstate(
        { ...DEFAULT_REAL_ESTATE_INPUTS, initialEquity: 400_000, cashCushion: 50_000, gapFundingMode: 'mortgage' },
        DEFAULT_GLOBAL_SETTINGS
      );
      const noCushionMtg = calculateRealEstate(
        { ...DEFAULT_REAL_ESTATE_INPUTS, initialEquity: 400_000, cashCushion: 0, gapFundingMode: 'mortgage' },
        DEFAULT_GLOBAL_SETTINGS
      );
      expect(cushionMtg.cushionMonthlyPaymentDelta).toBeCloseTo(
        Math.max(0, cushionMtg.fullMonthlyMortgagePayment - noCushionMtg.fullMonthlyMortgagePayment),
        4
      );

      // 4. Non-indexed Milestone 3 (indexationRate: 0 on July 2027) must NOT be counted as Day-45 due
      const customMs = DEFAULT_CONTRACT_MILESTONES.map((m, idx) =>
        idx === 2 ? { ...m, indexationRate: 0 } : m
      );
      const nonIndexedM3 = calculateRealEstate(
        { ...DEFAULT_REAL_ESTATE_INPUTS, contractMilestones: customMs },
        DEFAULT_GLOBAL_SETTINGS
      );
      expect(nonIndexedM3.first45DaysContractDue).toBeCloseTo(360_000, 2);

      // 5. High-return IRR (> +500%/mo) & negative mortgage interest clamp
      const extremeIrr = calculateAnnualizedIRR([-100, 700]);
      const expectedExtremeIrr = (Math.pow(7, 12) - 1) * 100;
      expect(Number.isFinite(extremeIrr)).toBe(true);
      expect(Math.abs(extremeIrr / expectedExtremeIrr - 1)).toBeLessThan(1e-4);
      const negRate = calculateRealEstate(
        { ...DEFAULT_REAL_ESTATE_INPUTS, annualInterestRate: -2 },
        DEFAULT_GLOBAL_SETTINGS
      );
      const zeroRate = calculateRealEstate(
        { ...DEFAULT_REAL_ESTATE_INPUTS, annualInterestRate: 0 },
        DEFAULT_GLOBAL_SETTINGS
      );
      expect(negRate.netProfit).toBeCloseTo(zeroRate.netProfit, 2);

      // 6. HoldVsSell Row 0 & realizedTroughAtHandover when rentalMonths === 0
      const zeroRentInputs = { ...DEFAULT_REAL_ESTATE_INPUTS, autoLegalSaleRule: false, rentalMonths: 0 };
      const zeroRentRe = calculateRealEstate(zeroRentInputs, DEFAULT_GLOBAL_SETTINGS);
      const zeroRentHold = calculateHoldVsSell(zeroRentInputs, zeroRentRe, DEFAULT_INVESTMENT_INPUTS);
      expect(zeroRentHold.rows[0].monthlyRentAtHorizon).toBeGreaterThan(0);
      expect(Number.isFinite(zeroRentHold.rows[0].monthlyNetCashFlowAtHorizon)).toBe(true);
      const invBase = calculateCapitalMarket(DEFAULT_INVESTMENT_INPUTS, DEFAULT_GLOBAL_SETTINGS);
      const zeroRentComp = calculateComparison(
        zeroRentRe,
        invBase,
        zeroRentInputs,
        DEFAULT_INVESTMENT_INPUTS,
        'mirror',
        DEFAULT_GLOBAL_SETTINGS
      );
      expect(zeroRentComp.realizedTroughAtHandover).toBeLessThan(0);

      // 7. Depleted Mirror portfolio (-4% return) + high rental surplus: Row 2 - Row 1 === Row 3 AND cmOOP === reOOP
      const surplusReIn = { ...DEFAULT_REAL_ESTATE_INPUTS, expectedRent: 12_000, gapFundingMode: 'mortgage' as const };
      const negInvIn = { ...DEFAULT_INVESTMENT_INPUTS, expectedAnnualReturn: -4 };
      const surplusRe = calculateRealEstate(surplusReIn, DEFAULT_GLOBAL_SETTINGS);
      const negInv = calculateCapitalMarket(negInvIn, DEFAULT_GLOBAL_SETTINGS);
      const depletedComp = calculateComparison(
        surplusRe,
        negInv,
        surplusReIn,
        negInvIn,
        'mirror',
        DEFAULT_GLOBAL_SETTINGS
      );
      expect(Math.abs(depletedComp.capitalMarketOutOfPocket - depletedComp.realEstateOutOfPocket)).toBeLessThanOrEqual(1);
      expect(
        Math.abs(
          depletedComp.realEstateExitValue -
            depletedComp.realEstateOutOfPocket -
            depletedComp.realEstateNetProfit
        )
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(
          depletedComp.capitalMarketExitValue -
            depletedComp.capitalMarketOutOfPocket -
            depletedComp.capitalMarketNetProfit
        )
      ).toBeLessThanOrEqual(1);

      // 8. Closed-form per-deposit CPI-indexed 25% real CGT on recurring deposits
      const recurringInvIn = {
        ...DEFAULT_INVESTMENT_INPUTS,
        initialLumpSum: 0,
        monthlyContribution: 10_000,
        horizonYears: 2,
        expectedAnnualReturn: 12,
        annualInflation: 3,
        annualManagementFee: 0,
        tradingFeePercent: 0,
        depositFee: 0,
        taxTrack: 'real25' as const,
        depositStepUps: [],
      };
      const recurringInv = calculateCapitalMarket(recurringInvIn, { showRealValues: false, annualInflation: 3 });
      const mRet = Math.pow(1.12, 1 / 12) - 1;
      const mInf = Math.pow(1.03, 1 / 12) - 1;
      let expectedBal = 0;
      let expectedIndexedBasis = 0;
      for (let m = 1; m <= 24; m++) {
        expectedBal = expectedBal * (1 + mRet) + 10_000;
        expectedIndexedBasis += 10_000 * Math.pow(1 + mInf, 24 - m);
      }
      const expectedRealTax = Math.max(0, expectedBal - expectedIndexedBasis) * 0.25;
      expect(recurringInv.grossFinalBalance).toBeCloseTo(expectedBal, 2);
      expect(recurringInv.estimatedTaxAtExit).toBeCloseTo(expectedRealTax, 2);

      // 9. Step-up non-retroactivity: Year-3 step-up leaves Months 1..24 untouched
      const baseInvTimeline = calculateCapitalMarket(
        { ...DEFAULT_INVESTMENT_INPUTS, depositStepUps: [] },
        DEFAULT_GLOBAL_SETTINGS
      );
      const stepInvTimeline = calculateCapitalMarket(
        {
          ...DEFAULT_INVESTMENT_INPUTS,
          depositStepUps: [{ id: 'st_y3', timingType: 'year', timingValue: 3, mode: 'add', amount: 2_500 }],
        },
        DEFAULT_GLOBAL_SETTINGS
      );
      for (let m = 0; m < 24; m++) {
        expect(stepInvTimeline.months[m].monthlyDeposit).toBe(baseInvTimeline.months[m].monthlyDeposit);
      }
      expect(stepInvTimeline.months[24].monthlyDeposit).toBe(
        baseInvTimeline.months[24].monthlyDeposit + 2_500
      );

      // 10. ExcelJS workbook: ZERO IEEE -0 cells and ZERO trailing '%-' BiDi reversals
      const negAppState = {
        ...DEFAULT_SIMULATOR_STATE,
        realEstate: {
          ...DEFAULT_REAL_ESTATE_INPUTS,
          gapFundingMode: 'mortgage' as const,
          annualAppreciation: -3,
        },
      };
      const negAppRe = calculateRealEstate(negAppState.realEstate, DEFAULT_GLOBAL_SETTINGS);
      const negAppInv = calculateCapitalMarket(negAppState.investment, DEFAULT_GLOBAL_SETTINGS);
      const negAppComp = calculateComparison(
        negAppRe,
        negAppInv,
        negAppState.realEstate,
        negAppState.investment,
        'mirror',
        DEFAULT_GLOBAL_SETTINGS
      );
      const negAppHold = calculateHoldVsSell(negAppState.realEstate, negAppRe, negAppState.investment);
      const wbNeg = buildSimulationWorkbook(
        negAppState,
        negAppRe,
        negAppInv,
        negAppComp,
        negAppHold,
        'בדיקת BiDi ו-0'
      );
      wbNeg.eachSheet((ws) => {
        ws.eachRow((row) => {
          row.eachCell((cell) => {
            if (typeof cell.value === 'number') {
              expect(Object.is(cell.value, -0)).toBe(false);
            }
            if (typeof cell.value === 'string') {
              expect(cell.value).not.toMatch(/\d%-/);
            }
          });
        });
      });
    });
  });
});



