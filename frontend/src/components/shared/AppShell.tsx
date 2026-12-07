import { ReactNode, useState } from 'react';
import { Menu } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { AppSidebar } from './AppSidebar';
import { AppTopbar } from './AppTopbar';

interface AppShellProps {
  children: ReactNode;
}

export const APP_SIDEBAR_COLLAPSED_STORAGE_KEY = 'orchestra.sidebar.collapsed';

function readInitialSidebarState() {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(APP_SIDEBAR_COLLAPSED_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function AppShell({ children }: AppShellProps) {
  const [collapsed, setCollapsed] = useState(readInitialSidebarState);
  const [mobileOpen, setMobileOpen] = useState(false);

  const toggleSidebar = () => {
    setCollapsed((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(APP_SIDEBAR_COLLAPSED_STORAGE_KEY, String(next));
      } catch {
        // The layout still works when storage is unavailable or blocked by the browser.
      }
      return next;
    });
  };

  return (
    <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
      <div className="flex h-dvh overflow-hidden bg-canvas">
        <a
          href="#orchestra-main"
          className="sr-only z-50 rounded-lg bg-card px-3 py-2 text-sm font-semibold text-primary-ink focus:not-sr-only focus:absolute focus:left-3 focus:top-3"
        >
          Ir para o conteúdo
        </a>
        <div className="hidden shrink-0 md:flex">
          <AppSidebar collapsed={collapsed} onToggle={toggleSidebar} />
        </div>

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <AppTopbar
            mobileMenuTrigger={
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="shrink-0" aria-label="Abrir menu">
                  <Menu aria-hidden="true" />
                </Button>
              </SheetTrigger>
            }
          />
          <main
            id="orchestra-main"
            tabIndex={-1}
            className="min-h-0 min-w-0 flex-1 overflow-auto bg-canvas p-[var(--orchestra-page-gutter)] focus-visible:ring-inset"
          >
            {children}
          </main>
        </div>

        <SheetContent
          side="left"
          aria-describedby={undefined}
          closeLabel="Fechar menu"
          closeClassName="right-2 top-4 flex size-8 items-center justify-center text-sidebar-foreground ring-offset-sidebar focus:ring-sidebar-ring data-[state=open]:bg-transparent hover:bg-sidebar-accent"
          className="w-[var(--orchestra-sidebar-width)] max-w-[calc(100vw-2rem)] border-r-0 bg-sidebar p-0"
        >
          <SheetTitle className="sr-only">Menu do Orchestra</SheetTitle>
          <AppSidebar
            collapsed={false}
            onToggle={() => {}}
            forceExpanded
            hideToggle
            onNavigate={() => setMobileOpen(false)}
          />
        </SheetContent>
      </div>
    </Sheet>
  );
}
