import React, { useEffect } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAppStore } from '../../store/useAppStore';

export const ToastContainer: React.FC = () => {
  const prefersReduced = useReducedMotion();
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);

  return (
    <div
      className="fixed z-50 bottom-20 md:bottom-5 inset-x-4 md:inset-x-auto md:end-5 flex flex-col gap-2 items-center md:items-end pointer-events-none"
      role="status"
      aria-live="polite"
    >
      <AnimatePresence>
        {toasts.map((toast) => (
          <ToastItem
            key={toast.id}
            toastId={toast.id}
            message={toast.message}
            actionLabel={toast.actionLabel}
            actionHref={toast.actionHref}
            prefersReduced={Boolean(prefersReduced)}
            onDismiss={dismissToast}
          />
        ))}
      </AnimatePresence>
    </div>
  );
};

interface ToastItemProps {
  toastId: string;
  message: string;
  actionLabel?: string;
  actionHref?: string;
  prefersReduced: boolean;
  onDismiss: (id: string) => void;
}

const ToastItem: React.FC<ToastItemProps> = ({
  toastId,
  message,
  actionLabel,
  actionHref,
  prefersReduced,
  onDismiss,
}) => {
  // Bind the stable dismiss callback to this toast once so the auto-dismiss
  // timer never restarts when the container re-renders.
  const dismiss = React.useCallback(() => onDismiss(toastId), [onDismiss, toastId]);

  useEffect(() => {
    const timer = setTimeout(dismiss, 4000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toastId]);

  return (
    <motion.div
      layout={!prefersReduced}
      initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 16 }}
      animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
      transition={{ duration: prefersReduced ? 0.12 : 0.2, ease: [0.2, 0.8, 0.2, 1] }}
      className="pointer-events-auto relative overflow-hidden bg-ink text-paper rounded-btn px-4 py-3 min-w-[280px] max-w-[420px] flex items-center justify-between gap-3"
      style={{ boxShadow: '0 12px 32px rgba(34, 51, 59, 0.25)' }}
    >
      <div className="text-[14px] leading-[20px] flex-1">{message}</div>
      {actionLabel && actionHref ? (
        <Link
          to={actionHref}
          onClick={() => dismiss()}
          className="text-[13px] font-semibold text-medium underline underline-offset-2 whitespace-nowrap min-h-[44px] inline-flex items-center px-1"
        >
          {actionLabel}
        </Link>
      ) : null}
      <button
        type="button"
        onClick={() => dismiss()}
        aria-label="Dismiss notification"
        className="w-8 h-8 inline-flex items-center justify-center rounded text-paper/80 hover:text-paper shrink-0"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
      {!prefersReduced ? (
        <motion.div
          className="absolute bottom-0 inset-x-0 h-[2px] bg-medium origin-left"
          initial={{ scaleX: 1 }}
          animate={{ scaleX: 0 }}
          transition={{ duration: 4, ease: 'linear' }}
        />
      ) : null}
    </motion.div>
  );
};
