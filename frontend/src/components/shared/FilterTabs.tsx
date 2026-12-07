import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import './filter-tabs.css';

export interface FilterTabsItem<Value extends string> {
  value: Value;
  label: string;
  count?: number;
  icon?: LucideIcon;
  disabled?: boolean;
}

interface FilterTabsProps<Value extends string> {
  items: readonly FilterTabsItem<Value>[];
  value: Value;
  onChange: (value: NoInfer<Value>) => void;
  ariaLabel: string;
  ariaDescribedBy?: string;
  className?: string;
}

/** Seleção exclusiva para filtrar conteúdo, com o valor controlado pelo consumidor. */
export function FilterTabs<Value extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  ariaDescribedBy,
  className,
}: FilterTabsProps<Value>) {
  return (
    <div className={cn('orchestra-filter-tabs', className)} role="group" aria-label={ariaLabel} aria-describedby={ariaDescribedBy}>
      {items.map(({ value: itemValue, label, count, icon: Icon, disabled }) => (
        <button
          key={itemValue}
          type="button"
          className="orchestra-filter-tabs__button"
          aria-pressed={itemValue === value}
          disabled={disabled}
          onClick={() => onChange(itemValue)}
        >
          {Icon && <Icon className="orchestra-filter-tabs__icon" aria-hidden="true" />}
          <span className="orchestra-filter-tabs__label">{label}</span>
          {count !== undefined && <span className="orchestra-filter-tabs__count">{count.toLocaleString('pt-BR')}</span>}
        </button>
      ))}
    </div>
  );
}
