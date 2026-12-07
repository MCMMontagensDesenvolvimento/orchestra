import { useId } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { env } from '@/lib/env';
import { useCurrentSession } from '@/hooks/queries/useAuth';
import { ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react';
import { OrchestraLogo } from './OrchestraLogo';
import { moduleIcons } from './module-icons';

interface AppSidebarProps {
  collapsed: boolean;
  onToggle: () => void;
  forceExpanded?: boolean;
  hideToggle?: boolean;
  onNavigate?: () => void;
}

interface NavigationItem {
  label: string;
  icon: LucideIcon;
  path: string;
  permissions?: string[];
}

const navigationGroups: { label: string; items: NavigationItem[] }[] = [
  {
    label: 'Principal',
    items: [
      { label: 'Início', icon: moduleIcons.dashboard, path: '/dashboard' },
      { label: 'Assistentes', icon: moduleIcons.assistants, path: '/assistants', permissions: ['assistants.read'] },
      { label: 'Minhas conversas', icon: moduleIcons.chat, path: '/chat', permissions: ['agent_runs.read', 'agent_runs.create'] },
    ],
  },
  {
    label: 'Gestão e configurações',
    items: [
      { label: 'Bases de conhecimento', icon: moduleIcons.knowledge, path: '/knowledge', permissions: ['knowledge.read'] },
      { label: 'Ferramentas e integrações', icon: moduleIcons.mcp, path: '/mcp', permissions: ['mcp.read'] },
      { label: 'Indicadores', icon: moduleIcons.analytics, path: '/analytics', permissions: ['ai.quality.read'] },
      { label: 'Auditoria', icon: moduleIcons.audit, path: '/audit', permissions: ['audit.read'] },
      { label: 'Administração', icon: moduleIcons.admin, path: '/admin/users', permissions: ['users.read', 'roles.read', 'permissions.read'] },
    ],
  },
];

export function AppSidebar({ collapsed, onToggle, forceExpanded = false, hideToggle = false, onNavigate }: AppSidebarProps) {
  const location = useLocation();
  const { data: session } = useCurrentSession();
  const waveId = useId();
  const isCollapsed = !forceExpanded && collapsed;
  const canShow = (item: NavigationItem) =>
    !item.permissions || (env.useMocks && env.mockModeAllowed) ||
    (session?.permissions.some(permission => item.permissions?.includes(permission)) ?? false);

  return (
    <aside
      className={cn(
        'sidebar-gradient relative isolate flex h-full min-h-0 flex-col border-r border-sidebar-border transition-[width] duration-200',
        forceExpanded && 'w-full border-r-0',
        !forceExpanded && (isCollapsed ? 'w-[var(--orchestra-sidebar-collapsed-width)]' : 'w-[var(--orchestra-sidebar-width)]'),
      )}
    >
      <svg
        aria-hidden="true"
        className="sidebar-waves pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-48 w-full text-primary"
        viewBox="0 0 264 192"
        preserveAspectRatio="xMidYMax slice"
        fill="none"
      >
        <defs>
          <linearGradient id={`${waveId}-rise`} x1="82" y1="211" x2="221" y2="16" gradientUnits="userSpaceOnUse">
            <stop stopColor="currentColor" stopOpacity="0" />
            <stop offset=".46" stopColor="currentColor" stopOpacity=".35" />
            <stop offset="1" stopColor="currentColor" stopOpacity=".12" />
          </linearGradient>
          <linearGradient id={`${waveId}-fold`} x1="0" y1="133" x2="244" y2="151" gradientUnits="userSpaceOnUse">
            <stop stopColor="currentColor" stopOpacity=".04" />
            <stop offset=".44" stopColor="currentColor" stopOpacity=".27" />
            <stop offset="1" stopColor="currentColor" stopOpacity=".035" />
          </linearGradient>
        </defs>
        <path d="M-15 209C49 194 72 157 105 126C157 77 183 43 277 28L277 86C201 92 162 129 109 166C69 194 26 209-15 218Z" fill={`url(#${waveId}-rise)`} />
        <path d="M-18 98C44 154 80 142 120 131C183 113 221 113 281 139V161C215 143 184 143 122 153C69 162 25 153-18 132Z" fill={`url(#${waveId}-fold)`} />
        <path d="M-15 209C49 194 72 157 105 126C157 77 183 43 277 28" stroke="currentColor" strokeOpacity=".37" />
        <path d="M-18 98C44 154 80 142 120 131C183 113 221 113 281 139" stroke="currentColor" strokeOpacity=".24" />
        <g stroke="currentColor" strokeWidth="1.15">
          <path d="M-24 182C40 143 73 195 134 158s76-69 148-51" strokeOpacity=".15" />
          <path d="M-24 173C41 130 74 187 137 148s76-68 148-54" strokeOpacity=".13" />
          <path d="M-24 164C43 118 78 178 140 138s76-65 146-56" strokeOpacity=".1" />
          <path d="M-24 155C45 106 83 169 144 128s74-62 144-60" strokeOpacity=".08" />
          <path d="M-24 146C47 94 87 160 148 118s72-58 142-64" strokeOpacity=".06" />
        </g>
      </svg>
      <div className={cn(
        'flex h-[var(--orchestra-bar-height)] shrink-0 items-center border-b border-sidebar-border',
        isCollapsed ? 'justify-center px-2' : 'px-5',
        forceExpanded && 'pr-12',
      )}>
        <OrchestraLogo presentation={isCollapsed ? 'compact' : 'full'} width={isCollapsed ? 34 : 212} />
      </div>

      <nav aria-label="Navegação principal" className="min-h-0 flex-1 space-y-4 overflow-auto px-2.5 py-4">
        {navigationGroups.map(group => {
          const items = group.items.filter(canShow);
          if (items.length === 0) return null;

          return (
            <div key={group.label} className="space-y-1 border-t border-sidebar-border pt-4 first:border-0 first:pt-0">
              {!isCollapsed && (
                <p className="px-3 pb-1 text-[0.8125rem] font-semibold text-sidebar-muted">
                  {group.label}
                </p>
              )}
              {items.map(item => {
                const activePath = item.path === '/admin/users'
                  ? '/admin'
                  : item.path;
                const active = location.pathname === activePath ||
                  location.pathname.startsWith(`${activePath}/`);
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={onNavigate}
                    className={cn(
                      'flex min-h-11 items-center gap-3 rounded-lg border border-transparent text-sm transition-colors focus-visible:ring-inset focus-visible:ring-sidebar-ring',
                      isCollapsed ? 'justify-center' : 'px-3',
                      active
                        ? 'border-sidebar-primary/20 bg-sidebar-primary/[0.13] font-semibold text-sidebar-primary'
                        : 'font-medium text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                    )}
                    aria-current={active ? 'page' : undefined}
                    title={isCollapsed ? item.label : undefined}
                    aria-label={item.label}
                  >
                    <item.icon className="size-5 shrink-0" aria-hidden="true" />
                    {!isCollapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                );
              })}
            </div>
          );
        })}
      </nav>

      {!hideToggle && (
        <div className="shrink-0 border-t border-sidebar-border p-2.5">
          <button
            type="button"
            onClick={onToggle}
            className={cn(
              'flex min-h-10 w-full items-center gap-2.5 rounded-lg text-xs font-semibold text-sidebar-foreground transition-colors hover:bg-sidebar-accent focus-visible:ring-inset focus-visible:ring-sidebar-ring',
              isCollapsed ? 'justify-center' : 'px-3',
            )}
            aria-label={isCollapsed ? 'Expandir sidebar' : 'Colapsar sidebar'}
            aria-expanded={!isCollapsed}
            title={isCollapsed ? 'Expandir sidebar' : undefined}
          >
            {isCollapsed ? <ChevronRight className="size-4" aria-hidden="true" /> : <ChevronLeft className="size-4" aria-hidden="true" />}
            {!isCollapsed && <span>Colapsar sidebar</span>}
          </button>
        </div>
      )}
    </aside>
  );
}
