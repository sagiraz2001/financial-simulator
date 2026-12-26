import React, { useState } from 'react';
import { BookOpen, ChevronDown } from 'lucide-react';
import { BENCHMARK_METADATA, MACRO_BENCHMARK_SNAPSHOT } from '../config/israeliBenchmarks';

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
          <span>
            מקורות נתונים ומתודולוגיית חישוב (מעודכן ל{MACRO_BENCHMARK_SNAPSHOT.updatedLabel})
          </span>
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
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1.5">
            <div className="font-bold text-slate-800">
              תמונת מאקרו ומיסוי ישראל ({MACRO_BENCHMARK_SNAPSHOT.updatedLabel})
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 tabular-nums text-slate-700">
              <span>
                ריבית משכנתא משוקללת (ברירת מחדל):{' '}
                <strong>{MACRO_BENCHMARK_SNAPSHOT.defaultMortgageRate}</strong>
              </span>
              <span>
                ריבית פריים: <strong>{MACRO_BENCHMARK_SNAPSHOT.primeRate}</strong>
              </span>
              <span>
                מע&quot;מ: <strong>{MACRO_BENCHMARK_SNAPSHOT.vatRate}</strong>
              </span>
              <span>
                פטור מס רכישה (יחידה):{' '}
                <strong>עד {MACRO_BENCHMARK_SNAPSHOT.purchaseTaxSingleExemptCeiling}</strong>
              </span>
              <span>
                פטור מס שכירות: <strong>{MACRO_BENCHMARK_SNAPSHOT.rentalTaxExemptionCeiling}</strong>
              </span>
              <span>
                יעד אינפלציה: <strong>{MACRO_BENCHMARK_SNAPSHOT.inflationTarget}</strong>
              </span>
              <span>
                תשואות מסלולים: <strong>{MACRO_BENCHMARK_SNAPSHOT.gemelNetDate}</strong>
              </span>
            </div>
            <div className="text-[11px] text-slate-500 pt-1">
              מקורות: {BENCHMARK_METADATA.sources.boi} •{' '}
              {BENCHMARK_METADATA.sources.taxAuthorityPurchaseTax} •{' '}
              {BENCHMARK_METADATA.sources.taxAuthorityRentalTax}
            </div>
          </div>

          {/* Formulas in plain Hebrew */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-3 rounded-xl border border-slate-100 bg-white space-y-1">
              <div className="font-bold text-slate-800">נדל&quot;ן: רווח נקי All-In ללא ספירה כפולה</div>
              <p>
                כל עלויות החתימה (מס רכישה 2026, עו&quot;ד קונה 0.5%+מע&quot;מ, עו&quot;ד קבלן, יועץ
                ושמאי) נספרות פעם אחת בתקציב 45 היום הראשונים; עלויות מסירה והמשך (מדד תשומות
                חוזי, תשתיות, בדק בית ואבזור), ריביות, ביטוחים, מס שכירות (מינימום בין 10% לפטור
                חלקי מעל 5,654 ₪), עלויות מכירה ומס שבח ריאלי מנוכים במלואם מהרווח הנקי.
              </p>
            </div>
            <div className="p-3 rounded-xl border border-slate-100 bg-white space-y-1">
              <div className="font-bold text-slate-800">שוק ההון: ריבית דריבית אפקטיבית ודמי ניהול</div>
              <p>
                המרה מדויקת של תשואה שנתית ודמי ניהול מצבירה לפקטור חודשי אפקטיבי (שורש 12), עם
                מדידת העלות המצטברת האמיתית של דמי הניהול מול תיק ב-0% דמי ניהול ועמלות מסחר
                אופציונליות.
              </p>
            </div>
            <div className="p-3 rounded-xl border border-slate-100 bg-white space-y-1">
              <div className="font-bold text-slate-800">מס רווחי הון בישראל (25% ריאלי / 15% נומינלי)</div>
              <p>
                במסלול 25% ריאלי (קופת גמל להשקעה / ETF), כל הפקדה מוצמדת אישית למדד המחירים מחודש
                ההפקדה ועד הפדיון; המס מחושב רק על הרווח הריאלי (וחסום ברווח הנומינלי — 0 ₪ מס בהפסד
                ריאלי). בקרן השתלמות המס הוא 0% לאחר 6 שנות ותק.
              </p>
            </div>
            <div className="p-3 rounded-xl border border-slate-100 bg-white space-y-1">
              <div className="font-bold text-slate-800">מקור אמת יחיד (SSOT) והשוואת &quot;שקל מול שקל&quot;</div>
              <p>
                טאב 3 מושך ישירות את הרווח הנקי הסופי לאחר הוצאות ומיסים מטאב 1 ומטאב 2. במצב
                &quot;שקל מול שקל&quot;, שוק ההון מקבל בדיוק את אותם התזרימים נטו מהכיס באותם חודשים
                של עסקת הדירה — כולל עלויות נלוות, מדד, גישור ומס שכירות.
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
