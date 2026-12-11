import { fireEvent, render, screen } from '@testing-library/react';
import { createPortal } from 'react-dom';
import { Link, MemoryRouter, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { OrchestraCatalogCard } from '@/components/shared/OrchestraCatalogCard';

function Location() {
  return <output data-testid="location">{useLocation().pathname}</output>;
}

function setup(to: string | undefined = '/details', onAction = vi.fn()) {
  render(<MemoryRouter initialEntries={['/catalog']}>
    <OrchestraCatalogCard to={to === '' ? undefined : to}>
      <h2>Registro</h2><p>Descrição do registro</p>
      <button type="button" onClick={onAction}><span>Ação secundária</span></button>
      <Link to="/chat">Iniciar conversa</Link>
      <div data-card-independent><span>Área independente</span></div>
      {createPortal(<span data-testid="portal">Menu externo</span>, document.body)}
    </OrchestraCatalogCard>
    <Location />
  </MemoryRouter>);
  return onAction;
}
const location = () => screen.getByTestId('location').textContent;

describe('OrchestraCatalogCard', () => {
  it('navigates from the body', () => {
    setup(); fireEvent.click(screen.getByText('Descrição do registro')); expect(location()).toBe('/details');
  });
  it('preserves an independent native link', () => {
    setup(); fireEvent.click(screen.getByRole('link', { name: 'Iniciar conversa' })); expect(location()).toBe('/chat');
  });
  it('does not navigate when clicking a secondary action or its icon/text', () => {
    const action = setup(); fireEvent.click(screen.getByText('Ação secundária')); expect(action).toHaveBeenCalledOnce(); expect(location()).toBe('/catalog');
  });
  it('does not navigate from a React portal', () => {
    setup(); fireEvent.click(screen.getByTestId('portal')); expect(location()).toBe('/catalog');
  });
  it('does not navigate from an explicitly independent region', () => {
    setup(); fireEvent.click(screen.getByText('Área independente')); expect(location()).toBe('/catalog');
  });
  it('does not navigate a card without a destination', () => {
    setup(''); fireEvent.click(screen.getByText('Descrição do registro')); expect(location()).toBe('/catalog');
  });
  it('does not hijack modifier clicks on the body', () => {
    setup(); fireEvent.click(screen.getByText('Descrição do registro'), { ctrlKey: true }); expect(location()).toBe('/catalog');
  });
});
