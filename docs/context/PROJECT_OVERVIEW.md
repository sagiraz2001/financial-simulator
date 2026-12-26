# Project Overview

## Goal & Domain Scenario
Personal Israeli financial decision simulator comparing a **Mechir LaMishtaken / Dira BaHanacha (דירה בהנחה)** apartment purchase in **Ma'arava (West Kiryat Gat)** against investing in the **Israeli Capital Market**.
- **Tab 1 (`RealEstateTab.tsx`)**: Apartment deal, 8-milestone contractor schedule (handover `15.09.2029`), mortgage grace modes, 45-day cash gap funding, household cash-flow survival, Hold-vs-Sell (`10y/15y/20y/30y`), and itemized all-in costs/taxes.
- **Tab 2 (`InvestmentTab.tsx`)**: Israeli investment tracks (GemelNet Nov 2026), scheduled Shekel deposit step-ups, effective monthly compounding, management & optional trading fees, and legal capital gains redemption tax.
- **Tab 3 (`ComparisonTab.tsx`)**: Head-to-head verdict ("שקל מול שקל" Mirror Mode vs. Custom Mode), cash-flow survival test, flip-point break-even solver, and 3×3 sensitivity matrix.

## Tech Stack & Deployment
- **Stack**: React 19, TypeScript, Vite, Tailwind CSS v4, Recharts, Vitest, ExcelJS (RTL `.xlsx`), jsPDF + `html-to-image` (3-page A4 `.pdf`).
- **Repository & Hosting**: `sagiraz2001/financial-simulator` (`main` branch) auto-deployed to Cloudflare Workers via `wrangler.jsonc` (`https://financial-simulator.razzsagi2001.workers.dev`).
- **Persistence**: Guest mode via browser `localStorage` (`useSimulatorStorage.ts`) + optional Google Sign-In (`firebase/auth`) & Cloud Firestore sync (`users/{uid}`).

## Core UX & Design Rules
- **100% Hebrew RTL (`dir="rtl"`)**: Clean tabular numbers (`tabular-nums`), calm uncluttered fintech hierarchy.
- **Progressive Disclosure**: Keep primary controls visible; collapse itemized expenses, dates/milestones, household budget, and advanced tax/fee drawers by default (`AccordionSection`).
- **Dual Input Control**: Every numeric parameter uses `SliderInput` (synced range slider + direct keyboard entry, allowing `0`).
- **100% Editability Guarantee**: Zero hardcoded read-only costs. Statutory items (Purchase Tax, Madad, Rental Tax, Capital Gains Tax) auto-calculate by default with a 1-click manual override toggle and a 1-click reset-to-defaults action.
- **Transparent Net Disclaimers**: All 3 tabs show `NetProfitDisclaimer` directly beneath the headline Net Profit with an expandable live receipt of deducted costs & taxes.
- **Mobile Readiness**: Must render cleanly at `390px` (iPhone) with zero horizontal overflow and a sticky `MobileSummaryBar`.
