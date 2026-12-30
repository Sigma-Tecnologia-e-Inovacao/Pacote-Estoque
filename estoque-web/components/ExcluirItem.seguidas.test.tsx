import { useState } from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PreviaExclusaoResponseDto } from '../api/generated';
import { httpError } from '../test/fixtures';
import { renderWithProviders } from '../test/render';
import { ExcluirItem } from './ExcluirItem';

const api = vi.hoisted(() => ({
  itensApi: {
    itensControllerPreviaExclusao: vi.fn(),
    itensControllerRemove: vi.fn(),
    itemMovimentacoesControllerListarDoItem: vi.fn(),
  },
}));
vi.mock('../api/client', () => api);

const ITENS = [
  { id: 1, codigo: 'QA-A', descricao: 'Item A' },
  { id: 2, codigo: 'QA-B', descricao: 'Item B' },
];

const makePrevia = (): PreviaExclusaoResponseDto => ({
  codigo: 'QA',
  descricao: 'Item',
  saldo: 0,
  unidade: 'UN',
  volume: 0,
  movimentacoes: 0,
  projetos: [],
  temImagem: false,
  temManual: false,
  bloqueado: false,
});

/** Like the list: ONE dialog component, the item to delete changes. */
function Lista() {
  const [aberto, setAberto] = useState<(typeof ITENS)[number] | null>(null);
  const [excluidos, setExcluidos] = useState<number[]>([]);
  return (
    <>
      {ITENS.filter(item => !excluidos.includes(item.id)).map(item => (
        <button key={item.id} type="button" onClick={() => setAberto(item)}>
          Excluir {item.codigo}
        </button>
      ))}
      <ExcluirItem
        item={aberto}
        onClose={() => setAberto(null)}
        onExcluido={() => {
          setExcluidos(atual => [...atual, aberto!.id]);
          setAberto(null);
        }}
      />
    </>
  );
}

const dialogo = () =>
  screen.findByRole('dialog', { name: 'Excluir item e histórico' });

const confirmar = async (
  user: ReturnType<typeof userEvent.setup>,
  codigo: string,
) => {
  const caixa = await dialogo();
  await user.type(await within(caixa).findByRole('textbox'), codigo);
  return within(caixa).getByRole('button', {
    name: 'Excluir definitivamente',
  });
};

describe('Exclusão de itens em sequência, sem recarregar a página', () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute('open');
    };
  });

  beforeEach(() => {
    vi.resetAllMocks();
    api.itensApi.itensControllerPreviaExclusao.mockResolvedValue(makePrevia());
    api.itensApi.itensControllerRemove.mockResolvedValue(undefined);
  });

  it('depois de excluir um item, o botão do próximo continua liberado', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Lista />);

    await user.click(screen.getByRole('button', { name: 'Excluir QA-A' }));
    await user.click(await confirmar(user, 'QA-A'));
    await waitFor(() =>
      expect(api.itensApi.itensControllerRemove).toHaveBeenCalledTimes(1),
    );

    await user.click(
      await screen.findByRole('button', { name: 'Excluir QA-B' }),
    );
    const botao = await confirmar(user, 'QA-B');

    expect(botao).toBeEnabled();
    await user.click(botao);
    await waitFor(() =>
      expect(api.itensApi.itensControllerRemove).toHaveBeenCalledTimes(2),
    );
    expect(api.itensApi.itensControllerRemove).toHaveBeenLastCalledWith({
      id: 2,
    });
  });

  it('o erro de uma tentativa que falhou não aparece no próximo item', async () => {
    const user = userEvent.setup();
    api.itensApi.itensControllerRemove.mockRejectedValueOnce(
      httpError(500, { statusCode: 500, message: 'Falha de teste' }),
    );
    renderWithProviders(<Lista />);

    await user.click(screen.getByRole('button', { name: 'Excluir QA-A' }));
    await user.click(await confirmar(user, 'QA-A'));
    expect(await screen.findByText(/Nada foi apagado/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    await user.click(screen.getByRole('button', { name: 'Excluir QA-B' }));
    await dialogo();

    expect(screen.queryByText(/Nada foi apagado/)).not.toBeInTheDocument();
  });
});
