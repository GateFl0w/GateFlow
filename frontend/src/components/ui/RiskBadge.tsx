import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { CircleCheck, OctagonAlert, TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getRiskLevel } from '../../engine/risk';

export interface RiskBadgeProps {
  risk: number;
  className?: string;
}

export const RiskBadge: React.FC<RiskBadgeProps> = ({ risk, className = '' }) => {
  const { t } = useTranslation();
  const prefersReduced = useReducedMotion();
  const level = getRiskLevel(risk);
  const prevLevelRef = useRef(level);
  const [pulseKey, setPulseKey] = useState(0);

  useEffect(() => {
    const prev = prevLevelRef.current;
    prevLevelRef.current = level;
    if (level === 'high' && prev !== 'high') {
      setPulseKey((k) => k + 1);
    }
  }, [level]);

  const config =
    level === 'low'
      ? {
          bg: 'bg-surface-2 text-ink',
          label: t('risk.low'),
          Icon: CircleCheck,
        }
      : level === 'medium'
        ? {
            bg: 'bg-medium text-ink',
            label: t('risk.medium'),
            Icon: TriangleAlert,
          }
        : {
            bg: 'bg-accent text-white',
            label: t('risk.high'),
            Icon: OctagonAlert,
          };

  const { Icon } = config;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-chip px-3 py-1 text-[13px] font-semibold leading-[18px] transition-colors duration-200 tabular-nums ${config.bg} ${className}`}
    >
      <motion.span
        key={`${level}-${pulseKey}`}
        className="inline-flex items-center"
        initial={level === 'high' && !prefersReduced ? { scale: 1 } : false}
        animate={
          level === 'high' && !prefersReduced
            ? { scale: [1, 1.12, 1, 1.12, 1] }
            : { scale: 1 }
        }
        transition={{ duration: 0.9, ease: [0.2, 0.8, 0.2, 1] }}
      >
        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
      </motion.span>
      <span>{config.label}</span>
      <span dir="ltr">{risk.toFixed(2)}</span>
    </span>
  );
};
