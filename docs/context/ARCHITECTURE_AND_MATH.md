# Architecture & Financial Math Invariants

## Single Source of Truth (SSOT) Data Flow
- **Benchmarks (`src/config/israeliBenchmarks.ts`)**: Single config for Dec 2026 Israeli macro/tax figures (BOI `3.25%`, Prime `4.75%`, VAT `18%`, 2026 Purchase Tax brackets with `1,978,745 ₪` single-home ceiling, Rental Tax ceiling `5,654 ₪/mo`, GemelNet tracks) + pure statutory helpers.
- **Central Store (`src/hooks/useFinancialSimulation.ts`)**: Computes memoized `realEstateResult`, `capitalMarketResult`, `holdVsSellResult`, and `comparisonResult` ONCE from canonical state + `globalSettings` (`showRealValues`, `annualInflation`).
- **Zero Drift Rule**: Tab 3 (`comparisonEngine.ts`), disclaimers (`NetProfitDisclaimer.tsx`), Excel (`exportExcel.ts`), and PDF (`PdfReportTemplate.tsx`) read directly from these SSOT results — never pre-expense or recomputed figures.
  - Tab 3 Real Estate Net Profit `===` Tab 1 Net Profit (`0 ₪` diff).
  - Tab 3 Custom Mode Market Net Profit `===` Tab 2 Net Profit (`0 ₪` diff).

## Mandatory Financial Invariants (NEVER Break)
1. **8-Milestone Ma'arava Schedule & Madad**: Milestones sum to `100%` (`7%` signing, `13%` +45d, `5×14%`, `10%` Sep 2029; handover `15.09.2029`). Madad is `0%` on first `20%`, `50%` on remaining `80%`, capped at handover date.
2. **Zero Double-Counting & All-In Net Profit**:
   - Upfront signing fees (Purchase Tax, Buyer's Lawyer `0.5%+18% VAT`, Contractor's Lawyer `6,200 ₪`, Advisor `7,000 ₪`, Bank/Appraisal `3,500 ₪`) are counted ONCE in the 45-day cash requirement (`total45DayCashNeeded`).
   - Later ancillary costs (Madad, Utilities `5,000 ₪`, Inspection `2,000 ₪`, Fit-Out `35,000 ₪`) are counted ONCE in `laterAncillaryCosts`.
   - Funding parity: `equityUsedUpfront + upfrontEquityGap + totalMortgageDrawn + laterAncillaryCosts === contractPrice + effectiveAncillaryCosts`.
   - Cash-flow Net Profit `===` Economic P&L (`(salePrice - contractPrice) + grossRent - totalAllExpensesAndTaxes`) within `±0.01 ₪`.
3. **Rental & Real Estate Taxes**: Optimal monthly rental tax above `5,654 ₪` (`min(10% flat, partial exemption @ 31%)`); `מס שבח` is `0 ₪` if exempt single home (`≥18m` post-key alert) else `25%` real tax above CPI-indexed purchase basis.
4. **Effective Compounding & Capital Market Tax (`investmentEngine.ts`)**:
   - Monthly net factor: `(1 + R)^(1/12) * (1 - F)^(1/12)`. Cumulative management fee drag is computed against a `0%` fee baseline; optional trading fees apply to buys and exit sale.
   - `25%` Real Tax indexes EVERY deposit individually to CPI from deposit month to exit, capped at nominal gain (`0 ₪` if inflation > return). `15%` Nominal & `0%` Exempt (Keren Hishtalmut `<6y` alert) also supported.
5. **Mirror Mode Parity & Global Real Toggle**: Mirror Mode feeds Tab 1's exact post-expense monthly out-of-pocket cash-flow array into `simulateCashFlowPortfolio` (`±1 ₪` out-of-pocket parity). Global Nominal/Real toggle deflates future figures by `(1 + inflation)^years` consistently across all 3 tabs and exports.

## Firebase Auth & Cloud Firestore Sync
- **Safe Initialization (`src/lib/firebase.ts`)**: Reads only 6 Vite env vars (`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`; template in `.env.example`). Missing env vars gracefully fall back to offline `localStorage` guest mode without crashing.
- **Auth (`src/hooks/useAuth.ts`)**: Google Sign-In calls `signInWithPopup` directly inside click handler with automatic `signInWithRedirect` + `getRedirectResult` fallback for Safari/iOS/popup-blocked browsers.
- **Firestore Data Paths (`src/lib/firestoreSync.ts`)**: Strictly per-user under `users/{uid}`:
  - `users/{uid}/state/current`: live simulator state + `activeScenarioName` + `updatedAt: serverTimestamp()` (debounced `1200ms` auto-save).
  - `users/{uid}/scenarios/{scenarioId}`: named scenario snapshots (`name`, `state`, `savedAt`, `createdAt`, `updatedAt`).
- **Hydration & SSOT**: Cloud state is normalized via `mergeWithDefaults` into `useSimulatorStorage` → `useFinancialSimulation`, propagating immediately to all 3 tabs, disclaimers, charts, Excel, and PDF.

## Exports & Automated Audit Suite
- **Excel Export**: `src/utils/exportExcel.ts` (4 RTL sheets via ExcelJS).
- **PDF Export**: `src/utils/exportPdf.ts` + `src/components/PdfReportTemplate.tsx` (3 A4 pages).
- **Automated Tests**: `src/utils/__tests__/financialAudit.test.ts` & `src/utils/__tests__/firebaseSync.test.ts` (`npm test`).
