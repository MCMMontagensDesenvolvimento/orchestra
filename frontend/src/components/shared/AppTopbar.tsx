import type { ReactNode } from 'react';
import { ChevronDown, LogOut } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useCurrentSession, useLogoutMutation } from '@/hooks/queries/useAuth';
import { OrchestraLogo } from './OrchestraLogo';

interface AppTopbarProps {
  mobileMenuTrigger: ReactNode;
}

export function AppTopbar({ mobileMenuTrigger }: AppTopbarProps) {
  const navigate = useNavigate();
  const { data: session } = useCurrentSession();
  const logoutMutation = useLogoutMutation();
  const userName = session?.user.name ?? 'Usuário Orchestra';
  const userEmail = session?.user.email ?? 'Sessão não carregada';
  const currentWorkspace = session?.workspaces[0];
  const tenantName = session?.tenant.name ?? 'Tenant indisponível';
  const workspaceName = currentWorkspace?.name ?? 'Workspace indisponível';
  const roleName = session?.roles[0] ?? currentWorkspace?.role ?? 'Contexto autenticado';
  const roleLabel = roleName.replace(/_/g, ' ');
  const initials = userName
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleLogout = async () => {
    try {
      await logoutMutation.mutateAsync();
    } catch {
      // Navigation still clears the local app surface; backend errors are surfaced by logs/devtools.
    }
    navigate('/login', { replace: true });
  };

  return (
    <header className="flex h-[var(--orchestra-bar-height)] shrink-0 items-center gap-3 border-b bg-card px-[var(--orchestra-page-gutter)]">
      <div className="flex min-w-0 items-center gap-2 md:hidden">
        {mobileMenuTrigger}
        <OrchestraLogo width={132} />
      </div>
      <div className="ml-auto min-w-0">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              className="flex min-h-11 max-w-full items-center gap-2 rounded-lg px-1.5 py-1 transition-colors hover:bg-muted sm:px-2"
              aria-label="Abrir menu do usuário"
              title="Abrir menu do usuário"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-action text-xs font-bold text-primary-action-foreground sm:size-10 sm:text-sm" aria-hidden="true">
                {initials}
              </span>
              <span className="hidden max-w-48 truncate text-sm font-semibold sm:block">{userName}</span>
              <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72 max-w-[var(--radix-dropdown-menu-content-available-width)]">
            <DropdownMenuLabel className="space-y-1 font-normal">
              <span className="block truncate text-sm font-medium">{userName}</span>
              <span className="block truncate text-xs text-muted-foreground">{userEmail}</span>
              <span className="block text-xs text-muted-foreground">Papel: {roleLabel}</span>
              <span className="block truncate text-xs text-muted-foreground">{tenantName} / {workspaceName}</span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive-ink focus:text-destructive-ink"
              disabled={logoutMutation.isPending}
              onSelect={() => { void handleLogout(); }}
            >
              <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
              {logoutMutation.isPending ? 'Saindo…' : 'Sair'}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
