import {
  render,
  screen,
  fireEvent,
  within,
  waitFor,
} from '@testing-library/react';

import {
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { BookOpen } from 'lucide-react';

import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';

import {
  OrchestraDialog,
  OrchestraDialogHeader,
  OrchestraDialogBody,
  OrchestraDialogFooter,
  OrchestraDialogNotice,
} from './OrchestraDialog';


function DialogFixture() {
  return (
    <Dialog>
      <DialogTrigger>
        Abrir modal
      </DialogTrigger>

      <OrchestraDialog dialogSize="md">
        <OrchestraDialogHeader
          title="Nova Base de Conhecimento"
          description="Configure a base no catálogo."
          icon={<BookOpen />}
        />

        <OrchestraDialogBody>
          <label htmlFor="dialog-test-name">
            Nome da Base
          </label>

          <input id="dialog-test-name" />

          <OrchestraDialogNotice>
            Informação complementar.
          </OrchestraDialogNotice>
        </OrchestraDialogBody>

        <OrchestraDialogFooter>
          <button type="button">
            Cancelar
          </button>

          <button type="button" disabled>
            Criar Base
          </button>
        </OrchestraDialogFooter>
      </OrchestraDialog>
    </Dialog>
  );
}


describe('OrchestraDialog', () => {
  it('apresenta estrutura e nome acessível', () => {
    render(<DialogFixture />);

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Abrir modal',
      }),
    );

    const dialog = screen.getByRole('dialog', {
      name: 'Nova Base de Conhecimento',
    });

    expect(dialog).toHaveClass(
      'orchestra-dialog-content',
      'orchestra-dialog--md',
    );

    expect(
      within(dialog).getByText(
        'Configure a base no catálogo.',
      ),
    ).toBeInTheDocument();

    expect(
      within(dialog).getByLabelText('Nome da Base'),
    ).toBeInTheDocument();

    expect(
      within(dialog).getByText(
        'Informação complementar.',
      ),
    ).toBeInTheDocument();

    expect(
      dialog.querySelector('.orchestra-dialog-header'),
    ).toBeInTheDocument();

    expect(
      dialog.querySelector('.orchestra-dialog-body'),
    ).toBeInTheDocument();

    expect(
      dialog.querySelector('.orchestra-dialog-footer'),
    ).toBeInTheDocument();
  });

  it('preserva ações desabilitadas e callbacks', () => {
    const onSave = vi.fn();

    render(
      <Dialog open>
        <OrchestraDialog>
          <OrchestraDialogHeader
            title="Formulário"
            description="Descrição do formulário"
          />

          <OrchestraDialogBody>
            Conteúdo
          </OrchestraDialogBody>

          <OrchestraDialogFooter>
            <button
              type="button"
              disabled
              onClick={onSave}
            >
              Salvar
            </button>
          </OrchestraDialogFooter>
        </OrchestraDialog>
      </Dialog>,
    );

    const save = screen.getByRole('button', {
      name: 'Salvar',
    });

    expect(save).toBeDisabled();

    fireEvent.click(save);

    expect(onSave).not.toHaveBeenCalled();
  });

  it('fecha pelo botão em português', () => {
    render(<DialogFixture />);

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Abrir modal',
      }),
    );

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Fechar',
      }),
    );

    expect(
      screen.queryByRole('dialog'),
    ).not.toBeInTheDocument();
  });

  it('permite fechar por Escape e restaurar o foco', async () => {
    render(<DialogFixture />);

    const trigger = screen.getByRole('button', {
      name: 'Abrir modal',
    });

    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog');

    fireEvent.keyDown(dialog, {
      key: 'Escape',
      code: 'Escape',
    });

    await waitFor(() => {
      expect(
        screen.queryByRole('dialog'),
      ).not.toBeInTheDocument();

      expect(trigger).toHaveFocus();
    });
  });

  it.each(['sm', 'md', 'lg', 'xl'] as const)(
    'suporta a variante de tamanho %s',
    dialogSize => {
      render(
        <Dialog open>
          <OrchestraDialog dialogSize={dialogSize}>
            <OrchestraDialogHeader
              title="Modal de teste"
              description="Descrição"
            />
          </OrchestraDialog>
        </Dialog>,
      );

      expect(
        screen.getByRole('dialog'),
      ).toHaveClass(
        `orchestra-dialog--${dialogSize}`,
      );
    },
  );

  it('preserva a primitiva legada', () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>
            Modal legado
          </DialogTitle>

          <DialogDescription>
            Descrição original
          </DialogDescription>
        </DialogContent>
      </Dialog>,
    );

    const dialog = screen.getByRole('dialog', {
      name: 'Modal legado',
    });

    expect(dialog).not.toHaveClass(
      'orchestra-dialog-content',
    );

    expect(
      within(dialog).getByRole('button', {
        name: 'Close',
      }),
    ).toBeInTheDocument();

    expect(
      document.querySelector(
        '.orchestra-dialog-overlay',
      ),
    ).not.toBeInTheDocument();
  });
});
