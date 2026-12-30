import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ArquivoField } from './ArquivoField';
import type { AcaoArquivo } from './ArquivoField';

const mudancas = vi.fn();

/** The field the way the form uses it: the pending action lives in the parent. */
function Campo() {
  const [acao, setAcao] = useState<AcaoArquivo>(null);
  return (
    <ArquivoField
      tipo="imagem"
      atual={null}
      acao={acao}
      onChange={proxima => {
        mudancas(proxima);
        setAcao(proxima);
      }}
    />
  );
}

const arquivo = (nome: string, tipo: string) =>
  new File([new Uint8Array(10)], nome, { type: tipo });

describe('ArquivoField: arquivo recusado', () => {
  beforeEach(() => {
    mudancas.mockReset();
    URL.createObjectURL = vi.fn(() => 'blob:previa');
    URL.revokeObjectURL = vi.fn();
  });

  it('a valid file is pending: "Será enviado ao salvar"', async () => {
    const user = userEvent.setup({ applyAccept: false });
    render(<Campo />);

    await user.upload(
      screen.getByLabelText('Arquivo: Imagem'),
      arquivo('foto.png', 'image/png'),
    );

    expect(screen.getByText('foto.png')).toBeInTheDocument();
    expect(screen.getByText('Será enviado ao salvar.')).toBeInTheDocument();
  });

  it('a refused file shows only the error: nothing pending, no "Será enviado"', async () => {
    const user = userEvent.setup({ applyAccept: false });
    render(<Campo />);

    await user.upload(
      screen.getByLabelText('Arquivo: Imagem'),
      arquivo('animacao.gif', 'image/gif'),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Formato não aceito',
    );
    expect(
      screen.queryByText('Será enviado ao salvar.'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('animacao.gif')).not.toBeInTheDocument();
    expect(mudancas).not.toHaveBeenCalled();
  });

  it('a refused file after a valid one drops the pending one (onChange(null)): only the error is shown', async () => {
    const user = userEvent.setup({ applyAccept: false });
    render(<Campo />);
    const entrada = screen.getByLabelText('Arquivo: Imagem');
    await user.upload(entrada, arquivo('foto.png', 'image/png'));
    expect(screen.getByText('Será enviado ao salvar.')).toBeInTheDocument();

    await user.upload(entrada, arquivo('animacao.gif', 'image/gif'));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Formato não aceito',
    );
    expect(mudancas).toHaveBeenLastCalledWith(null);
    expect(
      screen.queryByText('Será enviado ao salvar.'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('foto.png')).not.toBeInTheDocument();
  });
});
