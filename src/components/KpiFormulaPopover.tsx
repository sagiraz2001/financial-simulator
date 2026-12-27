import React, { useEffect, useRef, useState } from 'react';
import { Info } from 'lucide-react';

export interface FormulaPopoverLine {
  label: string;
  value: string;
  tone?: 'neutral' | 'positive' | 'negative' | 'total';
}

interface KpiFormulaPopoverProps {
  title: string;
  lines: FormulaPopoverLine[];
  footer?: string;
  align?: 'left' | 'right';
}

/**
 * Subtle, non-intrusive "איך חושב?" formula breakdown popover for critical KPI cards.
 * Closes cleanly on outside click or Escape and stays within RTL viewport bounds.
 */
export const KpiFormulaPopover: React.FC<KpiFormulaPopoverProps> = ({
  title,
  lines,
  footer,
  align = 'left',
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  return (
    <div className="relative inline-flex shrink-0" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`איך חושב: ${title}`}
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 transition-all ${
          open
            ? 'bg-indigo-50 text-indigo-700'
            : 'text-slate-400 hover:text-indigo-600 hover:bg-slate-100'
        }`}
      >
        <Info className="w-3 h-3 shrink-0" />
        <span>איך חושב?</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={title}
          dir="rtl"
          className={`animate-dropdown-in absolute top-full mt-1.5 z-40 w-64 max-w-[calc(100vw-2rem)] bg-white rounded-xl border border-slate-200 shadow-xl p-3 text-xs space-y-2 tabular-nums ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="font-bold text-slate-900 border-b border-slate-100 pb-1.5">
            {title}
          </div>
          <div className="space-y-1">
            {lines.map((line, idx) => (
              <div
                key={`${line.label}-${idx}`}
                className={`flex items-baseline justify-between gap-2 text-[11px] ${
                  line.tone === 'total'
                    ? 'pt-1.5 mt-1 border-t border-slate-200 font-extrabold text-slate-900'
                    : 'text-slate-600'
                }`}
              >
                <span className="truncate">{line.label}</span>
                <span
                  className={`shrink-0 font-semibold ${
                    line.tone === 'positive'
                      ? 'text-emerald-700'
                      : line.tone === 'negative'
                        ? 'text-rose-700'
                        : line.tone === 'total'
                          ? 'text-slate-900 font-extrabold'
                          : 'text-slate-800'
                  }`}
                >
                  {line.value}
                </span>
              </div>
            ))}
          </div>
          {footer && (
            <div className="text-[10px] text-slate-500 leading-relaxed pt-1 border-t border-slate-100">
              {footer}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
