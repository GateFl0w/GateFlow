import React from 'react';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  selected?: boolean;
  panel?: boolean;
}

export const Card = React.forwardRef<HTMLDivElement, CardProps>(
  ({ selected = false, panel = false, className = '', children, ...props }, ref) => {
    const pad = panel ? 'p-5' : 'p-4';
    const outline = selected ? 'outline outline-2 outline-ink -outline-offset-2' : 'border border-surface-2';
    return (
      <div
        ref={ref}
        className={`bg-surface rounded-card ${pad} ${outline} transition-colors duration-150 ${className}`}
        {...props}
      >
        {children}
      </div>
    );
  }
);

Card.displayName = 'Card';
