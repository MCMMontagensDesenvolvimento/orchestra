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

import { Archive } from 'lucide-react';

import { Dialog } from '@/components/ui/dialog';
import { OrchestraConfirmDialog } from './OrchestraDialog';


describe('OrchestraConfirmDialog', () => {
  it('apresenta uma confirmação compacta e acessível', () => {
    render(
      <Dialog open>
        <OrchestraConfirmDialog
          title="Arquivar Documento"
          description="O histórico será preservado."
          icon={<Archive />}
          tone="danger"
        >
          <button type="button">Cancelar</button>
          <button type="button">Arquivar</button>
        </OrchestraConfirmDialog>
      </Dialog>,
    );

    const dialog = screen.getByRole('dialog', {
      name: 'Arquivar Documento',
    });

    expect(dialog).toHaveClass(
      'orchestra-dialog--sm',
      'orchestra-confirm-dialog--danger',
    );

    expect(
      dialog,
    ).toHaveAccessibleDescription(
      'O histórico será preservado.',
    );

    expect(
      within(dialog).getByRole('button', {
        name: 'Cancelar',
      }),
    ).toBeInTheDocument();
  });

  it('preserva os callbacks e a confirmação explícita', () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();

    render(
      <Dialog open>
        <OrchestraConfirmDialog
          title="Confirmar operação"
          description="Confirme antes de continuar."
        >
          <button type="button" onClick={onCancel}>
            Cancelar
          </button>

          <button type="button" onClick={onConfirm}>
            Confirmar
          </button>
        </OrchestraConfirmDialog>
      </Dialog>,
    );

    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Cancelar',
      }),
    );

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Confirmar',
      }),
    );

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('mantém a confirmação bloqueada durante processamento', () => {
    const onConfirm = vi.fn();

    render(
      <Dialog open>
        <OrchestraConfirmDialog
          title="Arquivar base"
          description="Confirmação de arquivamento."
          tone="danger"
        >
          <button
            type="button"
            disabled
            onClick={onConfirm}
          >
            Arquivar
          </button>
        </OrchestraConfirmDialog>
      </Dialog>,
    );

    const button = screen.getByRole('button', {
      name: 'Arquivar',
    });

    expect(button).toBeDisabled();

    fireEvent.click(button);

    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('utiliza a variante neutra por padrão', () => {
    render(
      <Dialog open>
        <OrchestraConfirmDialog
          title="Confirmar operação"
          description="Descrição"
        >
          <button type="button">Cancelar</button>
        </OrchestraConfirmDialog>
      </Dialog>,
    );

    expect(
      screen.getByRole('dialog'),
    ).toHaveClass(
      'orchestra-confirm-dialog--neutral',
    );
  });
});
