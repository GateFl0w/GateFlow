import React, { useId } from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  hideLabel?: boolean;
}

export const Input: React.FC<InputProps> = ({
  label,
  error,
  hideLabel = false,
  className = '',
  id,
  ...props
}) => {
  const autoId = useId();
  const inputId = id ?? autoId;
  const errId = `${inputId}-err`;

  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label
        htmlFor={inputId}
        className={hideLabel ? 'sr-only' : 'text-[13px] font-medium text-ink'}
      >
        {label}
      </label>
      <input
        id={inputId}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={error ? errId : undefined}
        className="min-h-[44px] px-3 rounded-btn bg-surface border border-surface-2 text-ink text-[15px] placeholder:text-muted focus:border-ink tabular-nums"
        {...props}
      />
      {error ? (
        <span id={errId} aria-live="polite" className="text-[13px] font-semibold text-accent">
          {error}
        </span>
      ) : null}
    </div>
  );
};
