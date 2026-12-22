import React, { useEffect, useState } from 'react';
import { HelpCircle } from 'lucide-react';

interface SliderInputProps {
  label: string;
  value: number;
  onChange: (val: number) => void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  tooltip?: string;
  badge?: string;
  badgeVariant?: 'indigo' | 'emerald' | 'amber' | 'slate';
  allowNegative?: boolean;
  compact?: boolean;
}

export const SliderInput: React.FC<SliderInputProps> = ({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  unit = '',
  tooltip,
  badge,
  badgeVariant = 'indigo',
  allowNegative = false,
  compact = false,
}) => {
  const [inputText, setInputText] = useState<string>(String(value));
  const [isFocused, setIsFocused] = useState(false);
  const [showTooltip, setShowTooltip] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setInputText(String(value));
    }
  }, [value, isFocused]);

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setInputText(raw);

    const cleaned = raw.replace(/,/g, '').trim();
    if (cleaned === '' || cleaned === '-' || cleaned === '.') return;

    const parsed = Number(cleaned);
    if (Number.isFinite(parsed)) {
      if (!allowNegative && parsed < 0) return;
      onChange(parsed);
    }
  };

  const handleBlur = () => {
    setIsFocused(false);
    const cleaned = inputText.replace(/,/g, '').trim();
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed) || cleaned === '') {
      setInputText(String(value));
    } else {
      const safe = !allowNegative && parsed < 0 ? 0 : parsed;
      onChange(safe);
      setInputText(String(safe));
    }
  };

  const clampedValue = Math.min(max, Math.max(min, value));
  const percent = max > min ? ((clampedValue - min) / (max - min)) * 100 : 0;

  const badgeColors = {
    indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    slate: 'bg-slate-100 text-slate-700 border-slate-200',
  };

  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <label className="text-xs sm:text-sm font-medium text-slate-700 truncate">
            {label}
          </label>
          {tooltip && (
            <div className="relative inline-flex items-center">
              <button
                type="button"
                onClick={() => setShowTooltip((prev) => !prev)}
                onMouseEnter={() => setShowTooltip(true)}
                onMouseLeave={() => setShowTooltip(false)}
                className="text-slate-400 hover:text-indigo-600 transition-colors focus:outline-none"
                aria-label="הסבר"
              >
                <HelpCircle className="w-3.5 h-3.5" />
              </button>
              {showTooltip && (
                <div className="absolute z-40 bottom-full right-0 mb-2 w-60 p-2.5 text-xs leading-relaxed text-slate-100 bg-slate-900 rounded-lg shadow-xl pointer-events-none">
                  {tooltip}
                </div>
              )}
            </div>
          )}
          {badge && (
            <span
              className={`hidden sm:inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded-full border ${badgeColors[badgeVariant]}`}
            >
              {badge}
            </span>
          )}
        </div>

        <div className="relative flex items-center shrink-0">
          <input
            type="text"
            inputMode="decimal"
            dir="ltr"
            value={isFocused ? inputText : value.toLocaleString('he-IL', { maximumFractionDigits: 2 })}
            onFocus={() => {
              setIsFocused(true);
              setInputText(String(value));
            }}
            onChange={handleTextChange}
            onBlur={handleBlur}
            className={`tabular-nums text-left font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-all ${
              compact ? 'w-26 py-1 px-2 text-xs' : 'w-32 sm:w-36 py-1.5 px-2.5 text-sm'
            } ${unit.length > 2 ? 'pl-14' : unit ? 'pl-8' : ''}`}
          />
          {unit && (
            <span className="absolute left-2 text-[11px] font-medium text-slate-400 pointer-events-none select-none">
              {unit}
            </span>
          )}
        </div>
      </div>

      {badge && (
        <div className="sm:hidden">
          <span
            className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded-full border ${badgeColors[badgeVariant]}`}
          >
            {badge}
          </span>
        </div>
      )}

      <div className="flex items-center gap-2">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={clampedValue}
          onChange={(e) => onChange(Number(e.target.value))}
          className="fin-slider w-full"
          style={{
            background: `linear-gradient(to left, #4F46E5 0%, #4F46E5 ${percent}%, #E2E8F0 ${percent}%, #E2E8F0 100%)`,
          }}
        />
      </div>
    </div>
  );
};
