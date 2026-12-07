import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, useLocation } from 'react-router-dom';

const mocks = vi.hoisted(() => ({
  useCurrentSession: vi.fn(),
}));

vi.mock('@/lib/env', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/env')>();

  return {
    ...original,
    env: {
      ...original.env,
      useMocks: false,
      mockModeAllowed: false,
    },
  };
});

vi.mock('@/hooks/queries/useAuth', () => ({
  useCurrentSession: mocks.useCurrentSession,
}));

vi.mock('@/pages/Auth/LoginPage', () => ({
  default: function LoginStub() {
    const location = useLocation();
    const from = location.state?.from;

    return (
      <>
        <div>route:login</div>
        <div data-testid="login-return">
          {from
            ? `${from.pathname}${from.search ?? ''}${from.hash ?? ''}`
            : ''}
        </div>
      </>
    );
  },
}));

vi.mock('@/pages/Dashboard/DashboardPage', () => ({
  default: () => <div>route:dashboard</div>,
}));

vi.mock('@/pages/Assistants/AssistantsPage', () => ({
  default: () => <div>route:assistants</div>,
}));

vi.mock('@/pages/Assistants/AssistantDetailPage', () => ({
  default: () => <div>route:assistant-detail</div>,
}));

vi.mock('@/pages/Assistants/AssistantWizardPage', () => ({
  default: () => <div>route:assistant-wizard</div>,
}));

vi.mock('@/pages/Knowledge/KnowledgePage', () => ({
  default: () => <div>route:knowledge</div>,
}));

vi.mock('@/pages/Knowledge/KnowledgeDetailPage', () => ({
  default: () => <div>route:knowledge-detail</div>,
}));

vi.mock('@/pages/MCP/McpHubPage', () => ({
  default: () => <div>route:mcp</div>,
}));

vi.mock('@/pages/MCP/McpDetailPage', () => ({
  default: () => <div>route:mcp-detail</div>,
}));

vi.mock('@/pages/Chat/ChatPage', () => ({
  default: () => <div>route:chat</div>,
}));

vi.mock('@/pages/Analytics/AnalyticsPage', () => ({
  default: () => <div>route:analytics</div>,
}));

vi.mock('@/pages/Audit/AuditPage', () => ({
  default: () => <div>route:audit</div>,
}));

vi.mock('@/pages/Admin/AdminPage', () => ({
  default: () => <div>route:admin</div>,
}));

vi.mock('@/pages/Errors/NotFoundPage', () => ({
  default: () => <div>route:not-found</div>,
}));

import App from '@/App';
import { Breadcrumbs } from '@/components/shared/Breadcrumbs';

function currentUrl() {
  return (
    window.location.pathname
    + window.location.search
    + window.location.hash
  );
}

function open(path: string) {
  window.history.replaceState(null, '', path);
  return render(<App />);
}

describe('Orchestra canonical routes', () => {
  beforeEach(() => {
    mocks.useCurrentSession.mockReturnValue({
      data: { user: { id: 'user-test' } },
      isLoading: false,
      isError: false,
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    window.history.replaceState(null, '', '/');
  });

  it.each([
    ['/dashboard', 'dashboard'],
    ['/assistants', 'assistants'],
    ['/assistants/new', 'assistant-wizard'],
    ['/assistants/assistant-1', 'assistant-detail'],
    ['/assistants/assistant-1/edit', 'assistant-wizard'],
    ['/knowledge', 'knowledge'],
    ['/knowledge/base-1', 'knowledge-detail'],
    ['/chat', 'chat'],
    ['/chat/assistant-1', 'chat'],
    ['/mcp', 'mcp'],
    ['/mcp/server-1', 'mcp-detail'],
    ['/analytics', 'analytics'],
    ['/audit', 'audit'],
    ['/admin/users', 'admin'],
    ['/admin/roles', 'admin'],
    ['/admin/settings', 'admin'],
    ['/settings', 'admin'],
    ['/profile', 'admin'],
  ])('renders %s without the app prefix', async (path, page) => {
    open(path);

    expect(
      await screen.findByText(`route:${page}`),
    ).toBeInTheDocument();

    expect(currentUrl()).toBe(path);
  });

  it.each([
    ['/app', '/dashboard', 'dashboard'],
    ['/app/dashboard', '/dashboard', 'dashboard'],
    [
      '/app/chat/assistant-1?conversationId=conv-1#message-2',
      '/chat/assistant-1?conversationId=conv-1#message-2',
      'chat',
    ],
    [
      '/app/assistants/assistant-1/edit',
      '/assistants/assistant-1/edit',
      'assistant-wizard',
    ],
    [
      '/app/admin?tab=users',
      '/admin/users?tab=users',
      'admin',
    ],
    ['/admin', '/admin/users', 'admin'],
  ])('redirects %s safely', async (oldPath, target, page) => {
    open(oldPath);

    expect(
      await screen.findByText(`route:${page}`),
    ).toBeInTheDocument();

    expect(currentUrl()).toBe(target);
  });

  it.each([
    ['/dashboard', '/dashboard'],
    [
      '/app/chat/assistant-1?conversationId=conv-1',
      '/chat/assistant-1?conversationId=conv-1',
    ],
  ])('preserves authentication for %s', async (path, target) => {
    mocks.useCurrentSession.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
    });

    open(path);

    expect(
      await screen.findByText('route:login'),
    ).toBeInTheDocument();

    expect(currentUrl()).toBe('/login');

    expect(
      screen.getByTestId('login-return'),
    ).toHaveTextContent(target);

    expect(
      screen.queryByText('route:dashboard'),
    ).not.toBeInTheDocument();

    expect(
      screen.queryByText('route:chat'),
    ).not.toBeInTheDocument();
  });

  it.each([
    '/app/unknown',
    '/app//example.test',
  ])('rejects invalid legacy path %s', async (path) => {
    open(path);

    expect(
      await screen.findByText('route:not-found'),
    ).toBeInTheDocument();

    expect(currentUrl()).toBe('/404');
  });

  it('preserves the root login redirect', async () => {
    open('/');

    expect(
      await screen.findByText('route:login'),
    ).toBeInTheDocument();

    expect(currentUrl()).toBe('/login');
  });

  it('generates breadcrumbs without the app prefix', () => {
    const { container } = render(
      <MemoryRouter
        initialEntries={['/assistants/assistant-1/edit']}
      >
        <Breadcrumbs />
      </MemoryRouter>,
    );

    expect(
      container.querySelector('a[href="/dashboard"]'),
    ).toBeInTheDocument();

    expect(
      container.querySelector('a[href="/assistants"]'),
    ).toBeInTheDocument();

    expect(
      container.querySelector('a[href^="/app/"]'),
    ).not.toBeInTheDocument();
  });
});
