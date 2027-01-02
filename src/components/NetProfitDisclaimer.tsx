import React, { useEffect, useState } from 'react';
import { ShieldCheck, ChevronDown, Receipt } from 'lucide-react';
import { formatILS } from '../utils/formatters';

export interface DeductionReceiptLine {
  label: string;
  amount?: number;
  valueText?: string;
  sublabel?: string;
  emphasis?: 'normal' | 'subtle' | 'total';
}

interface NetProfitDisclaimerProps {
  summaryLine: string;
  lines: DeductionReceiptLine[];
  confirmationText: string;
  testId?: string;
  topContent?: React.ReactNode;
  receiptTitle?: string;
  receiptFooter?: React.ReactNode;
  expandLabel?: string;
}

/**
 * Calm, transparent "Net After All Deductions" disclaimer badge + 1-click expandable live receipt.
 * Rendered directly beneath the primary Net Profit headline on Tab 1, Tab 2, and Tab 3.
 */
export const NetProfitDisclaimer: React.FC<NetProfitDisclaimerProps> = ({
  summaryLine,
  lines,
  confirmationText,
  testId,
  topContent,
  receiptTitle,
  receiptFooter,
  expandLabel = 'צפה בפירוט ההוצאות שנוכו',
}) => {
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded]);

  return (
    <div
      data-testid={testId}
      className="rounded-xl bg-emerald-50/55 border border-emerald-200/70 px-3.5 py-2.5 text-xs space-y-2 transition-colors"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="font-bold text-emerald-900 leading-snug">
              רווח נקי סופי — כולל ניכוי מלא של כל ההוצאות והמיסים
            </div>
            <div className="text-[11px] text-slate-600 mt-0.5 leading-relaxed tabular-nums">
              {summaryLine}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((o) => !o)}
          aria-expanded={expanded}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white/95 hover:bg-white hover:border-emerald-300 text-emerald-800 border border-emerald-200/80 shadow-2xs cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 transition-all shrink-0"
        >
          <Receipt className="w-3.5 h-3.5 text-emerald-600" />
          <span>{expanded ? 'הסתר פירוט' : expandLabel}</span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-emerald-600 transition-transform duration-200 ease-out ${
              expanded ? 'rotate-180' : ''
            }`}
          />
        </button>
      </div>

      <div
        className={`grid transition-[grid-template-rows] duration-200 ease-out ${
          expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
        }`}
      >
        <div className="overflow-hidden min-h-0">
          {expanded && (
            <div className="pt-2.5 mt-1 border-t border-emerald-200/70 space-y-2.5 tabular-nums">
              {topContent}
              <div className="bg-white/95 rounded-lg border border-emerald-100 p-3 space-y-1.5">
                {receiptTitle && (
                  <div className="text-[11px] font-bold text-slate-700 pb-1.5 mb-1 border-b border-slate-100">
                    {receiptTitle}
                  </div>
                )}
                {lines.map((line, idx) => (
                  <div
                    key={`${line.label}-${idx}`}
                    className={`flex items-baseline justify-between gap-3 text-[11px] sm:text-xs ${
                      line.emphasis === 'total'
                        ? 'pt-2 mt-1 border-t border-slate-200 font-extrabold text-slate-900'
                        : line.emphasis === 'subtle'
                          ? 'text-slate-500'
                          : 'text-slate-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className={line.emphasis === 'total' ? 'font-extrabold' : 'font-medium'}>
                        {line.label}
                      </span>
                      {line.sublabel && (
                        <span className="text-[10px] text-slate-400 mr-1.5">({line.sublabel})</span>
                      )}
                    </div>
                    <span
                      className={`shrink-0 ${
                        line.emphasis === 'total'
                          ? 'text-rose-700 font-extrabold'
                          : line.amount !== undefined && line.amount > 0
                            ? 'text-slate-900 font-semibold'
                            : 'text-slate-500'
                      }`}
                    >
                      {line.valueText !== undefined
                        ? line.valueText
                        : formatILS(line.amount ?? 0)}
                    </span>
                  </div>
                ))}
                {receiptFooter}
              </div>
              <p className="text-[11px] text-emerald-800/90 font-medium leading-relaxed px-1">
                {confirmationText}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
