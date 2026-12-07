import { cn } from '@/lib/utils';
import { Card } from '@/components/ui/card';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import type { ReactNode } from 'react';

interface KpiCardProps {
  label: string;
  value: string | number;
  change?: number;
  trend?: 'up' | 'down' | 'neutral';
  icon?: ReactNode;
  className?: string;
}

export function KpiCard({ label, value, change, trend = 'neutral', icon, className }: KpiCardProps) {
  return (
    <Card className={cn('p-5', className)}>
      <div className="flex flex-row-reverse items-center justify-end gap-3">
        <div className="min-w-0 flex-1 space-y-2">
          <p className="break-words text-xs font-semibold text-muted-foreground">{label}</p>
          <p className="break-words text-2xl font-bold tabular-nums">{typeof value === 'number' ? value.toLocaleString('pt-BR', { maximumFractionDigits: 20 }) : value}</p>
        </div>
        {icon && (
          <div aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-ink">
            {icon}
          </div>
        )}
      </div>
      {change !== undefined && (
        <div className="mt-3 flex items-center gap-1">
          {trend === 'up' && <TrendingUp aria-hidden="true" className="size-3.5 shrink-0 text-success-ink" />}
          {trend === 'down' && <TrendingDown aria-hidden="true" className="size-3.5 shrink-0 text-destructive-ink" />}
          {trend === 'neutral' && <Minus aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />}
          <span className={cn(
            'text-xs font-medium',
            trend === 'up' && 'text-success-ink',
            trend === 'down' && 'text-destructive-ink',
            trend === 'neutral' && 'text-muted-foreground',
          )}>
            {change > 0 ? '+' : ''}{change.toLocaleString('pt-BR', { maximumFractionDigits: 20 })}% vs período anterior
          </span>
        </div>
      )}
    </Card>
  );
}
