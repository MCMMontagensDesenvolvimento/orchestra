import type { MouseEvent, ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import './orchestra-catalog-card.css';

interface OrchestraCatalogCardProps {
  to?: string;
  className?: string;
  children: ReactNode;
}

const independentControl = 'a, button, input, select, textarea, label, summary, [role="button"], [role="link"], [role="menu"], [role="menuitem"], [role="dialog"], [role="checkbox"], [contenteditable="true"], [data-card-independent]';

/** The existing native action link provides keyboard access. The noninteractive
 * surface is an additional pointer shortcut, not a nested interactive element. */
export function OrchestraCatalogCard({ to, className = '', children }: OrchestraCatalogCardProps) {
  const navigate = useNavigate();
  const open = (event: MouseEvent<HTMLElement>) => {
    if (!to || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = event.target;
    // React portal events can bubble through the component tree; never navigate from those.
    if (!(target instanceof Element) || !event.currentTarget.contains(target) || target.closest(independentControl)) return;
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed && selection.anchorNode && event.currentTarget.contains(selection.anchorNode)) return;
    navigate(to);
  };
  return (
    <article className={`orchestra-card orchestra-catalog-card ${className}`} data-card-clickable={to ? 'true' : undefined} onClick={to ? open : undefined}>
      {children}
    </article>
  );
}
