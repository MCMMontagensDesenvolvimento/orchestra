import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpDown, Bot, LayoutGrid, List, Plus, Search, SlidersHorizontal, ThumbsUp, X,
} from 'lucide-react';
import { toast } from 'sonner';
import heroArtwork from '@/assets/brand/orchestra-ai-hero.svg';
import { AppShell } from '@/components/shared/AppShell';
import { FilterTabs } from '@/components/shared/FilterTabs';
import { OrchestraPageBanner } from '@/components/shared/OrchestraPageBanner';
import { ListLoading, QueryState } from '@/components/shared/QueryState';
import { moduleIcons } from '@/components/shared/module-icons';
import { Button } from '@/components/ui/button';
import {
  useArchiveAssistantMutation,
  useAssistants,
  usePublishAssistantMutation,
  useRestoreAssistantMutation,
  useUnpublishAssistantMutation,
} from '@/hooks/queries/useAssistants';
import { useCurrentSession } from '@/hooks/queries/useAuth';
import { env } from '@/lib/env';
import type { Assistant, AssistantStatus } from '@/types';
import { AssistantCatalogActions, AssistantCatalogCard, CatalogStatus, type AssistantCatalogMutation } from './AssistantCatalogCard';
import './assistants.css';

type ViewMode = 'cards' | 'table';
type SortField = 'name' | 'conversations' | 'costThisMonth' | 'satisfaction' | 'updatedAt';
type SortDir = 'asc' | 'desc';

const statusFilters: { label: string; value: AssistantStatus | 'all' }[] = [
  { label: 'Todos', value: 'all' },
  { label: 'Publicados', value: 'published' },
  { label: 'Rascunhos', value: 'draft' },
  { label: 'Em teste', value: 'testing' },
  { label: 'Aguardando aprovação', value: 'pending_approval' },
  { label: 'Arquivados', value: 'archived' },
];
const primaryStatuses = statusFilters.slice(0, 3);

const sortOptions: Array<[SortField, string]> = [
  ['updatedAt', 'Atualização'],
  ['name', 'Nome'],
  ['conversations', 'Conversas'],
  ['costThisMonth', 'Custo'],
  ['satisfaction', 'Satisfação'],
];

const actionLabels = {
  publish: 'Publicado',
  unpublish: 'Despublicado',
  archive: 'Arquivado',
  restore: 'Restaurado',
};

export default function AssistantsPage() {
  const assistantsQuery = useAssistants();
  const { data: session } = useCurrentSession();
  const mutations = {
    publish: usePublishAssistantMutation(),
    unpublish: useUnpublishAssistantMutation(),
    archive: useArchiveAssistantMutation(),
    restore: useRestoreAssistantMutation(),
  };
  const [viewMode, setViewMode] = useState<ViewMode>('cards');
  const [statusFilter, setStatusFilter] = useState<AssistantStatus | 'all'>('all');
  const [areaFilter, setAreaFilter] = useState('Todos');
  const [ownerFilter, setOwnerFilter] = useState('Todos');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState<SortField>('updatedAt');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [showFilters, setShowFilters] = useState(false);

  const loadedAssistants = assistantsQuery.data ?? [];
  const owners = ['Todos', ...Array.from(new Set(loadedAssistants.map(a => a.owner).filter(Boolean)))];
  const areas = ['Todos', ...Array.from(new Set(loadedAssistants.map(a => a.area).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'pt-BR'))];
  const query = searchQuery.toLowerCase();
  const matchingAssistants = useMemo(() => (assistantsQuery.data ?? []).filter(a =>
    (areaFilter === 'Todos' || a.area === areaFilter)
    && (ownerFilter === 'Todos' || a.owner === ownerFilter)
    && (!query || a.name.toLowerCase().includes(query) || a.description.toLowerCase().includes(query) || a.area.toLowerCase().includes(query)),
  ), [assistantsQuery.data, areaFilter, ownerFilter, query]);

  const filtered = useMemo(() => {
    const result = matchingAssistants.filter(a => statusFilter === 'all' || a.status === statusFilter);
    result.sort((a, b) => {
      let comparison = 0;
      if (sortField === 'name') comparison = a.name.localeCompare(b.name);
      else if (sortField === 'updatedAt') comparison = new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
      else comparison = a[sortField] - b[sortField];
      return sortDir === 'asc' ? comparison : -comparison;
    });
    return result;
  }, [matchingAssistants, statusFilter, sortField, sortDir]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortDir(direction => direction === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir('desc'); }
  };
  const sortIndicator = (field: SortField) => sortField === field && (sortDir === 'asc' ? '↑' : '↓');
  const sortDirection = (field: SortField) => sortField === field
    ? (sortDir === 'asc' ? 'ascending' as const : 'descending' as const)
    : undefined;

  const advancedFilterCount = [
    areaFilter !== 'Todos',
    ownerFilter !== 'Todos',
    !primaryStatuses.some(({ value }) => value === statusFilter),
  ].filter(Boolean).length;
  const hasFilters = statusFilter !== 'all' || areaFilter !== 'Todos' || ownerFilter !== 'Todos';
  const showCounts = Boolean(assistantsQuery.data) && !assistantsQuery.isLoading && !assistantsQuery.isError;
  const statusCount = (status: AssistantStatus | 'all') => status === 'all'
    ? matchingAssistants.length
    : matchingAssistants.filter(a => a.status === status).length;

  const hasPermission = (permission: string) => session?.permissions.includes(permission) ?? false;
  const canCreate = hasPermission('assistants.create');
  const canOpenChat = hasPermission('assistants.read')
    && hasPermission('assistants.publications.read')
    && hasPermission('agent_runs.create');
  const inWorkspace = (assistant: Assistant) => !assistant.workspaceId
    || Boolean(session?.workspaces.some(workspace => workspace.id === assistant.workspaceId));
  const canEditAssistant = (assistant: Assistant) => hasPermission('assistants.update')
    && assistant.status !== 'archived' && inWorkspace(assistant);
  const canChatWithAssistant = (assistant: Assistant) => canOpenChat
    && inWorkspace(assistant)
    && assistant.status === 'published'
    && assistant.activePublication?.status === 'active'
    && assistant.executionPolicy?.isExecutionEnabled === true
    && assistant.executionPolicy.allowPublishedExecution === true;

  const handleAssistantAction = async (action: AssistantCatalogMutation, assistant: Assistant) => {
    try {
      await mutations[action].mutateAsync(assistant.id);
      toast.success(`${actionLabels[action]}: ${assistant.name}`);
    } catch (error) {
      toast.error('Não foi possível executar a ação', {
        description: error instanceof Error ? error.message : 'Tente novamente em instantes.',
      });
    }
  };

  const assistantActions = (assistant: Assistant, canEdit: boolean, canChat: boolean) => (
    <AssistantCatalogActions
      assistant={assistant}
      canEdit={canEdit}
      canChat={canChat}
      hasPermission={hasPermission}
      isPending={action => mutations[action].isPending}
      onAction={action => { void handleAssistantAction(action, assistant); }}
    />
  );

  return (
    <AppShell>
      <div className="orchestra-front-page orchestra-assistants w-full pb-5">
        <OrchestraPageBanner
          labelledBy="catalog-heading"
          variant="institutional"
          title="Assistentes"
          subtitle="Encontre e gerencie assistentes de IA da MCM."
          icon={moduleIcons.assistants}
          decoration={<img src={heroArtwork} className="orchestra-banner-artwork" alt="" width={336} height={292} />}
        />

        <div className="catalog-content">
          <div className="catalog-toolbar grid gap-3">
            <div className="catalog-search-row flex flex-wrap items-center gap-3">
              <label className="orchestra-search-field flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl border border-input bg-card px-3.5 shadow-sm">
                <Search className="size-5 shrink-0 text-foreground" aria-hidden="true" />
                <span className="sr-only">Buscar assistentes</span>
                <input
                  type="search"
                  placeholder="Buscar por nome ou descrição..."
                  value={searchQuery}
                  onChange={event => setSearchQuery(event.target.value)}
                  className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none placeholder:text-muted-foreground sm:text-base"
                />
                {searchQuery && (
                  <button type="button" onClick={() => setSearchQuery('')} aria-label="Limpar busca"
                    className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
                    <X className="size-4" aria-hidden="true" />
                  </button>
                )}
              </label>
              {canCreate && (
                <Button asChild className="catalog-create h-11 shrink-0 gap-2 rounded-xl px-5 text-sm font-semibold sm:text-base">
                  <Link to="/assistants/new"><Plus aria-hidden="true" />Criar assistente</Link>
                </Button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                <FilterTabs
                  items={withoutAssistantFilterIcons(primaryStatuses.map((option) => ({ ...option, count: showCounts ? statusCount(option.value) : undefined })))}
                  value={statusFilter}
                  onChange={setStatusFilter}
                  ariaLabel="Filtrar por status"
                  ariaDescribedBy={showCounts ? 'catalog-count-scope' : undefined}
                />
                {showCounts && (
                  <span id="catalog-count-scope" className="text-xs text-muted-foreground">Contagens desta página</span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" size="sm" aria-expanded={showFilters}
                  aria-controls={showFilters ? 'catalog-advanced-filters' : undefined}
                  onClick={() => setShowFilters(visible => !visible)} className="h-10 bg-card">
                  <SlidersHorizontal aria-hidden="true" />Filtros
                  {advancedFilterCount > 0 && <span className="catalog-filter-indicator bg-primary-soft text-primary-ink">{advancedFilterCount}</span>}
                </Button>
                <div className="inline-flex items-center gap-0.5 rounded-lg border bg-card p-0.5" role="group" aria-label="Modo de visualização">
                  <button type="button" aria-label="Visualizar cards" aria-pressed={viewMode === 'cards'}
                    onClick={() => setViewMode('cards')} className="catalog-view-toggle">
                    <LayoutGrid className="size-4" aria-hidden="true" />
                  </button>
                  <button type="button" aria-label="Visualizar tabela" aria-pressed={viewMode === 'table'}
                    onClick={() => setViewMode('table')} className="catalog-view-toggle">
                    <List className="size-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {showFilters && (
            <div id="catalog-advanced-filters" className="orchestra-card space-y-4 p-4">
              <div className="flex flex-wrap gap-5">
                <div className="min-w-0 space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground">Outros estados</p>
                  <FilterTabs items={withoutAssistantFilterIcons(statusFilters)} value={statusFilter} onChange={setStatusFilter} ariaLabel="Outros estados" />
                </div>
                <div className="min-w-0 space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground">Área</p>
                  <FilterTabs items={withoutAssistantFilterIcons(areas.map((area) => ({ value: area, label: area })))}
                    value={areaFilter} onChange={setAreaFilter} ariaLabel="Área" />
                </div>
                <div className="min-w-0 space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground">Responsável</p>
                  <FilterTabs items={withoutAssistantFilterIcons(owners.map((owner) => ({ value: owner, label: owner })))}
                    value={ownerFilter} onChange={setOwnerFilter} ariaLabel="Responsável" />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-xs text-muted-foreground">
                <ArrowUpDown className="size-4" aria-hidden="true" />
                <span id="catalog-sort-label" className="font-semibold">Ordenar por:</span>
                <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby="catalog-sort-label">
                  {sortOptions.filter(([field]) => env.useMocks || ['updatedAt', 'name'].includes(field)).map(([field, label]) => (
                    <button type="button" key={field} aria-pressed={sortField === field}
                      onClick={() => toggleSort(field)} className="catalog-sort-option">
                      {label} {sortIndicator(field)}
                    </button>
                  ))}
                </div>
                {hasFilters && (
                  <button type="button" onClick={() => { setStatusFilter('all'); setAreaFilter('Todos'); setOwnerFilter('Todos'); }}
                    className="ml-auto rounded-sm px-2 py-2 font-semibold text-primary-ink hover:underline">
                    Limpar filtros
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="catalog-results">
            <QueryState
              query={assistantsQuery}
              isEmpty={filtered.length === 0}
              loading={<ListLoading rows={6} />}
              emptyIcon={<Bot className="size-6" />}
              emptyTitle={loadedAssistants.length === 0 ? 'Nenhum assistente cadastrado' : 'Nenhum assistente encontrado'}
              emptyDescription={loadedAssistants.length === 0
                ? (canCreate ? 'Crie seu primeiro assistente para começar.' : 'Os assistentes disponíveis para você aparecerão aqui.')
                : 'Tente ajustar a busca ou os filtros.'}
              emptyAction={canCreate && (
                <Button asChild>
                  <Link to="/assistants/new"><Plus aria-hidden="true" />Criar assistente</Link>
                </Button>
              )}
              errorTitle="Não foi possível carregar os assistentes"
              errorDescription="Houve um problema ao buscar a lista. Tente novamente em instantes."
            >
              {viewMode === 'cards' ? (
                <div className="catalog-grid orchestra-catalog-grid">
                  {filtered.map(assistant => {
                    const canEdit = canEditAssistant(assistant);
                    const canChat = canChatWithAssistant(assistant);
                    return <AssistantCatalogCard key={assistant.id} assistant={assistant} canEdit={canEdit} canChat={canChat}
                      menu={assistantActions(assistant, canEdit, canChat)} />;
                  })}
                </div>
              ) : (
                <div className="orchestra-card overflow-x-auto focus-visible:ring-inset" tabIndex={0} role="region" aria-label="Tabela de assistentes">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/50 text-muted-foreground">
                        <th scope="col" aria-sort={sortDirection('name')} className="px-4 py-3 text-left font-medium">
                          <button type="button" onClick={() => toggleSort('name')}>Assistente {sortIndicator('name')}</button>
                        </th>
                        <th scope="col" className="px-4 py-3 text-left font-medium">Status</th>
                        <th scope="col" className="px-4 py-3 text-left font-medium">Área</th>
                        <th scope="col" className="px-4 py-3 text-left font-medium">Owner</th>
                        <th scope="col" className="px-4 py-3 text-left font-medium">Modelo</th>
                        {sortOptions.slice(2).map(([field, label]) => (
                          <th key={field} scope="col" aria-sort={sortDirection(field)} className="px-4 py-3 text-right font-medium">
                            <button type="button" onClick={() => toggleSort(field)}>{label} {sortIndicator(field)}</button>
                          </th>
                        ))}
                        <th scope="col" className="px-4 py-3 text-left font-medium">Versão</th>
                        <th scope="col" className="px-4 py-3 font-medium">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map(assistant => (
                        <tr key={assistant.id} className="border-b last:border-0 hover:bg-muted/30">
                          <td className="px-4 py-3">
                            <Link to={`/assistants/${assistant.id}`} className="flex min-w-40 items-center gap-2 rounded-sm hover:text-primary-ink">
                              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary-ink">
                                <Bot className="size-4" aria-hidden="true" />
                              </span>
                              <span className="min-w-0">
                                <span className="block max-w-52 truncate font-medium" title={assistant.name}>{assistant.name}</span>
                                <span className="block max-w-52 truncate text-xs text-muted-foreground" title={assistant.description}>{assistant.description}</span>
                              </span>
                            </Link>
                          </td>
                          <td className="px-4 py-3"><CatalogStatus status={assistant.status} /></td>
                          <td className="px-4 py-3 text-xs">{assistant.area}</td>
                          <td className="px-4 py-3 text-xs">{assistant.owner}</td>
                          <td className="px-4 py-3 text-xs">{assistant.model === 'not-configured' ? 'Modelo não configurado' : assistant.model}</td>
                          <td className="px-4 py-3 text-right font-medium">{env.useMocks ? assistant.conversations.toLocaleString() : '—'}</td>
                          <td className="px-4 py-3 text-right">{env.useMocks ? `R$ ${assistant.costThisMonth.toFixed(2)}` : '—'}</td>
                          <td className="px-4 py-3 text-right">
                            {env.useMocks && assistant.satisfaction > 0 ? (
                              <span className="flex items-center justify-end gap-1"><ThumbsUp className="size-3 text-success-ink" aria-hidden="true" />{assistant.satisfaction}%</span>
                            ) : '—'}
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">v{assistant.version}</td>
                          <td className="px-4 py-3">
                            {assistantActions(assistant, canEditAssistant(assistant), canChatWithAssistant(assistant))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </QueryState>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

// Etapa 04.1.2: filtros de Assistentes sem icones.
// Preserva valores, textos, contadores e demais propriedades.
function withoutAssistantFilterIcons<T extends object>(
  items: readonly T[]
): Omit<T, 'icon'>[] {
  return items.map((item) => {
    const option = { ...item };
    Reflect.deleteProperty(option, 'icon');
    return option;
  });
}
