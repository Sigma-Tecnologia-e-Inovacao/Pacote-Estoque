import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Perfil } from '../../api/generated';
import type { UsuarioLogadoDto } from '../../api/generated';
import { makeItem, makeLogado, makeResumo } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { ItensList } from './ItensList';

const api = vi.hoisted(() => ({
  itensApi: {
    itensControllerList: vi.fn(),
    itensControllerPreviaExclusao: vi.fn(),
    itensControllerRemove: vi.fn(),
    itemMovimentacoesControllerListarDoItem: vi.fn(),
  },
  categoriasApi: { categoriasControllerFindAll: vi.fn() },
  projetosApi: { projetosControllerFindAll: vi.fn() },
  movimentacoesApi: { movimentacoesControllerResumo: vi.fn() },
}));
vi.mock('../../api/client', () => api);

function Where() {
  const { pathname, search } = useLocation();
  return <output aria-label="local">{`${pathname}${search}`}</output>;
}

const page = (items: ReturnType<typeof makeItem>[]) => ({
  items,
  meta: { page: 1, pageSize: 20, totalItems: items.length, totalPages: 1 },
});

const renderLista = (
  route = '/itens',
  usuario: UsuarioLogadoDto = makeLogado(),
) =>
  renderWithProviders(
    <>
      <Routes>
        <Route path="/itens" element={<ItensList />} />
      </Routes>
      <Where />
    </>,
    { route, usuario },
  );

const local = () => screen.getByLabelText('local').textContent;

const abrirMenuDe = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByText('Resistor 10k 1/4W'));
  return screen.findByRole('menu');
};

describe('Lista de itens — excluir item (só Admin)', () => {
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
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([]);
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.movimentacoesApi.movimentacoesControllerResumo.mockResolvedValue(
      makeResumo(),
    );
    api.itensApi.itensControllerList.mockResolvedValue(
      page([
        makeItem({ id: 1, codigo: 'RES-10K', quantidade: 130 }),
        makeItem({
          id: 2,
          codigo: 'CAP-100N',
          descricao: 'Capacitor 100nF',
          quantidade: 500,
        }),
      ]),
    );
    api.itensApi.itensControllerPreviaExclusao.mockResolvedValue({
      codigo: 'RES-10K',
      descricao: 'Resistor 10k 1/4W',
      saldo: 130,
      unidade: 'UN',
      volume: 0,
      movimentacoes: 7,
      projetos: [],
      temImagem: false,
      temManual: false,
      bloqueado: false,
    });
    api.itensApi.itensControllerRemove.mockResolvedValue(undefined);
  });

  it('the row menu of an Admin offers "Excluir item", after the other four actions', async () => {
    const user = userEvent.setup();
    renderLista();

    const menu = await abrirMenuDe(user);

    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((opcao) => opcao.querySelector('.app-menu__label')?.textContent),
    ).toEqual([
      'Histórico',
      'Editar',
      'Entrada',
      'Saída',
      'Etiqueta',
      'Excluir item',
    ]);
  });

  it.each([
    ['Editor', Perfil.Editor],
    ['Visualizador', Perfil.Visualizador],
  ])('%s does not see "Excluir item"', async (_nome, perfil) => {
    const user = userEvent.setup();
    renderLista('/itens', makeLogado({ perfil }));

    await abrirMenuDe(user);

    expect(
      screen.queryByRole('menuitem', { name: /Excluir item/ }),
    ).not.toBeInTheDocument();
  });

  it('opens the confirmation for the clicked item, deletes it and stays on the list with the same filters', async () => {
    const user = userEvent.setup();
    renderLista('/itens?busca=RES&categoriaId=1');
    await abrirMenuDe(user);

    await user.click(screen.getByRole('menuitem', { name: /Excluir item/ }));

    const dialogo = await screen.findByRole('dialog', {
      name: 'Excluir item e histórico',
    });
    // The menu closed when the option was chosen.
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(api.itensApi.itensControllerPreviaExclusao).toHaveBeenCalledWith({
      id: 1,
    });
    expect(
      await within(dialogo).findByText(/Movimentações do histórico/),
    ).toHaveTextContent('apagadas: 7');

    await user.type(within(dialogo).getByRole('textbox'), 'RES-10K');
    const listagensAntes = api.itensApi.itensControllerList.mock.calls.length;
    await user.click(
      within(dialogo).getByRole('button', { name: 'Excluir definitivamente' }),
    );

    await waitFor(() =>
      expect(api.itensApi.itensControllerRemove).toHaveBeenCalledWith({
        id: 1,
      }),
    );
    expect(
      await screen.findByText(
        'Item RES-10K excluído, junto com o seu histórico.',
      ),
    ).toBeInTheDocument();
    // The dialog closed, the list was asked for again and the URL kept its filters.
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Excluir item e histórico' }),
      ).not.toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(
        api.itensApi.itensControllerList.mock.calls.length,
      ).toBeGreaterThan(listagensAntes),
    );
    expect(local()).toBe('/itens?busca=RES&categoriaId=1');
  });

  it('"Cancelar" closes the confirmation and nothing is deleted', async () => {
    const user = userEvent.setup();
    renderLista();
    await abrirMenuDe(user);
    await user.click(screen.getByRole('menuitem', { name: /Excluir item/ }));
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
  });
});
