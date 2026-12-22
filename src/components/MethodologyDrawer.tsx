import React, { useState } from 'react';
import { BookOpen, ChevronDown } from 'lucide-react';
import { MACRO_BENCHMARK_SNAPSHOT } from '../types/simulator';

export const MethodologyDrawer: React.FC = () => {
  const [open, setOpen] = useState(false);

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-3 px-5 py-3.5 text-right hover:bg-slate-50/70 transition-colors"
      >
        <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-slate-700">
          <BookOpen className="w-4 h-4 text-indigo-600 shrink-0" />
          <span>מקורות נתונים ומתודולוגיית חישוב (מעודכן ל{MACRO_BENCHMARK_SNAPSHOT.updatedLabel})</span>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div className="px-5 pb-5 pt-3 border-t border-slate-100 space-y-4 text-xs text-slate-600 leading-relaxed">
          {/* Macro Reference Snapshot */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
            <div className="font-bold text-slate-800 mb-1.5">תמונת מאקרו וייחוס שוק ({MACRO_BENCHMARK_SNAPSHOT.updatedLabel})</div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 tabular-nums text-slate-700">
              <span>ריבית בנק ישראל: <strong>{MACRO_BENCHMARK_SNAPSHOT.boiRate}</strong></span>
              <span>ריבית פריים: <strong>{MACRO_BENCHMARK_SNAPSHOT.primeRate}</strong></span>
              <span>יעד אינפלציה: <strong>{MACRO_BENCHMARK_SNAPSHOT.inflationTarget}</strong></span>
              <span>תשואות מסלולים: <strong>{MACRO_BENCHMARK_SNAPSHOT.gemelNetDate}</strong></span>
            </div>
          </div>

          {/* Formulas in plain Hebrew */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-3 rounded-xl border border-slate-100 bg-white space-y-1">
              <div className="font-bold text-slate-800">לוח שפיצר ומשכנתא</div>
              <p>
                חישוב החזר חודשי קבוע לפי נוסחת שפיצר סטנדרטית, עם הדמיה חודש-אחר-חודש של פעימות
                משיכה קבלניות ומסלולי ללא גרייס, גרייס חלקי (ריבית בלבד) וגרייס מלא (היוון ריבית לקרן).
              </p>
            </div>
            <div className="p-3 rounded-xl border border-slate-100 bg-white space-y-1">
              <div className="font-bold text-slate-800">ריבית דריבית אפקטיבית חודשית</div>
              <p>
                המרה מדויקת של תשואה שנתית ודמי ניהול מצבירה לפקטור חודשי אפקטיבי (שורש 12), ללא
                ניפוח מלאכותי של חלוקה נאיבית ב-12.
              </p>
            </div>
            <div className="p-3 rounded-xl border border-slate-100 bg-white space-y-1">
              <div className="font-bold text-slate-800">מס רווחי הון בישראל (25% ריאלי / 15% נומינלי)</div>
              <p>
                במסלול 25% ריאלי, כל הפקדה מוצמדת אישית למדד המחירים מחודש ההפקדה ועד המימוש; המס
                מחושב רק על הרווח הריאלי (וחסום ברווח הנומינלי — 0 ₪ מס בהפסד ריאלי). במסלול 15%
                נומינלי המס חל על הרווח הנומינלי, ובקרן השתלמות המס הוא 0%.
              </p>
            </div>
            <div className="p-3 rounded-xl border border-slate-100 bg-white space-y-1">
              <div className="font-bold text-slate-800">תשואה פנימית שנתית (IRR) והשוואת "שקל מול שקל"</div>
              <p>
                חישוב IRR שנתי מדויק על סדרת התזרימים החודשית בפועל. במצב "שקל מול שקל", שוק ההון
                מקבל בדיוק את אותם הסכומים באותם חודשים של עסקת הנדל&quot;ן.
              </p>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 pt-1 border-t border-slate-100">
            התשואות מבוססות על ממוצעים היסטוריים והנחות תכנון שמרניות בלבד; תשואת עבר אינה מבטיחה
            תשואת עתיד ואינה מהווה ייעוץ השקעות, משכנתאות או מס.
          </p>
        </div>
      )}
    </div>
  );
};
