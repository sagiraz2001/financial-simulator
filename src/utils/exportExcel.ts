import ExcelJS from 'exceljs';
import {
  ComparisonSummary,
  HoldVsSellSummary,
  InvestmentSummary,
  RealEstateSummary,
  RISK_PROFILES,
  SimulatorState,
} from '../types/simulator';
import {
  deflateToToday,
  formatDateHebrew,
  formatDateISO,
  formatHebrewMonthYear,
  formatPercent,
} from './formatters';

const CURRENCY_FMT = '#,##0" ₪"';
const PERCENT_FMT = '0.0%';

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF1E3A8A' },
};

const SUBHEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFE0E7FF' },
};

const ZEBRA_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF8FAFC' },
};

const TOTAL_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFECFDF5' },
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

function styleHeaderRow(row: ExcelJS.Row) {
  row.height = 26;
  row.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };
    cell.border = THIN_BORDER;
  });
}

function styleBanner(ws: ExcelJS.Worksheet, title: string, subtitle: string, colCount: number) {
  ws.mergeCells(1, 1, 1, colCount);
  const titleCell = ws.getCell(1, 1);
  titleCell.value = title;
  titleCell.fill = HEADER_FILL;
  titleCell.font = { name: 'Arial', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.alignment = { horizontal: 'right', vertical: 'middle' };
  ws.getRow(1).height = 32;

  ws.mergeCells(2, 1, 2, colCount);
  const subCell = ws.getCell(2, 1);
  subCell.value = subtitle;
  subCell.fill = SUBHEADER_FILL;
  subCell.font = { name: 'Arial', size: 10, italic: true, color: { argb: 'FF1E3A8A' } };
  subCell.alignment = { horizontal: 'right', vertical: 'middle' };
  ws.getRow(2).height = 22;
}

function autoFitColumns(ws: ExcelJS.Worksheet, minWidth = 14, maxWidth = 34) {
  ws.columns.forEach((col) => {
    let maxLen = minWidth;
    col.eachCell?.({ includeEmpty: false }, (cell) => {
      if (Number(cell.row) <= 2) return;
      const val = cell.value;
      const str = val === null || val === undefined ? '' : String(val);
      const len = str.length + 5;
      if (len > maxLen) maxLen = len;
    });
    col.width = Math.min(maxWidth, Math.max(minWidth, maxLen));
  });
}

function styleDataCell(
  cell: ExcelJS.Cell,
  isZebra: boolean,
  numFmt?: string,
  bold = false
) {
  cell.font = { name: 'Arial', size: 10, bold, color: { argb: 'FF0F172A' } };
  cell.alignment = { horizontal: 'right', vertical: 'middle' };
  cell.border = THIN_BORDER;
  if (isZebra) cell.fill = ZEBRA_FILL;
  if (numFmt) cell.numFmt = numFmt;
}

export function buildSimulationWorkbook(
  state: SimulatorState,
  reSummary: RealEstateSummary,
  invSummary: InvestmentSummary,
  comparison: ComparisonSummary,
  holdSummary: HoldVsSellSummary,
  scenarioName: string
): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'סימולטור החלטות פיננסיות';
  wb.created = new Date();

  const dateHebrew = formatDateHebrew();

  const graceLabel =
    state.realEstate.graceMode === 'none'
      ? 'ללא גרייס'
      : state.realEstate.graceMode === 'full'
        ? 'גרייס מלא'
        : 'גרייס חלקי';
  const modeDisplayLabel = state.showRealValues
    ? `כוח קנייה 2026 (ריאלי, אינפלציה ${state.investment.annualInflation}%)`
    : 'ערכים נומינליים';
  const defl = (val: number, yrs = reSummary.totalYears) =>
    deflateToToday(val, yrs, state.investment.annualInflation, state.showRealValues);

  const riskLabel =
    RISK_PROFILES.find((p) => p.id === state.investment.riskProfile)?.label ?? 'מותאם אישית';

  const lotteryLabel = formatHebrewMonthYear(state.realEstate.lotteryDate, false);
  const drawdownLabel = formatHebrewMonthYear(reSummary.firstDrawdownDateYM, false);

  // =========================================================================
  // SHEET 1: סיכום והשוואה
  // =========================================================================
  const ws1 = wb.addWorksheet('סיכום והשוואה', {
    views: [{ rightToLeft: true }],
  });

  styleBanner(
    ws1,
    'סימולטור החלטות פיננסיות | דירה בהנחה מול שוק ההון — תקציר מנהלים',
    `תרחיש: ${scenarioName}  |  תאריך: ${dateHebrew}  |  מצב: ${modeDisplayLabel}  |  ${
      comparison.mode === 'mirror' ? 'שקל מול שקל' : 'השוואה חופשית'
    }`,
    4
  );

  ws1.addRow([]);
  const h1 = ws1.addRow(['מדד השוואה (סיכום להחלטה)', 'נדל"ן (דירה בהנחה)', 'שוק ההון', 'הערות / פער']);
  styleHeaderRow(h1);

  const reNetSSOT = state.showRealValues
    ? comparison.realEstateNetProfitReal
    : comparison.realEstateNetProfit;
  const cmNetSSOT = state.showRealValues
    ? comparison.capitalMarketNetProfitReal
    : comparison.capitalMarketNetProfit;
  const gapSSOT = state.showRealValues ? comparison.profitGapReal : comparison.profitGap;
  const winnerSSOT = state.showRealValues ? comparison.winnerReal : comparison.winner;
  const cmYears =
    comparison.mode === 'mirror' ? reSummary.totalYears : state.investment.horizonYears;
  const beStockSSOT = state.showRealValues
    ? comparison.breakEvenStockReturnReal
    : comparison.breakEvenStockReturn;
  const flipDropSSOT = state.showRealValues
    ? comparison.flipSalePriceDropPercentReal
    : comparison.flipSalePriceDropPercent;
  const minCashFlowSSOT = defl(
    reSummary.minDisposableCashFlow,
    reSummary.minDisposableMonth / 12
  );

  const winnerText =
    winnerSSOT === 'realEstate'
      ? 'נדל"ן מנצח'
      : winnerSSOT === 'capitalMarket'
        ? 'שוק ההון מנצח'
        : 'תיקו';

  const gap45Desc =
    reSummary.upfrontEquityGap === 0
      ? 'אין פער מזומן ב-45 יום'
      : reSummary.gapFundingMode === 'family'
        ? `פער ${Math.round(reSummary.upfrontEquityGap).toLocaleString('he-IL')} ₪ — עזרה משפחתית (0% במכירה)`
        : reSummary.gapFundingMode === 'mortgage'
          ? reSummary.uncoveredGap > 0.5
            ? `פער ${Math.round(reSummary.upfrontEquityGap).toLocaleString('he-IL')} ₪ — תוספת למשכנתא ${Math.round(reSummary.mortgageGapAdded).toLocaleString('he-IL')} ₪ (מגבלת בנק ישראל, נותר ${Math.round(reSummary.uncoveredGap).toLocaleString('he-IL')} ₪ להשלמה עצמית)`
            : `פער ${Math.round(reSummary.upfrontEquityGap).toLocaleString('he-IL')} ₪ — תוספת למשכנתא בפעימה 2 (${Math.round(reSummary.mortgageGapAdded).toLocaleString('he-IL')} ₪)`
          : `פער ${Math.round(reSummary.upfrontEquityGap).toLocaleString('he-IL')} ₪ — הלוואה משלימה (+${Math.round(reSummary.gapLoanMonthlyPayment).toLocaleString('he-IL')} ₪/ח׳)`;

  const safetyDesc =
    reSummary.safetyMarginPercent < 0
      ? 'הדירה כבר מתחת למחיר האיזון'
      : reSummary.breakEvenSalePrice <= 0
        ? 'רווחי גם במחיר מכירה 0 ₪'
        : `סופג עד ${formatPercent(-Math.min(100, reSummary.safetyMarginPercent))} ירידה`;
  const flipDesc =
    flipDropSSOT > 0
      ? ` (היפוך ב-${formatPercent(-Math.min(100, flipDropSSOT))})`
      : ' (שוק ההון מוביל)';

  const kpiRows: [string, number | string, number | string, string, string?][] = [
    [
      'רווח נקי סופי (כולל ניכוי מלא של כל ההוצאות והמיסים)',
      Math.round(reNetSSOT),
      Math.round(cmNetSSOT),
      `${winnerText} בפער של ${Math.round(gapSSOT).toLocaleString('he-IL')} ₪ (SSOT תואם 100%)`,
      CURRENCY_FMT,
    ],
    [
      'תכלס מזומן נטו ביד בסוף התקופה (אחרי מס/משכנתא)',
      Math.round(defl(comparison.realEstateExitValue)),
      Math.round(defl(comparison.capitalMarketExitValue, cmYears)),
      'לאחר סילוק משכנתא, גישור, ד"נ ומיסים',
      CURRENCY_FMT,
    ],
    [
      'סה"כ כסף שיצא מהכיס (נומינלי)',
      Math.round(comparison.realEstateOutOfPocket),
      Math.round(comparison.capitalMarketOutOfPocket),
      comparison.mode === 'mirror' ? 'זהה בשני המסלולים' : 'לפי הגדרת כל טאב',
      CURRENCY_FMT,
    ],
    [
      'סה"כ הוצאות, ריביות, ד"נ ומיסים שנוכו',
      Math.round(defl(comparison.realEstateTotalExpensesAndTaxes)),
      Math.round(defl(comparison.capitalMarketTotalDeductions, cmYears)),
      'כבר נוכו במלואם מהרווח הנקי המוצג למעלה',
      CURRENCY_FMT,
    ],
    [
      'מבחן הישרדות — תזרים חודשי',
      reSummary.negativeCashFlowMonthsCount === 0
        ? 'עובר חלק (0 חודשים שליליים)'
        : `${reSummary.negativeCashFlowMonthsCount} חודשים במינוס`,
      '-',
      `יתרה מינימלית: ${Math.round(minCashFlowSSOT).toLocaleString('he-IL')} ₪`,
      undefined,
    ],
    [
      'מבחן הישרדות — צוואר בקבוק 45 יום',
      Math.round(reSummary.upfrontEquityGap),
      '-',
      gap45Desc,
      CURRENCY_FMT,
    ],
    [
      'תשואה שנתית משוקללת (IRR נומינלי)',
      comparison.realEstateIrr / 100,
      comparison.capitalMarketIrr / 100,
      beStockSSOT !== null
        ? `נקודת היפוך לשוק ההון: ${beStockSSOT.toFixed(1)}% לשנה`
        : '',
      PERCENT_FMT,
    ],
    [
      'מחיר איזון לרווח 0 ₪ (נדל"ן)',
      Math.round(defl(reSummary.breakEvenSalePrice)),
      '-',
      `${safetyDesc}${flipDesc}`.trim(),
      CURRENCY_FMT,
    ],
    [
      'יחס החזר בנקאי (DTI)',
      reSummary.dtiPercent / 100,
      '-',
      `לפי הכנסה מוכרת ${Math.round(reSummary.effectiveBankIncome).toLocaleString('he-IL')} ₪ | בפועל: ${reSummary.actualDtiPercent.toFixed(1)}%`,
      PERCENT_FMT,
    ],
  ];

  kpiRows.forEach((r, idx) => {
    const row = ws1.addRow([r[0], r[1], r[2], r[3]]);
    const isTotal = idx === 0;
    row.eachCell((cell, colNum) => {
      styleDataCell(
        cell,
        idx % 2 === 1,
        colNum === 2 || colNum === 3
          ? typeof cell.value === 'number'
            ? r[4]
            : undefined
          : undefined,
        isTotal || colNum === 1
      );
      if (isTotal) cell.fill = TOTAL_FILL;
    });
  });

  ws1.addRow([]);
  const hAssump = ws1.addRow([
    'הנחות עסקת הנדל"ן',
    'ערך',
    'הנחות שוק ההון',
    'ערך',
  ]);
  styleHeaderRow(hAssump);

  const assumptionRows: [string, number | string, string | undefined, string, number | string, string | undefined][] = [
    ['תאריך זכייה בהגרלה', lotteryLabel, undefined, 'הון התחלתי (טאב 2)', state.investment.initialLumpSum, CURRENCY_FMT],
    ['תאריך משיכה ראשונה', drawdownLabel, undefined, 'הפקדה חודשית (טאב 2)', state.investment.monthlyContribution, CURRENCY_FMT],
    ['מועד מכירה חוקי / יעד', reSummary.exitDateLabel, undefined, 'אופק השקעה (שנים)', state.investment.horizonYears, undefined],
    ['מחיר חוזה / שווי שוק', `${state.realEstate.contractPrice.toLocaleString('he-IL')} / ${state.realEstate.marketValue.toLocaleString('he-IL')} ₪`, undefined, 'פרופיל סיכון', riskLabel, undefined],
    ['משכנתא אפקטיבית (כולל כרית)', reSummary.effectiveMortgageAmount, CURRENCY_FMT, 'תשואה שנתית צפויה', state.investment.expectedAnnualReturn / 100, PERCENT_FMT],
    ['כרית מזומן נזילה', state.realEstate.cashCushion, CURRENCY_FMT, 'דמי ניהול מצבירה / עמלות מסחר', `${state.investment.annualManagementFee}% / ${state.investment.tradingFeePercent ?? 0}%`, undefined],
    ['הכנסה בפועל / מוכרת לבנק', `${state.realEstate.netIncome.toLocaleString('he-IL')} / ${reSummary.effectiveBankIncome.toLocaleString('he-IL')} ₪`, undefined, 'מסלול מיסוי בפדיון', invSummary.deductions.taxTrackLabel, undefined],
    ['ריבית שנתית / מסלול גרייס', `${state.realEstate.annualInterestRate}% (${graceLabel})`, undefined, 'אינפלציה שנתית משוערת', state.investment.annualInflation / 100, PERCENT_FMT],
  ];

  assumptionRows.forEach((r, idx) => {
    const row = ws1.addRow([r[0], r[1], r[3], r[4]]);
    styleDataCell(row.getCell(1), idx % 2 === 1, undefined, true);
    styleDataCell(row.getCell(2), idx % 2 === 1, r[2]);
    styleDataCell(row.getCell(3), idx % 2 === 1, undefined, true);
    styleDataCell(row.getCell(4), idx % 2 === 1, r[5]);
  });

  autoFitColumns(ws1);

  // =========================================================================
  // SHEET 2: נדלן ומשכנתא - תזרים חודשי
  // =========================================================================
  const ws2 = wb.addWorksheet('נדלן ומשכנתא - תזרים חודשי', {
    views: [{ rightToLeft: true }],
  });

  styleBanner(
    ws2,
    'ניתוח עסקת הנדל"ן והמשכנתא — לוח תזרים חודשי מלא (רווח נקי סופי אחרי כל ההוצאות והמיסים)',
    `תרחיש: ${scenarioName} | זכייה: ${lotteryLabel} | משיכה ראשונה: ${drawdownLabel} | מכירה: ${reSummary.exitDateLabel} | ${modeDisplayLabel}`,
    14
  );

  ws2.addRow([]);
  const hAcc = ws2.addRow(['סיכום מאזן העסקה (ללא ספירה כפולה — נומינלי)', 'סכום / ערך']);
  styleHeaderRow(hAcc);

  const d = reSummary.deductions;
  const negRound = (v: number): number => -Math.round(v) || 0;
  const accRows: [string, number, string][] = [
    ['מחיר מכירה צפוי', Math.round(reSummary.expectedSalePrice), CURRENCY_FMT],
    ['יתרת משכנתא לסילוק במכירה', negRound(reSummary.remainingBalanceAtExit), CURRENCY_FMT],
    ['יתרת גישור 45 יום לסילוק במכירה', negRound(reSummary.remainingGapDebtAtExit), CURRENCY_FMT],
    ['עלויות מכירה ומס שבח', negRound(d.sellingCosts + d.capitalGainsTax), CURRENCY_FMT],
    ['מזומן נקי ביד במכירה', Math.round(reSummary.cashFromSale), CURRENCY_FMT],
    ['הון עצמי ששולם (כולל עלויות חתימה 45 יום)', negRound(reSummary.equityUsedUpfront), CURRENCY_FMT],
    ['נלוות מסירה והמשך (מדד, תשתיות, בדק בית, אבזור)', negRound(reSummary.laterAncillaryCosts), CURRENCY_FMT],
    ['תשלומי משכנתא וביטוח בבנייה', negRound(reSummary.totalConstructionMortgagePaid + reSummary.totalConstructionInsurance), CURRENCY_FMT],
    ['תשלומי הלוואת גישור (אם נבחרה)', negRound(reSummary.totalGapLoanPaymentsMade), CURRENCY_FMT],
    ['פער שכירות מצטבר (אחרי בלת"מ ומס שכירות)', Math.round(reSummary.totalRentalNetGap) || 0, CURRENCY_FMT],
    ['רווח נקי סופי (נומינלי — אחרי כל ההוצאות והמיסים)', Math.round(reSummary.netProfit), CURRENCY_FMT],
    ['רווח נקי סופי (בכוח קנייה 2026 — ריאלי)', Math.round(reSummary.netProfitReal), CURRENCY_FMT],
    ['פירוט נלוות: מס רכישה (2026)', Math.round(d.purchaseTax), CURRENCY_FMT],
    ['פירוט נלוות: עו"ד קונה + עו"ד קבלן', Math.round(d.buyerLawyerCost + d.contractorLawyerCost), CURRENCY_FMT],
    ['פירוט נלוות: יועץ משכנתאות + בנק/שמאי/נוטריון/טאבו', Math.round(d.mortgageAdvisorCost + d.bankAppraisalNotaryCost), CURRENCY_FMT],
    ['פירוט נלוות: תשתיות + בדק בית + אבזור להשכרה', Math.round(d.utilitiesConnectionCost + d.homeInspectionCost + d.rentalFitOutCost), CURRENCY_FMT],
    ['פירוט נלוות: מדד תשומות הבנייה', Math.round(d.madadCost), CURRENCY_FMT],
    ['פירוט שוטף: מס הכנסה על שכירות (מצטבר)', Math.round(d.totalRentalIncomeTax), CURRENCY_FMT],
    ['מחיר איזון לרווח 0 ₪', Math.round(reSummary.breakEvenSalePrice), CURRENCY_FMT],
    ['מרווח ביטחון (עד מחיר האיזון)', Math.min(100, reSummary.safetyMarginPercent) / 100, PERCENT_FMT],
    ['תכלס מזומן נטו ביד בסוף התקופה (כולל עודף שכירות)', Math.round(reSummary.totalNetCashEnding), CURRENCY_FMT],
    ['כסף נוסף מהכיס לאורך הדרך (הוצאות והשלמות נטו)', Math.round(reSummary.additionalCashOutOfPocket), CURRENCY_FMT],
  ];

  accRows.forEach((r, idx) => {
    const row = ws2.addRow([r[0], r[1]]);
    const isTotal = idx === 10 || idx === 11;
    styleDataCell(row.getCell(1), idx % 2 === 1, undefined, isTotal || idx === 4);
    styleDataCell(row.getCell(2), idx % 2 === 1, r[2], isTotal || idx === 4);
    if (isTotal) {
      row.getCell(1).fill = TOTAL_FILL;
      row.getCell(2).fill = TOTAL_FILL;
    }
  });

  ws2.addRow([]);
  if (state.realEstate.scheduleMode !== 'even' && reSummary.computedMilestones.length > 0) {
    const hMs = ws2.addRow([
      'סעיף חוזה',
      'תאריך',
      'אחוז',
      'סכום תשלום',
      'מהון עצמי / גישור',
      'משיכה ממשכנתא',
      'מצטבר משכנתא',
      'החזר (גרייס חלקי)',
      'החזר (ללא גרייס)',
      'מדד תשומות משוער',
    ]);
    styleHeaderRow(hMs);
    reSummary.computedMilestones.forEach((ms, idx) => {
      const r = ws2.addRow([
        ms.clause,
        ms.dateDisplay,
        ms.percentage / 100,
        Math.round(ms.totalAmount),
        Math.round(ms.equityPortion + ms.gapPortion),
        Math.round(ms.mortgageDrawdown),
        Math.round(ms.cumulativeMortgage),
        Math.round(ms.paymentPartialGrace),
        Math.round(ms.paymentNoGrace),
        state.realEstate.autoCalculateMadad ? Math.round(ms.madadCost) : 'ידני',
      ]);
      r.eachCell((cell, colNum) => {
        const fmt =
          colNum === 3
            ? PERCENT_FMT
            : colNum >= 4 && typeof cell.value === 'number'
              ? CURRENCY_FMT
              : undefined;
        styleDataCell(cell, idx % 2 === 1, fmt, colNum === 1);
      });
    });
    ws2.addRow([]);
  }

  // Hold vs. Sell Summary Table (Exit vs 10y/15y/20y/30y)
  const hHold = ws2.addRow([
    'אופק החזקה',
    'שנה',
    'שווי נכס',
    'יתרת משכנתא',
    'שכירות חודשית',
    'פער / עודף חודשי',
    'רווח מצטבר (החזקה)',
    'מכירה מיד + שוק ההון',
  ]);
  styleHeaderRow(hHold);
  holdSummary.rows.forEach((hr, idx) => {
    const yrsFromStart = hr.totalYearsFromStart;
    const r = ws2.addRow([
      hr.label,
      hr.calendarYear,
      Math.round(defl(hr.propertyValue, yrsFromStart)),
      Math.round(defl(hr.remainingMortgage, yrsFromStart)),
      Math.round(defl(hr.monthlyRentAtHorizon, yrsFromStart)),
      Math.round(defl(hr.monthlyNetCashFlowAtHorizon, yrsFromStart)),
      Math.round(defl(hr.cumulativeHoldNetProfit, yrsFromStart)),
      Math.round(defl(hr.sellAndInvestNetProfit, yrsFromStart)),
    ]);
    r.eachCell((cell, colNum) => {
      styleDataCell(cell, idx % 2 === 1, colNum >= 3 ? CURRENCY_FMT : undefined, colNum === 1);
    });
  });
  ws2.addRow([]);

  const hSched = ws2.addRow([
    'חודש',
    'תאריך',
    'שלב',
    'משכנתא משוכה מצטברת',
    'תשלום ריבית',
    'תשלום קרן',
    'סה"כ החזר משכנתא',
    'ביטוח משכנתא',
    'תשלום הלוואת גישור',
    'שכירות נטו (אחרי מס)',
    'הכנסת משק בית',
    'הוצאות משק בית',
    'תזרים חודשי פנוי',
    'יתרת משכנתא לסילוק',
  ]);
  styleHeaderRow(hSched);

  reSummary.rows.forEach((m, idx) => {
    const row = ws2.addRow([
      m.month,
      m.dateFullLabel,
      m.phase === 'construction' ? 'בנייה' : 'השכרה',
      Math.round(m.cumulativeDrawn),
      Math.round(m.interestPaid),
      Math.round(m.principalPaid),
      Math.round(m.mortgagePayment),
      Math.round(m.insurancePaid),
      Math.round(m.gapLoanPayment),
      Math.round(m.effectiveRent),
      Math.round(m.householdIncome),
      Math.round(m.householdExpenses),
      Math.round(m.disposableCashFlow),
      Math.round(m.remainingBalance),
    ]);
    row.eachCell((cell, colNum) => {
      styleDataCell(cell, idx % 2 === 1, colNum >= 4 ? CURRENCY_FMT : undefined);
    });
  });

  autoFitColumns(ws2, 13, 24);

  // =========================================================================
  // SHEET 3: שוק ההון - תחזית שנתית
  // =========================================================================
  const ws3 = wb.addWorksheet('שוק ההון - תחזית שנתית', {
    views: [{ rightToLeft: true }],
  });

  const mgmtDragDisplay = Math.round(
    defl(invSummary.managementFeeDrag, state.investment.horizonYears)
  );
  styleBanner(
    ws3,
    'תחזית חיסכון והשקעה בשוק ההון — פירוט שנתי (רווח נקי סופי אחרי דמי ניהול, עמלות ומס בפדיון)',
    `מסלול: ${riskLabel} | תשואה: ${state.investment.expectedAnnualReturn}% | ד"נ: ${state.investment.annualManagementFee}% (עלות מצטברת ${mgmtDragDisplay.toLocaleString('he-IL')} ₪) | עמלות מסחר: ${state.investment.tradingFeePercent ?? 0}% | מיסוי: ${invSummary.deductions.taxTrackLabel} | ${modeDisplayLabel}`,
    10
  );

  ws3.addRow([]);
  const hInv = ws3.addRow([
    'שנה',
    'הפקדה שנתית',
    'סך הפקדות מצטבר',
    'יתרה ברוטו',
    'רווח שנתי',
    'מס משוער ביציאה',
    'יתרה נטו (נומינלי)',
    'כוח קנייה ריאלי',
    state.showRealValues ? 'תרחיש פסימי (ריאלי)' : 'תרחיש פסימי (נטו)',
    state.showRealValues ? 'תרחיש אופטימי (ריאלי)' : 'תרחיש אופטימי (נטו)',
  ]);
  styleHeaderRow(hInv);

  invSummary.years.forEach((y, idx) => {
    const row = ws3.addRow([
      y.year,
      Math.round(y.annualDeposits),
      Math.round(y.cumulativeDeposited),
      Math.round(y.grossBalance),
      Math.round(y.annualGain),
      Math.round(y.estimatedTaxAtExit),
      Math.round(y.netBalanceNominal),
      Math.round(y.netBalanceReal),
      Math.round(state.showRealValues ? y.pessimisticNetReal : y.pessimisticNetNominal),
      Math.round(state.showRealValues ? y.optimisticNetReal : y.optimisticNetNominal),
    ]);
    const isLast = idx === invSummary.years.length - 1;
    row.eachCell((cell, colNum) => {
      styleDataCell(cell, idx % 2 === 1, colNum >= 2 ? CURRENCY_FMT : undefined, isLast);
      if (isLast) cell.fill = TOTAL_FILL;
    });
  });

  autoFitColumns(ws3, 15, 24);

  // =========================================================================
  // SHEET 4: השוואה ראש בראש
  // =========================================================================
  const ws4 = wb.addWorksheet('השוואה ראש בראש', {
    views: [{ rightToLeft: true }],
  });

  styleBanner(
    ws4,
    'השוואה ראש-בראש — ציר זמן ומטריצת רגישות (3×3)',
    `תרחיש: ${scenarioName} | מצב: ${modeDisplayLabel} | תאריך הפקה: ${dateHebrew}`,
    6
  );

  ws4.addRow([]);
  const hMat = ws4.addRow([
    'עליית ערך נדל"ן \\ תשואת שוק ההון',
    ...comparison.stockReturnRates.map((r) => `${formatPercent(r)} לשנה`),
  ]);
  styleHeaderRow(hMat);

  comparison.sensitivityMatrix.forEach((matRow, rIdx) => {
    const row = ws4.addRow([
      `${formatPercent(comparison.appreciationRates[rIdx])} עלייה שנתית`,
      ...matRow.map((c) => {
        const wKey = state.showRealValues ? c.winnerReal : c.winner;
        const diffCell = state.showRealValues ? c.differenceReal : c.difference;
        const w = wKey === 'realEstate' ? 'דירה' : wKey === 'capitalMarket' ? 'שוק ההון' : 'תיקו';
        return `${w} (+${Math.round(Math.abs(diffCell)).toLocaleString('he-IL')} ₪)`;
      }),
    ]);
    row.eachCell((cell, colNum) => {
      styleDataCell(cell, rIdx % 2 === 1, undefined, colNum === 1);
    });
  });

  ws4.addRow([]);
  const hTime = ws4.addRow([
    'חודש',
    'תאריך',
    state.showRealValues ? 'רווח נקי נדל"ן (ריאלי)' : 'רווח נקי נדל"ן',
    state.showRealValues ? 'רווח נקי שוק ההון (ריאלי)' : 'רווח נקי שוק ההון',
    'פער (נדל"ן פחות שוק ההון)',
    'מוביל',
  ]);
  styleHeaderRow(hTime);

  comparison.timeline.forEach((pt, idx) => {
    const reVal = state.showRealValues ? pt.realEstateNetProfitReal : pt.realEstateNetProfit;
    const cmVal = state.showRealValues
      ? pt.capitalMarketNetProfitReal
      : pt.capitalMarketNetProfit;
    const diff = reVal - cmVal;
    const row = ws4.addRow([
      pt.month,
      pt.yearLabel,
      reVal,
      cmVal,
      diff,
      diff > 100 ? 'נדל"ן' : diff < -100 ? 'שוק ההון' : 'תיקו',
    ]);
    row.eachCell((cell, colNum) => {
      styleDataCell(cell, idx % 2 === 1, colNum >= 3 && colNum <= 5 ? CURRENCY_FMT : undefined);
    });
  });

  autoFitColumns(ws4, 15, 28);
  return wb;
}

export async function exportSimulationToExcel(
  state: SimulatorState,
  reSummary: RealEstateSummary,
  invSummary: InvestmentSummary,
  comparison: ComparisonSummary,
  holdSummary: HoldVsSellSummary,
  scenarioName: string
): Promise<void> {
  const wb = buildSimulationWorkbook(
    state,
    reSummary,
    invSummary,
    comparison,
    holdSummary,
    scenarioName
  );
  const dateIso = formatDateISO();
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `simulation-report-${dateIso}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
