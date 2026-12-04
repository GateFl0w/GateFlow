import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { Button } from './Button';
import { Card } from './Card';

export interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  help: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  help,
  actionLabel,
  onAction,
}) => {
  return (
    <Card className="flex flex-col items-center text-center py-8 px-6 gap-3">
      <div className="w-11 h-11 rounded-full bg-surface-2 flex items-center justify-center text-ink">
        <Icon className="w-5 h-5" aria-hidden="true" />
      </div>
      <div className="text-card-title text-ink">{title}</div>
      <p className="text-secondary max-w-md m-0">{help}</p>
      {actionLabel && onAction ? (
        <Button variant="primary" onClick={onAction} className="mt-1">
          {actionLabel}
        </Button>
      ) : null}
    </Card>
  );
};
