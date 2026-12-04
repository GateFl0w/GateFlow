import React from 'react';

export interface TabItem {
  id: string;
  label: string;
}

export interface TabsProps {
  items: TabItem[];
  activeId: string;
  onChange: (id: string) => void;
  className?: string;
}

export const Tabs: React.FC<TabsProps> = ({ items, activeId, onChange, className = '' }) => {
  return (
    <div
      role="tablist"
      className={`inline-flex flex-wrap gap-1 p-1 rounded-btn bg-surface-2 ${className}`}
    >
      {items.map((item) => {
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`min-h-[44px] px-3.5 rounded-[6px] text-[14px] font-semibold transition-colors ${
              active
                ? 'bg-surface text-ink'
                : 'bg-transparent text-ink/80 hover:text-ink hover:bg-surface/50'
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
};
