import React, { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { Card } from './Card';

export interface StatProps {
  label: string;
  value: number;
  suffix?: string;
  decimals?: number;
  subLine?: string;
  subLineAccent?: boolean;
  formatThousands?: boolean;
}

export const Stat: React.FC<StatProps> = ({
  label,
  value,
  suffix = '',
  decimals = 0,
  subLine,
  subLineAccent = false,
  formatThousands = true,
}) => {
  const prefersReduced = useReducedMotion();
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    const from = prevRef.current;
    const to = value;
    prevRef.current = value;

    if (prefersReduced || from === to) {
      setDisplay(to);
      return;
    }

    const duration = 700;
    const start = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / duration);
      // easeOut cubic
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(from + (to - from) * eased);
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        setDisplay(to);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, prefersReduced]);

  const formatted = (() => {
    const fixed = decimals > 0 ? display.toFixed(decimals) : Math.round(display).toString();
    if (!formatThousands) return fixed;
    const [intPart, decPart] = fixed.split('.');
    const withCommas = Number(intPart).toLocaleString('en-US');
    return decPart !== undefined ? `${withCommas}.${decPart}` : withCommas;
  })();

  return (
    <Card className="flex flex-col justify-between gap-1.5">
      <div className="text-secondary">{label}</div>
      <div className="text-big-number text-ink tabular-nums" dir="ltr">
        {formatted}
        {suffix ? <span className="text-[18px] font-semibold ms-1">{suffix}</span> : null}
      </div>
      {subLine ? (
        <div
          className={
            subLineAccent
              ? 'text-[14px] leading-[20px] font-semibold text-accent'
              : 'text-secondary'
          }
        >
          {subLine}
        </div>
      ) : null}
    </Card>
  );
};
