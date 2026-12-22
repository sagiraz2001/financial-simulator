import React, { useState } from 'react';
import { MapPin, ChevronDown } from 'lucide-react';

export const MaaravaProfileDrawer: React.FC = () => {
  const [open, setOpen] = useState(false);

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-3 px-5 py-3.5 text-right hover:bg-slate-50/70 transition-colors"
      >
        <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-slate-800">
          <MapPin className="w-4 h-4 text-indigo-600 shrink-0" />
          <span>פרופיל שכונה: מערבא — קריית גת מערב (בנצ׳מרק דצמבר 2026)</span>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div className="px-5 pb-5 pt-3 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-600 leading-relaxed">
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
              גל היצע רגעי בשלב האכלוס ובתום 7 שנים מהגרלה (&quot;הצפת שכונה&quot; של זוכי מחיר
              למשתכן), מול ביקוש קהילתי קשיח לאחר התבססות המוסדות והנגישות.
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
      )}
    </div>
  );
};
