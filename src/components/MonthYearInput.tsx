import React from 'react';
import { Calendar } from 'lucide-react';
import { parseYM } from '../utils/formatters';

interface MonthYearInputProps {
  label: string;
  value: string; // YYYY-MM
  onChange: (ym: string) => void;
  minYear?: number;
  maxYear?: number;
  helper?: string;
}

const MONTHS = [
  { num: 1, label: 'ינואר' },
  { num: 2, label: 'פברואר' },
  { num: 3, label: 'מרץ' },
  { num: 4, label: 'אפריל' },
  { num: 5, label: 'מאי' },
  { num: 6, label: 'יוני' },
  { num: 7, label: 'יולי' },
  { num: 8, label: 'אוגוסט' },
  { num: 9, label: 'ספטמבר' },
  { num: 10, label: 'אוקטובר' },
  { num: 11, label: 'נובמבר' },
  { num: 12, label: 'דצמבר' },
];

export const MonthYearInput: React.FC<MonthYearInputProps> = ({
  label,
  value,
  onChange,
  minYear = 2022,
  maxYear = 2036,
  helper,
}) => {
  const { year, month } = parseYM(value);
  const years: number[] = [];
  for (let y = minYear; y <= maxYear; y++) years.push(y);

  const update = (nextYear: number, nextMonth: number) => {
    onChange(`${nextYear}-${String(nextMonth).padStart(2, '0')}`);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-[13px] sm:text-sm font-medium text-slate-700 flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span>{label}</span>
        </label>

        <div className="flex items-center gap-1.5 shrink-0">
          <select
            aria-label={`${label} - חודש`}
            value={month}
            onChange={(e) => update(year, Number(e.target.value))}
            className="text-xs sm:text-sm font-semibold text-slate-800 bg-slate-50/70 hover:bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
          >
            {MONTHS.map((m) => (
              <option key={m.num} value={m.num}>
                {m.label}
              </option>
            ))}
          </select>
          <select
            aria-label={`${label} - שנה`}
            value={year}
            onChange={(e) => update(Number(e.target.value), month)}
            className="text-xs sm:text-sm font-semibold text-slate-800 bg-slate-50/70 hover:bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>
      {helper && <p className="text-[11px] text-slate-500">{helper}</p>}
    </div>
  );
};
