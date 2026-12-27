import React, { useMemo, useState } from 'react';
import { MapPin, ChevronDown, ArrowUpLeft, Check, Building2, KeyRound } from 'lucide-react';
import { ApartmentSpecsInput, calculateNeighborhoodBenchmark } from '../utils/neighborhoodBenchmark';
import { formatCompactILS, formatILS, formatPercent } from '../utils/formatters';
import { KpiFormulaPopover } from './KpiFormulaPopover';

interface MaaravaProfileDrawerProps {
  specs: ApartmentSpecsInput;
  currentMarketValue: number;
  currentExpectedRent: number;
  onApplyMarketValue: (val: number) => void;
  onApplyExpectedRent: (val: number) => void;
}

export const MaaravaProfileDrawer: React.FC<MaaravaProfileDrawerProps> = ({
  specs,
  currentMarketValue,
  currentExpectedRent,
  onApplyMarketValue,
  onApplyExpectedRent,
}) => {
  const [open, setOpen] = useState(true);

  const benchmark = useMemo(() => calculateNeighborhoodBenchmark(specs), [specs]);
  const { normalizedSpecs: ns, carmiGat: cg, haPrachimModern: hp, combinedBreakdown: cb } = benchmark;

  const saleAlreadyApplied = Math.abs(currentMarketValue - benchmark.combinedSaleMid) < 1;
  const rentAlreadyApplied = Math.abs(currentExpectedRent - benchmark.combinedRentMid) < 1;

  const parkingLabel =
    ns.parkingSpots === 0 ? 'ללא חניה' : ns.parkingSpots === 1 ? 'חניה 1' : '2 חניות';
  const storageLabel = ns.hasStorage ? 'מחסן' : 'ללא מחסן';
  const liveSpecSummary = `מותאם ל: ${ns.rooms} חד׳ • ${ns.builtSqm} מ״ר • מרפסת ${ns.balconySqm} מ״ר • ${parkingLabel} • ${storageLabel}`;

  const balconyDelta = ns.balconySqm - 12;
  const formatDeltaILS = (val: number) => {
    const rounded = Math.round(val);
    if (rounded === 0) return '0 ₪';
    return `${rounded > 0 ? '+' : '−'}${formatILS(Math.abs(rounded))}`;
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 px-5 py-3.5 text-right cursor-pointer hover:bg-slate-50/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500/40 transition-colors"
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <MapPin className="w-4 h-4 text-indigo-600 shrink-0" />
          <span className="text-xs sm:text-sm font-semibold text-slate-800">
            פרופיל שכונה: מערבא — קריית גת מערב (בנצ׳מרק שוק דצמבר 2026)
          </span>
          <span className="px-2.5 py-0.5 text-[11px] font-medium bg-slate-100 text-slate-600 rounded-full tabular-nums truncate max-w-full">
            {liveSpecSummary}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0 text-slate-400">
          <span className="hidden sm:inline text-[11px] font-medium text-slate-500">
            {open ? 'הסתר' : 'הצג פירוט'}
          </span>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ease-out ${
              open ? 'rotate-180 text-indigo-600' : ''
            }`}
          />
        </div>
      </button>

      <div
        className={`grid transition-[grid-template-rows] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
          open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
        }`}
      >
        <div className="overflow-hidden min-h-0">
          <div
            className={`px-5 pb-5 pt-3 border-t border-slate-100 space-y-4 text-xs text-slate-600 leading-relaxed transition-opacity duration-200 ${
              open ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
            aria-hidden={!open}
          >
            {/* Parametric Market Benchmark Panel (Carmi Gat + HaPrachim Modern 2015+) */}
            <div
              data-testid="neighborhood-benchmark-panel"
              className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 space-y-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="text-xs sm:text-sm font-bold text-slate-900">
                    בנצ׳מרק שוק משכונות סמוכות (כרמי גת + הפרחים)
                  </div>
                  <div className="text-[11px] text-slate-500 tabular-nums">{liveSpecSummary}</div>
                </div>
                <KpiFormulaPopover
                  title="איך חושב הבנצ׳מרק?"
                  align="left"
                  lines={[
                    {
                      label: `בסיס בנוי (${ns.builtSqm} מ״ר × ${formatILS(Math.round(cb.avgSalePerBuiltSqm))})`,
                      value: formatILS(Math.round(cb.avgBaseSale)),
                    },
                    {
                      label: `מרפסת (${balconyDelta >= 0 ? '+' : ''}${balconyDelta} מ״ר מול 12 מ״ר)`,
                      value: formatDeltaILS(cb.avgBalconySaleAdj),
                      tone: cb.avgBalconySaleAdj >= 0 ? 'positive' : 'negative',
                    },
                    {
                      label: `חניה (${parkingLabel})`,
                      value: formatDeltaILS(cb.parkingSaleAdj),
                      tone: cb.parkingSaleAdj >= 0 ? 'positive' : 'negative',
                    },
                    {
                      label: `מחסן (${storageLabel})`,
                      value: formatDeltaILS(cb.storageSaleAdj),
                      tone: cb.storageSaleAdj >= 0 ? 'positive' : 'negative',
                    },
                    {
                      label: 'מרכז טווח מכירה (50/50)',
                      value: formatILS(benchmark.combinedSaleMid),
                      tone: 'total',
                    },
                    {
                      label: `בסיס שכירות (${ns.builtSqm} מ״ר × ${cb.avgRentPerBuiltSqm.toFixed(1)} ₪)`,
                      value: formatILS(Math.round(cb.avgBaseRent)),
                    },
                    {
                      label: `התאמת מרפסת / חניה / מחסן`,
                      value: formatDeltaILS(cb.balconyRentAdj + cb.parkingRentAdj + cb.storageRentAdj),
                      tone:
                        cb.balconyRentAdj + cb.parkingRentAdj + cb.storageRentAdj >= 0
                          ? 'positive'
                          : 'negative',
                    },
                    {
                      label: 'מרכז טווח שכירות (50/50)',
                      value: `${formatILS(benchmark.combinedRentMid)}/ח׳`,
                      tone: 'total',
                    },
                  ]}
                  footer="ממוצע משוקלל 50% כרמי גת + 50% הפרחים (בנייה מודרנית 2015+) לפי עסקאות דצמבר 2026."
                />
              </div>

              {/* 2 Primary Benchmark KPI Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Sale Price Card */}
                <div className="bg-white rounded-xl border border-slate-200/80 p-4 flex flex-col justify-between gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                        <Building2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span>צפי מחיר מכירה (בנצ׳מרק שוק חופשי)</span>
                      </div>
                    </div>
                    <div>
                      <div
                        dir="ltr"
                        style={{ unicodeBidi: 'isolate' }}
                        className="inline-block text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums"
                      >
                        {formatCompactILS(benchmark.combinedSaleRange[0])} –{' '}
                        {formatCompactILS(benchmark.combinedSaleRange[1])}
                      </div>
                      <div className="text-xs text-slate-600 font-medium tabular-nums mt-0.5">
                        מרכז טווח:{' '}
                        <strong className="text-slate-900">
                          {formatILS(benchmark.combinedSaleMid)}
                        </strong>
                      </div>
                    </div>
                    <div className="pt-2 border-t border-slate-100 space-y-1 text-[11px] text-slate-500 tabular-nums">
                      <div className="flex justify-between gap-2">
                        <span>כרמי גת:</span>
                        <span className="font-semibold text-slate-700">
                          <span dir="ltr" style={{ unicodeBidi: 'isolate' }} className="inline-block">
                            {formatCompactILS(cg.saleRange[0])} – {formatCompactILS(cg.saleRange[1])}
                          </span>{' '}
                          (מרכז {formatCompactILS(cg.saleMid)})
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>הפרחים (בנייה חדשה):</span>
                        <span className="font-semibold text-slate-700">
                          <span dir="ltr" style={{ unicodeBidi: 'isolate' }} className="inline-block">
                            {formatCompactILS(hp.saleRange[0])} – {formatCompactILS(hp.saleRange[1])}
                          </span>{' '}
                          (מרכז {formatCompactILS(hp.saleMid)})
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onApplyMarketValue(benchmark.combinedSaleMid)}
                    className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 transition-all ${
                      saleAlreadyApplied
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-slate-50 hover:bg-indigo-50 text-indigo-700 border-slate-200 hover:border-indigo-300'
                    }`}
                  >
                    {saleAlreadyApplied ? (
                      <>
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>מוטמע במחיר השוק ({formatILS(benchmark.combinedSaleMid)})</span>
                      </>
                    ) : (
                      <>
                        <ArrowUpLeft className="w-3.5 h-3.5 shrink-0" />
                        <span>אמץ מרכז טווח למחיר השוק</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Monthly Rent Card */}
                <div className="bg-white rounded-xl border border-slate-200/80 p-4 flex flex-col justify-between gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                        <KeyRound className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span>צפי שכר דירה חודשי (בנצ׳מרק שוק חופשי)</span>
                      </div>
                      <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/70 tabular-nums shrink-0 whitespace-nowrap">
                        תשואה ברוטו ~{formatPercent(benchmark.impliedGrossYieldPct)}
                      </span>
                    </div>
                    <div>
                      <div className="text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums">
                        <span dir="ltr" style={{ unicodeBidi: 'isolate' }} className="inline-block">
                          {formatILS(benchmark.combinedRentRange[0])} –{' '}
                          {formatILS(benchmark.combinedRentRange[1])}
                        </span>
                        <span className="text-xs font-semibold text-slate-500 mr-1">/חודש</span>
                      </div>
                      <div className="text-xs text-slate-600 font-medium tabular-nums mt-0.5">
                        מרכז טווח:{' '}
                        <strong className="text-slate-900">
                          {formatILS(benchmark.combinedRentMid)}/חודש
                        </strong>
                      </div>
                    </div>
                    <div className="pt-2 border-t border-slate-100 space-y-1 text-[11px] text-slate-500 tabular-nums">
                      <div className="flex justify-between gap-2">
                        <span>כרמי גת:</span>
                        <span className="font-semibold text-slate-700">
                          <span dir="ltr" style={{ unicodeBidi: 'isolate' }} className="inline-block">
                            {formatILS(cg.rentRange[0])} – {formatILS(cg.rentRange[1])}
                          </span>{' '}
                          (מרכז {formatILS(cg.rentMid)})
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>הפרחים (בנייה חדשה):</span>
                        <span className="font-semibold text-slate-700">
                          <span dir="ltr" style={{ unicodeBidi: 'isolate' }} className="inline-block">
                            {formatILS(hp.rentRange[0])} – {formatILS(hp.rentRange[1])}
                          </span>{' '}
                          (מרכז {formatILS(hp.rentMid)})
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onApplyExpectedRent(benchmark.combinedRentMid)}
                      className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 transition-all ${
                        rentAlreadyApplied
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-50 hover:bg-indigo-50 text-indigo-700 border-slate-200 hover:border-indigo-300'
                      }`}
                    >
                      {rentAlreadyApplied ? (
                        <>
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          <span>מוטמע בשכירות ({formatILS(benchmark.combinedRentMid)})</span>
                        </>
                      ) : (
                        <>
                          <ArrowUpLeft className="w-3.5 h-3.5 shrink-0" />
                          <span>אמץ מרכז טווח לשכירות</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Clear Methodology & Scope Note */}
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  מבוסס נטו על עסקאות אמת ולוחות דצמבר 2026 בכרמי גת ובהפרחים (בנייה מודרנית
                  2015+) — ללא הנחת שכונה חדשה וללא שקלול הצפת שוק. שינוי מפרט הדירה אינו משנה את
                  חישובי הסימולטור אלא בלחיצה על כפתורי האימוץ.
                </p>
              </div>

              {/* Existing 4 Neighborhood Qualitative Notes */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-slate-50/80 border border-slate-100 space-y-1">
                  <div className="font-bold text-slate-900">היקף הרובע וצביון</div>
                  <p>
                    ~7,580–8,000 יח&quot;ד בצביון חרדי מלא (שכונת ענק חדשה בהקמה). צפוי גל אכלוס
                    משמעותי לצד פיתוח הדרגתי של מוסדות חינוך, תחבורה ושירותים קהילתיים.
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50/80 border border-slate-100 space-y-1">
                  <div className="font-bold text-slate-900">ייחוס שכירות בסביבה</div>
                  <p>
                    בכרמי גת הסמוכה: 4 חד׳ ~5,000–5,500 ₪ ו-5 חד׳ ~5,600–6,200 ₪. בשכונה חרדית חדשה
                    ומבוססת (רמת בית שמש ד׳) חציון סביב ~6,000 ₪ — אך בשנתיים הראשונות לאכלוס המוני
                    במערבא צפוי לחץ שכירות זמני.
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50/80 border border-slate-100 space-y-1">
                  <div className="font-bold text-slate-900">דינמיקת מחיר (&quot;עקומת J&quot;)</div>
                  <p>
                    גל היצע רגעי בשלב האכלוס ובתום 7 שנים מהגרלה (&quot;הצפת שכונה&quot; של זוכי
                    מחיר למשתכן), מול ביקוש קהילתי קשיח לאחר התבססות המוסדות והנגישות.
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50/80 border border-slate-100 space-y-1">
                  <div className="font-bold text-slate-900">צ׳קליסט ביקוש לצביון חרדי</div>
                  <p>
                    מרפסת סוכה, קומה נמוכה–בינונית, מעלית שבת וגודל מטבח משפיעים ישירות על קצב
                    ההשכרה, מניעת חודשים ריקים ומחיר המכירה במערבא.
                  </p>
                </div>
              </div>
            </div>
        </div>
      </div>
    </div>
  );
};
