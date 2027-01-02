import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, X } from 'lucide-react';

interface ResetConfirmModalProps {
  isOpen: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Custom Hebrew RTL confirmation modal for "איפוס לברירת מחדל".
 * - Renders via React Portal at document.body above sticky headers/bars.
 * - Focuses "לא" by default so pressing Enter accidentally never wipes data.
 * - Supports Escape key, backdrop click, body scroll lock, and focus restoration.
 */
export const ResetConfirmModal: React.FC<ResetConfirmModalProps> = ({
  isOpen,
  onCancel,
  onConfirm,
}) => {
  const noButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    if (!isOpen) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Focus "לא" by default so accidental Enter never confirms destructive reset
    const rafId = window.requestAnimationFrame(() => {
      noButtonRef.current?.focus();
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancelRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
      previousFocusRef.current?.focus();
    };
  }, [isOpen]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-[2px] animate-modal-backdrop"
      onClick={onCancel}
      role="presentation"
      dir="rtl"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="reset-confirm-title"
        aria-describedby="reset-confirm-question reset-confirm-helper"
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-card w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4 text-right"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 border border-rose-200/70 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4.5 h-4.5" />
            </div>
            <h2 id="reset-confirm-title" className="text-base font-extrabold text-slate-900">
              איפוס לברירת מחדל
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="סגור חלון איפוס"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-1.5">
          <p id="reset-confirm-question" className="text-sm font-semibold text-slate-800">
            האם אתה בטוח שאתה רוצה לאפס לברירת מחדל?
          </p>
          <p id="reset-confirm-helper" className="text-xs text-slate-500 leading-relaxed">
            כל הנתונים הנוכחיים במסך יוחזרו לברירת המחדל. התרחישים השמורים שלך לא יימחקו.
          </p>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            ref={noButtonRef}
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 transition-all"
          >
            לא
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 shadow-xs cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40 transition-all"
          >
            כן
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
