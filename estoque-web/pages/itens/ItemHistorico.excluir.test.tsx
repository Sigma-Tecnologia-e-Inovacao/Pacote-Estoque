import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Perfil } from '../../api/generated';
import type { UsuarioLogadoDto } from '../../api/generated';
import { makeItem, makeLogado } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { ItemHistorico } from './ItemHistorico';

const api = vi.hoisted(() => ({
  itensApi: {
    itensControllerFindById: vi.fn(),
    itemMovimentacoesControllerListarDoItem: vi.fn(),
    itensControllerPreviaExclusao: vi.fn(),
    itensControllerRemove: vi.fn(),
  },
}));
vi.mock('../../api/client', () => api);

function Where() {
  const { pathname, search } = useLocation();
  return <output aria-label="local">{`${pathname}${search}`}</output>;
}

const local = () => screen.getByLabelText('local').textContent;

/** The history opened from the list (so there is a screen to go back to), or directly. */
const renderDetalhe = (
  usuario: UsuarioLogadoDto = makeLogado(),
  route = '/itens/1/historico',
) =>
  renderWithProviders(
    <>
      <Routes>
        <Route
          path="/itens"
          element={<Link to="/itens/1/historico">abrir o histórico</Link>}
        />
        <Route path="/itens/:id/historico" element={<ItemHistorico />} />
      </Routes>
      <Where />
    </>,
    { route, usuario },
  );

describe('Detalhe do item — excluir item (só Admin)', () => {
  beforeAll(() => {
    // jsdom has no modal <dialog>: the polyfill only toggles `open`.
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute('open');
    };
  });

  beforeEach(() => {
    vi.resetAllMocks();
    api.itensApi.itensControllerFindById.mockResolvedValue(makeItem());
    api.itensApi.itemMovimentacoesControllerListarDoItem.mockResolvedValue({
      items: [],
      meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
    });
    api.itensApi.itensControllerPreviaExclusao.mockResolvedValue({
      codigo: 'RES-10K',
      descricao: 'Resistor 10k 1/4W',
      saldo: 0,
      unidade: 'UN',
      volume: 0,
      movimentacoes: 0,
      projetos: [],
      temImagem: false,
      temManual: false,
      bloqueado: false,
    });
    api.itensApi.itensControllerRemove.mockResolvedValue(undefined);
  });

  it('an Admin sees the "Excluir item" button', async () => {
    renderDetalhe();

    expect(
      await screen.findByRole('button', { name: 'Excluir item' }),
    ).toBeInTheDocument();
  });

  it.each([
    ['Editor', Perfil.Editor],
    ['Visualizador', Perfil.Visualizador],
  ])('%s does not see the "Excluir item" button', async (_nome, perfil) => {
    renderDetalhe(makeLogado({ perfil }));
    await screen.findByText('Resistor 10k 1/4W');

    expect(
      screen.queryByRole('button', { name: 'Excluir item' }),
    ).not.toBeInTheDocument();
  });

  it('asks for confirmation, deletes and goes back to the screen the user came from, with its filters', async () => {
    const user = userEvent.setup();
    renderDetalhe(makeLogado(), '/itens?busca=RES&page=2');
    await user.click(await screen.findByText('abrir o histórico'));
    expect(local()).toBe('/itens/1/historico');

    await user.click(
      await screen.findByRole('button', { name: 'Excluir item' }),
    );
    const dialogo = await screen.findByRole('dialog', {
      name: 'Excluir item e histórico',
    });
    expect(api.itensApi.itensControllerPreviaExclusao).toHaveBeenCalledWith({
      id: 1,
    });
    await user.type(await within(dialogo).findByRole('textbox'), 'RES-10K');
    await user.click(
      within(dialogo).getByRole('button', { name: 'Excluir definitivamente' }),
    );

    await waitFor(() =>
      expect(api.itensApi.itensControllerRemove).toHaveBeenCalledWith({
        id: 1,
      }),
    );
    await waitFor(() => expect(local()).toBe('/itens?busca=RES&page=2'));
    expect(
      await screen.findByText(
        'Item RES-10K excluído, junto com o seu histórico.',
      ),
    ).toBeInTheDocument();
  });

  it('opened directly (no screen to go back to), it goes to the item list', async () => {
    const user = userEvent.setup();
    renderDetalhe();
    await user.click(
      await screen.findByRole('button', { name: 'Excluir item' }),
    );
    const dialogo = await screen.findByRole('dialog', {
      name: 'Excluir item e histórico',
    });
    await user.type(await within(dialogo).findByRole('textbox'), 'RES-10K');

    await user.click(
      within(dialogo).getByRole('button', { name: 'Excluir definitivamente' }),
    );

    await waitFor(() => expect(local()).toBe('/itens'));
  });

  it('"Cancelar" keeps the user on the history, with nothing deleted', async () => {
    const user = userEvent.setup();
    renderDetalhe();
    await user.click(
      await screen.findByRole('button', { name: 'Excluir item' }),
    );
    const dialogo = await screen.findByRole('dialog', {
      name: 'Excluir item e histórico',
    });

    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));

    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Excluir item e histórico' }),
      ).not.toBeInTheDocument(),
    );
    expect(api.itensApi.itensControllerRemove).not.toHaveBeenCalled();
    expect(local()).toBe('/itens/1/historico');
  });
});
