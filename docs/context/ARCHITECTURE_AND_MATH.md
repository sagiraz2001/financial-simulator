# Architecture & Financial Math Invariants

## Single Source of Truth (SSOT) Data Flow
- **Benchmarks (`src/config/israeliBenchmarks.ts`)**: Single config for Dec 2026 Israeli macro/tax figures (default mortgage `4.7%`, Prime `4.75%`, VAT `18%`, 2026 Purchase Tax brackets with `1,978,745 ₪` single-home ceiling, Rental Tax ceiling `5,654 ₪/mo`, GemelNet tracks, `DEFAULT_RE_MARKET_BENCHMARKS_2026`, `getRiskProfileDefaults`) + pure statutory helpers.
- **Central Store (`src/hooks/useFinancialSimulation.ts`)**: Computes memoized `realEstateResult`, `capitalMarketResult`, `holdVsSellResult`, and `comparisonResult` ONCE from canonical state + `globalSettings` (`showRealValues`, `annualInflation`).
- **Zero Drift Rule**: Tab 3 (`comparisonEngine.ts`), disclaimers (`NetProfitDisclaimer.tsx`), Excel (`exportExcel.ts`), and PDF (`PdfReportTemplate.tsx`) read directly from these SSOT results — never pre-expense or recomputed figures.
  - Tab 3 Real Estate Net Profit `===` Tab 1 Net Profit (`0 ₪` diff).
  - Tab 3 Custom Mode Market Net Profit `===` Tab 2 Net Profit (`0 ₪` diff).
- **Neighborhood Benchmark (`src/utils/neighborhoodBenchmark.ts`)**: Reference-only Dec 2026 Carmi Gat & HaPrachim (2015+) parametric appraisal model driven by 5 apartment spec fields; never auto-alters simulator math unless the user clicks an explicit apply button.

## Mandatory Financial Invariants (NEVER Break)
1. **8-Milestone Ma'arava Schedule & Madad**: Milestones sum to `100%` (`7%` signing, `13%` +45d, `5×14%`, `10%` Sep 2029; handover `15.09.2029`). Madad is `0%` on first `20%`, `50%` on remaining `80%`, capped at handover date.
2. **Zero Double-Counting & All-In Net Profit**:
   - Upfront signing fees (Purchase Tax, Buyer's Lawyer `0.5%+18% VAT`, Contractor's Lawyer `6,200 ₪`, Advisor `7,000 ₪`, Bank/Appraisal `3,500 ₪`) are counted ONCE in the 45-day cash requirement (`total45DayCashNeeded`). `gapFundingMode` supports `'family'`, `'loan'`, and `'mortgage'` (Bank of Israel Mehir Matara cap `min(90% contract, 75% marketValue, contract-100K)`; closing fees never mortgaged; `valuationYears` stays anchored to Milestone 3).
   - Later ancillary costs (Madad, Utilities `5,000 ₪`, Inspection `2,000 ₪`, Fit-Out `35,000 ₪`) are counted ONCE in `laterAncillaryCosts`.
   - Funding parity: `equityUsedUpfront + nonMortgageGap + totalMortgageDrawn + laterAncillaryCosts === contractPrice + effectiveAncillaryCosts`.
   - Cash reconciliation (`totalNetCashEnding - equityUsedUpfront - additionalCashOutOfPocket === netProfit`, Nominal & Real 2026) and Economic P&L (`(salePrice - contractPrice) + grossRent - totalAllExpensesAndTaxes`) hold within `±0.01 ₪`.
3. **Rental & Real Estate Taxes**: Optimal monthly rental tax above `5,654 ₪` (`min(10% flat, partial exemption @ 31%)`); `מס שבח` is `0 ₪` if exempt single home (`≥18m` post-key alert) else `25%` real tax above CPI-indexed purchase basis.
4. **Effective Compounding & Capital Market Tax (`investmentEngine.ts`)**:
   - Monthly net factor: `(1 + R)^(1/12) * (1 - F)^(1/12)`. Cumulative management fee drag is computed against a `0%` fee baseline; optional trading fees apply to buys and exit sale.
   - `25%` Real Tax indexes EVERY deposit individually to CPI from deposit month to exit, capped at nominal gain (`0 ₪` if inflation > return). `15%` Nominal & `0%` Exempt (Keren Hishtalmut `<6y` alert) also supported.
5. **Mirror Mode Parity & Global Real Toggle**: Mirror Mode feeds Tab 1's exact post-expense monthly out-of-pocket cash-flow array into `simulateCashFlowPortfolio` (`±1 ₪` out-of-pocket parity). Global Nominal/Real toggle deflates future figures by `(1 + inflation)^years` consistently across all 3 tabs and exports.

## Firebase Auth & Cloud Firestore Sync
- **Safe Initialization (`src/lib/firebase.ts`)**: Reads only 6 `VITE_FIREBASE_*` env vars (template in `.env.example`), falling back to offline `localStorage` guest mode when absent; includes Hebrew mappers (`mapFirebaseAuthError`, `mapFirestoreError`).
- **Auth (`src/hooks/useAuth.ts`)**: Google Sign-In calls `signInWithPopup` synchronously inside click handler with `signInWithRedirect` + `getRedirectResult` fallback on popup block.
- **Firestore Data Paths & Guards (`src/lib/firestoreSync.ts`, `src/hooks/useSimulatorStorage.ts`)**: Strictly per-user under `users/{uid}/state/current` (`1200ms`-debounced + `visibilitychange`/`pagehide`/pre-signout flush) and `users/{uid}/scenarios/{scenarioId}`. Payloads pass `sanitizeForFirestore` (no `undefined`/`NaN`/`Infinity`); auto-save stays strictly locked if hydration fails; `localStorage` is isolated per UID on login/sign-out.
- **Hydration & SSOT**: Cloud state is validated per-field via `mergeWithDefaults` into `useFinancialSimulation`, propagating immediately to all 3 tabs, disclaimers, charts, Excel, and PDF.

## Exports & Automated Audit Suite
- **Excel Export**: `src/utils/exportExcel.ts` (4 RTL sheets via ExcelJS).
- **PDF Export**: `src/utils/exportPdf.ts` + `src/components/PdfReportTemplate.tsx` (3 A4 pages).
- **Automated Tests**: `src/utils/__tests__/financialAudit.test.ts` & `src/utils/__tests__/firebaseSync.test.ts` (`npm test`).
