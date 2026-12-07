import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { StatusBadge } from './StatusBadge';

describe('StatusBadge', () => {
  afterEach(cleanup);

  it.each([
    ['completed', 'Concluído'],
    ['completed_placeholder', 'Preparação concluída'],
    ['indexed_placeholder', 'Preparado para indexação'],
    ['error', 'Erro'],
    ['failed', 'Falha'],
    ['cancelled', 'Cancelado'],
    ['expired', 'Expirado'],
    ['custom_status', 'custom_status'],
    ['constructor', 'constructor'],
  ])('renders a text label for %s', (status, label) => {
    render(<StatusBadge status={status} />);

    expect(screen.getByText(label)).toBeVisible();
  });
});
