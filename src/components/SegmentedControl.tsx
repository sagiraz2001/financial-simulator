import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface SegmentedOption<T extends string | number> {
  value: T;
  label: React.ReactNode;
  ariaLabel?: string;
}

interface SegmentedControlProps<T extends string | number> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
  buttonClassName?: string;
  fullWidth?: boolean;
  pillRoundedClass?: string;
  trackRoundedClass?: string;
  size?: 'xs' | 'sm';
}

export function SegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  ariaLabel,
  className = '',
  buttonClassName = '',
  fullWidth = false,
  pillRoundedClass = 'rounded-lg',
  trackRoundedClass = 'rounded-xl',
  size = 'sm',
}: SegmentedControlProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const hasAnimatedRef = useRef(false);
  const [pill, setPill] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const [enableTransition, setEnableTransition] = useState(false);

  const measure = useCallback(() => {
    const container = containerRef.current;
    const activeBtn = buttonRefs.current[String(value)];
    if (!container || !activeBtn) return;

    const left = activeBtn.offsetLeft;
    const top = activeBtn.offsetTop;
    const width = activeBtn.offsetWidth;
    const height = activeBtn.offsetHeight;
    if (width <= 0 || height <= 0) return;

    setPill((prev) => {
      if (
        prev &&
        Math.abs(prev.left - left) < 0.5 &&
        Math.abs(prev.top - top) < 0.5 &&
        Math.abs(prev.width - width) < 0.5 &&
        Math.abs(prev.height - height) < 0.5
      ) {
        return prev;
      }
      return { left, top, width, height };
    });

    if (!hasAnimatedRef.current) {
      hasAnimatedRef.current = true;
      requestAnimationFrame(() => {
        setEnableTransition(true);
      });
    }
  }, [value]);

  useLayoutEffect(() => {
    measure();
  }, [measure, options.length]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      measure();
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, [measure]);

  const sizePad =
    size === 'xs' ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs';
  const hasGridOverride = /\bgrid\b/.test(className);
  const baseDisplay = hasGridOverride
    ? 'gap-1'
    : fullWidth
      ? 'flex w-full'
      : 'inline-flex';

  return (
    <div
      ref={containerRef}
      role="group"
      aria-label={ariaLabel}
      className={`relative ${baseDisplay} items-center p-1 bg-slate-100/90 border border-slate-200/70 ${trackRoundedClass} ${className}`}
    >
      {pill && (
        <span
          aria-hidden="true"
          style={{
            width: `${pill.width}px`,
            height: `${pill.height}px`,
            transform: `translate3d(${pill.left}px, ${pill.top}px, 0)`,
            transition: enableTransition
              ? 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), width 220ms cubic-bezier(0.22, 1, 0.36, 1), height 220ms cubic-bezier(0.22, 1, 0.36, 1)'
              : 'none',
          }}
          className={`pointer-events-none absolute top-0 left-0 bg-white shadow-sm ${pillRoundedClass}`}
        />
      )}

      {options.map((opt) => {
        const isActive = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            ref={(el) => {
              buttonRefs.current[String(opt.value)] = el;
            }}
            type="button"
            aria-pressed={isActive}
            aria-label={opt.ariaLabel}
            onClick={() => onChange(opt.value)}
            className={`relative z-10 min-w-0 ${
              fullWidth ? 'flex-1 justify-center' : ''
            } inline-flex items-center gap-1.5 font-semibold ${pillRoundedClass} ${sizePad} cursor-pointer active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 transition-colors duration-150 whitespace-nowrap ${
              isActive
                ? 'text-indigo-700'
                : 'text-slate-600 hover:text-slate-900'
            } ${buttonClassName}`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
