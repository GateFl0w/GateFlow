import React from 'react';
import { Loader2 } from 'lucide-react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost';
  loading?: boolean;
  size?: 'default' | 'lg';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      loading = false,
      disabled,
      size = 'default',
      className = '',
      children,
      type = 'button',
      ...props
    },
    ref
  ) => {
    const isDisabled = Boolean(disabled || loading);

    const base =
      'inline-flex items-center justify-center gap-2 rounded-btn px-4 font-semibold text-[14px] leading-none transition-colors duration-120 active:scale-[0.98] active:duration-75 motion-reduce:active:scale-100 select-none whitespace-nowrap';
    const heightClass = size === 'lg' ? 'min-h-[56px] py-3 text-[15px]' : 'min-h-[44px] py-2.5';

    const variantClass =
      variant === 'primary'
        ? 'bg-accent text-white hover:bg-accent-hover active:bg-accent-press'
        : variant === 'secondary'
          ? 'bg-transparent border border-ink text-ink hover:bg-surface-2'
          : 'bg-transparent text-ink hover:bg-surface-2';

    const disabledClass = isDisabled ? 'opacity-45 cursor-not-allowed pointer-events-none' : 'cursor-pointer';

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        className={`${base} ${heightClass} ${variantClass} ${disabledClass} ${className}`}
        {...props}
      >
        {loading ? (
          <span className="inline-flex items-center justify-center relative">
            <span className="invisible inline-flex items-center gap-2">{children}</span>
            <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none absolute" aria-hidden="true" />
          </span>
        ) : (
          children
        )}
      </button>
    );
  }
);

Button.displayName = 'Button';
