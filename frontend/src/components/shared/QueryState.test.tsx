import type { UseQueryResult } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/services/api/api-error';
import { QueryState } from './QueryState';

function queryResult(overrides: Partial<UseQueryResult<string[]>> = {}): UseQueryResult<string[]> {
  return { isLoading: false, isError: false, refetch: vi.fn(), ...overrides } as UseQueryResult<string[]>;
}

describe('QueryState', () => {
  afterEach(cleanup);

  it('keeps loading separate from existing content unless requested', () => {
    const query = queryResult({ isLoading: true });
    const { rerender } = render(<QueryState query={query}>Conteúdo da consulta</QueryState>);

    expect(screen.getByText('Carregando…')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByText('Conteúdo da consulta')).not.toBeInTheDocument();

    rerender(<QueryState query={query} showWhileLoading>Conteúdo da consulta</QueryState>);
    expect(screen.getByText('Conteúdo da consulta')).toBeInTheDocument();
  });

  it('announces denied access without exposing retry or content', () => {
    const query = queryResult({ isError: true, error: ApiError.forbidden() });
    render(<QueryState query={query}>Conteúdo da consulta</QueryState>);

    expect(screen.getByRole('status')).toHaveTextContent('Acesso negado');
    expect(screen.queryByRole('button', { name: 'Tentar novamente' })).not.toBeInTheDocument();
    expect(screen.queryByText('Conteúdo da consulta')).not.toBeInTheDocument();
  });

  it('keeps retry available after an error and renders the empty action after recovery', () => {
    const refetch = vi.fn();
    const query = queryResult({ isError: true, error: ApiError.server(), refetch });
    const { rerender } = render(<QueryState query={query}>Conteúdo da consulta</QueryState>);

    expect(screen.getByRole('status')).toHaveTextContent('Não foi possível carregar os dados');
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(refetch).toHaveBeenCalledOnce();

    rerender(
      <QueryState query={queryResult()} isEmpty emptyAction={<button type="button">Criar registro</button>}>
        Conteúdo da consulta
      </QueryState>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Sem dados para exibir');
    expect(screen.getByRole('button', { name: 'Criar registro' })).toBeInTheDocument();
  });
});
