/* ORCHESTRA IA - Etapa 07.2 */
import './admin-page.css';
import adminHeroArtwork from '@/assets/brand/orchestra-ai-hero.svg';
import { OrchestraPageBanner } from '@/components/shared/OrchestraPageBanner';
import { useEffect } from 'react';
import { AppShell } from '@/components/shared/AppShell';
import { moduleIcons } from '@/components/shared/module-icons';
import { QueryState, ListLoading } from '@/components/shared/QueryState';
import { Users, Shield, Settings, KeyRound, Briefcase } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { usePermissions, useRoles, useWorkspaces } from '@/hooks/queries/useAdmin';
import { UsersManagementSection } from './UsersManagementSection';
import { LlmCatalogSection } from './LlmCatalogSection';

const adminTabs = [
  { label: 'Usuários', path: '/admin/users', icon: Users },
  { label: 'Perfis de acesso', path: '/admin/roles', icon: Shield },
  { label: 'Configurações', path: '/admin/settings', icon: Settings },
];

export default function AdminPage() {
  const rolesQuery = useRoles();
  const permissionsQuery = usePermissions();
  const workspacesQuery = useWorkspaces();
  const location = useLocation();
  const activePath = location.pathname;

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [location.pathname]);
  const roles = rolesQuery.data ?? [];
  const permissions = permissionsQuery.data ?? [];
  const workspaces = workspacesQuery.data ?? [];

  return (
    <AppShell>
      <div className="animate-fade-in orchestra-front-page orchestra-admin-page">
        <OrchestraPageBanner
  labelledBy="admin-page-title"
  variant="institutional"
  title="Administração"
  subtitle="Gerencie usuários, perfis de acesso e configurações do tenant."
  icon={Settings}
  decoration={
    <img
      src={adminHeroArtwork}
      className="orchestra-banner-artwork"
      alt=""
      aria-hidden="true"
      width={336}
      height={292}
    />
  }
/>

<div className="admin-content">

        <div className="admin-navigation" role="navigation" aria-label="Seções de administração">
          <div className="admin-navigation-list">
            {adminTabs.map((tab) => {
              const isActive = activePath === tab.path;
              return (
                <Link
                  key={tab.path}
                  to={tab.path}
                  className="admin-navigation-link"
                  aria-current={isActive ? 'page' : undefined}
                >
                  <tab.icon className="h-3.5 w-3.5" />
                  {tab.label}
                </Link>
              );
            })}
          </div>
        </div>

        {activePath.endsWith('/roles') ? (
          <div className="admin-access-grid">
            <div className="admin-panel">
              <div className="admin-panel-heading">
  <div className="admin-heading-identity">
    <div className="admin-heading-icon">
      <Shield aria-hidden="true" />
    </div>
    <div>
      <h2>Perfis de acesso</h2>
      <p>Perfis cadastrados no tenant.</p>
    </div>
  </div>
</div>
              <QueryState
                query={rolesQuery}
                isEmpty={roles.length === 0}
                loading={<div className="p-4"><ListLoading rows={4} /></div>}
                emptyIcon={<Shield className="h-6 w-6" />}
                emptyTitle="Nenhuma role cadastrada"
                emptyDescription="As roles do tenant aparecerao aqui."
                errorTitle="Não foi possível carregar perfis"
                errorDescription="Tente novamente em instantes."
              >
                <div className="divide-y">
                  {roles.map((role) => (
                    <div key={role.id} className="admin-access-row">
                      <div className="admin-role-identity">
                        <div>
                          <p className="font-medium">{role.name}</p>
                          <p className="text-xs text-muted-foreground">{role.description ?? 'Sem descricao'}</p>
                        </div>
                        <span className="admin-role-count">{role.permissions.length} {role.permissions.length === 1 ? 'permissão' : 'permissões'}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </QueryState>
            </div>

            <div className="admin-panel">
              <div className="admin-panel-heading">
  <div className="admin-heading-identity">
    <div className="admin-heading-icon">
      <KeyRound aria-hidden="true" />
    </div>
    <div>
      <h2>Permissões</h2>
      <p>Catálogo de permissões disponíveis.</p>
    </div>
  </div>
</div>
              <QueryState
                query={permissionsQuery}
                isEmpty={permissions.length === 0}
                loading={<div className="p-4"><ListLoading rows={4} /></div>}
                emptyIcon={<KeyRound className="h-6 w-6" />}
                emptyTitle="Nenhuma permissao cadastrada"
                emptyDescription="As permissoes globais aparecerao aqui."
                errorTitle="Não foi possível carregar permissões"
                errorDescription="Tente novamente em instantes."
              >
                <div className="divide-y">
                  {permissions.map((permission) => (
                    <div key={permission.id} className="admin-access-row">
                      <p className="admin-permission-key font-mono">{permission.key}</p>
                      <p className="admin-permission-description">{permission.description ?? 'Sem descricao'}</p>
                    </div>
                  ))}
                </div>
              </QueryState>
            </div>
          </div>
        ) : activePath.endsWith('/settings') ? (
          <div className="admin-settings">
            <LlmCatalogSection />

            <div className="admin-panel">
              <div className="admin-panel-heading">
  <div className="admin-heading-identity">
    <div className="admin-heading-icon">
      <Briefcase aria-hidden="true" />
    </div>
    <div>
      <h2>Workspaces</h2>
      <p>Ambientes de trabalho cadastrados.</p>
    </div>
  </div>
</div>
              <QueryState
                query={workspacesQuery}
                isEmpty={workspaces.length === 0}
                loading={<div className="p-4"><ListLoading rows={4} /></div>}
                emptyIcon={<Briefcase className="h-6 w-6" />}
                emptyTitle="Nenhum workspace cadastrado"
                emptyDescription="Os workspaces do tenant aparecerao aqui."
                errorTitle="Não foi possível carregar workspaces"
                errorDescription="Tente novamente em instantes."
              >
                <div className="divide-y">
                  {workspaces.map((workspace) => (
                    <div key={workspace.id} className="admin-workspace-row">
                      <p className="font-medium">{workspace.name}</p>
                      {(workspace.description || workspace.slug) && (
                        <p className="text-xs text-muted-foreground">
                          {workspace.description ?? workspace.slug}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </QueryState>
            </div>
          </div>
        ) : (
          <UsersManagementSection />
        )}
      </div>
      </div>
    </AppShell>
  );
}
