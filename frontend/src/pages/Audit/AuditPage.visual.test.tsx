import type { ReactNode } from 'react';
import {
  render,
  screen,
  fireEvent,
  within,
} from '@testing-library/react';
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import type { AuditLog } from '@/types';
import AuditPage from './AuditPage';

const useAuditLogs = vi.hoisted(() => vi.fn());

vi.mock('@/hooks/queries/useAudit', () => ({
  useAuditLogs,
}));

vi.mock('@/components/shared/AppShell', () => ({
  AppShell: ({ children }: { children: ReactNode }) => (
    <main id="orchestra-main">{children}</main>
  ),
}));

const logs: AuditLog[] = [
  {
    id: 'audit-1',
    event: 'user_login',
    description: 'Acesso autorizado',
    user: 'Usuário Á',
    resource: 'Sessão',
    timestamp: '2026-12-04T12:00:00Z',
    riskLevel: 'low',
  },
  {
    id: 'audit-2',
    event: 'assistant_published',
    description: 'Publicação registrada',
    user: 'Administrador',
    resource: 'Assistente RH',
    timestamp: '2026-12-04T12:01:00Z',
    riskLevel: 'high',
  },
  {
    id: 'audit-3',
    event: 'assistant_approval_requested',
    description: 'Solicitação de aprovação',
    user: 'Administrador',
    resource: 'Assistente TI',
    timestamp: '2026-12-04T12:02:00Z',
    riskLevel: 'medium',
  },
  {
    id: 'audit-4',
    event: 'security_alert',
    description: 'Evento crítico registrado',
    user: 'Sistema',
    resource: 'Segurança',
    timestamp: '2026-12-04T12:03:00Z',
    riskLevel: 'critical',
  },
];

function mockQuery(data = logs) {
  useAuditLogs.mockReturnValue({
    data,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  });
}

describe('Catálogo de auditoria e segurança', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockQuery();
  });

  it('apresenta banner e registros carregados', () => {
    render(<AuditPage />);

    expect(
      screen.getByRole('heading', {
        name: 'Auditoria e Segurança',
      })
    ).toBeInTheDocument();

    expect(
      screen.getByText('Eventos carregados')
    ).toBeInTheDocument();

    expect(
      screen.getByText('Solicitações de aprovação')
    ).toBeInTheDocument();

    expect(
      screen.queryByText('Aprovações pendentes')
    ).not.toBeInTheDocument();

    const table = screen.getByRole('table');

    expect(
      within(table).getAllByRole('row')
    ).toHaveLength(5);
  });

  it('busca registros sem distinção de acentos', () => {
    render(<AuditPage />);

    fireEvent.change(
      screen.getByRole('searchbox', {
        name: 'Buscar eventos de auditoria',
      }),
      { target: { value: 'publicacao' } }
    );

    const table = screen.getByRole('table');

    expect(
      within(table).getByText('Publicação registrada')
    ).toBeInTheDocument();

    expect(
      within(table).queryByText('Acesso autorizado')
    ).not.toBeInTheDocument();
  });

  it('filtra registros pelo risco existente', () => {
    render(<AuditPage />);

    fireEvent.click(
      screen.getByRole('button', {
        name: /^Alto\b/,
      })
    );

    const table = screen.getByRole('table');

    expect(
      within(table).getAllByRole('row')
    ).toHaveLength(2);

    expect(
      within(table).getByText('Publicação registrada')
    ).toBeInTheDocument();

    expect(
      within(table).queryByText('Acesso autorizado')
    ).not.toBeInTheDocument();
  });

  it('combina pesquisa e risco sem alterar o resumo', () => {
    render(<AuditPage />);

    fireEvent.change(
      screen.getByRole('searchbox', {
        name: 'Buscar eventos de auditoria',
      }),
      { target: { value: 'administrador' } }
    );

    fireEvent.click(
      screen.getByRole('button', {
        name: /^Médio\b/,
      })
    );

    expect(
      screen.getByText('1 de 4 registros carregados')
    ).toBeInTheDocument();

    expect(
      within(screen.getByRole('table'))
        .getByText('Solicitação de aprovação')
    ).toBeInTheDocument();

    expect(
      within(screen.getByRole('region', {
        name: 'Resumo de auditoria',
      })).getByText('4')
    ).toBeInTheDocument();
  });

  it('permite limpar os filtros aplicados', () => {
    render(<AuditPage />);

    fireEvent.change(
      screen.getByRole('searchbox', {
        name: 'Buscar eventos de auditoria',
      }),
      { target: { value: 'sem resultado' } }
    );

    expect(
      screen.getByText(
        'Nenhum evento corresponde aos filtros'
      )
    ).toBeInTheDocument();

    const clearButtons = screen.getAllByRole('button', {
      name: 'Limpar filtros',
    });

    fireEvent.click(clearButtons[0]);

    expect(
      within(screen.getByRole('table')).getAllByRole('row')
    ).toHaveLength(5);
  });

  it('trata a ausência de registros', () => {
    mockQuery([]);

    render(<AuditPage />);

    expect(
      screen.getByText('Nenhum log encontrado')
    ).toBeInTheDocument();

    expect(
      screen.queryByRole('table')
    ).not.toBeInTheDocument();
  });

  it('preserva o estado de erro da consulta', () => {
    useAuditLogs.mockReturnValue({
      data: logs,
      isLoading: false,
      isError: true,
      error: new Error('Falha de consulta'),
      refetch: vi.fn(),
    });

    render(<AuditPage />);

    expect(
      screen.getByText(
        'Não foi possível carregar os logs'
      )
    ).toBeInTheDocument();

    expect(
      screen.queryByRole('table')
    ).not.toBeInTheDocument();

    expect(
      screen.queryByText('Acesso autorizado')
    ).not.toBeInTheDocument();
  });
});
