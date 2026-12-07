import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/services/api/api-error';
import { assistantsService } from '@/services/assistants.service';
import { authService } from '@/services/auth.service';
import { chatService } from '@/services/chat.service';
import type { Assistant, AssistantExecutionPolicy, ChatConversation, CurrentSession } from '@/types';
import DashboardPage from './DashboardPage';

vi.mock('@/services/assistants.service', () => ({ assistantsService: { list: vi.fn() } }));
vi.mock('@/services/auth.service', () => ({ authService: { me: vi.fn(), logout: vi.fn() } }));
vi.mock('@/services/chat.service', () => ({ chatService: { conversations: vi.fn() } }));

const updatedAt = '2026-11-18T12:00:00Z';
const session: CurrentSession = {
  user: { id: 'user-1', name: 'Rafa Silva', email: 'rafa@empresa.test' },
  tenant: { id: 'tenant-1', name: 'Empresa', slug: 'empresa' },
  workspaces: [{ id: 'workspace-1', name: 'Equipe' }],
  roles: ['colaborador'],
  permissions: ['assistants.read', 'agent_runs.read', 'agent_runs.create'],
};

function assistant(id: string, name: string, overrides: Partial<Assistant> = {}): Assistant {
  return {
    id,
    name,
    workspaceId: session.workspaces[0].id,
    description: 'Revisa registros de segurança.',
    area: 'Segurança',
    owner: session.user.name,
    status: 'published',
    model: 'local',
    fallbackModel: 'local',
    temperature: 0.2,
    version: '1.0',
    conversations: 0,
    costThisMonth: 0,
    satisfaction: 0,
    createdAt: updatedAt,
    updatedAt,
    knowledgeBases: [],
    mcpTools: [],
    activePublication: {
      id: `publication-${id}`,
      assistantId: id,
      assistantVersionId: `version-${id}`,
      status: 'active',
      publishedById: session.user.id,
      publishedAt: updatedAt,
    },
    ...overrides,
  };
}

const safety = assistant('safety', 'Segurança operacional');
const planning = assistant('planning', 'Planejamento', { description: 'Consulte a documentação de projetos.' });
const blockedPolicy: AssistantExecutionPolicy = {
  id: 'policy-blocked',
  assistantId: 'blocked',
  executionMode: 'blocked',
  requiresApprovalToPublish: true,
  sandboxEnabled: false,
  sandboxRequiresAuth: true,
  sandboxBlocksExternalTools: true,
  sandboxBlocksRealProviders: true,
  sandboxLogsRequired: true,
  allowExternalLlmProviders: false,
  allowedLlmProviders: [],
  allowDraftTesting: false,
  allowPublishedExecution: false,
  isExecutionEnabled: false,
  responseScopeMode: 'knowledge_only',
  createdAt: updatedAt,
  updatedAt,
};

function conversation(id: string, assistantId: string, overrides: Partial<ChatConversation> = {}): ChatConversation {
  return {
    id,
    tenantId: session.tenant.id,
    workspaceId: session.workspaces[0].id,
    assistantId,
    ownerUserId: session.user.id,
    title: 'Revisão semanal',
    visibility: 'private',
    createdAt: updatedAt,
    updatedAt,
    messageCount: 1,
    ...overrides,
  };
}

function Destination() {
  const { pathname, search } = useLocation();
  return <h1>{pathname}{search}</h1>;
}

function renderHome() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="*" element={<Destination />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const assistantSection = () => screen.getByRole('region', { name: 'Assistentes em destaque' });
const conversationSection = () => screen.getByRole('region', { name: 'Minhas conversas recentes' });

describe('Home', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(authService.me).mockResolvedValue(session);
    vi.mocked(assistantsService.list).mockResolvedValue([safety, planning]);
    vi.mocked(chatService.conversations).mockResolvedValue([]);
  });

  afterEach(cleanup);

  it('shows the real assistant catalog entries eligible for a new conversation and opens the catalog', async () => {
    vi.mocked(assistantsService.list).mockResolvedValue([
      safety,
      planning,
      assistant('draft', 'Assistente em rascunho', { status: 'draft' }),
      assistant('unpublished', 'Assistente sem publicação', { activePublication: null }),
      assistant('foreign', 'Assistente de outro workspace', { workspaceId: 'workspace-2' }),
      assistant('blocked', 'Assistente com execução desabilitada', { executionPolicy: blockedPolicy }),
    ]);
    renderHome();

    expect(screen.getByText('Boas-vindas ao Orchestra IA')).toBeInTheDocument();
    expect(screen.getByRole('heading', {
      name: 'Transforme tarefas do seu dia a dia com o apoio da inteligência artificial.',
    })).toBeInTheDocument();
    const cards = within(assistantSection());
    expect(await cards.findByRole('heading', { name: safety.name })).toBeInTheDocument();
    expect(cards.getByRole('heading', { name: planning.name })).toBeInTheDocument();
    expect(cards.getByText(planning.description)).toBeInTheDocument();
    expect(cards.getAllByRole('article')).toHaveLength(2);

    fireEvent.click(cards.getByRole('link', { name: 'Ver todos os assistentes' }));
    expect(screen.getByRole('heading', { name: '/assistants' })).toBeInTheDocument();
  });

  it('searches names and descriptions locally and starts a conversation with the selected assistant', async () => {
    renderHome();

    const cards = within(assistantSection());
    expect(await cards.findByRole('heading', { name: safety.name })).toBeInTheDocument();

    const search = screen.getByRole('searchbox', { name: 'Buscar assistentes na Home' });
    fireEvent.change(search, { target: { value: 'seguranca operacional' } });
    expect(cards.getByRole('heading', { name: safety.name })).toBeInTheDocument();
    expect(cards.queryByRole('heading', { name: planning.name })).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'sem correspondência' } });
    expect(cards.getByText('Nenhum assistente encontrado para essa busca')).toBeInTheDocument();
    fireEvent.click(cards.getByRole('button', { name: 'Limpar busca' }));
    expect(search).toHaveValue('');
    expect(cards.getAllByRole('article')).toHaveLength(2);

    fireEvent.change(search, { target: { value: 'documentacao de projetos' } });
    expect(cards.getByRole('heading', { name: planning.name })).toBeInTheDocument();
    expect(cards.queryByRole('heading', { name: safety.name })).not.toBeInTheDocument();
    expect(assistantsService.list).toHaveBeenCalledOnce();

    fireEvent.click(cards.getByRole('link', { name: /Iniciar conversa/i }));
    expect(screen.getByRole('heading', { name: '/chat/planning' })).toBeInTheDocument();
  });

  it('shows the three latest eligible conversations and distinguishes identical titles by persisted ID', async () => {
    vi.mocked(chatService.conversations).mockImplementation(async (id) => id === safety.id ? [
      conversation('safety-previous', safety.id, { title: 'Revisão anterior', updatedAt: '2026-11-18T12:05:00Z' }),
      conversation('safety-revision', safety.id, { lastMessageAt: '2026-11-18T12:10:00Z' }),
      conversation('archived', safety.id, { title: 'Registro arquivado', archivedAt: updatedAt }),
      conversation('foreign-user', safety.id, { title: 'Registro alheio', ownerUserId: 'user-2' }),
    ] : [
      conversation('planning/next?', planning.id, { lastMessageAt: '2026-11-18T12:15:00Z' }),
      conversation('planning-old', planning.id, { title: 'Registro antigo' }),
      conversation('foreign-workspace', planning.id, { title: 'Registro de outro workspace', workspaceId: 'workspace-2' }),
      conversation('mismatched', safety.id, { title: 'Registro de outro assistente' }),
    ]);
    renderHome();

    const history = within(conversationSection());
    const duplicates = await history.findAllByRole('link', { name: /Revisão semanal/i });
    expect(duplicates.map((link) => link.getAttribute('href'))).toEqual([
      '/chat/planning?conversationId=planning%2Fnext%3F',
      '/chat/safety?conversationId=safety-revision',
    ]);
    expect(duplicates[0].querySelector('time')).toHaveAttribute('datetime', '2026-11-18T12:15:00Z');
    expect(history.getByRole('link', { name: /Revisão anterior/i })).toBeInTheDocument();
    expect(history.queryByText(/Registro (antigo|arquivado|alheio|de outro)/i)).not.toBeInTheDocument();
    expect(history.getByRole('link', { name: /Ver todas as conversas/i })).toHaveAttribute('href', '/chat');
    expect(chatService.conversations).toHaveBeenCalledTimes(2);

    fireEvent.click(duplicates[0]);
    expect(screen.getByRole('heading', { name: '/chat/planning?conversationId=planning%2Fnext%3F' })).toBeInTheDocument();
  });

  it('retains recent history for read-only chat access without offering a new conversation', async () => {
    vi.mocked(authService.me).mockResolvedValue({ ...session, permissions: ['assistants.read', 'agent_runs.read'] });
    vi.mocked(assistantsService.list).mockResolvedValue([safety]);
    vi.mocked(chatService.conversations).mockResolvedValue([conversation('existing', safety.id)]);
    renderHome();

    expect(await within(conversationSection()).findByRole('link', { name: /Revisão semanal/i })).toBeInTheDocument();
    expect(within(assistantSection()).getByText('Nenhum assistente disponível no momento')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Iniciar conversa/i })).not.toBeInTheDocument();
  });

  it('does not request conversation history without catalog permission', async () => {
    vi.mocked(authService.me).mockResolvedValue({ ...session, permissions: ['agent_runs.read', 'agent_runs.create'] });
    renderHome();

    expect(await screen.findByText(session.user.name)).toBeInTheDocument();
    expect(within(assistantSection()).queryByRole('link', { name: 'Ver todos os assistentes' })).not.toBeInTheDocument();
    expect(within(conversationSection()).getByText('O histórico de conversas não está disponível para este perfil.')).toBeInTheDocument();
    expect(chatService.conversations).not.toHaveBeenCalled();
  });

  it('loads assistants, allows retry after an assistant query error and shows the backend empty result', async () => {
    let rejectAssistants!: (reason: Error) => void;
    vi.mocked(assistantsService.list)
      .mockReturnValueOnce(new Promise((_, reject) => { rejectAssistants = reject; }))
      .mockResolvedValueOnce([]);
    renderHome();

    expect(assistantSection().querySelector('[aria-busy="true"]')).toBeInTheDocument();
    rejectAssistants(ApiError.server());
    const cards = within(assistantSection());
    expect(await cards.findByText('Não foi possível carregar os assistentes')).toBeInTheDocument();
    fireEvent.click(cards.getByRole('button', { name: 'Tentar novamente' }));
    expect(await cards.findByText('Nenhum assistente disponível no momento')).toBeInTheDocument();
    expect(assistantsService.list).toHaveBeenCalledTimes(2);
  });

  it('loads recent conversations and retries only the failed history query', async () => {
    let rejectHistory!: (reason: Error) => void;
    vi.mocked(chatService.conversations).mockImplementation((id) => id === safety.id
      ? Promise.resolve([conversation('safety-existing', safety.id)])
      : new Promise((_, reject) => { rejectHistory = reject; }));
    renderHome();

    await waitFor(() => expect(chatService.conversations).toHaveBeenCalledWith(planning.id));
    await waitFor(() => expect(conversationSection().querySelector('[aria-busy="true"]')).toBeInTheDocument());
    rejectHistory(ApiError.server());
    const history = within(conversationSection());
    expect(await history.findByText(/Algumas conversas não puderam ser consultadas/i)).toBeInTheDocument();
    expect(history.getByRole('link', { name: /Revisão semanal/i })).toBeInTheDocument();

    vi.mocked(chatService.conversations).mockResolvedValueOnce([
      conversation('planning-recovered', planning.id, { title: 'Planejamento de segunda-feira' }),
    ]);
    fireEvent.click(history.getByRole('button', { name: 'Tentar novamente' }));
    expect(await history.findByRole('link', { name: /Planejamento de segunda-feira/i })).toBeInTheDocument();
    const calls = vi.mocked(chatService.conversations).mock.calls.map(([id]) => id);
    expect(calls.filter((id) => id === safety.id)).toHaveLength(1);
    expect(calls.filter((id) => id === planning.id)).toHaveLength(2);
  });

  it('shows the recent-history empty state after retrying a failed query', async () => {
    vi.mocked(assistantsService.list).mockResolvedValue([safety]);
    vi.mocked(chatService.conversations).mockRejectedValueOnce(ApiError.server());
    renderHome();

    const history = within(conversationSection());
    expect(await history.findByText('Não foi possível carregar suas conversas recentes.')).toBeInTheDocument();
    fireEvent.click(history.getByRole('button', { name: 'Tentar novamente' }));
    expect(await history.findByText('Nenhuma conversa recente para exibir.')).toBeInTheDocument();
    expect(chatService.conversations).toHaveBeenCalledTimes(2);
  });
});
