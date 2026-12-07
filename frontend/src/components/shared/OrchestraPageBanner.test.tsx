import { fireEvent, render, screen, within } from '@testing-library/react';
import { Bot } from 'lucide-react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { Breadcrumbs } from './Breadcrumbs';
import { OrchestraPageBanner } from './OrchestraPageBanner';

describe('OrchestraPageBanner', () => {
  it('renders a named banner with its heading, actions, breadcrumbs and search slot', () => {
    const create = vi.fn();

    render(
      <MemoryRouter initialEntries={['/assistants']}>
        <OrchestraPageBanner
          title="Assistentes"
          subtitle="Gerencie o catálogo de IA."
          introduction="Selecione um assistente para começar."
          icon={Bot}
          breadcrumbs={<Breadcrumbs />}
          primaryAction={<button type="button" onClick={create}>Criar assistente</button>}
          secondaryActions={<button type="button">Exportar</button>}
          toolbar={<input type="search" aria-label="Buscar assistentes" />}
        />
      </MemoryRouter>,
    );

    const banner = within(screen.getByRole('region', { name: 'Assistentes' }));
    expect(banner.getByRole('heading', { name: 'Assistentes', level: 1 })).toBeInTheDocument();
    expect(banner.getByText('Gerencie o catálogo de IA.')).toBeInTheDocument();
    expect(banner.getByText('Selecione um assistente para começar.')).toBeInTheDocument();
    const breadcrumbs = within(banner.getByRole('navigation', { name: 'Breadcrumb' }));
    expect(breadcrumbs.getByText('Assistentes')).toHaveAttribute('aria-current', 'page');
    expect(banner.getByRole('button', { name: 'Exportar' })).toBeInTheDocument();
    expect(banner.getByRole('searchbox', { name: 'Buscar assistentes' })).toBeInTheDocument();

    fireEvent.click(banner.getByRole('button', { name: 'Criar assistente' }));
    expect(create).toHaveBeenCalledOnce();
  });

  it('supports compact banners with no decoration or a decorative illustration', () => {
    const { rerender } = render(
      <OrchestraPageBanner title="Detalhes" size="compact" decoration="none" />,
    );
    const banner = screen.getByRole('region', { name: 'Detalhes' });

    expect(banner).toHaveClass('orchestra-page-banner--compact');
    expect(banner.querySelector('.orchestra-banner-decoration')).toBeNull();

    rerender(
      <OrchestraPageBanner
        title="Detalhes"
        size="compact"
        decoration={<svg role="img" aria-label="Ilustração" />}
      />,
    );

    expect(banner.querySelector('.orchestra-banner-decoration')).toHaveAttribute('aria-hidden', 'true');
    expect(within(banner).queryByRole('img')).not.toBeInTheDocument();
  });

  it('preserves the original child layout and explicit label reference', () => {
    render(
      <OrchestraPageBanner labelledBy="legacy-heading">
        <div className="orchestra-banner-heading">
          <h1 id="legacy-heading">Cabeçalho existente</h1>
        </div>
        <button type="button" className="orchestra-banner-toolbar">Filtrar</button>
      </OrchestraPageBanner>,
    );

    const banner = screen.getByRole('region', { name: 'Cabeçalho existente' });
    expect(banner).toHaveAttribute('aria-labelledby', 'legacy-heading');
    expect(banner.querySelector('.orchestra-banner-wave')).toHaveAttribute('aria-hidden', 'true');
    expect(within(banner).getByRole('button', { name: 'Filtrar' })).toBeInTheDocument();
  });
});
