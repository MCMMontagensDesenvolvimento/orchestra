import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ApiError } from '@/services/api/api-error';
import type { AgentRun, Assistant, AssistantPublication, ChatConversation, CurrentSession } from '@/types';

const mocks = vi.hoisted(() => ({
  useAssistant: vi.fn(),
  useAssistantActivePublication: vi.fn(),
  useCurrentSession: vi.fn(),
  useChatConversations: vi.fn(),
  useChatConversation: vi.fn(),
  useCreateChatConversationMutation: vi.fn(),
  useSendChatMessageMutation: vi.fn(),
  useArchiveChatConversationMutation: vi.fn(),
  useAgentRunEvents: vi.fn(),
}));

vi.mock('@/components/shared/AppShell', () => ({
  AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock('@/hooks/queries/useAssistants', () => ({
  useAssistants: vi.fn(),
  useAssistant: mocks.useAssistant,
  useAssistantActivePublication: mocks.useAssistantActivePublication,
}));
vi.mock('@/hooks/queries/useAuth', () => ({ useCurrentSession: mocks.useCurrentSession }));
vi.mock('@/hooks/queries/useChatConversations', () => ({
  useChatConversations: mocks.useChatConversations,
  useChatConversation: mocks.useChatConversation,
  useCreateChatConversationMutation: mocks.useCreateChatConversationMutation,
  useSendChatMessageMutation: mocks.useSendChatMessageMutation,
  useArchiveChatConversationMutation: mocks.useArchiveChatConversationMutation,
}));
vi.mock('@/hooks/queries/useAgentRuns', () => ({ useAgentRunEvents: mocks.useAgentRunEvents }));

import ChatPage from './ChatPage';

const result = (data: unknown) => ({
  data, isLoading: false, isError: false, isFetching: false, error: null, refetch: vi.fn(),
});

const now = new Date();
const yesterday = new Date(now);
yesterday.setDate(yesterday.getDate() - 1);
const earlier = new Date(now);
earlier.setDate(earlier.getDate() - 7);
const timestamp = now.toISOString();
const publication: AssistantPublication = {
  id: 'publication-1',
  assistantId: 'assistant-1',
  assistantVersionId: 'version-1',
  status: 'active',
  publishedById: 'user-1',
  publishedAt: timestamp,
};
const assistant: Assistant = {
  id: 'assistant-1', name: 'Assistente de Teste', status: 'published',
  model: 'orchestra-test-model', version: '2.3.4',
  workspaceId: 'workspace-1', description: '', area: 'Operações', owner: 'Maria Pinheiro',
  fallbackModel: '', temperature: 0.2, conversations: 3, costThisMonth: 0, satisfaction: 0,
  createdAt: timestamp, updatedAt: timestamp, knowledgeBases: [], mcpTools: [],
  activePublication: publication,
};
const session: CurrentSession = {
  user: { id: 'user-1', name: 'Maria Pinheiro', email: 'maria@example.test' },
  tenant: { id: 'tenant-1', name: 'Organização de Teste', slug: 'teste' },
  workspaces: [{ id: 'workspace-1', name: 'Operações' }],
  roles: [],
  permissions: ['assistants.read', 'agent_runs.read', 'agent_runs.create'],
};
const conversation: ChatConversation = {
  id: 'conversation-1', title: 'Conversa de hoje', updatedAt: timestamp, createdAt: timestamp,
  archivedAt: null, lastMessage: 'Mensagem mais recente', messageCount: 2,
  tenantId: 'tenant-1', assistantId: assistant.id, workspaceId: 'workspace-1',
  ownerUserId: session.user.id, visibility: 'private',
};
const conversations: ChatConversation[] = [
  conversation,
  {
    ...conversation, id: 'conversation-2', title: 'Conversa de ontem', updatedAt: yesterday.toISOString(),
    lastMessage: 'Medição da obra', messageCount: 1,
  },
  {
    ...conversation, id: 'conversation-3', title: 'Conversa anterior', updatedAt: earlier.toISOString(),
    lastMessage: 'Mensagem anterior', messageCount: 1,
  },
];
const sharedMessage = {
  tenantId: conversation.tenantId, workspaceId: conversation.workspaceId,
  conversationId: conversation.id, assistantId: conversation.assistantId, createdAt: timestamp,
};
const response = 'Resposta persistida do assistente\n<img src="invalid" alt="conteúdo da resposta">';
const conversationWithMessages: ChatConversation = {
  ...conversation,
  messages: [
    { ...sharedMessage, id: 'm1', role: 'user', content: 'Pergunta real do usuário', userId: session.user.id },
    { ...sharedMessage, id: 'm2', role: 'assistant', content: response },
  ],
};

function renderChat(entry = '/chat/assistant-1?conversationId=conversation-1') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes><Route path="/chat/:assistantId" element={<ChatPage />} /></Routes>
    </MemoryRouter>,
  );
}

describe('Conversa em andamento', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.useAssistant.mockReturnValue(result(assistant));
    mocks.useAssistantActivePublication.mockReturnValue(result(publication));
    mocks.useCurrentSession.mockReturnValue(result(session));
    mocks.useChatConversations.mockReturnValue(result(conversations));
    mocks.useChatConversation.mockReturnValue(result(conversationWithMessages));
    mocks.useCreateChatConversationMutation.mockReturnValue({ mutateAsync: vi.fn(), isPending: false });
    mocks.useSendChatMessageMutation.mockReturnValue({ mutateAsync: vi.fn().mockResolvedValue({}), isPending: false });
    mocks.useArchiveChatConversationMutation.mockReturnValue({ mutateAsync: vi.fn().mockResolvedValue({}), isPending: false });
    mocks.useAgentRunEvents.mockReturnValue(result([]));
  });

  it('apresenta histórico compacto agrupado por dia e cabeçalho funcional', () => {
    renderChat();
    const history = within(screen.getByRole('complementary', { name: 'Histórico de conversas' }));
    expect(history.getByRole('heading', { name: 'Conversas' })).toBeInTheDocument();
    expect(history.getByRole('region', { name: 'Hoje' })).toBeInTheDocument();
    expect(history.getByRole('region', { name: 'Ontem' })).toBeInTheDocument();
    expect(history.getAllByRole('region')).toHaveLength(3);
    expect(screen.getByText('Conversa de hoje')).toBeInTheDocument();
    expect(screen.getByText('Conversa de ontem')).toBeInTheDocument();
    expect(screen.getByText('Conversa anterior')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: assistant.name })).toBeInTheDocument();
    expect(screen.getByText('Publicado', { exact: true })).toBeVisible();
    expect(screen.getByText(assistant.model)).toBeVisible();
    expect(screen.getByText(`v${assistant.version}`)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Trocar assistente' })).toHaveAttribute('href', '/chat');
    fireEvent.click(screen.getByText('Detalhes'));
    expect(screen.getByText('Publicação ativa')).toBeVisible();
  });

  it('filtra conversas sem arquivar ou modificar as existentes', () => {
    const archive = vi.fn();
    mocks.useArchiveChatConversationMutation.mockReturnValue({ mutateAsync: archive, isPending: false });
    renderChat();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar conversas' }), { target: { value: 'MEDICAO' } });
    expect(screen.queryByText('Conversa de hoje')).not.toBeInTheDocument();
    expect(screen.getByText('Conversa de ontem')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Arquivar conversa' })).toBeInTheDocument();
    expect(archive).not.toHaveBeenCalled();
  });

  it('recarrega o histórico pela consulta existente', () => {
    const refetch = vi.fn();
    mocks.useChatConversations.mockReturnValue({ ...result(conversations), refetch });
    renderChat();
    fireEvent.click(screen.getByRole('button', { name: 'Recarregar conversas' }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it('retoma a conversa do item escolhido pelo menu de ações', async () => {
    mocks.useChatConversation.mockImplementation((id?: string) => result(
      id === 'conversation-2' ? conversations[1] : conversationWithMessages,
    ));
    renderChat();
    expect(screen.getByRole('button', { name: /Conversa de hoje/, current: true })).toBeVisible();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Ações da conversa: Conversa de ontem' }), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Retomar conversa' }));
    await waitFor(() => expect(mocks.useChatConversation).toHaveBeenLastCalledWith('conversation-2'));
    expect(screen.getByRole('button', { name: /Conversa de ontem/, current: true })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Conversa pronta' })).toBeVisible();
  });

  it('abre e fecha o histórico móvel com restauração do foco', async () => {
    renderChat();
    const trigger = screen.getByRole('button', { name: 'Abrir histórico de conversas' });
    fireEvent.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: 'Histórico de conversas' });
    expect(within(dialog).getByRole('searchbox', { name: 'Buscar conversas' })).toBeVisible();
    expect(within(dialog).getByRole('button', { name: 'Fechar histórico' })).toBeVisible();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('distingue usuário e assistente preservando quebras de linha e conteúdo literal', () => {
    renderChat();
    const userMessage = screen.getByTestId('chat-message-user');
    const assistantMessage = screen.getByTestId('chat-message-assistant');
    expect(userMessage).toHaveTextContent('Pergunta real do usuário');
    expect(within(userMessage).getByText('MP')).toBeVisible();
    expect(assistantMessage.textContent).toContain(response);
    expect(within(assistantMessage).queryByAltText('conteúdo da resposta')).not.toBeInTheDocument();
    expect(within(assistantMessage).getByRole('button', { name: 'Copiar resposta' })).toBeInTheDocument();
  });

  it('preserva Enter para enviar e Shift+Enter para não enviar', async () => {
    const send = vi.fn().mockResolvedValue({});
    mocks.useSendChatMessageMutation.mockReturnValue({ mutateAsync: send, isPending: false });
    renderChat();
    const composer = screen.getByRole('textbox', { name: 'Mensagem' });
    expect(composer).toHaveAttribute('placeholder', 'Mensagem para o assistente...');
    fireEvent.change(composer, { target: { value: 'Linha 1\nLinha 2' } });
    fireEvent.keyDown(composer, { key: 'Enter', code: 'Enter', shiftKey: true });
    expect(send).not.toHaveBeenCalled();
    fireEvent.keyDown(composer, { key: 'Enter', code: 'Enter' });
    await waitFor(() => expect(send).toHaveBeenCalledWith({
      conversationId: 'conversation-1', input: 'Linha 1\nLinha 2',
    }));
  });

  it('mantém as mensagens e bloqueia o composer durante um envio', () => {
    mocks.useSendChatMessageMutation.mockReturnValue({ mutateAsync: vi.fn(), isPending: true });
    renderChat();
    expect(screen.getByTestId('chat-message-assistant')).toBeVisible();
    expect(screen.getByText(/aguardando o AgentRun/)).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Mensagem' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Enviar mensagem' })).toBeDisabled();
  });

  it('permite consultar novamente as mensagens quando o carregamento falha', () => {
    const refetch = vi.fn();
    mocks.useChatConversation.mockReturnValue({
      ...result(undefined), isError: true, error: ApiError.server(), refetch,
    });
    renderChat();
    expect(screen.getByRole('heading', { name: 'Não foi possível abrir a conversa' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(refetch).toHaveBeenCalledOnce();
    expect(mocks.useChatConversation).toHaveBeenLastCalledWith(conversation.id);
  });

  it('oculta as mensagens em cache quando o acesso à conversa é negado', () => {
    mocks.useChatConversation.mockReturnValue({
      ...result(conversationWithMessages), isError: true, error: ApiError.forbidden(),
    });
    renderChat();
    expect(screen.getByRole('heading', { name: 'Acesso negado' })).toBeVisible();
    expect(screen.queryByTestId('chat-message-user')).not.toBeInTheDocument();
    expect(screen.queryByTestId('chat-message-assistant')).not.toBeInTheDocument();
  });

  it('reenvia o prompt original apenas uma vez após uma falha persistida', async () => {
    const failedRun: AgentRun = {
      id: 'run-1', tenantId: conversation.tenantId, workspaceId: conversation.workspaceId,
      assistantId: assistant.id, conversationId: conversation.id, requestedById: session.user.id,
      status: 'failed', mode: 'published', source: 'chat-conversation', traceId: 'trace-1',
      createdAt: timestamp, updatedAt: timestamp, failedAt: timestamp,
    };
    mocks.useChatConversation.mockReturnValue(result({
      ...conversationWithMessages,
      messages: conversationWithMessages.messages?.map((message) => message.role === 'assistant' ? {
        ...message, content: 'A execução falhou.', agentRunId: failedRun.id, agentRun: failedRun,
      } : message),
    }));
    const send = vi.fn().mockResolvedValue({});
    mocks.useSendChatMessageMutation.mockReturnValue({ mutateAsync: send, isPending: false });
    renderChat();
    expect(screen.getByText('Falha', { exact: true })).toBeVisible();
    expect(screen.getByText('A execução falhou.')).toBeVisible();
    const retry = screen.getByRole('button', { name: 'Reenviar' });
    fireEvent.click(retry);
    fireEvent.click(retry);
    await waitFor(() => expect(send).toHaveBeenCalledWith({
      conversationId: conversation.id, input: 'Pergunta real do usuário',
    }));
    expect(send).toHaveBeenCalledOnce();
  });
});
