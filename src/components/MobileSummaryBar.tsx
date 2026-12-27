import React from 'react';
import { BarChart3 } from 'lucide-react';

interface MobileSummaryBarProps {
  primaryLabel: string;
  primaryValue: string;
  primaryPositive?: boolean;
  secondaryLabel: string;
  secondaryValue: string;
  onScrollToCharts: () => void;
}

export const MobileSummaryBar: React.FC<MobileSummaryBarProps> = ({
  primaryLabel,
  primaryValue,
  primaryPositive = true,
  secondaryLabel,
  secondaryValue,
  onScrollToCharts,
}) => {
  return (
    <div
      style={{ paddingBottom: 'max(0.625rem, env(safe-area-inset-bottom))' }}
      className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/90 backdrop-blur-md border-t border-slate-200/80 px-4 pt-2.5 shadow-[0_-4px_16px_rgba(15,23,42,0.06)]"
    >
      <div className="flex items-center justify-between gap-3 max-w-lg mx-auto">
        <div className="flex items-center gap-4 min-w-0 tabular-nums">
          <div className="min-w-0">
            <div className="text-[10px] font-medium text-slate-500 truncate">{primaryLabel}</div>
            <div
              className={`text-sm font-extrabold truncate ${
                primaryPositive ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {primaryValue}
            </div>
          </div>
          <div className="h-7 w-px bg-slate-200 shrink-0" />
          <div className="min-w-0">
            <div className="text-[10px] font-medium text-slate-500 truncate">{secondaryLabel}</div>
            <div className="text-sm font-bold text-slate-900 truncate">{secondaryValue}</div>
          </div>
        </div>

        <button
          type="button"
          onClick={onScrollToCharts}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-xl shrink-0 cursor-pointer active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 transition-all"
        >
          <BarChart3 className="w-3.5 h-3.5" />
          <span>לגרפים</span>
        </button>
      </div>
    </div>
  );
};
