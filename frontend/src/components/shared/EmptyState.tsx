import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

const toneClasses = {
  neutral: 'bg-muted text-muted-foreground',
  warning: 'bg-warning/10 text-warning-ink',
  danger: 'bg-destructive/10 text-destructive-ink',
};

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  tone?: keyof typeof toneClasses;
  compact?: boolean;
  role?: 'status';
}

export function EmptyState({ icon, title, description, action, tone = 'neutral', compact = false, role }: EmptyStateProps) {
  return (
    <div
      role={role}
      className={cn('flex flex-col items-center justify-center px-4 text-center', compact ? 'py-12' : 'py-16')}
    >
      <div aria-hidden="true" className={cn('mb-4 flex size-14 items-center justify-center rounded-panel', toneClasses[tone])}>
        {icon}
      </div>
      <h3 className={cn('max-w-full break-words font-semibold', compact ? 'text-base' : 'text-lg')}>{title}</h3>
      <p className="mt-1 w-full max-w-md break-words text-sm text-muted-foreground">{description}</p>
      {action && <div className="mt-4 flex max-w-full flex-wrap items-center justify-center gap-2">{action}</div>}
    </div>
  );
}
