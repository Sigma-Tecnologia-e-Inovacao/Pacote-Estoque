import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Perfil, StatusItem } from '../../api/generated';
import {
  httpError,
  makeItem,
  makeLogado,
  makeMovimentacao,
} from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { Gerenciamento } from './Gerenciamento';

const api = vi.hoisted(() => ({
  projetosApi: {
    projetosControllerFindAll: vi.fn(),
    projetoItensControllerListar: vi.fn(),
    projetoItensControllerVincular: vi.fn(),
    projetoItensControllerDesvincular: vi.fn(),
    projetoMovimentacoesControllerEntrada: vi.fn(),
    projetoMovimentacoesControllerSaida: vi.fn(),
  },
  itensApi: {
    itensControllerFindById: vi.fn(),
    itensControllerList: vi.fn(),
  },
  usuariosApi: { usuariosControllerResponsaveis: vi.fn() },
  categoriasApi: { categoriasControllerFindAll: vi.fn() },
  movimentacoesApi: {
    movimentacoesControllerEntrada: vi.fn(),
    movimentacoesControllerSaida: vi.fn(),
  },
}));
vi.mock('../../api/client', () => api);

const PROJETO = {
  id: 1,
  codigo: 'PRJ-1',
  nome: 'Projeto Um',
  responsavel: null,
  ativo: true,
  usos: { itens: 1, movimentacoes: 0 },
};

const IDS_DOS_ITENS: Record<string, number> = {
  'A-1': 1,
  'B-2': 2,
  'NOVO-1': 11,
  'NOVO-3': 13,
};

const linha = (
  codigo: string,
  quantidadeNoProjeto: number,
  extra: Parameters<typeof makeItem>[0] = {},
) => {
  const item = makeItem({
    id: IDS_DOS_ITENS[codigo] ?? 99,
    codigo,
    descricao: `Descrição ${codigo}`,
    projetoId: 1,
    projeto: { id: 1, codigo: 'PRJ-1', nome: 'Projeto Um' },
    projetos: [{ id: 1, codigo: 'PRJ-1', nome: 'Projeto Um' }],
    ...extra,
  });
  return {
    item,
    quantidadeNoProjeto,
    valorTotalNoProjeto:
      item.valorUnitario === null
        ? null
        : Math.round(item.valorUnitario * quantidadeNoProjeto * 100) / 100,
  };
};

const renderTela = (usuario = makeLogado({ perfil: Perfil.Editor })) =>
  renderWithProviders(
    <Routes>
      <Route path="/gerenciamento" element={<Gerenciamento />} />
    </Routes>,
    { route: '/gerenciamento?aba=projetos', usuario },
  );

const abrirProjeto = async (user: ReturnType<typeof userEvent.setup>) => {
  await screen.findByText('Projeto Um');
  await user.click(screen.getByText('Projeto Um'));
  return screen.findByText('Itens do projeto PRJ-1 — Projeto Um');
};

/** Presses the row of an item (like in the item list) and chooses an action of its menu. */
const escolherAcao = async (
  user: ReturnType<typeof userEvent.setup>,
  codigo: string,
  acao: string,
) => {
  await user.click(screen.getByText(codigo).closest('tr') as HTMLElement);
  const menu = await screen.findByRole('menu', {
    name: `Ações do item ${codigo}`,
  });
  await user.click(
    within(menu).getByRole('menuitem', { name: new RegExp(`^${acao}`) }),
  );
};

describe('Gerenciamento: itens do projeto', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([PROJETO]);
    api.projetosApi.projetoItensControllerListar.mockResolvedValue([
      linha('A-1', 7, { valorUnitario: 2.5 }),
      linha('B-2', 0),
    ]);
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([]);
    api.usuariosApi.usuariosControllerResponsaveis.mockResolvedValue([]);
    api.itensApi.itensControllerList.mockResolvedValue({
      items: [],
      meta: { page: 1, pageSize: 8, totalItems: 0, totalPages: 0 },
    });
  });

  it('opens the items of the clicked projeto, each with its quantity, value per unit and total in the projeto', async () => {
    const user = userEvent.setup();
    renderTela();

    await abrirProjeto(user);

    expect(api.projetosApi.projetoItensControllerListar).toHaveBeenCalledWith({
      projetoId: 1,
    });
    const a = screen.getByText('A-1').closest('tr') as HTMLElement;
    expect(within(a).getByText('Descrição A-1')).toBeInTheDocument();
    expect(within(a).getByText(/^7/)).toBeInTheDocument();
    // Value per unit, and the total of the quantity IN the projeto (7 × 2,50).
    expect(within(a).getByText(/2,50/)).toBeInTheDocument();
    expect(within(a).getByText(/17,50/)).toBeInTheDocument();
    const b = screen.getByText('B-2').closest('tr') as HTMLElement;
    expect(within(b).getByText(/^0/)).toBeInTheDocument();
    expect(
      screen.getByRole('columnheader', { name: /Valor por unidade/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('columnheader', { name: /Valor total/ }),
    ).toBeInTheDocument();
  });

  it('has no action columns and no status column: the status of the main stock belongs to the item list', async () => {
    const user = userEvent.setup();
    api.projetosApi.projetoItensControllerListar.mockResolvedValue([
      linha('A-1', 7, { abaixoDoMinimo: true, status: StatusItem.EmUso }),
    ]);
    renderTela();

    await abrirProjeto(user);

    expect(
      screen.queryByRole('columnheader', { name: /^Status/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Abaixo do mínimo/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Entrada de/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Desvincular/ }),
    ).not.toBeInTheDocument();
  });

  it('pressing an item opens a menu with the actions, like the item list', async () => {
    const user = userEvent.setup();
    renderTela();
    await abrirProjeto(user);

    await user.click(screen.getByText('A-1').closest('tr') as HTMLElement);

    const menu = await screen.findByRole('menu', {
      name: 'Ações do item A-1',
    });
    for (const acao of ['Histórico', 'Entrada', 'Saída', 'Desvincular']) {
      expect(
        within(menu).getByRole('menuitem', { name: new RegExp(`^${acao}`) }),
      ).toBeInTheDocument();
    }
  });

  it('says so when the projeto has no items', async () => {
    const user = userEvent.setup();
    api.projetosApi.projetoItensControllerListar.mockResolvedValue([]);
    renderTela();

    await abrirProjeto(user);

    expect(
      await screen.findByText('Nenhum item vinculado a este projeto'),
    ).toBeInTheDocument();
  });

  it('allocating from the projeto (entrada) opens the form with the projeto fixed, takes from the main stock and shows the new quantity', async () => {
    const user = userEvent.setup();
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ id: 1, codigo: 'A-1', quantidade: 20 }),
    );
    api.projetosApi.projetoMovimentacoesControllerEntrada.mockResolvedValue(
      makeMovimentacao({ tipo: 'ENTRADA', motivo: 'ALOCACAO' }),
    );
    renderTela();
    await abrirProjeto(user);

    await escolherAcao(user, 'A-1', 'Entrada');

    const popup = await screen.findByRole('dialog', {
      name: 'Entrada no projeto',
    });
    const projeto = within(popup).getByLabelText('Projeto');
    expect(projeto).toHaveValue('PRJ-1 — Projeto Um');
    expect(projeto).toBeDisabled();
    expect(
      within(popup).queryByRole('button', { name: 'Trocar item' }),
    ).not.toBeInTheDocument();
    expect(
      within(popup).getByText(/sai do estoque principal do item/),
    ).toBeInTheDocument();
    // Only the allocation is offered as the motivo of an entrada here.
    expect(
      within(popup).getByRole('radio', { name: 'Alocar do estoque' }),
    ).toBeChecked();
    expect(
      within(popup).queryByRole('radio', { name: 'Compra' }),
    ).not.toBeInTheDocument();

    api.projetosApi.projetoItensControllerListar.mockResolvedValue([
      linha('A-1', 12),
      linha('B-2', 0),
    ]);
    await user.type(within(popup).getByLabelText(/^Quantidade/), '5');
    await user.click(
      within(popup).getByRole('button', { name: 'Alocar ao projeto' }),
    );

    await waitFor(() =>
      expect(
        api.projetosApi.projetoMovimentacoesControllerEntrada,
      ).toHaveBeenCalledTimes(1),
    );
    const pedido =
      api.projetosApi.projetoMovimentacoesControllerEntrada.mock.calls[0][0];
    expect(pedido).toMatchObject({ projetoId: 1, itemId: 1 });
    expect(pedido.entradaNoProjetoDto).toMatchObject({ quantidade: 5 });
    // The general endpoint is not used, and the body carries no item or projeto.
    expect(
      api.movimentacoesApi.movimentacoesControllerEntrada,
    ).not.toHaveBeenCalled();
    expect(pedido.entradaNoProjetoDto).not.toHaveProperty('projetoId');
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    const a = screen.getByText('A-1').closest('tr') as HTMLElement;
    expect(await within(a).findByText(/^12/)).toBeInTheDocument();
  });

  it('refuses to allocate more than the main stock has', async () => {
    const user = userEvent.setup();
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ id: 1, codigo: 'A-1', quantidade: 3 }),
    );
    renderTela();
    await abrirProjeto(user);

    await escolherAcao(user, 'A-1', 'Entrada');
    const popup = await screen.findByRole('dialog', {
      name: 'Entrada no projeto',
    });
    await user.type(within(popup).getByLabelText(/^Quantidade/), '4');

    expect(
      await within(popup).findByText(/Estoque principal insuficiente/),
    ).toBeInTheDocument();
    expect(
      within(popup).getByRole('button', { name: 'Alocar ao projeto' }),
    ).toBeDisabled();
  });

  it('a saída from the projeto is limited by the projeto, not by the main stock', async () => {
    const user = userEvent.setup();
    // The main stock is empty (everything was allocated), the projeto has 7.
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ id: 1, codigo: 'A-1', quantidade: 0 }),
    );
    api.projetosApi.projetoMovimentacoesControllerSaida.mockResolvedValue(
      makeMovimentacao({ tipo: 'SAIDA', motivo: 'CONSUMO' }),
    );
    renderTela();
    await abrirProjeto(user);

    await escolherAcao(user, 'A-1', 'Saída');
    const popup = await screen.findByRole('dialog', {
      name: 'Saída do projeto',
    });
    await user.type(within(popup).getByLabelText(/^Quantidade/), '8');
    expect(
      await within(popup).findByText(/maior que a do item neste projeto/),
    ).toBeInTheDocument();
    expect(
      within(popup).getByRole('button', { name: 'Registrar saída' }),
    ).toBeDisabled();

    await user.clear(within(popup).getByLabelText(/^Quantidade/));
    await user.type(within(popup).getByLabelText(/^Quantidade/), '7');
    expect(
      within(popup).getByRole('button', { name: 'Registrar saída' }),
    ).toBeEnabled();
    await user.click(
      within(popup).getByRole('button', { name: 'Registrar saída' }),
    );

    await waitFor(() =>
      expect(
        api.projetosApi.projetoMovimentacoesControllerSaida,
      ).toHaveBeenCalledTimes(1),
    );
    expect(
      api.projetosApi.projetoMovimentacoesControllerSaida.mock.calls[0][0]
        .saidaDoProjetoDto,
    ).toMatchObject({ quantidade: 7, motivo: 'CONSUMO' });
  });

  it('the saída can give the quantity back to the stock ("Devolver ao estoque")', async () => {
    const user = userEvent.setup();
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ id: 1, codigo: 'A-1', quantidade: 5 }),
    );
    api.projetosApi.projetoMovimentacoesControllerSaida.mockResolvedValue(
      makeMovimentacao({ tipo: 'SAIDA', motivo: 'DEVOLUCAO_AO_ESTOQUE' }),
    );
    renderTela();
    await abrirProjeto(user);
    await escolherAcao(user, 'A-1', 'Saída');
    const popup = await screen.findByRole('dialog', {
      name: 'Saída do projeto',
    });

    await user.click(
      within(popup).getByRole('radio', { name: 'Devolver ao estoque' }),
    );
    await user.type(within(popup).getByLabelText(/^Quantidade/), '3');
    await user.click(
      within(popup).getByRole('button', { name: 'Registrar saída' }),
    );

    await waitFor(() =>
      expect(
        api.projetosApi.projetoMovimentacoesControllerSaida,
      ).toHaveBeenCalledTimes(1),
    );
    const pedido =
      api.projetosApi.projetoMovimentacoesControllerSaida.mock.calls[0][0];
    expect(pedido).toMatchObject({ projetoId: 1, itemId: 1 });
    expect(pedido.saidaDoProjetoDto).toMatchObject({
      quantidade: 3,
      motivo: 'DEVOLUCAO_AO_ESTOQUE',
    });
    expect(
      api.movimentacoesApi.movimentacoesControllerSaida,
    ).not.toHaveBeenCalled();
  });

  it('closes the movement popup without registering anything', async () => {
    const user = userEvent.setup();
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ id: 1, codigo: 'A-1' }),
    );
    renderTela();
    await abrirProjeto(user);
    await escolherAcao(user, 'A-1', 'Entrada');

    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: 'Cancelar',
      }),
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      api.projetosApi.projetoMovimentacoesControllerEntrada,
    ).not.toHaveBeenCalled();
  });

  describe('vincular itens', () => {
    const livre = (n: number) =>
      makeItem({
        id: 10 + n,
        codigo: `NOVO-${n}`,
        descricao: `Novo ${n}`,
      });

    const buscar = async (
      user: ReturnType<typeof userEvent.setup>,
      popup: HTMLElement,
      texto: string,
      codigo: string | RegExp,
    ) => {
      await user.type(within(popup).getByRole('combobox'), texto);
      await user.click(await screen.findByRole('option', { name: codigo }));
    };

    const abrirVinculo = async (user: ReturnType<typeof userEvent.setup>) => {
      await user.click(screen.getByRole('button', { name: 'Vincular item' }));
      return screen.findByRole('dialog', { name: 'Vincular itens' });
    };

    it('builds a list of items below, takes one out individually and links the rest in one request', async () => {
      const user = userEvent.setup();
      api.itensApi.itensControllerList.mockImplementation(
        async ({ busca }: { busca: string }) => {
          const achados = [livre(1), livre(2), livre(3)].filter(item =>
            item.codigo.toLowerCase().includes(busca.toLowerCase()),
          );
          return {
            items: achados,
            meta: {
              page: 1,
              pageSize: 8,
              totalItems: achados.length,
              totalPages: 1,
            },
          };
        },
      );
      api.projetosApi.projetoItensControllerVincular.mockResolvedValue([
        livre(1),
        livre(3),
      ]);
      renderTela();
      await abrirProjeto(user);
      const popup = await abrirVinculo(user);
      expect(
        within(popup).getByRole('button', { name: 'Vincular' }),
      ).toBeDisabled();

      await buscar(user, popup, 'novo-1', /NOVO-1/);
      await buscar(user, popup, 'novo-2', /NOVO-2/);
      await buscar(user, popup, 'novo-3', /NOVO-3/);

      const lista = within(popup).getByRole('list', {
        name: 'Itens a vincular',
      });
      expect(within(lista).getAllByRole('listitem')).toHaveLength(3);
      expect(
        within(popup).getByText('Itens a vincular (3)'),
      ).toBeInTheDocument();

      await user.click(
        within(lista).getByRole('button', { name: 'Remover NOVO-2 da lista' }),
      );
      expect(within(lista).getAllByRole('listitem')).toHaveLength(2);
      expect(within(lista).queryByText('NOVO-2')).not.toBeInTheDocument();

      api.projetosApi.projetoItensControllerListar.mockResolvedValue([
        linha('A-1', 7),
        linha('NOVO-1', 0),
        linha('NOVO-3', 0),
      ]);
      await user.click(
        within(popup).getByRole('button', { name: 'Vincular 2 itens' }),
      );

      await waitFor(() =>
        expect(
          api.projetosApi.projetoItensControllerVincular,
        ).toHaveBeenCalledTimes(1),
      );
      expect(
        api.projetosApi.projetoItensControllerVincular,
      ).toHaveBeenCalledWith({
        projetoId: 1,
        vincularItensDto: { itemIds: [11, 13] },
      });
      expect(await screen.findByText('NOVO-3')).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(
        api.projetosApi.projetoMovimentacoesControllerEntrada,
      ).not.toHaveBeenCalled();
    });

    it('links an item that is already in ANOTHER projeto: the same item can be in several', async () => {
      const user = userEvent.setup();
      const emOutro = makeItem({
        id: 20,
        codigo: 'X-1',
        projetoId: 2,
        projeto: { id: 2, codigo: 'PRJ-2', nome: 'Outro' },
        projetos: [{ id: 2, codigo: 'PRJ-2', nome: 'Outro' }],
      });
      api.itensApi.itensControllerList.mockResolvedValue({
        items: [emOutro],
        meta: { page: 1, pageSize: 8, totalItems: 1, totalPages: 1 },
      });
      api.projetosApi.projetoItensControllerVincular.mockResolvedValue([
        emOutro,
      ]);
      renderTela();
      await abrirProjeto(user);
      const popup = await abrirVinculo(user);

      await buscar(user, popup, 'x-1', /X-1/);
      await user.click(within(popup).getByRole('button', { name: 'Vincular' }));

      await waitFor(() =>
        expect(
          api.projetosApi.projetoItensControllerVincular,
        ).toHaveBeenCalledWith({
          projetoId: 1,
          vincularItensDto: { itemIds: [20] },
        }),
      );
    });

    it('does not add an item that is already in the projeto, nor the same one twice', async () => {
      const user = userEvent.setup();
      api.itensApi.itensControllerList.mockImplementation(
        async ({ busca }: { busca: string }) => ({
          items: [busca.startsWith('a') ? linha('A-1', 7).item : livre(1)],
          meta: { page: 1, pageSize: 8, totalItems: 1, totalPages: 1 },
        }),
      );
      renderTela();
      await abrirProjeto(user);
      const popup = await abrirVinculo(user);

      await buscar(user, popup, 'a-1', /A-1/);
      expect(
        await within(popup).findByText(/já está vinculado a este projeto/),
      ).toBeInTheDocument();
      expect(
        within(popup).queryByRole('list', { name: 'Itens a vincular' }),
      ).not.toBeInTheDocument();

      await buscar(user, popup, 'novo', /NOVO-1/);
      await buscar(user, popup, 'novo', /NOVO-1/);
      expect(
        await within(popup).findByText(/NOVO-1 já está na lista/),
      ).toBeInTheDocument();
      expect(
        within(
          within(popup).getByRole('list', { name: 'Itens a vincular' }),
        ).getAllByRole('listitem'),
      ).toHaveLength(1);
      expect(
        api.projetosApi.projetoItensControllerVincular,
      ).not.toHaveBeenCalled();
    });
  });

  it('blocks the unlink while there is quantity in the projeto, telling to zero it with a saída', async () => {
    const user = userEvent.setup();
    renderTela();
    await abrirProjeto(user);

    await escolherAcao(user, 'A-1', 'Desvincular');

    expect(
      await screen.findByText(/Zere a quantidade com uma saída/),
    ).toBeInTheDocument();
    expect(
      api.projetosApi.projetoItensControllerDesvincular,
    ).not.toHaveBeenCalled();
  });

  it('shows the server refusal when the quantity changed meanwhile', async () => {
    const user = userEvent.setup();
    api.projetosApi.projetoItensControllerDesvincular.mockRejectedValue(
      httpError(409, {
        error: 'QUANTIDADE_NO_PROJETO',
        message:
          'O item ainda tem 2 UN neste projeto. Zere a quantidade com uma saída antes de desvincular.',
      }),
    );
    renderTela();
    await abrirProjeto(user);

    await escolherAcao(user, 'B-2', 'Desvincular');

    expect(await screen.findByText(/ainda tem 2 UN/)).toBeInTheDocument();
  });

  it('unlinks an item with zero quantity and takes it off the list', async () => {
    const user = userEvent.setup();
    api.projetosApi.projetoItensControllerDesvincular.mockResolvedValue(
      undefined,
    );
    renderTela();
    await abrirProjeto(user);

    api.projetosApi.projetoItensControllerListar.mockResolvedValue([
      linha('A-1', 7),
    ]);
    await escolherAcao(user, 'B-2', 'Desvincular');

    await waitFor(() =>
      expect(
        api.projetosApi.projetoItensControllerDesvincular,
      ).toHaveBeenCalledWith({ projetoId: 1, itemId: 2 }),
    );
    await waitFor(() =>
      expect(screen.queryByText('B-2')).not.toBeInTheDocument(),
    );
  });

  it('the "Em uso" count of the projetos is refreshed after a saída and after an unlink, with no reload', async () => {
    const user = userEvent.setup();
    const comUsos = (itens: number, movimentacoes: number) => [
      { ...PROJETO, usos: { itens, movimentacoes } },
    ];
    api.projetosApi.projetosControllerFindAll.mockResolvedValue(comUsos(2, 11));
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ id: 1, codigo: 'A-1', quantidade: 5 }),
    );
    api.projetosApi.projetoMovimentacoesControllerSaida.mockResolvedValue(
      makeMovimentacao({ tipo: 'SAIDA', motivo: 'CONSUMO' }),
    );
    api.projetosApi.projetoItensControllerDesvincular.mockResolvedValue(
      undefined,
    );
    renderTela();
    await abrirProjeto(user);
    expect(await screen.findByText('2 itens e 11 movimentações')).toBeVisible();

    api.projetosApi.projetosControllerFindAll.mockResolvedValue(comUsos(2, 12));
    await escolherAcao(user, 'A-1', 'Saída');
    const popup = await screen.findByRole('dialog', {
      name: 'Saída do projeto',
    });
    await user.type(within(popup).getByLabelText(/^Quantidade/), '1');
    await user.click(
      within(popup).getByRole('button', { name: 'Registrar saída' }),
    );
    expect(await screen.findByText('2 itens e 12 movimentações')).toBeVisible();

    api.projetosApi.projetosControllerFindAll.mockResolvedValue(comUsos(1, 12));
    api.projetosApi.projetoItensControllerListar.mockResolvedValue([
      linha('A-1', 6),
    ]);
    await escolherAcao(user, 'B-2', 'Desvincular');
    expect(await screen.findByText('1 item e 12 movimentações')).toBeVisible();
  });

  it('a viewer sees the items and the history only: no way to move, link or unlink', async () => {
    const user = userEvent.setup();
    renderTela(makeLogado({ perfil: Perfil.Visualizador }));

    await abrirProjeto(user);
    await user.click(screen.getByText('A-1').closest('tr') as HTMLElement);

    expect(
      screen.queryByRole('button', { name: 'Vincular item' }),
    ).not.toBeInTheDocument();
    const menu = await screen.findByRole('menu', {
      name: 'Ações do item A-1',
    });
    expect(
      within(menu).getByRole('menuitem', { name: /^Histórico/ }),
    ).toBeInTheDocument();
    for (const acao of [/^Entrada/, /^Saída/, /^Desvincular/]) {
      expect(
        within(menu).queryByRole('menuitem', { name: acao }),
      ).not.toBeInTheDocument();
    }
  });
});
