import React, { useEffect, useState } from 'react';
import { X, Hand } from 'lucide-react';

export function useIsMobileViewport(breakpointPx = 768): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia(`(max-width: ${breakpointPx - 1}px)`).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia(`(max-width: ${breakpointPx - 1}px)`);
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, [breakpointPx]);

  return isMobile;
}

interface ChartScrubBarProps {
  hasSelection: boolean;
  onClear: () => void;
  hint?: string;
  children?: React.ReactNode;
}

export const ChartScrubBar: React.FC<ChartScrubBarProps> = ({
  hasSelection,
  onClear,
  hint = 'גע או גרור על הגרף כדי לבדוק כל חודש',
  children,
}) => {
  return (
    <div
      dir="rtl"
      className="md:hidden min-h-[52px] rounded-xl border border-slate-200/80 bg-slate-50/90 px-3 py-2 text-xs tabular-nums flex items-center justify-between gap-2 transition-colors"
    >
      {hasSelection ? (
        <>
          <div className="flex-1 min-w-0">{children}</div>
          <button
            type="button"
            onClick={onClear}
            aria-label="נקה נקודה נבחרת"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </>
      ) : (
        <div className="flex items-center gap-2 text-slate-500 w-full">
          <Hand className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
          <span className="truncate">{hint}</span>
        </div>
      )}
    </div>
  );
};
