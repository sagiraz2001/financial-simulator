# Architectural & Product Decisions Log

- **Dec 2026 Benchmarks Centralized**: All Israeli macro, VAT (`18%`), Purchase Tax (`1,978,745 ₪` exempt ceiling), Rental Tax (`5,654 ₪/mo` ceiling), and GemelNet Nov 2026 track defaults live exclusively in `src/config/israeliBenchmarks.ts`.
- **Strict SSOT Hook**: Introduced `useFinancialSimulation.ts` so Tab 1, Tab 2, Tab 3, live disclaimers, Excel, and PDF share one memoized calculation graph with zero duplicated math.
- **All-In Net Profit & Zero Double-Counting**: Split Real Estate ancillary costs strictly into upfront signing fees (counted once inside the 45-day cash gap pool) and handover/later costs (`laterAncillaryCosts`), reconciling both cash-flow and economic P&L to `0.01 ₪`.
- **100% Editable Expenses with Auto-Overrides**: Every purchase, handover, ongoing, trading, and tax cost is editable (down to `0 ₪`); statutory calculators default to automatic with 1-click manual override and reset-defaults buttons.
- **Live "Net After All Deductions" Disclaimers**: Added `NetProfitDisclaimer.tsx` on all 3 tabs with 1-click expandable live shekel receipts confirming all fees and taxes are already deducted.
- **Intentional UI Simplifications (Anti-Clutter)**:
  - Grace selector on Tab 1 exposes only `Partial Grace` vs `No Grace` in the UI (`Full Grace` remains engine-supported for regression tests).
  - Tab 2 removed annual % deposit escalator and deposit-fee UI clutter in favor of intuitive Shekel step-up rules (`+₪` / `=₪`) and an optional collapsed trading-fee input (`0%` default).
  - Tab 2 highlights 5 core investment tracks as cards and nests 3 niche tracks (`bonds25`, `halacha`, `nasdaq100`) in a compact dropdown.
  - Advanced drawers (dates/milestones, household expenses, itemized closing costs, investment tax/fees) stay collapsed by default.
- **Real Estate Capital Gains Tax (`מס שבח`)**: Modeled as `25%` real tax above CPI-indexed purchase basis when non-exempt, matching Israeli Land Appreciation Tax law.
- **LocalStorage v2 Migration**: `useSimulatorStorage.ts` uses `dira_simulator_state_v2` with automatic fallback/merge from v1 saved state and scenarios.
- **Optional Firebase Auth & Firestore Sync**: Added Google Sign-In (popup with redirect fallback) + `1200ms`-debounced Firestore sync under `users/{uid}` while preserving 100% guest `localStorage` usability when unauthenticated or unconfigured.
- **Day-45 Mortgage Gap (`gapFundingMode: 'mortgage'`)**: Added 3rd option rolling contractor shortfall into Milestone 2 drawdown under BOI Mehir Matara caps (`min(90% contract, 75% marketValue, contract-100K)`), keeping closing costs equity-first and valuation horizon anchored to Milestone 3.
- **Cash-in-Hand Reconciliation**: Added canonical `totalNetCashEnding`, `additionalCashOutOfPocket`, and Today-vs-Sale-Day reconciliation ledger inside Tab 1's Net Profit drawer and aligned Tab 3/Excel/PDF exit cash rows.
