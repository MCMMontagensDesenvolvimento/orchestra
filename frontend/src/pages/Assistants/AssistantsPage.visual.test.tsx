import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { toast } from 'sonner';
import { ApiError } from '@/services/api/api-error';
import type { Assistant } from '@/types';

const mocks = vi.hoisted(() => ({
  useAssistants: vi.fn(),
  useCurrentSession: vi.fn(),
  usePublishAssistantMutation: vi.fn(),
  useUnpublishAssistantMutation: vi.fn(),
  useArchiveAssistantMutation: vi.fn(),
  useRestoreAssistantMutation: vi.fn(),
}));

vi.mock('@/lib/env', () => ({ env: { useMocks: false, mockModeAllowed: false } }));
vi.mock('@/components/shared/AppShell', () => ({
  AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock('@/hooks/queries/useAssistants', () => ({
  useAssistants: mocks.useAssistants,
  usePublishAssistantMutation: mocks.usePublishAssistantMutation,
  useUnpublishAssistantMutation: mocks.useUnpublishAssistantMutation,
  useArchiveAssistantMutation: mocks.useArchiveAssistantMutation,
  useRestoreAssistantMutation: mocks.useRestoreAssistantMutation,
}));
vi.mock('@/hooks/queries/useAuth', () => ({ useCurrentSession: mocks.useCurrentSession }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import AssistantsPage from './AssistantsPage';

const publishedAt = '2026-11-12T13:00:00.000Z';
const published = {
  id: 'a1', name: 'Orchestra — Validador RAG', description: 'Valida conhecimento documental.',
  area: 'TI', owner: 'Maria', status: 'published', model: 'gpt-4o-mini', fallbackModel: '',
  version: '0.1.0', conversations: 0, costThisMonth: 0, satisfaction: 0,
  temperature: 0.2, createdAt: publishedAt, updatedAt: publishedAt,
  workspaceId: 'workspace-1', knowledgeBases: [], mcpTools: [],
  activePublication: {
    id: 'publication-a1', assistantId: 'a1', assistantVersionId: 'version-a1',
    status: 'active', publishedById: 'maria', publishedAt,
  },
  executionPolicy: {
    id: 'policy-a1', assistantId: 'a1', executionMode: 'published', requiresApprovalToPublish: false,
    sandboxEnabled: false, sandboxRequiresAuth: true, sandboxBlocksExternalTools: true,
    sandboxBlocksRealProviders: true, sandboxLogsRequired: true, allowExternalLlmProviders: false,
    allowedLlmProviders: [], allowDraftTesting: false, allowPublishedExecution: true,
    isExecutionEnabled: true, responseScopeMode: 'knowledge_first',
    createdAt: publishedAt, updatedAt: publishedAt,
  },
} satisfies Assistant;

const draft = {
  id: 'a2', name: 'Orchestra Corporate Readonly HML', description: 'Integração corporativa governada.',
  area: 'Operações', owner: 'Rafa', status: 'draft', model: 'not-configured', fallbackModel: '',
  version: '0.1.0', conversations: 0, costThisMonth: 0, satisfaction: 0, temperature: 0.2,
  createdAt: '2026-11-14T13:00:00.000Z', updatedAt: '2026-11-14T13:00:00.000Z',
  workspaceId: 'workspace-1', knowledgeBases: [], mcpTools: [],
} satisfies Assistant;
const assistants: Assistant[] = [published, draft];
const retired: Assistant = { ...published, id: 'a3', name: 'Assistente arquivado', status: 'archived' };
const mutations = {
  publish: vi.fn(),
  unpublish: vi.fn(),
  archive: vi.fn(),
  restore: vi.fn(),
};

function queryResult(data: Assistant[] = assistants) {
  return { data, isLoading: false, isError: false, error: null, refetch: vi.fn() };
}

function sessionWith(permissions: string[]) {
  mocks.useCurrentSession.mockReturnValue({ data: { permissions, workspaces: [{ id: 'workspace-1' }] } });
}

function Destination() {
  const { pathname } = useLocation();
  return <h1>{pathname}</h1>;
}

const renderCatalog = () => render(
  <MemoryRouter initialEntries={['/assistants']}>
    <Routes>
      <Route path="/assistants" element={<AssistantsPage />} />
      <Route path="*" element={<Destination />} />
    </Routes>
  </MemoryRouter>,
);

async function openActions(name: string) {
  const trigger = screen.getByRole('button', { name: `Ações de ${name}` });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: 'Enter', code: 'Enter' });
  return within(await screen.findByRole('menu'));
}

describe('Catálogo de assistentes', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.useAssistants.mockReturnValue(queryResult());
    sessionWith([
      'assistants.read', 'assistants.create', 'assistants.update', 'assistants.publish',
      'assistants.unpublish', 'assistants.archive', 'assistants.restore', 'assistants.publications.read',
      'agent_runs.create',
    ]);
    for (const mutation of Object.values(mutations)) mutation.mockResolvedValue(undefined);
    mocks.usePublishAssistantMutation.mockReturnValue({ mutateAsync: mutations.publish, isPending: false });
    mocks.useUnpublishAssistantMutation.mockReturnValue({ mutateAsync: mutations.unpublish, isPending: false });
    mocks.useArchiveAssistantMutation.mockReturnValue({ mutateAsync: mutations.archive, isPending: false });
    mocks.useRestoreAssistantMutation.mockReturnValue({ mutateAsync: mutations.restore, isPending: false });
  });

  afterEach(() => { cleanup(); });

  it('apresenta banner corporativo, criação e abas com contagens reais', () => {
    renderCatalog();
    expect(screen.getByRole('heading', { name: 'Assistentes' })).toBeInTheDocument();
    expect(screen.getByText('Encontre e gerencie assistentes de IA da MCM.')).toBeInTheDocument();
    expect(screen.getByText('Contagens desta página')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Criar Assistente/i })).toHaveAttribute('href', '/assistants/new');
    expect(screen.getByRole('button', { name: /Todos\s*2/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Publicados\s*1/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Rascunhos\s*1/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Orchestra — Validador RAG' })).toHaveAttribute('href', '/assistants/a1');
    expect(screen.getByRole('link', { name: 'Orchestra Corporate Readonly HML' })).toHaveAttribute('href', '/assistants/a2');
  });

  it('filtra por abas sem perder os demais estados', () => {
    renderCatalog();
    const publishedFilter = screen.getByRole('button', { name: /Publicados\s*1/i });
    fireEvent.click(publishedFilter);
    expect(publishedFilter).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Orchestra — Validador RAG')).toBeInTheDocument();
    expect(screen.queryByText('Orchestra Corporate Readonly HML')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Rascunhos\s*1/i }));
    expect(screen.queryByText('Orchestra — Validador RAG')).not.toBeInTheDocument();
    expect(screen.getByText('Orchestra Corporate Readonly HML')).toBeInTheDocument();
  });

  it('mantém busca, filtros por área real e visualização em tabela', () => {
    renderCatalog();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar assistentes' }), { target: { value: 'RAG' } });
    expect(screen.getByText('Orchestra — Validador RAG')).toBeInTheDocument();
    expect(screen.queryByText('Orchestra Corporate Readonly HML')).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar assistentes' }), { target: { value: 'documental' } });
    expect(screen.getByText(published.name)).toBeInTheDocument();
    expect(screen.queryByText(draft.name)).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar assistentes' }), { target: { value: 'operações' } });
    expect(screen.getByText(draft.name)).toBeInTheDocument();
    expect(screen.queryByText(published.name)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Limpar busca' }));
    fireEvent.click(screen.getByRole('button', { name: /Filtros/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Operações' }));
    expect(screen.queryByText('Orchestra — Validador RAG')).not.toBeInTheDocument();
    expect(screen.getByText('Orchestra Corporate Readonly HML')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Todos\s*1/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Publicados\s*0/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Visualizar tabela' }));
    expect(screen.getByRole('columnheader', { name: /Assistente/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Visualizar tabela' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('não apresenta métricas de uso simuladas como valores confirmados na API real', () => {
    renderCatalog();
    fireEvent.click(screen.getByRole('button', { name: 'Visualizar tabela' }));
    expect(screen.getAllByRole('cell', { name: '—' })).toHaveLength(6);
    expect(screen.queryByText('R$ 0')).not.toBeInTheDocument();
    expect(screen.getByText('Modelo não configurado')).toBeInTheDocument();
  });

  it('conta os registros carregados após aplicar busca, área ou responsável, sem usar o filtro de status no total', () => {
    renderCatalog();

    const search = screen.getByRole('searchbox', { name: 'Buscar assistentes' });
    fireEvent.change(search, { target: { value: 'documental' } });
    expect(screen.getByRole('button', { name: /Todos\s*1/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Rascunhos\s*0/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Limpar busca' }));

    fireEvent.click(screen.getByRole('button', { name: /Filtros/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Rafa' }));
    expect(screen.getByRole('button', { name: /Todos\s*1/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Rascunhos\s*1/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Publicados\s*0/i }));
    expect(screen.getByRole('button', { name: /Todos\s*1/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Nenhum assistente encontrado/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(screen.getByRole('button', { name: /Todos\s*2/i })).toHaveAttribute('aria-pressed', 'true');
  });

  it('mantém os filtros específicos de teste, aprovação e arquivamento', () => {
    const testing: Assistant = { ...draft, id: 'a4', name: 'Assistente em homologação', status: 'testing' };
    const approval: Assistant = { ...draft, id: 'a5', name: 'Assistente aguardando avaliação', status: 'pending_approval' };
    mocks.useAssistants.mockReturnValue(queryResult([...assistants, retired, testing, approval]));
    renderCatalog();

    fireEvent.click(screen.getByRole('button', { name: /Filtros/i }));
    for (const [label, assistant] of [
      ['Em teste', testing],
      ['Aguardando aprovação', approval],
      ['Arquivados', retired],
    ] as const) {
      fireEvent.click(screen.getByRole('button', { name: label }));
      expect(screen.getAllByRole('article')).toHaveLength(1);
      expect(screen.getByRole('link', { name: assistant.name })).toBeInTheDocument();
    }
  });

  it('permite abrir conversa apenas para uma publicação ativa, habilitada e dentro do workspace', () => {
    const inactive: Assistant = {
      ...published,
      id: 'inactive',
      name: 'Publicação inativa',
      activePublication: { ...published.activePublication, status: 'inactive' },
    };
    const blocked = {
      ...published,
      id: 'blocked',
      name: 'Execução desabilitada',
      executionPolicy: { ...published.executionPolicy, isExecutionEnabled: false },
    };
    const executionForbidden = {
      ...published,
      id: 'no-execution',
      name: 'Execução publicada desabilitada',
      executionPolicy: { ...published.executionPolicy, allowPublishedExecution: false },
    };
    const noPolicy = { ...published, id: 'no-policy', name: 'Sem política de execução', executionPolicy: undefined };
    const otherWorkspace = { ...published, id: 'outside', name: 'Outro workspace', workspaceId: 'workspace-2' };
    mocks.useAssistants.mockReturnValue(queryResult([...assistants, inactive, blocked, executionForbidden, noPolicy, otherWorkspace]));
    renderCatalog();

    const actions = screen.getAllByRole('link', { name: /^Iniciar conversa/i });
    expect(actions).toHaveLength(1);
    expect(actions[0]).toHaveAccessibleName(`Iniciar conversa com ${published.name}`);
    expect(actions[0]).toHaveAttribute('href', '/chat/a1');
    for (const assistant of [inactive, blocked, executionForbidden, noPolicy, otherWorkspace]) {
      expect(screen.queryByRole('link', { name: `Iniciar conversa com ${assistant.name}` })).not.toBeInTheDocument();
    }
    fireEvent.click(actions[0]);
    expect(screen.getByRole('heading', { name: '/chat/a1' })).toBeInTheDocument();
  });

  it('oferece a ação de edição para rascunhos autorizados e abre o fluxo existente', () => {
    const foreignDraft = { ...draft, id: 'foreign-draft', name: 'Rascunho de outro workspace', workspaceId: 'workspace-2' };
    mocks.useAssistants.mockReturnValue(queryResult([...assistants, foreignDraft]));
    renderCatalog();

    expect(screen.getByText('Publicado')).toBeInTheDocument();
    expect(screen.getAllByText('Rascunho')).toHaveLength(2);
    expect(screen.queryByRole('link', { name: `Editar ${foreignDraft.name}` })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: `Editar ${draft.name}` }));
    expect(screen.getByRole('heading', { name: '/assistants/a2/edit' })).toBeInTheDocument();
  });

  it('preserva o acesso aos detalhes para uma sessão sem permissões de criar, editar ou conversar', async () => {
    sessionWith(['assistants.read']);
    renderCatalog();

    expect(screen.queryByRole('link', { name: /Criar assistente|^Editar|^Iniciar conversa/i })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: `Ver detalhes de ${published.name}` })).toHaveAttribute('href', '/assistants/a1');
    expect(screen.getByRole('link', { name: `Ver detalhes de ${draft.name}` })).toHaveAttribute('href', '/assistants/a2');

    const menu = await openActions(draft.name);
    expect(menu.getByRole('menuitem', { name: 'Ver detalhes' })).toHaveAttribute('href', '/assistants/a2');
    expect(menu.queryByRole('menuitem', { name: /^(Editar|Publicar|Arquivar)$/ })).not.toBeInTheDocument();
    expect(menu.getByRole('menuitem', { name: 'Testar' })).toHaveAttribute('aria-disabled', 'true');
  });

  it.each([
    ['executar', 'assistants.publications.read'],
    ['ler a publicação', 'agent_runs.create'],
  ])('omite o início de conversa quando falta permissão para %s', async (_, retainedPermission) => {
    sessionWith(['assistants.read', retainedPermission]);
    renderCatalog();

    expect(screen.queryByRole('link', { name: `Iniciar conversa com ${published.name}` })).not.toBeInTheDocument();
    const menu = await openActions(published.name);
    expect(menu.getByRole('menuitem', { name: 'Testar' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('abre e fecha o menu por teclado sem iniciar conversa nem executar mutações', async () => {
    renderCatalog();

    const trigger = screen.getByRole('button', { name: `Ações de ${published.name}` });
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    const menu = await openActions(published.name);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(menu.getByRole('menuitem', { name: 'Editar' })).toHaveAttribute('href', '/assistants/a1/edit');
    expect(menu.getByRole('menuitem', { name: 'Testar' })).toHaveAttribute('href', '/chat/a1');
    expect(menu.getByRole('menuitem', { name: 'Duplicar' })).toHaveAttribute('aria-disabled', 'true');
    expect(menu.getByRole('menuitem', { name: 'Despublicar' })).toBeInTheDocument();
    expect(menu.getByRole('menuitem', { name: 'Arquivar' })).toBeInTheDocument();
    for (const mutation of Object.values(mutations)) expect(mutation).not.toHaveBeenCalled();

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape', code: 'Escape' });
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Assistentes' })).toBeInTheDocument();
  });

  it.each([
    ['Publicar', draft, 'publish'],
    ['Despublicar', published, 'unpublish'],
    ['Arquivar', published, 'archive'],
    ['Restaurar', retired, 'restore'],
  ] as const)('encaminha a ação %s ao hook existente', async (action, assistant, mutation) => {
    mocks.useAssistants.mockReturnValue(queryResult([...assistants, retired]));
    renderCatalog();

    const menu = await openActions(assistant.name);
    if (assistant.status === 'archived') {
      expect(menu.queryByRole('menuitem', { name: 'Editar' })).not.toBeInTheDocument();
    }
    fireEvent.click(menu.getByRole('menuitem', { name: action }));
    await waitFor(() => expect(mutations[mutation]).toHaveBeenCalledExactlyOnceWith(assistant.id));
  });

  it('preserva ações e feedback de erro de gerenciamento na visualização em tabela', async () => {
    mutations.publish.mockRejectedValueOnce(new Error('A publicação exige aprovação.'));
    renderCatalog();

    fireEvent.click(screen.getByRole('button', { name: 'Visualizar tabela' }));
    const menu = await openActions(draft.name);
    expect(menu.getByRole('menuitem', { name: 'Ver detalhes' })).toHaveAttribute('href', '/assistants/a2');
    fireEvent.click(menu.getByRole('menuitem', { name: 'Publicar' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.any(String), {
      description: 'A publicação exige aprovação.',
    }));
    expect(mutations.publish).toHaveBeenCalledExactlyOnceWith(draft.id);
  });

  it('exibe o carregamento sem renderizar cards ou contagens incompletas', () => {
    mocks.useAssistants.mockReturnValue({ ...queryResult([]), isLoading: true });
    const { container } = renderCatalog();

    expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(screen.queryByText('Contagens desta página')).not.toBeInTheDocument();
  });

  it('não oferece tentativas automáticas de consulta nem exibe dados retidos em caso de HTTP 403', () => {
    const refetch = vi.fn();
    mocks.useAssistants.mockReturnValue({ ...queryResult(), isError: true, error: ApiError.forbidden(), refetch });
    renderCatalog();

    expect(screen.getByRole('heading', { name: /Acesso negado/i })).toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tentar novamente' })).not.toBeInTheDocument();
    expect(refetch).not.toHaveBeenCalled();
  });

  it('permite repetir uma consulta quando a lista de assistentes falha', () => {
    const refetch = vi.fn();
    mocks.useAssistants.mockReturnValue({ ...queryResult([]), isError: true, error: ApiError.server(), refetch });
    renderCatalog();

    expect(screen.getByRole('heading', { name: 'Não foi possível carregar os assistentes' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it('mostra o catálogo vazio sem oferecer criação a uma sessão sem autorização', () => {
    mocks.useAssistants.mockReturnValue(queryResult([]));
    sessionWith(['assistants.read']);
    renderCatalog();

    expect(screen.getByRole('heading', { name: 'Nenhum assistente cadastrado' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Criar assistente/i })).not.toBeInTheDocument();
  });
});
