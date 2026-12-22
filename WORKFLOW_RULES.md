# QA-Before-Push Workflow Rules

**Mandatory Rule:** NEVER run `git push` until **ALL** of the following QA checks pass 100% on every single change:

1. **TypeScript & Build Check:**
   - Run `npx tsc --noEmit` and `npm run build`.
   - Both must complete with zero errors.

2. **Runtime & Console Check:**
   - Start the app locally (or preview with `npm run preview`) and verify zero console errors or runtime crashes across all 3 tabs (`נדל"ן ומשכנתא`, `חיסכון והשקעה`, `השוואה ראש-בראש`).

3. **Financial Math Sanity Check:**
   - Verify default Tab 1 mortgage payments (`ללא גרייס` vs. `גרייס חלקי` vs. `גרייס מלא`), Tab 2 compounding/tax outputs, and Tab 3 head-to-head comparison dynamically update when sliders/inputs change.

4. **UI, RTL & Mobile (iPhone) QA:**
   - Verify Hebrew RTL alignment (`dir="rtl"`), charts readability, `<SliderInput />` sync (range slider + keyboard typing), and clean responsive stacking on a mobile viewport (`390px` width) with **zero horizontal overflow**.

5. **Exports QA:**
   - Verify both Excel (`.xlsx`) and PDF (`.pdf`) export buttons execute cleanly without errors.

## Release Process
- Only **after** every check above passes 100%:
  1. Stage changes (`git add`).
  2. Commit with a clear, descriptive commit message.
  3. Push to `origin main`.
  4. Report a concise QA checklist summary confirming what was tested and passed.
