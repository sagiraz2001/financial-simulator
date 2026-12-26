# Session Context & QA-Before-Push Workflow Rules

## Context & Anti-Bloat Maintenance Rules (Mandatory for ALL Sessions)

1. **Session Start Rule:**
   - At the beginning of every new session, read `WORKFLOW_RULES.md` and the 3 lean files in `docs/context/` (`PROJECT_OVERVIEW.md`, `ARCHITECTURE_AND_MATH.md`, `DECISIONS_LOG.md`) **BEFORE** modifying any code.

2. **Selective Update Rule (Do NOT Bloat):**
   - Update `docs/context/` **ONLY** when a change alters core architecture, financial formulas, SSOT data flow, Israeli macro/tax benchmarks, major features/tabs, or intentional UX boundaries.
   - **NEVER** update `docs/context/` for minor styling tweaks, copy/label edits, routine bug fixes that simply restore documented behavior, or small refactors.
   - Always **EDIT existing lines in place** (replace outdated facts instead of endlessly appending) and keep the 3 files strictly lean (`PROJECT_OVERVIEW.md` <50 lines, `ARCHITECTURE_AND_MATH.md` <60 lines, `DECISIONS_LOG.md` ~15–20 bullets).

---

## QA-Before-Push Gate

**Mandatory Rule:** NEVER run `git push` until **ALL** of the following QA checks pass 100% on every single change:

1. **Automated Financial Math & SSOT Suite (Vitest):**
   - Run `npm test` (`vitest run`).
   - 100% of Golden Reference financial math, tax, zero-double-counting, and SSOT combinatorial tests MUST pass with zero skipped tests.

2. **TypeScript & Build Check:**
   - Run `npx tsc --noEmit` and `npm run build`.
   - Both must complete with zero errors.

3. **Runtime & Console Check:**
   - Start the app locally (or preview with `npm run preview`) and verify zero console errors or runtime crashes across all 3 tabs (`נדל"ן ומשכנתא`, `שוק ההון`, `השוואה ראש-בראש`).

4. **Financial Math & Interactive Sanity Check:**
   - Verify Tab 1 mortgage payments (`ללא גרייס` vs. `גרייס חלקי`), itemized editable closing costs, Tab 2 Israeli investment tracks/compounding/fee-drag/tax outputs, live "Net After All Deductions" disclaimers on all 3 tabs, Global Nominal/Real toggle, and Tab 3 SSOT head-to-head comparison dynamically update when sliders/inputs change.

5. **UI, RTL & Mobile (iPhone) QA:**
   - Verify Hebrew RTL alignment (`dir="rtl"`), charts readability, `<SliderInput />` sync (range slider + keyboard typing), and clean responsive stacking on a mobile viewport (`390px` width) with **zero horizontal overflow**.

6. **Exports QA:**
   - Verify both Excel (`.xlsx`) and PDF (`.pdf`) export buttons execute cleanly without errors and match SSOT numbers.

## Release Process
- Only **after** every check above passes 100%:
  1. Stage changes (`git add`).
  2. Commit with a clear, descriptive commit message.
  3. Push to `origin main`.
  4. Report a concise QA checklist summary (including exact Vitest results) confirming what was tested and passed.
