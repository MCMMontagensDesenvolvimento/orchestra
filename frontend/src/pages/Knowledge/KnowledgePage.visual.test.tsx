import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ApiError } from '@/services/api/api-error';
import type { CurrentSession, KnowledgeBase } from '@/types';

const mocks = vi.hoisted(() => ({
  useKnowledgeBases: vi.fn(),
  useArchivedKnowledgeBases: vi.fn(),
  useCurrentSession: vi.fn(),
  useCreateKnowledgeBaseMutation: vi.fn(),
  useUpdateKnowledgeBaseMutation: vi.fn(),
  useArchiveKnowledgeBaseMutation: vi.fn(),
  useRestoreKnowledgeBaseMutation: vi.fn(),
}));

vi.mock('@/components/shared/AppShell', () => ({
  AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock('@/hooks/queries/useKnowledge', () => mocks);
vi.mock('@/hooks/queries/useAuth', () => ({ useCurrentSession: mocks.useCurrentSession }));
vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }));

import KnowledgePage from './KnowledgePage';

const queryResult = <T,>(data: T) => ({
  data, isLoading: false, isSuccess: true, isError: false, isFetching: false,
  error: null, refetch: vi.fn(),
});

const base = (overrides: Partial<KnowledgeBase> = {}): KnowledgeBase => ({
  id: 'base-1', tenantId: 'tenant-1', workspaceId: 'workspace-1',
  name: 'Políticas de RH', description: 'Diretrizes internas e processos',
  documentCount: 3, totalChunks: 7, status: 'completed',
  lastUpdated: '17/11/2026', size: '0 MB', assistants: [],
  classification: 'Interno', connectorType: 'upload', embeddingModel: 'placeholder-not-configured',
  chunkSize: 512, chunkOverlap: 64, retention: '2 anos', owner: 'Equipe',
  createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-17T00:00:00Z',
  ...overrides,
});

const activeBase = base();
const safetyBase = base({
  id: 'base-2', name: 'Normas de Segurança', description: 'Orientação para áreas de risco',
  classification: 'Confidencial', documentCount: 1,
});
const archivedBase = base({ id: 'base-3', name: 'Base arquivada', description: '', status: 'archived', documentCount: 0 });

const session: CurrentSession = {
  user: { id: 'user-1', name: 'Maria Pinheiro', email: 'maria@example.test' },
  tenant: { id: 'tenant-1', name: 'Organização de Teste', slug: 'teste' },
  workspaces: [{ id: 'workspace-1', name: 'Operações' }],
  roles: [],
  permissions: ['knowledge.read', 'knowledge.create', 'knowledge.update', 'knowledge.archive', 'knowledge.restore', 'knowledge.ingestion.manage'],
};

const renderPage = () => render(
  <MemoryRouter initialEntries={['/knowledge']}>
    <Routes>
      <Route path="/knowledge" element={<KnowledgePage />} />
      <Route path="/knowledge/base-1" element={<h1>Detalhes da base de RH</h1>} />
    </Routes>
  </MemoryRouter>,
);
const supportsScrollIntoView = typeof HTMLElement.prototype.scrollIntoView === 'function';

describe('Catálogo de bases de conhecimento', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // O Radix Select leva a opção focada para a área visível do navegador.
    if (!supportsScrollIntoView) {
      Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
    }
    mocks.useCurrentSession.mockReturnValue(queryResult(session));
    mocks.useKnowledgeBases.mockReturnValue(queryResult([activeBase, safetyBase]));
    mocks.useArchivedKnowledgeBases.mockImplementation((enabled: boolean) => enabled
      ? queryResult([archivedBase])
      : { ...queryResult(undefined), isSuccess: false });
    mocks.useCreateKnowledgeBaseMutation.mockReturnValue({ mutateAsync: vi.fn(), isPending: false });
    mocks.useUpdateKnowledgeBaseMutation.mockReturnValue({ mutateAsync: vi.fn(), isPending: false });
    mocks.useArchiveKnowledgeBaseMutation.mockReturnValue({ mutateAsync: vi.fn(), isPending: false });
    mocks.useRestoreKnowledgeBaseMutation.mockReturnValue({ mutateAsync: vi.fn(), isPending: false });
  });

  afterEach(() => {
    if (!supportsScrollIntoView) Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  });

  it('apresenta a identidade do catálogo e os dados disponíveis das bases', () => {
    renderPage();
    expect(screen.getByRole('heading', { name: 'Bases de conhecimento' })).toBeVisible();
    expect(screen.getByRole('button', { name: /Adicionar base de conhecimento/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Todas\s*3/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ativas\s*2/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Arquivadas\s*1/i })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Filtrar bases por estado' }))
      .toHaveAccessibleDescription('Contagens dos registros carregados');
    expect(screen.getByText('Políticas de RH')).toBeInTheDocument();
    expect(screen.getByText('Políticas de RH').closest('article')).toHaveTextContent('3 documentos');
    expect(screen.getByText('1 documento', { exact: true })).toBeVisible();
    const archivedCard = screen.getByText('Base arquivada').closest('article');
    expect(archivedCard).toHaveTextContent('0 documentos');
    expect(archivedCard).toHaveTextContent('Descrição não informada.');
    expect(screen.getAllByText('Ativa')).toHaveLength(2);
    expect(screen.queryByText('Concluído')).not.toBeInTheDocument();
  });

  it('inclui bases ativas e arquivadas em Todas sem duplicar registros', () => {
    mocks.useArchivedKnowledgeBases.mockReturnValue(queryResult([archivedBase, { ...activeBase, status: 'archived' }]));
    renderPage();
    expect(screen.getByRole('button', { name: /Todas\s*3/i })).toBeInTheDocument();
    expect(screen.getAllByText('Políticas de RH')).toHaveLength(1);
    expect(screen.getByText('Normas de Segurança')).toBeInTheDocument();
    expect(screen.getByText('Base arquivada')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Ativas\s*2/i }));
    expect(screen.queryByText('Base arquivada')).not.toBeInTheDocument();
  });

  it('filtra pelo nome e pela descrição ignorando acentos', () => {
    renderPage();
    const search = screen.getByRole('searchbox', { name: 'Buscar bases de conhecimento' });
    expect(search).toHaveAttribute('placeholder', 'Buscar por nome ou descrição...');
    fireEvent.change(search, { target: { value: 'seguranca' } });
    expect(screen.getByText('Normas de Segurança')).toBeInTheDocument();
    expect(screen.queryByText('Políticas de RH')).not.toBeInTheDocument();
    fireEvent.change(search, { target: { value: 'ORIENTACAO' } });
    expect(screen.getByText('Normas de Segurança')).toBeVisible();
    expect(screen.queryByText('Políticas de RH')).not.toBeInTheDocument();
  });

  it('apresenta somente as bases arquivadas ao selecionar o filtro correspondente', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /Arquivadas\s*1/i }));
    expect(screen.getByText('Base arquivada')).toBeInTheDocument();
    expect(screen.getByText('Arquivada')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Restaurar Base arquivada' })).toBeInTheDocument();
    expect(screen.queryByText('Políticas de RH')).not.toBeInTheDocument();
  });

  it('aciona a restauração real usando a mutation existente', async () => {
    const restore = vi.fn().mockResolvedValue({});
    mocks.useRestoreKnowledgeBaseMutation.mockReturnValue({ mutateAsync: restore, isPending: false });
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /Arquivadas\s*1/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Restaurar Base arquivada' }));
    await waitFor(() => expect(restore).toHaveBeenCalledWith('base-3'));
  });

  it('mantém edição, arquivamento e visualização em tabela', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Editar Políticas de RH' }));
    expect(screen.getByRole('dialog', { name: 'Editar Base de Conhecimento' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Arquivar Políticas de RH' }));
    expect(screen.getByRole('dialog', { name: 'Arquivar Base de Conhecimento' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Visualizar tabela' }));
    expect(screen.getByRole('columnheader', { name: 'Docs' })).toBeInTheDocument();
  });

  it('combina classificação, status e busca ao alternar para tabela e permite limpar filtros', async () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /Ativas\s*2/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Filtros' }));
    const classification = screen.getByRole('combobox', { name: 'Classificação da informação' });
    fireEvent.keyDown(classification, { key: 'Enter' });
    const option = await screen.findByRole('option', { name: 'Confidencial' });
    fireEvent.click(option);
    expect(screen.getByText('Normas de Segurança')).toBeVisible();
    expect(screen.queryByText('Políticas de RH')).not.toBeInTheDocument();

    const search = screen.getByRole('searchbox', { name: 'Buscar bases de conhecimento' });
    fireEvent.change(search, { target: { value: 'orientacao' } });
    fireEvent.click(screen.getByRole('button', { name: 'Visualizar tabela' }));
    const table = screen.getByRole('table');
    expect(within(table).getByText('Normas de Segurança')).toBeVisible();
    expect(within(table).getByText('Orientação para áreas de risco')).toBeVisible();
    expect(within(table).queryByText('Políticas de RH')).not.toBeInTheDocument();
    expect(search).toHaveValue('orientacao');
    expect(screen.getByRole('button', { name: /Ativas\s*2/i })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(search).toHaveValue('');
    expect(within(table).getByText('Políticas de RH')).toBeVisible();
    expect(within(table).getByText('Base arquivada')).toBeVisible();
  });

  it('abre a rota existente de detalhes pelo menu da tabela', async () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Visualizar tabela' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Ações da base Políticas de RH' }), { key: 'Enter' });
    const menu = await screen.findByRole('menu');
    fireEvent.click(menu);
    expect(screen.getByRole('table', { hidden: true })).toBeInTheDocument();
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Visualizar documentos' }));
    expect(screen.getByRole('heading', { name: 'Detalhes da base de RH' })).toBeVisible();
  });

  it('mantém o cadastro no diálogo existente e envia o payload da base ao confirmar', async () => {
    const created = base({ id: 'nova-base', name: 'Políticas de compras' });
    const create = vi.fn().mockResolvedValue(created);
    mocks.useCreateKnowledgeBaseMutation.mockReturnValue({ mutateAsync: create, isPending: false });
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar base de conhecimento' }));
    const dialog = screen.getByRole('dialog', { name: 'Nova Base de Conhecimento' });
    const submit = within(dialog).getByRole('button', { name: 'Criar Base' });
    expect(submit).toBeDisabled();
    expect(create).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByPlaceholderText('Ex: Políticas de RH 2026'), { target: { value: '  Políticas de compras  ' } });
    fireEvent.click(submit);
    await waitFor(() => expect(create).toHaveBeenCalledWith({
      name: created.name,
      description: undefined,
      visibility: 'workspace',
      dataClassification: 'internal',
      metadata: {
        chunkOverlap: 64, chunkSize: 512, connectorType: 'upload', embeddingModel: 'placeholder-not-configured',
        phase: 'catalog_placeholder', retention: '2 anos',
      },
    }));
    expect(await screen.findByText(created.name)).toBeVisible();
  });

  it('arquiva a base apenas após a confirmação do diálogo existente', async () => {
    const archive = vi.fn().mockResolvedValue({ ...activeBase, status: 'archived' });
    mocks.useArchiveKnowledgeBaseMutation.mockReturnValue({ mutateAsync: archive, isPending: false });
    renderPage();
    const action = screen.getByRole('button', { name: 'Arquivar Políticas de RH' });
    fireEvent.click(action);
    const dialog = screen.getByRole('dialog', { name: 'Arquivar Base de Conhecimento' });
    expect(dialog).toHaveTextContent('Os vínculos e eventos ficam preservados para governança.');
    expect(archive).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(archive).not.toHaveBeenCalled();
    fireEvent.click(action);
    const reopenedDialog = screen.getByRole('dialog', { name: 'Arquivar Base de Conhecimento' });
    fireEvent.click(within(reopenedDialog).getByRole('button', { name: 'Arquivar' }));
    await waitFor(() => expect(archive).toHaveBeenCalledExactlyOnceWith(activeBase.id));
    await waitFor(() => expect(screen.queryByText(activeBase.name)).not.toBeInTheDocument());
  });

  it('apresenta os estados de catálogo vazio e pesquisa sem resultados', () => {
    const filled = renderPage();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar bases de conhecimento' }), { target: { value: 'sem correspondência' } });
    expect(screen.getByRole('heading', { name: 'Nenhuma base encontrada para os filtros' })).toBeVisible();
    filled.unmount();

    mocks.useKnowledgeBases.mockReturnValue(queryResult([]));
    mocks.useArchivedKnowledgeBases.mockReturnValue(queryResult([]));
    renderPage();
    expect(screen.getByRole('heading', { name: 'Nenhuma base de conhecimento cadastrada' })).toBeVisible();
  });

  it('mostra o carregamento da consulta em vez de indicar catálogo vazio', () => {
    mocks.useKnowledgeBases.mockReturnValue({
      ...queryResult(undefined), isLoading: true, isSuccess: false,
    });
    renderPage();
    expect(screen.getByRole('main').querySelector('[aria-busy="true"]')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Nenhuma base de conhecimento cadastrada' })).not.toBeInTheDocument();
  });

  it('reutiliza a consulta existente ao tentar novamente após uma falha', () => {
    const refetch = vi.fn();
    mocks.useKnowledgeBases.mockReturnValue({
      ...queryResult(undefined), isError: true, isSuccess: false, error: ApiError.server(), refetch,
    });
    renderPage();
    expect(screen.getByRole('heading', { name: 'Não foi possível carregar as bases de conhecimento' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it('preserva as bases ativas e permite repetir a consulta de arquivadas após falha parcial', () => {
    const refetch = vi.fn();
    mocks.useArchivedKnowledgeBases.mockReturnValue({
      ...queryResult(undefined), isError: true, isSuccess: false, error: ApiError.server(), refetch,
    });
    renderPage();
    expect(screen.getByText(activeBase.name)).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível consultar as bases arquivadas.');
    expect(screen.getByRole('button', { name: 'Todas' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Arquivadas' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it('exibe acesso negado e oculta registros anteriores quando a consulta retorna 403', () => {
    mocks.useKnowledgeBases.mockReturnValue({
      ...queryResult([activeBase]), isError: true, isSuccess: false, error: ApiError.forbidden(),
    });
    renderPage();
    expect(screen.getByRole('heading', { name: 'Acesso negado' })).toBeVisible();
    expect(screen.queryByText(activeBase.name)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tentar novamente' })).not.toBeInTheDocument();
  });

  it('mantém a consulta de detalhes e restringe ações administrativas a permissões existentes', async () => {
    mocks.useCurrentSession.mockReturnValue(queryResult({ ...session, permissions: ['knowledge.read'] }));
    renderPage();
    expect(screen.getByRole('link', { name: activeBase.name })).toHaveAttribute('href', '/knowledge/base-1');
    expect(screen.queryByRole('button', { name: 'Adicionar base de conhecimento' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: `Editar ${activeBase.name}` })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: `Arquivar ${activeBase.name}` })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: `Restaurar ${archivedBase.name}` })).not.toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('button', { name: `Ações da base ${activeBase.name}` }), { key: 'Enter' });
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: 'Visualizar documentos' })).toBeVisible();
    expect(within(menu).queryByRole('menuitem', { name: /^(Editar|Duplicar|Arquivar)$/ })).not.toBeInTheDocument();
  });

  it('vincula as ações de alteração ao workspace da base', () => {
    const outsideWorkspace = base({ id: 'base-4', name: 'Base de outro workspace', workspaceId: 'workspace-2' });
    mocks.useKnowledgeBases.mockReturnValue(queryResult([activeBase, outsideWorkspace]));
    renderPage();
    expect(screen.getByRole('button', { name: `Editar ${activeBase.name}` })).toBeVisible();
    expect(screen.getByRole('button', { name: `Arquivar ${activeBase.name}` })).toBeVisible();
    expect(screen.queryByRole('button', { name: `Editar ${outsideWorkspace.name}` })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: `Arquivar ${outsideWorkspace.name}` })).not.toBeInTheDocument();
  });
});
