import { useId, type ReactElement, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PageHeader } from './PageHeader';

type OrchestraPageBannerProps = {
  title?: string;
  eyebrow?: string;
  subtitle?: string;
  introduction?: string;
  icon?: LucideIcon;
  primaryAction?: ReactNode;
  secondaryActions?: ReactNode;
  toolbar?: ReactNode;
  breadcrumbs?: ReactNode;
  size?: 'default' | 'compact';
  variant?: 'default' | 'institutional';
  /** A decoração contextual deve ser puramente visual, como uma ilustração SVG. */
  decoration?: 'wave' | 'none' | ReactElement;
  children?: ReactNode;
  labelledBy?: string;
};

/** Use dentro de orchestra-front-page para estender a decoração até as margens do AppShell. */
export function OrchestraPageBanner({
  title,
  eyebrow,
  subtitle,
  introduction,
  icon,
  primaryAction,
  secondaryActions,
  toolbar,
  breadcrumbs,
  size = 'default',
  variant = 'default',
  decoration = 'wave',
  children,
  labelledBy,
}: OrchestraPageBannerProps) {
  const generatedId = useId();
  const titleId = labelledBy ?? generatedId;
  const institutional = variant === 'institutional';

  return (
    <section
      className={cn(
        'orchestra-page-banner',
        size === 'compact' && 'orchestra-page-banner--compact',
        institutional && 'orchestra-page-banner--institutional',
        decoration === 'none' && 'orchestra-page-banner--plain',
      )}
      aria-labelledby={title ? titleId : labelledBy}
    >
      {decoration !== 'none' && (
        <div
          aria-hidden="true"
          className={cn(
            'orchestra-banner-decoration',
            institutional ? 'orchestra-banner-decoration--institutional' : decoration === 'wave' && 'orchestra-banner-wave',
          )}
        >
          {decoration !== 'wave' && decoration}
        </div>
      )}
      {(breadcrumbs || eyebrow || title || introduction) && (
        <div className="orchestra-banner-heading space-y-3">
          {breadcrumbs}
          {eyebrow && <p className="orchestra-banner-eyebrow text-sm font-bold text-primary-ink">{eyebrow}</p>}
          {title && (
            <PageHeader
              title={title}
              description={subtitle}
              icon={icon}
              titleId={titleId}
              size={size === 'compact' ? 'default' : 'prominent'}
            >
              {(secondaryActions || primaryAction) && <>{secondaryActions}{primaryAction}</>}
            </PageHeader>
          )}
          {introduction && <p className="max-w-3xl text-sm text-muted-foreground">{introduction}</p>}
        </div>
      )}
      {toolbar && <div className="orchestra-banner-toolbar">{toolbar}</div>}
      {children}
    </section>
  );
}
