import { OrchestraConfirmDialog } from '@/components/shared/OrchestraDialog';
import { BookOpen as KnowledgeEditDialogIcon, Archive as KnowledgeArchiveDialogIcon } from 'lucide-react';
import {
  OrchestraDialog,
  OrchestraDialogHeader,
  OrchestraDialogBody,
  OrchestraDialogFooter,
  OrchestraDialogNotice,
} from '@/components/shared/OrchestraDialog';

import { useState, useMemo, useEffect, type Dispatch, type SetStateAction } from 'react';
import heroArtwork from '@/assets/brand/orchestra-ai-hero.svg';
import { AppShell } from '@/components/shared/AppShell';
import { FilterTabs } from '@/components/shared/FilterTabs';
import { OrchestraPageBanner } from '@/components/shared/OrchestraPageBanner';
import { moduleIcons } from '@/components/shared/module-icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog } from '@/components/ui/dialog';
import { useCurrentSession } from '@/hooks/queries/useAuth';
import {
  useArchiveKnowledgeBaseMutation,
  useRestoreKnowledgeBaseMutation,
  useArchivedKnowledgeBases,
  useCreateKnowledgeBaseMutation,
  useKnowledgeBases,
  useUpdateKnowledgeBaseMutation,
} from '@/hooks/queries/useKnowledge';
import { QueryState, ListLoading } from '@/components/shared/QueryState';
import { Plus, Search, LayoutGrid, List, Loader2, SlidersHorizontal, X } from 'lucide-react';
import type { KnowledgeBase, DataClassification, ConnectorType, RetentionPeriod } from '@/types';
import type { KnowledgeBasePayload } from '@/services/knowledge.service';
import { toast } from '@/hooks/use-toast';
import { KnowledgeCatalogCard, KnowledgeCatalogTable, type KnowledgeCatalogActions } from './KnowledgeCatalogEntries';
import './knowledge-catalog.css';

type StatusFilter = 'all' | 'completed' | 'archived';

const KnowledgeIcon = moduleIcons.knowledge;

const defaultFormData = {
  name: '',
  description: '',
  classification: 'Interno' as DataClassification,
  connectorType: 'upload' as ConnectorType,
  embeddingModel: 'placeholder-not-configured',
  chunkSize: '512',
  chunkOverlap: '64',
  retention: '2 anos' as RetentionPeriod,
};

function mapClassificationToApi(classification: DataClassification): KnowledgeBasePayload['dataClassification'] {
  if (classification === 'Público') return 'public';
  if (classification === 'Interno') return 'internal';
  if (classification === 'Confidencial') return 'confidential';
  return 'sensitive';
}

function buildKnowledgePayload(formData: typeof defaultFormData): KnowledgeBasePayload {
  return {
    name: formData.name.trim(),
    description: formData.description.trim() || undefined,
    visibility: 'workspace',
    dataClassification: mapClassificationToApi(formData.classification),
    metadata: {
      connectorType: formData.connectorType,
      embeddingModel: formData.embeddingModel,
      chunkSize: Number(formData.chunkSize),
      chunkOverlap: Number(formData.chunkOverlap),
      retention: formData.retention,
      phase: 'catalog_placeholder',
    },
  };
}

function KnowledgeFormFields({ formData, setFormData }: {
  formData: typeof defaultFormData;
  setFormData: Dispatch<SetStateAction<typeof defaultFormData>>;
}) {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label>Nome da Base</Label>
        <Input value={formData.name} onChange={e => setFormData(p => ({ ...p, name: e.target.value }))} placeholder="Ex: Políticas de RH 2026" />
      </div>
      <div className="space-y-2">
        <Label>Descrição</Label>
        <Textarea value={formData.description} onChange={e => setFormData(p => ({ ...p, description: e.target.value }))} placeholder="Descreva o conteúdo e propósito desta base..." rows={3} />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Classificação</Label>
          <Select value={formData.classification} onValueChange={v => setFormData(p => ({ ...p, classification: v as DataClassification }))}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="Público">Público</SelectItem>
              <SelectItem value="Interno">Interno</SelectItem>
              <SelectItem value="Confidencial">Confidencial</SelectItem>
              <SelectItem value="Restrito">Restrito</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Conector</Label>
          <Select value={formData.connectorType} onValueChange={v => setFormData(p => ({ ...p, connectorType: v as ConnectorType }))}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="upload">Upload Manual</SelectItem>
              <SelectItem value="sharepoint">SharePoint</SelectItem>
              <SelectItem value="confluence">Confluence</SelectItem>
              <SelectItem value="google_drive">Google Drive</SelectItem>
              <SelectItem value="s3">Amazon S3</SelectItem>
              <SelectItem value="api">API REST</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Referência de embedding</Label>
          <Select value={formData.embeddingModel} onValueChange={v => setFormData(p => ({ ...p, embeddingModel: v }))}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="placeholder-not-configured">Placeholder não configurado</SelectItem>
              <SelectItem value="future-provider-managed">Futuro provider governado</SelectItem>
              <SelectItem value="external-reference-only">Referência externa apenas</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Retenção</Label>
          <Select value={formData.retention} onValueChange={v => setFormData(p => ({ ...p, retention: v as RetentionPeriod }))}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="6 meses">6 meses</SelectItem>
              <SelectItem value="1 ano">1 ano</SelectItem>
              <SelectItem value="2 anos">2 anos</SelectItem>
              <SelectItem value="5 anos">5 anos</SelectItem>
              <SelectItem value="Indefinido">Indefinido</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Chunk Size (tokens)</Label>
          <Input type="number" value={formData.chunkSize} onChange={e => setFormData(p => ({ ...p, chunkSize: e.target.value }))} />
        </div>
        <div className="space-y-2">
          <Label>Chunk Overlap (tokens)</Label>
          <Input type="number" value={formData.chunkOverlap} onChange={e => setFormData(p => ({ ...p, chunkOverlap: e.target.value }))} />
        </div>
      </div>
    </div>
  );
}

function searchable(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
}

function normalizeCatalogClassification(base: KnowledgeBase): KnowledgeBase {
  return base.dataClassification === 'public' && base.classification !== 'Público'
    ? { ...base, classification: 'Público' }
    : base;
}

export default function KnowledgePage() {
  const knowledgeQuery = useKnowledgeBases();
  const { data: session } = useCurrentSession();
  const createKnowledgeBaseMutation = useCreateKnowledgeBaseMutation();
  const updateKnowledgeBaseMutation = useUpdateKnowledgeBaseMutation();
  const archiveKnowledgeBaseMutation = useArchiveKnowledgeBaseMutation();
  const restoreKnowledgeBaseMutation = useRestoreKnowledgeBaseMutation();
  const loadedBases = useMemo(() => knowledgeQuery.data ?? [], [knowledgeQuery.data]);
  const [bases, setBases] = useState<KnowledgeBase[]>(loadedBases);
  useEffect(() => { setBases(loadedBases); }, [loadedBases]);
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'card' | 'table'>('card');
  const [filterStatus, setFilterStatus] = useState<StatusFilter>('all');
  // As duas páginas carregadas compõem a visão Todas.
  const archivedQuery = useArchivedKnowledgeBases(true);
  const archivedBases = useMemo(() => archivedQuery.data ?? [], [archivedQuery.data]);
  const [filterClassification, setFilterClassification] = useState<string>('all');
  const [showFilters, setShowFilters] = useState(false);

  // Dialogs
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [selectedBase, setSelectedBase] = useState<KnowledgeBase | null>(null);
  const [formData, setFormData] = useState(defaultFormData);

  const hasPermission = (permission: string) => session?.permissions.includes(permission) ?? false;
  const canCreate = hasPermission('knowledge.create') && Boolean(session?.workspaces.length);
  const inWorkspace = (base: KnowledgeBase) => Boolean(session
    && (!base.tenantId || base.tenantId === session.tenant.id)
    && (!base.workspaceId || session.workspaces.some(({ id }) => id === base.workspaceId)));
  const canEdit = (base: KnowledgeBase) => hasPermission('knowledge.update') && inWorkspace(base);
  const canArchive = (base: KnowledgeBase) => base.status !== 'archived' && hasPermission('knowledge.archive') && inWorkspace(base);
  const canRestore = (base: KnowledgeBase) => base.status === 'archived' && hasPermission('knowledge.restore') && inWorkspace(base);

  const allBases = useMemo(() => {
    const activeIds = new Set(bases.map((kb) => kb.id));
    const archived = archivedBases.filter((kb) => !activeIds.has(kb.id));
    return [...bases, ...archived];
  }, [bases, archivedBases]);

  const activeBases = useMemo(() => bases.filter((base) => base.status === 'completed' || base.status === 'active'), [bases]);
  const selectedBases = filterStatus === 'archived' ? archivedBases
    : filterStatus === 'completed' ? activeBases : allBases;
  const filtered = useMemo(() => {
    const query = searchable(search.trim());
    return selectedBases.map(normalizeCatalogClassification).filter((kb) => {
      const matchSearch = !query || searchable(`${kb.name} ${kb.description}`).includes(query);
      const matchClass = filterClassification === 'all' || kb.classification === filterClassification;
      return matchSearch && matchClass;
    });
  }, [selectedBases, search, filterClassification]);

  const catalogTabs: { value: StatusFilter; label: string; count: number | null }[] = [
    { value: 'all', label: 'Todas', count: knowledgeQuery.isSuccess && archivedQuery.isSuccess ? allBases.length : null },
    { value: 'completed', label: 'Ativas', count: knowledgeQuery.isSuccess ? activeBases.length : null },
    { value: 'archived', label: 'Arquivadas', count: archivedQuery.isSuccess ? archivedBases.length : null },
  ];

  const handleCreate = async () => {
    if (!canCreate || createKnowledgeBaseMutation.isPending) return;
    try {
      const newBase = await createKnowledgeBaseMutation.mutateAsync(buildKnowledgePayload(formData));
      setBases(prev => [newBase, ...prev.filter(kb => kb.id !== newBase.id)]);
      setCreateOpen(false);
      setFormData(defaultFormData);
      toast({ title: 'Base criada', description: `"${newBase.name}" foi adicionada ao catálogo.` });
    } catch (error) {
      toast({ title: 'Erro ao criar base', description: error instanceof Error ? error.message : 'Tente novamente em instantes.', variant: 'destructive' });
    }
  };

  const handleEdit = async () => {
    if (!selectedBase || !canEdit(selectedBase) || updateKnowledgeBaseMutation.isPending) return;
    try {
      const updated = await updateKnowledgeBaseMutation.mutateAsync({ id: selectedBase.id, payload: buildKnowledgePayload(formData) });
      setBases(prev => prev.map(kb => kb.id === updated.id ? updated : kb));
      setEditOpen(false);
      setSelectedBase(null);
      toast({ title: 'Base atualizada', description: 'As alterações foram salvas.' });
    } catch (error) {
      toast({ title: 'Erro ao atualizar base', description: error instanceof Error ? error.message : 'Tente novamente em instantes.', variant: 'destructive' });
    }
  };

  const handleDelete = async () => {
    if (!selectedBase || !canArchive(selectedBase) || archiveKnowledgeBaseMutation.isPending) return;
    try {
      await archiveKnowledgeBaseMutation.mutateAsync(selectedBase.id);
      setBases(prev => prev.filter(kb => kb.id !== selectedBase.id));
      setDeleteOpen(false);
      toast({ title: 'Base arquivada', description: `"${selectedBase.name}" foi arquivada.` });
      setSelectedBase(null);
    } catch (error) {
      toast({ title: 'Erro ao arquivar base', description: error instanceof Error ? error.message : 'Tente novamente em instantes.', variant: 'destructive' });
    }
  };

  const handleRestore = async (kb: KnowledgeBase) => {
    if (!canRestore(kb) || restoreKnowledgeBaseMutation.isPending) return;
    try {
      await restoreKnowledgeBaseMutation.mutateAsync(kb.id);
      toast({ title: 'Base restaurada', description: `"${kb.name}" voltou ao catálogo.` });
      void archivedQuery.refetch();
      void knowledgeQuery.refetch();
    } catch (error) {
      toast({ title: 'Erro ao restaurar base', description: error instanceof Error ? error.message : 'Tente novamente em instantes.', variant: 'destructive' });
    }
  };

  const handleDuplicate = async (kb: KnowledgeBase) => {
    if (!canCreate || !inWorkspace(kb) || createKnowledgeBaseMutation.isPending) return;
    try {
      const duplicated = await createKnowledgeBaseMutation.mutateAsync({
        name: `${kb.name} (cópia)`,
        description: kb.description,
        visibility: kb.visibility ?? 'workspace',
        dataClassification: kb.dataClassification ?? mapClassificationToApi(kb.classification),
        metadata: {
          connectorType: kb.connectorType,
          embeddingModel: kb.embeddingModel,
          chunkSize: kb.chunkSize,
          chunkOverlap: kb.chunkOverlap,
          retention: kb.retention,
          phase: 'catalog_placeholder',
        },
      });
      setBases(prev => [duplicated, ...prev.filter(base => base.id !== duplicated.id)]);
      toast({ title: 'Base duplicada', description: `"${duplicated.name}" foi criada.` });
    } catch (error) {
      toast({ title: 'Erro ao duplicar base', description: error instanceof Error ? error.message : 'Tente novamente em instantes.', variant: 'destructive' });
    }
  };

  const openCreate = () => {
    setFormData(defaultFormData);
    setCreateOpen(true);
  };

  const openEdit = (kb: KnowledgeBase) => {
    setSelectedBase(kb);
    setFormData({ name: kb.name, description: kb.description, classification: kb.classification, connectorType: kb.connectorType, embeddingModel: kb.embeddingModel, chunkSize: String(kb.chunkSize), chunkOverlap: String(kb.chunkOverlap), retention: kb.retention });
    setEditOpen(true);
  };

  const openDelete = (kb: KnowledgeBase) => {
    setSelectedBase(kb);
    setDeleteOpen(true);
  };

  const actionsFor = (base: KnowledgeBase): KnowledgeCatalogActions => ({
    edit: canEdit(base) && (base.status !== 'archived' || viewMode === 'table') ? () => openEdit(base) : undefined,
    archive: canArchive(base) ? () => openDelete(base) : undefined,
    restore: canRestore(base) ? () => { void handleRestore(base); } : undefined,
    duplicate: canCreate && inWorkspace(base) ? () => { void handleDuplicate(base); } : undefined,
    isRestoring: restoreKnowledgeBaseMutation.isPending,
    isDuplicating: createKnowledgeBaseMutation.isPending,
  });

  const clearFilters = () => {
    setFilterStatus('all');
    setFilterClassification('all');
    setSearch('');
  };

  const hasActiveFilters = filterStatus !== 'all' || filterClassification !== 'all' || search !== '';
  const hasSearchFilters = filterClassification !== 'all' || Boolean(search.trim());
  const showCountScope = catalogTabs.some(({ count }) => count !== null);
  const archivedListFailed = filterStatus === 'all' && !knowledgeQuery.isError && archivedQuery.isError;
  const waitingForArchived = filterStatus === 'all' && archivedQuery.isLoading && filtered.length === 0;
  const emptyStates = {
    all: {
      title: 'Nenhuma base de conhecimento cadastrada',
      description: canCreate ? 'Crie uma base para organizar os documentos dos assistentes.'
        : 'As bases disponíveis para você aparecerão aqui.',
    },
    completed: { title: 'Nenhuma base ativa', description: 'Selecione outro estado para ver mais bases.' },
    archived: { title: 'Nenhuma base arquivada', description: 'Selecione outro estado para ver mais bases.' },
  };
  const emptyState = hasSearchFilters
    ? { title: 'Nenhuma base encontrada para os filtros', description: 'Ajuste a busca ou a classificação da informação.' }
    : archivedListFailed
      ? { title: 'Nenhuma base disponível na lista', description: 'Atualize a consulta para verificar as bases arquivadas.' }
      : emptyStates[filterStatus];

  return (
    <AppShell>
      <div className="orchestra-front-page orchestra-knowledge-catalog">
        <OrchestraPageBanner
          labelledBy="knowledge-catalog-title"
          variant="institutional"
          title="Bases de conhecimento"
          subtitle="Gerencie as bases de documentos que alimentam os assistentes de IA."
          icon={KnowledgeIcon}
          decoration={<img src={heroArtwork} className="orchestra-banner-artwork" alt="" width={336} height={292} />}
        />

        <div className="knowledge-catalog__content">
          <div className="knowledge-catalog__toolbar">
            <div className="knowledge-catalog__search-row">
              <label className="orchestra-search-field knowledge-catalog__search">
                <Search className="size-5 shrink-0" aria-hidden="true" />
                <span className="sr-only">Buscar bases de conhecimento</span>
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Buscar por nome ou descrição..."
                />
              </label>
              {canCreate && (
                <Button type="button" onClick={openCreate} disabled={createKnowledgeBaseMutation.isPending}
                  className="knowledge-catalog__create min-h-11 rounded-xl px-5 font-semibold sm:text-base">
                  {createKnowledgeBaseMutation.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Plus aria-hidden="true" />}
                  Adicionar base de conhecimento
                </Button>
              )}
            </div>

            <div className="knowledge-catalog__options">
              <div className="knowledge-catalog__status-options">
                <FilterTabs
                  items={catalogTabs.map(({ value, label, count }) => ({ value, label, count: count ?? undefined }))}
                  value={filterStatus}
                  onChange={setFilterStatus}
                  ariaLabel="Filtrar bases por estado"
                  ariaDescribedBy={showCountScope ? 'knowledge-count-scope' : undefined}
                />
                {showCountScope && <span id="knowledge-count-scope" className="text-xs text-muted-foreground">Contagens dos registros carregados</span>}
              </div>
              <div className="knowledge-catalog__view-options">
                {hasActiveFilters && (
                  <Button variant="ghost" type="button" onClick={clearFilters} className="text-primary-ink">
                    <X aria-hidden="true" />Limpar filtros
                  </Button>
                )}
                <Button variant="outline" type="button" aria-expanded={showFilters}
                  aria-controls={showFilters ? 'knowledge-advanced-filters' : undefined}
                  onClick={() => setShowFilters((visible) => !visible)} className="rounded-lg bg-card">
                  <SlidersHorizontal aria-hidden="true" />Filtros
                  {filterClassification !== 'all' && <span className="knowledge-catalog__filter-indicator bg-primary-soft text-primary-ink">1</span>}
                </Button>
                <div className="knowledge-catalog__view-group" role="group" aria-label="Modo de visualização">
                  <button type="button" aria-label="Visualizar cards" aria-pressed={viewMode === 'card'} title="Visualizar cards"
                    onClick={() => setViewMode('card')} className="knowledge-catalog__view-button">
                    <LayoutGrid className="size-[1.125rem]" aria-hidden="true" />
                  </button>
                  <button type="button" aria-label="Visualizar tabela" aria-pressed={viewMode === 'table'} title="Visualizar tabela"
                    onClick={() => setViewMode('table')} className="knowledge-catalog__view-button">
                    <List className="size-[1.125rem]" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {showFilters && (
            <div id="knowledge-advanced-filters" className="orchestra-card knowledge-catalog__advanced">
              <div className="space-y-1.5">
                <Label htmlFor="knowledge-classification-filter">Classificação da informação</Label>
                <Select value={filterClassification} onValueChange={setFilterClassification}>
                  <SelectTrigger id="knowledge-classification-filter"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas</SelectItem>
                    <SelectItem value="Público">Público</SelectItem>
                    <SelectItem value="Interno">Interno</SelectItem>
                    <SelectItem value="Confidencial">Confidencial</SelectItem>
                    <SelectItem value="Restrito">Restrito</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <p className="text-sm text-muted-foreground">Os estados de ingestão são acompanhados nos documentos de cada base.</p>
            </div>
          )}

          {archivedListFailed && (
            <div className="orchestra-card flex flex-wrap items-center gap-3 p-4">
              <p role="alert" className="text-sm text-destructive-ink">Não foi possível consultar as bases arquivadas. A lista pode estar incompleta.</p>
              <Button type="button" variant="outline" size="sm" disabled={archivedQuery.isFetching}
                onClick={() => { void archivedQuery.refetch(); }}>
                Tentar novamente
              </Button>
            </div>
          )}

          <QueryState
            query={filterStatus === 'archived' ? archivedQuery : knowledgeQuery}
            isEmpty={!waitingForArchived && filtered.length === 0}
            loading={<ListLoading rows={4} />}
            emptyIcon={<KnowledgeIcon className="size-6" />}
            emptyTitle={emptyState.title}
            emptyDescription={emptyState.description}
            emptyAction={canCreate && !hasActiveFilters && !archivedListFailed && (
              <Button type="button" onClick={openCreate} disabled={createKnowledgeBaseMutation.isPending}>
                <Plus aria-hidden="true" />Nova base
              </Button>
            )}
            errorTitle="Não foi possível carregar as bases de conhecimento"
            errorDescription="Tente novamente em instantes."
          >
            {waitingForArchived ? <ListLoading rows={4} /> : viewMode === 'card' ? (
              <div className="knowledge-catalog__grid orchestra-catalog-grid">
                {filtered.map((base) => <KnowledgeCatalogCard key={base.id} base={base} actions={actionsFor(base)} />)}
              </div>
            ) : (
              <KnowledgeCatalogTable bases={filtered} actionsFor={actionsFor} />
            )}
          </QueryState>
        </div>
      </div>

      {/* Create Dialog */}
      <Dialog open={canCreate && createOpen} onOpenChange={setCreateOpen}>
        <OrchestraDialog
          dialogSize="md"
          className="knowledge-create-dialog"
        >
          <OrchestraDialogHeader
            title="Nova Base de Conhecimento"
            description="Configure a base no catálogo."
            icon={<KnowledgeIcon />}
          />
          <OrchestraDialogBody>
            <KnowledgeFormFields formData={formData} setFormData={setFormData} />

            <OrchestraDialogNotice>
              A ingestão de documentos e os embeddings são gerenciados na página de detalhes.
            </OrchestraDialogNotice>
          </OrchestraDialogBody>
          <OrchestraDialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancelar</Button>
            <Button onClick={() => { void handleCreate(); }} disabled={!formData.name || createKnowledgeBaseMutation.isPending}>Criar Base</Button>
          </OrchestraDialogFooter>
        </OrchestraDialog>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={editOpen && selectedBase !== null && canEdit(selectedBase)} onOpenChange={setEditOpen}>
        <OrchestraDialog
          dialogSize="md"
          className="knowledge-edit-dialog"
        >
          <OrchestraDialogHeader
            title="Editar Base de Conhecimento"
            description={<>Atualize as configurações da base "{selectedBase?.name}".</>}
            icon={<KnowledgeEditDialogIcon />}
          />
          <OrchestraDialogBody>

          <KnowledgeFormFields formData={formData} setFormData={setFormData} />
          </OrchestraDialogBody>
          <OrchestraDialogFooter>

            <Button variant="outline" onClick={() => setEditOpen(false)}>Cancelar</Button>
            <Button onClick={() => { void handleEdit(); }} disabled={!formData.name || updateKnowledgeBaseMutation.isPending}>Salvar Alterações</Button>
          </OrchestraDialogFooter>
        </OrchestraDialog>
      </Dialog>

      {/* Delete Dialog */}
      <Dialog open={deleteOpen && selectedBase !== null && canArchive(selectedBase)} onOpenChange={setDeleteOpen}>
        <OrchestraConfirmDialog
          title="Arquivar Base de Conhecimento"
          description={<>
              Tem certeza que deseja arquivar "{selectedBase?.name}"? Os vínculos e eventos ficam preservados para governança.
            </>}
          icon={<KnowledgeArchiveDialogIcon />}
          tone="danger"
        >

            <Button variant="outline" onClick={() => setDeleteOpen(false)}>Cancelar</Button>
            <Button variant="destructive" onClick={() => { void handleDelete(); }} disabled={archiveKnowledgeBaseMutation.isPending}>Arquivar</Button>
        </OrchestraConfirmDialog>
      </Dialog>
    </AppShell>
  );
}
