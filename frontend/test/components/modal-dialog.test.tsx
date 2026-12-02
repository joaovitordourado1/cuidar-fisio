import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ModalDialog } from '../../src/components/ui/ModalDialog';

describe('ModalDialog', () => {
  it('permite fechar uma janela pelo teclado', async () => {
    const close = vi.fn();
    const user = userEvent.setup();
    render(<ModalDialog title="Ficha do paciente" onClose={close}>Conteúdo</ModalDialog>);

    expect(screen.getByRole('dialog', { name: 'Ficha do paciente' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(close).toHaveBeenCalledOnce();
  });

  it('permite fechar a janela pelo botão identificado', async () => {
    const close = vi.fn();
    const user = userEvent.setup();
    render(<ModalDialog title="Ficha do paciente" onClose={close}>Conteúdo</ModalDialog>);

    await user.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(close).toHaveBeenCalledOnce();
  });

  it('mantém foco no diálogo e o devolve ao controle de origem', async () => {
    const user = userEvent.setup();
    function Example() {
      const [open, setOpen] = useState(false);
      return <><button onClick={() => setOpen(true)}>Abrir ficha</button>{open && (
        <ModalDialog title="Ficha" onClose={() => setOpen(false)} actions={(requestClose) => <button onClick={requestClose}>Cancelar</button>}>
          <label htmlFor="example-name">Nome</label><input id="example-name" />
        </ModalDialog>
      )}</>;
    }
    render(<Example />);
    const opener = screen.getByRole('button', { name: 'Abrir ficha' });
    await user.click(opener);
    expect(screen.getByLabelText('Nome')).toHaveFocus();
    screen.getByRole('button', { name: 'Cancelar' }).focus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Fechar' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('pede confirmação antes de descartar e mantém a edição ao cancelar', async () => {
    const close = vi.fn();
    const user = userEvent.setup();
    render(<ModalDialog title="Ficha" onClose={close} dirty actions={(requestClose) => <button onClick={requestClose}>Cancelar</button>}>
      <label htmlFor="draft">Nome</label><input id="draft" defaultValue="Nome fictício" />
    </ModalDialog>);
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('alertdialog', { name: 'Descartar alterações?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continuar editando' })).toHaveFocus();
    expect(close).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Continuar editando' }));
    expect(screen.getByLabelText('Nome')).toHaveValue('Nome fictício');
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Descartar alterações' }));
    expect(close).toHaveBeenCalledOnce();
  });

  it('confirma antes de descartar uma alteração sem fechar o diálogo', async () => {
    const close = vi.fn();
    const discard = vi.fn();
    const user = userEvent.setup();
    render(<ModalDialog title="Ficha" onClose={close} dirty actions={(_, requestDiscard) => <button onClick={() => requestDiscard(discard)}>Cancelar correção</button>}>Conteúdo</ModalDialog>);
    await user.click(screen.getByRole('button', { name: 'Cancelar correção' }));
    expect(discard).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Descartar alterações' }));
    expect(discard).toHaveBeenCalledOnce();
    expect(close).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Ficha' })).toBeInTheDocument();
  });

  it('não fecha por botão, teclado ou fundo enquanto salva', async () => {
    const close = vi.fn();
    const user = userEvent.setup();
    const { container } = render(<ModalDialog title="Ficha" onClose={close} dirty busy actions={(requestClose) => <button onClick={requestClose}>Cancelar</button>}>Conteúdo</ModalDialog>);
    expect(screen.getByRole('button', { name: 'Fechar' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    await user.keyboard('{Escape}');
    fireEvent.click(container.querySelector('.overlay')!);
    expect(close).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('libera o teclado quando o diálogo fica oculto pela reautenticação', async () => {
    const close = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(<><button>Entrar novamente</button><div><ModalDialog title="Ficha" onClose={close}><input aria-label="Conteúdo" /></ModalDialog></div></>);
    rerender(<><button>Entrar novamente</button><div hidden><ModalDialog title="Ficha" onClose={close}><input aria-label="Conteúdo" /></ModalDialog></div></>);
    const loginButton = screen.getByRole('button', { name: 'Entrar novamente' });
    loginButton.focus();
    expect(loginButton).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(close).not.toHaveBeenCalled();
  });
});
