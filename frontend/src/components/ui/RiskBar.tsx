import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { getRiskLevel } from '../../engine/risk';

export interface RiskBarProps {
  risk: number;
  className?: string;
}

export const RiskBar: React.FC<RiskBarProps> = ({ risk, className = '' }) => {
  const prefersReduced = useReducedMotion();
  const clamped = Math.max(0, Math.min(1, risk));
  const level = getRiskLevel(clamped);

  const fillColor =
    level === 'low' ? 'bg-ok' : level === 'medium' ? 'bg-medium' : 'bg-accent';

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <div
        className="flex-1 h-2 bg-surface-2 rounded-chip overflow-hidden"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(clamped * 100)}
        aria-label={`Risk ${clamped.toFixed(2)}`}
      >
        <motion.div
          className={`h-full rounded-chip transition-colors duration-200 ${fillColor}`}
          initial={prefersReduced ? { width: `${clamped * 100}%` } : { width: 0 }}
          animate={{ width: `${clamped * 100}%` }}
          transition={
            prefersReduced
              ? { duration: 0 }
              : { duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }
          }
        />
      </div>
      <span className="text-[13px] font-semibold text-ink tabular-nums w-9 text-end" dir="ltr">
        {clamped.toFixed(2)}
      </span>
    </div>
  );
};
