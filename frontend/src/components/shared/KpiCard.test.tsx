import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Activity } from 'lucide-react';

import { KpiCard } from './KpiCard';

describe('KpiCard', () => {
  it('formata valores numericos em pt-BR', () => {
    render(
      <KpiCard
        label="Execuções"
        value={12345.8}
      />,
    );

    expect(
      screen.getByText('12.345,8'),
    ).toBeInTheDocument();
  });

  it('preserva valores textuais e unidades existentes', () => {
    render(
      <KpiCard
        label="Latência média"
        value="1.748,8 ms"
      />,
    );

    expect(
      screen.getByText('1.748,8 ms'),
    ).toBeInTheDocument();
  });

  it('mantem o indicador com icone e variacao percentual', () => {
    render(
      <KpiCard
        label="Conversas"
        value={120}
        change={2.5}
        trend="up"
        icon={<Activity />}
      />,
    );

    const label = screen.getByText('Conversas');

    expect(
      label.parentElement?.parentElement,
    ).toHaveClass('flex-row-reverse');

    expect(
      screen.getByText('+2,5% vs período anterior'),
    ).toBeInTheDocument();

    expect(
      screen.getByText('120'),
    ).toBeInTheDocument();
  });
});
