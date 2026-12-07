import { fireEvent, render, screen, within } from '@testing-library/react';
import { Clock } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import { FilterTabs } from './FilterTabs';

const items = [
  { value: 'all', label: 'Todas', count: 7 },
  { value: 'recent', label: 'Recentes', icon: Clock },
  { value: 'archived', label: 'Arquivadas', count: 0 },
  { value: 'paused', label: 'Pausadas', disabled: true },
] as const;

type FilterValue = typeof items[number]['value'];
const groupLabel = 'Filtrar bases por estado';

describe('FilterTabs', () => {
  it('renderiza as opções em um grupo identificado e aceita uma descrição acessível', () => {
    render(
      <>
        <FilterTabs
          items={items}
          value="all"
          onChange={vi.fn()}
          ariaLabel={groupLabel}
          ariaDescribedBy="scope"
          className="custom-filter-group"
        />
        <p id="scope">Contagens dos registros carregados</p>
      </>,
    );

    const group = screen.getByRole('group', { name: groupLabel });
    expect(group).toHaveAccessibleDescription('Contagens dos registros carregados');
    expect(group).toHaveClass('custom-filter-group');
    const buttons = within(group).getAllByRole('button');
    expect(buttons).toHaveLength(4);
    expect(buttons[0]).toHaveAccessibleName('Todas 7');
    expect(buttons[1]).toHaveAccessibleName('Recentes');
    expect(buttons[2]).toHaveAccessibleName('Arquivadas 0');
    expect(buttons[3]).toHaveAccessibleName('Pausadas');
  });

  it('emite a opção escolhida e reflete a seleção somente quando o valor recebido muda', () => {
    const onChange = vi.fn<(value: FilterValue) => void>();
    const { rerender } = render(<FilterTabs items={items} value="all" onChange={onChange} ariaLabel={groupLabel} />);
    const all = screen.getByRole('button', { name: 'Todas 7', pressed: true });
    const recent = screen.getByRole('button', { name: 'Recentes', pressed: false });

    fireEvent.click(recent);
    expect(onChange).toHaveBeenCalledExactlyOnceWith('recent');
    expect(all).toHaveAttribute('aria-pressed', 'true');
    expect(recent).toHaveAttribute('aria-pressed', 'false');

    rerender(<FilterTabs items={items} value="recent" onChange={onChange} ariaLabel={groupLabel} />);
    expect(all).toHaveAttribute('aria-pressed', 'false');
    expect(recent).toHaveAttribute('aria-pressed', 'true');
    expect(onChange).toHaveBeenCalledOnce();
  });

  it('permite um valor selecionado externamente que não pertence ao grupo atual', () => {
    render(<FilterTabs<FilterValue> items={[items[0], items[1]]} value="archived" onChange={vi.fn()} ariaLabel={groupLabel} />);

    const group = screen.getByRole('group', { name: groupLabel });
    expect(within(group).queryByRole('button', { pressed: true })).not.toBeInTheDocument();
    expect(within(group).getAllByRole('button', { pressed: false })).toHaveLength(2);
  });

  it('renderiza ícones decorativos e contadores somente quando fornecidos, incluindo zero', () => {
    render(<FilterTabs items={items} value="all" onChange={vi.fn()} ariaLabel={groupLabel} />);

    const all = screen.getByRole('button', { name: 'Todas 7' });
    const recent = screen.getByRole('button', { name: 'Recentes' });
    const archived = screen.getByRole('button', { name: 'Arquivadas 0' });
    expect(recent.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(all.querySelector('svg')).not.toBeInTheDocument();
    expect(within(all).getByText('7')).toBeVisible();
    expect(within(archived).getByText('0')).toBeVisible();
    expect(recent).toHaveTextContent(/^Recentes$/);
  });

  it('impede seleção e foco em uma opção desabilitada', () => {
    const onChange = vi.fn();
    render(<FilterTabs items={items} value="all" onChange={onChange} ariaLabel={groupLabel} />);
    const paused = screen.getByRole('button', { name: 'Pausadas' });

    expect(paused).toBeDisabled();
    paused.focus();
    expect(paused).not.toHaveFocus();
    fireEvent.click(paused);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('mantém botões nativos na ordem de foco e permite o teclado padrão do navegador', () => {
    render(<FilterTabs items={items} value="all" onChange={vi.fn()} ariaLabel={groupLabel} />);

    const all = screen.getByRole('button', { name: 'Todas 7' });
    const recent = screen.getByRole('button', { name: 'Recentes' });
    expect(all).toBeInstanceOf(HTMLButtonElement);
    expect(all).toHaveAttribute('type', 'button');
    expect(all.tabIndex).toBe(0);
    expect(recent.tabIndex).toBe(0);
    recent.focus();
    expect(recent).toHaveFocus();

    // O JSDOM sinaliza o cancelamento do evento, mas não executa os efeitos nativos do teclado.
    expect(fireEvent.keyDown(recent, { key: 'Tab' })).toBe(true);
    expect(fireEvent.keyDown(recent, { key: 'Tab', shiftKey: true })).toBe(true);
    expect(fireEvent.keyDown(recent, { key: 'Enter' })).toBe(true);
    expect(fireEvent.keyDown(recent, { key: ' ', code: 'Space' })).toBe(true);
    expect(fireEvent.keyUp(recent, { key: ' ', code: 'Space' })).toBe(true);
  });
});
