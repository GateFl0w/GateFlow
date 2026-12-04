import React, { useId } from 'react';

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  options: SelectOption[];
  error?: string;
  hideLabel?: boolean;
}

export const Select: React.FC<SelectProps> = ({
  label,
  options,
  error,
  hideLabel = false,
  className = '',
  id,
  ...props
}) => {
  const autoId = useId();
  const selectId = id ?? autoId;
  const errId = `${selectId}-err`;

  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label
        htmlFor={selectId}
        className={hideLabel ? 'sr-only' : 'text-[13px] font-medium text-ink'}
      >
        {label}
      </label>
      <select
        id={selectId}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={error ? errId : undefined}
        className="min-h-[44px] px-3 rounded-btn bg-surface border border-surface-2 text-ink text-[15px] focus:border-ink"
        {...props}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {error ? (
        <span id={errId} aria-live="polite" className="text-[13px] font-semibold text-accent">
          {error}
        </span>
      ) : null}
    </div>
  );
};
