import React from 'react';

export interface BadgeProps {
  variant?: 'ink' | 'surface' | 'ok' | 'accent' | 'medium';
  children: React.ReactNode;
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({
  variant = 'surface',
  children,
  className = '',
}) => {
  const styles =
    variant === 'ink'
      ? 'bg-ink text-paper'
      : variant === 'ok'
        ? 'bg-ok text-white'
        : variant === 'accent'
          ? 'bg-accent text-white'
          : variant === 'medium'
            ? 'bg-medium text-ink'
            : 'bg-surface-2 text-ink';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-chip px-3 py-1 text-[13px] font-medium leading-[18px] ${styles} ${className}`}
    >
      {children}
    </span>
  );
};
