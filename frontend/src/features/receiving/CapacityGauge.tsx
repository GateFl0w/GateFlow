import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

export interface CapacityGaugeProps {
  effectiveCapacity: number;
  nominalCapacity: number;
}

export const CapacityGauge: React.FC<CapacityGaugeProps> = ({
  effectiveCapacity,
  nominalCapacity,
}) => {
  const prefersReduced = useReducedMotion();
  const ratio = Math.max(0, Math.min(1, effectiveCapacity / Math.max(1, nominalCapacity)));
  const [displayNum, setDisplayNum] = useState(effectiveCapacity);
  const prevRef = useRef(effectiveCapacity);

  useEffect(() => {
    const from = prevRef.current;
    const to = effectiveCapacity;
    prevRef.current = to;
    if (prefersReduced || from === to) {
      setDisplayNum(to);
      return;
    }
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 600);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayNum(from + (to - from) * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
      else setDisplayNum(to);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [effectiveCapacity, prefersReduced]);

  // Semi-circle path radius 46, center (60, 56) -> arc length = pi * 46 ~= 144.5
  const arcLen = Math.PI * 46;
  const targetOffset = arcLen * (1 - ratio);
  const needleAngle = -90 + ratio * 180; // -90deg (left) to +90deg (right)

  return (
    <div className="flex items-center gap-3">
      <svg width="120" height="70" viewBox="0 0 120 70" aria-hidden="true" className="shrink-0">
        {/* Track */}
        <path
          d="M 14 56 A 46 46 0 0 1 106 56"
          fill="none"
          stroke="#d8cdbf"
          strokeWidth="10"
          strokeLinecap="round"
        />
        {/* Active arc */}
        <motion.path
          d="M 14 56 A 46 46 0 0 1 106 56"
          fill="none"
          stroke={ratio < 0.7 ? '#7a1f2e' : '#3f6b4f'}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={arcLen}
          initial={false}
          animate={{ strokeDashoffset: targetOffset }}
          transition={
            prefersReduced
              ? { duration: 0 }
              : { type: 'spring', stiffness: 120, damping: 18 }
          }
        />
        {/* Needle */}
        <motion.g
          style={{ transformOrigin: '60px 56px' }}
          initial={false}
          animate={{ rotate: needleAngle }}
          transition={
            prefersReduced
              ? { duration: 0 }
              : { type: 'spring', stiffness: 120, damping: 18 }
          }
        >
          <line x1="60" y1="56" x2="60" y2="18" stroke="#22333b" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="60" cy="56" r="4" fill="#22333b" />
        </motion.g>
      </svg>

      <div>
        <div className="text-secondary">Effective line capacity</div>
        <div className="text-[22px] font-bold text-ink leading-tight tabular-nums" dir="ltr">
          {Math.round(displayNum)} / {nominalCapacity} t/h
        </div>
      </div>
    </div>
  );
};
