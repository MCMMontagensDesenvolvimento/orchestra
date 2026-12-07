/* ORCHESTRA IA - Etapa 08.2 */

import * as React from 'react';
import { Info } from 'lucide-react';

import {
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';

import { cn } from '@/lib/utils';

import './orchestra-dialog.css';

export type OrchestraDialogSize =
  | 'sm'
  | 'md'
  | 'lg'
  | 'xl';

type OrchestraDialogProps = Omit<
  React.ComponentPropsWithoutRef<typeof DialogContent>,
  'overlayClassName' | 'closeClassName' | 'closeLabel'
> & {
  dialogSize?: OrchestraDialogSize;
};

export const OrchestraDialog = React.forwardRef<
  React.ElementRef<typeof DialogContent>,
  OrchestraDialogProps
>(({
  dialogSize = 'md',
  className,
  children,
  onOpenAutoFocus,
  onCloseAutoFocus,
  ...props
}, ref) => {
  const previousFocus = React.useRef<HTMLElement | null>(null);

  return (
    <DialogContent
      {...props}
      ref={ref}
      className={cn(
        'orchestra-dialog-content',
        `orchestra-dialog--${dialogSize}`,
        className,
      )}
      overlayClassName="orchestra-dialog-overlay"
      closeClassName="orchestra-dialog-close"
      closeLabel="Fechar"
      onOpenAutoFocus={event => {
        previousFocus.current =
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;

        onOpenAutoFocus?.(event);
      }}
      onCloseAutoFocus={event => {
        onCloseAutoFocus?.(event);

        const target = previousFocus.current;
        previousFocus.current = null;

        if (
          !event.defaultPrevented &&
          target?.isConnected &&
          !target.matches(':disabled') &&
          target !== document.body
        ) {
          event.preventDefault();
          target.focus({ preventScroll: true });
        }
      }}
    >
      {children}
    </DialogContent>
  );
});

OrchestraDialog.displayName = 'OrchestraDialog';


type OrchestraDialogHeaderProps = {
  title: React.ReactNode;
  description: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
};

export function OrchestraDialogHeader({
  title,
  description,
  icon,
  className,
}: OrchestraDialogHeaderProps) {
  return (
    <DialogHeader
      className={cn(
        'orchestra-dialog-header space-y-0',
        className,
      )}
    >
      {icon && (
        <div
          className="orchestra-dialog-header-icon"
          aria-hidden="true"
        >
          {icon}
        </div>
      )}

      <div className="orchestra-dialog-heading">
        <DialogTitle className="orchestra-dialog-title">
          {title}
        </DialogTitle>

        <DialogDescription
          className="orchestra-dialog-description"
        >
          {description}
        </DialogDescription>
      </div>
    </DialogHeader>
  );
}


export function OrchestraDialogBody({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...props}
      className={cn(
        'orchestra-dialog-body',
        className,
      )}
    >
      {children}
    </div>
  );
}


export function OrchestraDialogFooter({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <DialogFooter
      {...props}
      className={cn(
        'orchestra-dialog-footer sm:space-x-0',
        className,
      )}
    >
      {children}
    </DialogFooter>
  );
}


export function OrchestraDialogNotice({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...props}
      className={cn(
        'orchestra-dialog-notice',
        className,
      )}
    >
      <Info
        className="h-4 w-4 shrink-0"
        aria-hidden="true"
      />

      <div className="min-w-0">
        {children}
      </div>
    </div>
  );
}


/* ORCHESTRA IA - Etapa 08.3.1 */

type OrchestraConfirmDialogProps = Omit<
  OrchestraDialogProps,
  'dialogSize' | 'title' | 'children'
> & {
  title: React.ReactNode;
  description: React.ReactNode;
  icon?: React.ReactNode;
  tone?: 'neutral' | 'danger';
  children: React.ReactNode;
};

export const OrchestraConfirmDialog = React.forwardRef<
  React.ElementRef<typeof DialogContent>,
  OrchestraConfirmDialogProps
>(({
  title,
  description,
  icon,
  tone = 'neutral',
  className,
  children,
  ...props
}, ref) => (
  <OrchestraDialog
    {...props}
    ref={ref}
    dialogSize="sm"
    className={cn(
      'orchestra-confirm-dialog',
      `orchestra-confirm-dialog--${tone}`,
      className,
    )}
  >
    <DialogHeader
      className="orchestra-dialog-header space-y-0"
    >
      {icon && (
        <div
          className="orchestra-dialog-header-icon"
          aria-hidden="true"
        >
          {icon}
        </div>
      )}

      <div className="orchestra-dialog-heading">
        <DialogTitle className="orchestra-dialog-title">
          {title}
        </DialogTitle>
      </div>
    </DialogHeader>

    <OrchestraDialogBody>
      <DialogDescription
        className="orchestra-confirm-description"
      >
        {description}
      </DialogDescription>
    </OrchestraDialogBody>

    <OrchestraDialogFooter>
      {children}
    </OrchestraDialogFooter>
  </OrchestraDialog>
));

OrchestraConfirmDialog.displayName =
  'OrchestraConfirmDialog';
