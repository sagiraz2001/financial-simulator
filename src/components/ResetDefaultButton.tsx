import React, { useState } from 'react';
import { RotateCcw } from 'lucide-react';

export interface ResetDefaultButtonProps {
  isModified: boolean;
  onReset: () => void;
  tooltip: string;
  ariaLabel?: string;
  compact?: boolean;
}

/**
 * Clean conditional per-parameter reset button (↺).
 * Renders nothing when the parameter is already at its canonical default (zero UI clutter).
 */
export const ResetDefaultButton: React.FC<ResetDefaultButtonProps> = ({
  isModified,
  onReset,
  tooltip,
  ariaLabel,
  compact = false,
}) => {
  const [showTip, setShowTip] = useState(false);
  const [spinning, setSpinning] = useState(false);

  if (!isModified) return null;

  return (
    <div className="relative inline-flex items-center shrink-0 animate-modal-card">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setShowTip(false);
          setSpinning(true);
          window.setTimeout(() => setSpinning(false), 300);
          onReset();
        }}
        onMouseEnter={() => setShowTip(true)}
        onMouseLeave={() => setShowTip(false)}
        onFocus={() => setShowTip(true)}
        onBlur={() => setShowTip(false)}
        aria-label={ariaLabel ?? tooltip}
        title={tooltip}
        className={`inline-flex items-center justify-center rounded-md text-indigo-600/80 hover:text-indigo-700 hover:bg-indigo-50 cursor-pointer active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/35 transition-all shrink-0 ${
          compact ? 'w-4 h-4 p-0.5' : 'w-5 h-5 p-0.5'
        }`}
      >
        <RotateCcw
          className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} ${
            spinning ? 'animate-spin-ccw' : ''
          }`}
        />
      </button>
      {showTip && (
        <div
          role="tooltip"
          className="animate-dropdown-in absolute z-40 bottom-full right-0 mb-1.5 whitespace-nowrap px-2.5 py-1 text-[11px] font-medium text-slate-100 bg-slate-900 rounded-lg shadow-lg pointer-events-none"
        >
          {tooltip}
        </div>
      )}
    </div>
  );
};
