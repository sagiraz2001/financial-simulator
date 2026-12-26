import { describe, it, expect } from 'vitest';
import {
  BENCHMARK_METADATA,
  calculateIsraeliMonthlyRentalTax,
  calculateIsraeliPurchaseTax,
  ISRAELI_MACRO,
  ISRAELI_RENTAL_TAX_2026,
} from '../../config/israeliBenchmarks';
import {
  DEFAULT_CONTRACT_MILESTONES,
  DEFAULT_GLOBAL_SETTINGS,
  DEFAULT_INVESTMENT_INPUTS,
  DEFAULT_REAL_ESTATE_INPUTS,
  GapFundingMode,
  GlobalSimulationSettings,
  GraceMode,
  RISK_PROFILES,
  TaxTrack,
} from '../../types/simulator';
import { deflateToToday } from '../formatters';
import {
  calcSpitzerPMT,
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
} from '../comparisonEngine';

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
  });
});

