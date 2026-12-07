import { cn } from '@/lib/utils';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface PageHeaderProps {
  title: string;
  description?: string;
  icon?: LucideIcon;
  titleId?: string;
  size?: 'default' | 'prominent';
  children?: ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  description,
  icon: Icon,
  titleId,
  size = 'default',
  children,
  className,
}: PageHeaderProps) {
  return (
    <div className={cn('flex min-w-0 flex-wrap items-center justify-between gap-x-5 gap-y-3', className)}>
      <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
        {Icon && (
          <span
            aria-hidden="true"
            className={cn(
              'grid shrink-0 place-items-center rounded-xl bg-primary-soft text-primary-ink',
              size === 'prominent' ? 'size-12' : 'size-10',
            )}
          >
            <Icon className={size === 'prominent' ? 'size-6' : 'size-5'} />
          </span>
        )}
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <h1
            id={titleId}
            className={cn('text-2xl font-bold tracking-tight', size === 'prominent' && 'font-extrabold sm:text-3xl')}
          >
            {title}
          </h1>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
      </div>
      {children && <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
