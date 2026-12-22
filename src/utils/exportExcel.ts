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

export async function exportSimulationToExcel(
  state: SimulatorState,
  reSummary: RealEstateSummary,
  invSummary: InvestmentSummary,
  comparison: ComparisonSummary,
  holdSummary: HoldVsSellSummary,
  scenarioName: string
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'סימולטור החלטות פיננסיות';
  wb.created = new Date();

  const dateHebrew = formatDateHebrew();
  const dateIso = formatDateISO();

  const graceLabel =
    state.realEstate.graceMode === 'none' ? 'ללא גרייס' : 'גרייס חלקי';
  const modeDisplayLabel = state.showRealValues
    ? `כוח קנייה 2026 (ריאלי, אינפלציה ${state.investment.annualInflation}%)`
    : 'ערכים נומינליים';
  const defl = (val: number, yrs = reSummary.totalYears) =>
    deflateToToday(val, yrs, state.investment.annualInflation, state.showRealValues);

  const taxLabel =
    state.investment.taxTrack === 'real25'
      ? 'מס רווחי הון ריאלי (25%)'
      : state.investment.taxTrack === 'nominal15'
        ? 'מס רווחי הון נומינלי (15%)'
        : 'פטור ממס (0%)';

  const riskLabel =
    RISK_PROFILES.find((p) => p.id === state.investment.riskProfile)?.label ?? 'מותאם אישית';

  const effectiveAncillary = reSummary.effectiveAncillaryCosts;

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

  const winnerText =
    comparison.winner === 'realEstate'
      ? 'נדל"ן מנצח'
      : comparison.winner === 'capitalMarket'
        ? 'שוק ההון מנצח'
        : 'תיקו';

  const gap45Desc =
    reSummary.upfrontEquityGap === 0
      ? 'אין פער מזומן ב-45 יום'
      : reSummary.gapFundingMode === 'family'
        ? `פער ${Math.round(reSummary.upfrontEquityGap).toLocaleString('he-IL')} ₪ — עזרה משפחתית (0% במכירה)`
        : `פער ${Math.round(reSummary.upfrontEquityGap).toLocaleString('he-IL')} ₪ — הלוואה משלימה (+${Math.round(reSummary.gapLoanMonthlyPayment).toLocaleString('he-IL')} ₪/ח׳)`;

  const kpiRows: [string, number | string, number | string, string, string?][] = [
    [
      'רווח נקי כולל אחרי מס',
      Math.round(defl(comparison.realEstateNetProfit)),
      Math.round(
        defl(
          comparison.capitalMarketNetProfit,
          comparison.mode === 'mirror' ? reSummary.totalYears : state.investment.horizonYears
        )
      ),
      `${winnerText} בפער של ${Math.round(defl(comparison.profitGap)).toLocaleString('he-IL')} ₪`,
      CURRENCY_FMT,
    ],
    [
      'שווי נטו / מזומן ביד ביציאה',
      Math.round(defl(comparison.realEstateExitValue)),
      Math.round(
        defl(
          comparison.capitalMarketExitValue,
          comparison.mode === 'mirror' ? reSummary.totalYears : state.investment.horizonYears
        )
      ),
      'לאחר סילוק משכנתא, גישור ומסים',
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
      'מבחן הישרדות — תזרים חודשי',
      reSummary.negativeCashFlowMonthsCount === 0
        ? 'עובר חלק (0 חודשים שליליים)'
        : `${reSummary.negativeCashFlowMonthsCount} חודשים במינוס`,
      '-',
      `יתרה מינימלית: ${Math.round(reSummary.minDisposableCashFlow).toLocaleString('he-IL')} ₪`,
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
      comparison.breakEvenStockReturn !== null
        ? `נקודת היפוך לשוק ההון: ${comparison.breakEvenStockReturn.toFixed(1)}% לשנה`
        : '',
      PERCENT_FMT,
    ],
    [
      'מחיר איזון לרווח 0 ₪ (נדל"ן)',
      Math.round(defl(reSummary.breakEvenSalePrice)),
      '-',
      `סופג עד ${reSummary.safetyMarginPercent.toFixed(1)}%- ירידה (היפוך ב-${comparison.flipSalePriceDropPercent.toFixed(1)}%-)`,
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
    ['כרית מזומן נזילה', state.realEstate.cashCushion, CURRENCY_FMT, 'דמי ניהול מצבירה', state.investment.annualManagementFee / 100, PERCENT_FMT],
    ['הכנסה בפועל / מוכרת לבנק', `${state.realEstate.netIncome.toLocaleString('he-IL')} / ${reSummary.effectiveBankIncome.toLocaleString('he-IL')} ₪`, undefined, 'מסלול מיסוי', taxLabel, undefined],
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
    'ניתוח עסקת הנדל"ן והמשכנתא — לוח תזרים חודשי מלא',
    `תרחיש: ${scenarioName} | זכייה: ${lotteryLabel} | משיכה ראשונה: ${drawdownLabel} | מכירה: ${reSummary.exitDateLabel}`,
    13
  );

  ws2.addRow([]);
  const hAcc = ws2.addRow(['סיכום מאזן העסקה', 'סכום / ערך']);
  styleHeaderRow(hAcc);

  const accRows: [string, number, string][] = [
    ['מחיר מכירה צפוי', Math.round(reSummary.expectedSalePrice), CURRENCY_FMT],
    ['יתרת משכנתא לסילוק במכירה', -Math.round(reSummary.remainingBalanceAtExit), CURRENCY_FMT],
    ['עלויות מכירה ומס שבח', -Math.round(state.realEstate.sellingCosts + reSummary.capitalGainsTax), CURRENCY_FMT],
    ['מזומן נקי ביד במכירה', Math.round(reSummary.cashFromSale), CURRENCY_FMT],
    ['הון עצמי נטו מהכיס (לאחר כרית)', -Math.round(reSummary.effectiveInitialEquity), CURRENCY_FMT],
    ['עלויות נלוות (מדד, עו"ד, מזגנים)', -Math.round(effectiveAncillary), CURRENCY_FMT],
    ['תשלומי משכנתא וביטוח בבנייה', -Math.round(reSummary.totalConstructionMortgagePaid + reSummary.totalConstructionInsurance), CURRENCY_FMT],
    ['פער שכירות מצטבר בהשכרה', Math.round(reSummary.totalRentalNetGap), CURRENCY_FMT],
    ['רווח נקי כולל', Math.round(reSummary.netProfit), CURRENCY_FMT],
    ['מחיר איזון לרווח 0 ₪', Math.round(reSummary.breakEvenSalePrice), CURRENCY_FMT],
    ['מרווח ביטחון (הצפת שכונה)', reSummary.safetyMarginPercent / 100, PERCENT_FMT],
  ];

  accRows.forEach((r, idx) => {
    const row = ws2.addRow([r[0], r[1]]);
    const isTotal = idx === 8;
    styleDataCell(row.getCell(1), idx % 2 === 1, undefined, isTotal || idx === 3);
    styleDataCell(row.getCell(2), idx % 2 === 1, r[2], isTotal || idx === 3);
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
      'מהון עצמי',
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
        Math.round(ms.equityPortion),
        Math.round(ms.mortgageDrawdown),
        Math.round(ms.cumulativeMortgage),
        Math.round(ms.paymentPartialGrace),
        Math.round(ms.paymentNoGrace),
        Math.round(ms.madadCost),
      ]);
      r.eachCell((cell, colNum) => {
        const fmt = colNum === 3 ? PERCENT_FMT : colNum >= 4 ? CURRENCY_FMT : undefined;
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
    const r = ws2.addRow([
      hr.label,
      hr.calendarYear,
      Math.round(hr.propertyValue),
      Math.round(hr.remainingMortgage),
      Math.round(hr.monthlyRentAtHorizon),
      Math.round(hr.monthlyNetCashFlowAtHorizon),
      Math.round(hr.cumulativeHoldNetProfit),
      Math.round(hr.sellAndInvestNetProfit),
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
    'שכירות נטו מהנכס',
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

  styleBanner(
    ws3,
    'תחזית חיסכון והשקעה בשוק ההון — פירוט שנתי',
    `מסלול: ${riskLabel} | תשואה: ${state.investment.expectedAnnualReturn}% | ד"נ: ${state.investment.annualManagementFee}% | מיסוי: ${taxLabel} | בנצ׳מרק: גמל-נט נוב׳ 2026 ובנק ישראל (3.25%, דצמ׳ 2026)`,
    9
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
    'תרחיש פסימי (נטו)',
    'תרחיש אופטימי (נטו)',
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
      Math.round(y.pessimisticNetNominal),
      Math.round(y.optimisticNetNominal),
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
    `תרחיש: ${scenarioName} | תאריך הפקה: ${dateHebrew}`,
    6
  );

  ws4.addRow([]);
  const hMat = ws4.addRow([
    'עליית ערך נדל"ן \\ תשואת שוק ההון',
    ...comparison.stockReturnRates.map((r) => `${r}% לשנה`),
  ]);
  styleHeaderRow(hMat);

  comparison.sensitivityMatrix.forEach((matRow, rIdx) => {
    const row = ws4.addRow([
      `${comparison.appreciationRates[rIdx]}% עלייה שנתית`,
      ...matRow.map((c) => {
        const w = c.winner === 'realEstate' ? 'דירה' : c.winner === 'capitalMarket' ? 'שוק ההון' : 'תיקו';
        return `${w} (+${Math.round(Math.abs(c.difference)).toLocaleString('he-IL')} ₪)`;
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
    'רווח נקי נדל"ן',
    'רווח נקי שוק ההון',
    'פער (נדל"ן פחות שוק ההון)',
    'מוביל',
  ]);
  styleHeaderRow(hTime);

  comparison.timeline.forEach((pt, idx) => {
    const diff = pt.realEstateNetProfit - pt.capitalMarketNetProfit;
    const row = ws4.addRow([
      pt.month,
      pt.yearLabel,
      pt.realEstateNetProfit,
      pt.capitalMarketNetProfit,
      diff,
      diff > 100 ? 'נדל"ן' : diff < -100 ? 'שוק ההון' : 'תיקו',
    ]);
    row.eachCell((cell, colNum) => {
      styleDataCell(cell, idx % 2 === 1, colNum >= 3 && colNum <= 5 ? CURRENCY_FMT : undefined);
    });
  });

  autoFitColumns(ws4, 15, 28);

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
