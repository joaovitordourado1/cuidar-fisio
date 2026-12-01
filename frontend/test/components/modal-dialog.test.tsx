import React from 'react';
import { render, screen } from '@testing-library/react';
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
});
