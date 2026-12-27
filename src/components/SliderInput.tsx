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
  badgeVariant?: 'indigo' | 'emerald' | 'amber' | 'rose' | 'slate';
  allowNegative?: boolean;
  compact?: boolean;
  disabled?: boolean;
  resetControl?: React.ReactNode;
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
  badgeVariant = 'slate',
  allowNegative = false,
  compact = false,
  disabled = false,
  resetControl,
}) => {
  const safeValue = Number.isFinite(value) ? value : min;
  const maxReasonableAbs = Math.max(Math.abs(max) * 100, 1_000_000_000);
  const [inputText, setInputText] = useState<string>(String(safeValue));
  const [isFocused, setIsFocused] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [showTooltip, setShowTooltip] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setInputText(String(safeValue));
    }
  }, [safeValue, isFocused]);

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setInputText(raw);

    const cleaned = raw.replace(/,/g, '').trim();
    if (cleaned === '' || cleaned === '-' || cleaned === '.') return;

    const parsed = Number(cleaned);
    if (Number.isFinite(parsed) && Math.abs(parsed) <= maxReasonableAbs) {
      if (!allowNegative && parsed < 0) return;
      onChange(parsed);
    }
  };

  const handleBlur = () => {
    setIsFocused(false);
    const cleaned = inputText.replace(/,/g, '').trim();
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed) || cleaned === '') {
      setInputText(String(safeValue));
    } else {
      const bounded = Math.max(-maxReasonableAbs, Math.min(maxReasonableAbs, parsed));
      const safe = !allowNegative && bounded < 0 ? 0 : bounded;
      onChange(safe);
      setInputText(String(safe));
    }
  };

  const clampedValue = Math.min(max, Math.max(min, safeValue));
  const percent = max > min ? ((clampedValue - min) / (max - min)) * 100 : 0;

  const badgeColors = {
    indigo: 'bg-indigo-50 text-indigo-700',
    emerald: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700',
    rose: 'bg-rose-50 text-rose-700',
    slate: 'bg-slate-100 text-slate-600',
  };

  const unitPadClass = unit.length > 2 ? 'pl-14' : unit ? 'pl-8' : '';

  return (
    <div className={`${compact ? 'space-y-1' : 'space-y-2'} ${disabled ? 'opacity-55' : ''}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <label className="text-[13px] sm:text-sm font-medium text-slate-700 truncate">
            {label}
          </label>
          {tooltip && (
            <div className="relative inline-flex items-center shrink-0">
              <button
                type="button"
                onClick={() => setShowTooltip((prev) => !prev)}
                onMouseEnter={() => setShowTooltip(true)}
                onMouseLeave={() => setShowTooltip(false)}
                className="text-slate-400 hover:text-indigo-600 cursor-pointer active:scale-[0.94] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 rounded p-0.5"
                aria-label="הסבר"
              >
                <HelpCircle className="w-3.5 h-3.5" />
              </button>
              {showTooltip && (
                <div className="animate-dropdown-in absolute z-40 bottom-full right-0 mb-2 w-60 p-2.5 text-xs leading-relaxed text-slate-100 bg-slate-900 rounded-xl shadow-lg pointer-events-none">
                  {tooltip}
                </div>
              )}
            </div>
          )}
          {resetControl}
        </div>

        <div className="relative flex items-center shrink-0">
          <input
            type="text"
            inputMode="decimal"
            dir="ltr"
            disabled={disabled}
            value={
              isFocused
                ? inputText
                : safeValue.toLocaleString('he-IL', { maximumFractionDigits: 2 })
            }
            onFocus={() => {
              setIsFocused(true);
              setInputText(String(safeValue));
            }}
            onWheel={(e) => e.currentTarget.blur()}
            onChange={handleTextChange}
            onBlur={handleBlur}
            className={`tabular-nums text-left font-semibold rounded-xl border focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-400 transition-all duration-150 ${
              isDragging
                ? 'border-indigo-400 bg-indigo-50/50 text-indigo-800 ring-2 ring-indigo-500/20'
                : 'text-slate-900 bg-slate-50/70 hover:bg-white focus:bg-white border-slate-200'
            } ${
              compact
                ? 'w-28 py-1 px-2.5 text-base sm:text-xs'
                : 'w-32 sm:w-36 py-1.5 px-3 text-base sm:text-sm'
            } ${unitPadClass}`}
          />
          {unit && (
            <span className="absolute left-2.5 text-[11px] font-medium text-slate-400 pointer-events-none select-none">
              {unit}
            </span>
          )}
        </div>
      </div>

      {badge && (
        <div className="flex">
          <span
            className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded-full tabular-nums ${badgeColors[badgeVariant]}`}
          >
            {badge}
          </span>
        </div>
      )}

      <div className="py-1.5 flex items-center">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          value={clampedValue}
          onPointerDown={() => setIsDragging(true)}
          onPointerUp={() => setIsDragging(false)}
          onPointerCancel={() => setIsDragging(false)}
          onBlur={() => setIsDragging(false)}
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
