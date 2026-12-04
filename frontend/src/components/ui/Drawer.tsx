import React, { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import { Button } from './Button';

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  isDirty?: boolean;
  children: React.ReactNode;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const Drawer: React.FC<DrawerProps> = ({
  open,
  onClose,
  title,
  isDirty = false,
  children,
}) => {
  const prefersReduced = useReducedMotion();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const isRtl =
    typeof document !== 'undefined' && document.documentElement.getAttribute('dir') === 'rtl';
  const slideOffset = isRtl ? '-100%' : '100%';

  const attemptClose = () => {
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  };

  // Open/close lifecycle: capture focus on open, restore it on close.
  // Kept separate from the keydown effect so isDirty changes never steal focus.
  useEffect(() => {
    if (!open) {
      setConfirmDiscard(false);
      return;
    }
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const frame = requestAnimationFrame(() => {
      const focusables = panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      if (focusables && focusables.length > 0) {
        focusables[0].focus();
      } else {
        panelRef.current?.focus();
      }
    });

    return () => {
      cancelAnimationFrame(frame);
      previousFocusRef.current?.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        attemptClose();
        return;
      }
      if (e.key === 'Tab' && panelRef.current) {
        const focusables = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, isDirty]);

  return (
    <AnimatePresence>
      {open ? (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
        >
          <motion.div
            className="fixed inset-0"
            style={{ backgroundColor: 'rgba(34, 51, 59, 0.45)' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReduced ? 0.12 : 0.15 }}
            onClick={() => {
              if (!isDirty) onClose();
              else setConfirmDiscard(true);
            }}
          />

          <motion.div
            ref={panelRef}
            tabIndex={-1}
            className="relative z-10 w-full md:w-[420px] h-full bg-surface border-s border-surface-2 p-5 overflow-y-auto flex flex-col"
            style={{ boxShadow: '0 12px 32px rgba(34, 51, 59, 0.25)' }}
            initial={prefersReduced ? { opacity: 0 } : { x: slideOffset }}
            animate={prefersReduced ? { opacity: 1 } : { x: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { x: slideOffset }}
            transition={{ duration: prefersReduced ? 0.12 : 0.24, ease: [0.2, 0.8, 0.2, 1] }}
          >
            <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-surface-2">
              <h2 id={titleId} className="text-section-title text-ink m-0">
                {title}
              </h2>
              <button
                type="button"
                aria-label="Close"
                onClick={attemptClose}
                className="w-11 h-11 inline-flex items-center justify-center rounded-btn text-ink hover:bg-surface-2 transition-colors"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {confirmDiscard ? (
              <div className="mb-4 p-3 rounded-btn bg-accent-tint border border-accent flex flex-col gap-2">
                <p className="text-[14px] font-semibold text-ink m-0">
                  Discard unsaved changes?
                </p>
                <div className="flex items-center gap-2 justify-end">
                  <Button variant="secondary" onClick={() => setConfirmDiscard(false)}>
                    Keep editing
                  </Button>
                  <Button variant="primary" onClick={onClose}>
                    Discard
                  </Button>
                </div>
              </div>
            ) : null}

            <div className="flex-1">{children}</div>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );
};
