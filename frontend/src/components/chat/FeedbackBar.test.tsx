import {
  render,
  screen,
  fireEvent,
  within,
} from '@testing-library/react';

import {
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { FeedbackBar } from './FeedbackBar';

function openFeedback() {
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Resposta com problemas',
    }),
  );

  return screen.getByRole('dialog', {
    name: 'Conte mais sobre a resposta',
  });
}

describe('FeedbackBar dialog', () => {
  it('preserva o feedback positivo imediato', () => {
    const onChange = vi.fn();

    render(<FeedbackBar onChange={onChange} />);

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Resposta útil',
      }),
    );

    expect(onChange).toHaveBeenCalledTimes(1);

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'positive',
      }),
    );

    expect(
      screen.queryByRole('dialog'),
    ).not.toBeInTheDocument();
  });

  it('permite selecionar múltiplos motivos', () => {
    const onChange = vi.fn();

    render(<FeedbackBar onChange={onChange} />);

    const dialog = openFeedback();

    const incomplete = within(dialog).getByRole(
      'button',
      { name: 'Resposta incompleta' },
    );

    const source = within(dialog).getByRole(
      'button',
      { name: 'Fonte incorreta' },
    );

    fireEvent.click(incomplete);
    fireEvent.click(source);

    expect(incomplete).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    expect(source).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    fireEvent.change(
      within(dialog).getByRole('textbox', {
        name: 'Comentário opcional',
      }),
      {
        target: {
          value: 'Revisar a fonte utilizada.',
        },
      },
    );

    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(
      within(dialog).getByRole('button', {
        name: 'Enviar feedback',
      }),
    );

    expect(onChange).toHaveBeenCalledTimes(1);

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'negative',
        reasons: ['incomplete', 'wrong_source'],
        comment: 'Revisar a fonte utilizada.',
      }),
    );
  });

  it('cancela sem enviar feedback', () => {
    const onChange = vi.fn();

    render(<FeedbackBar onChange={onChange} />);

    const dialog = openFeedback();

    fireEvent.click(
      within(dialog).getByRole('button', {
        name: 'Cancelar',
      }),
    );

    expect(onChange).not.toHaveBeenCalled();

    expect(
      screen.queryByRole('dialog'),
    ).not.toBeInTheDocument();
  });
});
