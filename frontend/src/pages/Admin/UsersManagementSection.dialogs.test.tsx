import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
  cleanup,
} from '@testing-library/react';

import {
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';

import {
  describe,
  expect,
  it,
  vi,
  beforeEach,
  afterEach,
} from 'vitest';

import { UsersManagementSection } from './UsersManagementSection';

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  session: vi.fn(),
}));

vi.mock('@/services/user-management.service', () => ({
  userManagementService: {
    list: mocks.list,
    create: mocks.create,
    update: mocks.update,
    remove: mocks.remove,
  },
}));

vi.mock('@/hooks/queries/useAuth', () => ({
  useCurrentSession: mocks.session,
}));

vi.mock('@/hooks/queries/useAdmin', () => ({
  useRoles: () => ({
    data: [],
    isLoading: false,
  }),
}));

vi.mock('sonner', () => ({
  toast: {
    success: mocks.success,
    error: mocks.error,
  },
}));

const users = [
  {
    id: 'self-user',
    name: 'Minha conta',
    email: 'self@example.com',
    status: 'active',
    roles: [],
    workspaces: [],
    lastLoginAt: null,
  },
  {
    id: 'other-user',
    name: 'Outro usuário',
    email: 'other@example.com',
    status: 'active',
    roles: [],
    workspaces: [],
    lastLoginAt: null,
  },
];

function sessionWith(permissions: string[]) {
  mocks.session.mockReturnValue({
    data: {
      user: { id: 'self-user' },
      permissions,
    },
    isLoading: false,
  });
}

function renderUsers() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={client}>
      <UsersManagementSection />
    </QueryClientProvider>,
  );
}

async function openDelete() {
  const trigger = await screen.findByRole('button', {
    name: 'Excluir Outro usuário',
  });

  trigger.focus();
  fireEvent.click(trigger);

  return screen.getByRole('dialog', {
    name: 'Excluir usuário',
  });
}

beforeEach(() => {
  vi.clearAllMocks();

  sessionWith([
    'users.read',
    'users.manage',
    'roles.manage',
  ]);

  mocks.list.mockResolvedValue({
    data: users,
    pagination: {
      page: 1,
      perPage: 20,
      total: 2,
      totalPages: 1,
    },
  });

  mocks.remove.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('UsersManagementSection dialogs', () => {
  it('abre a confirmação sem executar a exclusão', async () => {
    renderUsers();

    const dialog = await openDelete();

    expect(dialog).toHaveClass(
      'orchestra-confirm-dialog--danger',
    );

    expect(
      within(dialog).getByText(/Outro usuário/),
    ).toBeInTheDocument();

    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it('cancela sem modificar o usuário', async () => {
    renderUsers();

    const dialog = await openDelete();

    fireEvent.click(
      within(dialog).getByRole('button', {
        name: 'Cancelar',
      }),
    );

    await waitFor(() => {
      expect(
        screen.queryByRole('dialog'),
      ).not.toBeInTheDocument();
    });

    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it('exclui somente após confirmação explícita', async () => {
    renderUsers();

    const dialog = await openDelete();

    fireEvent.click(
      within(dialog).getByRole('button', {
        name: 'Excluir usuário',
      }),
    );

    await waitFor(() => {
      expect(mocks.remove).toHaveBeenCalledTimes(1);

      expect(mocks.remove).toHaveBeenCalledWith(
        'other-user',
      );

      expect(
        screen.queryByRole('dialog'),
      ).not.toBeInTheDocument();
    });
  });

  it('preserva o diálogo quando a exclusão falha', async () => {
    mocks.remove.mockRejectedValueOnce(
      new Error('Falha simulada'),
    );

    renderUsers();

    const dialog = await openDelete();

    fireEvent.click(
      within(dialog).getByRole('button', {
        name: 'Excluir usuário',
      }),
    );

    await waitFor(() => {
      expect(mocks.error).toHaveBeenCalledWith(
        'Falha simulada',
      );

      expect(
        within(dialog).getByRole('button', {
          name: 'Excluir usuário',
        }),
      ).toBeEnabled();
    });

    expect(dialog).toBeInTheDocument();
  });

  it('mantém a proteção contra autoexclusão', async () => {
    renderUsers();

    expect(
      await screen.findByRole('button', {
        name: 'Excluir Minha conta',
      }),
    ).toBeDisabled();

    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it('não disponibiliza exclusão sem users.manage', async () => {
    sessionWith(['users.read']);

    renderUsers();

    await screen.findByText('Outro usuário');

    expect(
      screen.queryByRole('button', {
        name: 'Excluir Outro usuário',
      }),
    ).not.toBeInTheDocument();

    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it('mantém a proteção do email na edição', async () => {
    renderUsers();

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Editar Outro usuário',
      }),
    );

    const dialog = screen.getByRole('dialog', {
      name: 'Editar usuário',
    });

    expect(
      within(dialog).getByLabelText('Email'),
    ).toBeDisabled();

    expect(
      within(dialog).getByLabelText('Nome'),
    ).toHaveValue('Outro usuário');

    expect(mocks.update).not.toHaveBeenCalled();
  });
});
