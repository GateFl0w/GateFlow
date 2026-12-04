import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import type { GateStep } from '../../data/types';

export interface StepperProps {
  currentStep: GateStep;
}

const STEPS: { key: GateStep; label: string }[] = [
  { key: 'arrived', label: 'Arrived' },
  { key: 'weighed', label: 'Weighed' },
  { key: 'unloading', label: 'Unloading' },
  { key: 'finished', label: 'Finished' },
];

export const Stepper: React.FC<StepperProps> = ({ currentStep }) => {
  const prefersReduced = useReducedMotion();
  const currentIdx = STEPS.findIndex((s) => s.key === currentStep);

  return (
    <div className="flex items-center w-full" aria-label="Gate progress">
      {STEPS.map((step, idx) => {
        const isCompleted = idx < currentIdx || currentStep === 'finished';
        const isCurrent = idx === currentIdx && currentStep !== 'finished';

        return (
          <React.Fragment key={step.key}>
            <div className="flex flex-col items-center gap-1 min-w-[64px]">
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center text-[13px] font-semibold border transition-colors duration-200 ${
                  isCompleted
                    ? 'bg-ok border-ok text-white'
                    : isCurrent
                      ? 'bg-ink border-ink text-paper'
                      : 'bg-surface border-surface-2 text-muted'
                }`}
              >
                {isCompleted ? (
                  <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <motion.path
                      d="M3.5 8.5L6.5 11.5L12.5 4.5"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeDasharray={20}
                      initial={prefersReduced ? { strokeDashoffset: 0 } : { strokeDashoffset: 20 }}
                      animate={{ strokeDashoffset: 0 }}
                      transition={{ duration: prefersReduced ? 0 : 0.25 }}
                    />
                  </svg>
                ) : (
                  <span>{idx + 1}</span>
                )}
              </div>
              <span
                className={`text-[12px] leading-[16px] ${
                  isCompleted || isCurrent ? 'font-semibold text-ink' : 'text-muted'
                }`}
              >
                {step.label}
              </span>
            </div>

            {idx < STEPS.length - 1 ? (
              <div className="flex-1 h-[3px] bg-surface-2 rounded-chip mx-1 -mt-5 overflow-hidden">
                <motion.div
                  className="h-full bg-ok origin-left"
                  initial={false}
                  animate={{ scaleX: idx < currentIdx ? 1 : 0 }}
                  transition={{ duration: prefersReduced ? 0 : 0.3, ease: [0.2, 0.8, 0.2, 1] }}
                />
              </div>
            ) : null}
          </React.Fragment>
        );
      })}
    </div>
  );
};
