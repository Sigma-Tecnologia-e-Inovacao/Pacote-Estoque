import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../../routes';
import { Perfil } from '../../api/generated';
import {
  httpError,
  makeItem,
  makeLogado,
  makeMovimentacao,
  makeResumo,
} from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';

const api = vi.hoisted(() => ({
  itensApi: {
    itensControllerFindById: vi.fn(),
    itensControllerList: vi.fn(),
  },
  categoriasApi: { categoriasControllerFindAll: vi.fn() },
  projetosApi: { projetosControllerFindAll: vi.fn() },
  movimentacoesApi: {
    movimentacoesControllerEntrada: vi.fn(),
    movimentacoesControllerResumo: vi.fn(),
  },
}));
vi.mock('../../api/client', () => api);

const registrar = () =>
  screen.getByRole('button', { name: 'Registrar entrada' });

const page = (items: ReturnType<typeof makeItem>[]) => ({
  items,
  meta: { page: 1, pageSize: 20, totalItems: items.length, totalPages: 1 },
});

describe('Tela de entrada: importar NF-e', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([]);
  });

  it('o editor vê o cartão de arrastar o XML acima do formulário', async () => {
    renderWithProviders(<AppRoutes />, { route: '/entrada' });

    expect(await screen.findByText('Importar NF-e (XML)')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Escolher XML' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Registrar entrada' }),
    ).toBeInTheDocument();
  });

  it('o visualizador não chega à tela de entrada, nem à conferência', async () => {
    renderWithProviders(<AppRoutes />, {
      route: '/entrada/nota-fiscal',
      usuario: makeLogado({ perfil: Perfil.Visualizador }),
    });

    expect(await screen.findByText(/Acesso negado/i)).toBeInTheDocument();
    expect(screen.queryByText('Importar NF-e (XML)')).not.toBeInTheDocument();
  });
});

describe('Tela de entrada', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([]);
    api.movimentacoesApi.movimentacoesControllerResumo.mockResolvedValue(
      makeResumo(),
    );
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ quantidade: 120 }),
    );
  });

  it('registers the entrada and invalidates every item query so lists refresh', async () => {
    const user = userEvent.setup();
    api.movimentacoesApi.movimentacoesControllerEntrada.mockResolvedValue(
      makeMovimentacao({
        tipo: 'ENTRADA',
        motivo: 'COMPRA',
        quantidade: 5,
        saldoAposQuantidade: 125,
      }),
    );
    const { queryClient } = renderWithProviders(<AppRoutes />, {
      route: '/entrada?itemId=1',
    });
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    await screen.findByText('RES-10K');

    await user.type(screen.getByLabelText(/^Quantidade/), '5');
    await user.click(registrar());

    await waitFor(() =>
      expect(
        api.movimentacoesApi.movimentacoesControllerEntrada,
      ).toHaveBeenCalledWith({
        idempotencyKey: expect.any(String),
        createEntradaDto: expect.objectContaining({
          itemId: 1,
          motivo: 'COMPRA',
          quantidade: 5,
        }),
      }),
    );
    expect(
      await screen.findByText(/Entrada registrada\. Saldo de RES-10K: 125/),
    ).toBeInTheDocument();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['itens'] });
  });

  it('shows the new balance in the item list after the entrada', async () => {
    const user = userEvent.setup();
    // First read of the list: 120. After the entrada the API says 125.
    // (The bell of the top bar also lists items, below the minimum: not this list.)
    let leituras = 0;
    api.itensApi.itensControllerList.mockImplementation(async params => {
      if (params.abaixoDoMinimo) return page([]);
      leituras += 1;
      return page([makeItem({ quantidade: leituras === 1 ? 120 : 125 })]);
    });
    api.movimentacoesApi.movimentacoesControllerEntrada.mockResolvedValue(
      makeMovimentacao({
        tipo: 'ENTRADA',
        motivo: 'COMPRA',
        saldoAposQuantidade: 125,
      }),
    );
    renderWithProviders(<AppRoutes />, { route: '/itens' });
    expect(await screen.findByText('120 UN')).toBeInTheDocument();

    await user.click(screen.getByText('Resistor 10k 1/4W'));
    // The row opens the menu: one click on "Entrada" goes straight to the screen.
    await user.click(await screen.findByRole('menuitem', { name: /^Entrada/ }));
    await screen.findByText('RES-10K');
    await user.type(screen.getByLabelText(/^Quantidade/), '5');
    await user.click(registrar());
    await screen.findByText(/Entrada registrada/);
    await user.click(
      screen.getByRole('button', { name: '← Voltar para itens' }),
    );

    expect(await screen.findByText('125 UN')).toBeInTheDocument();
    expect(screen.queryByText('120 UN')).not.toBeInTheDocument();
  });

  it('does not send an invalid quantity', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppRoutes />, { route: '/entrada?itemId=1' });
    await screen.findByText('RES-10K');

    await user.type(screen.getByLabelText(/^Quantidade/), '0');
    await user.click(registrar());

    expect(
      await screen.findByText('Informe uma quantidade maior que zero.'),
    ).toBeInTheDocument();
    expect(
      api.movimentacoesApi.movimentacoesControllerEntrada,
    ).not.toHaveBeenCalled();
  });

  it('explains the 409 of an item with NP that would go above one unit', async () => {
    const user = userEvent.setup();
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ np: '12345', quantidade: 1 }),
    );
    api.movimentacoesApi.movimentacoesControllerEntrada.mockRejectedValue(
      httpError(409, {
        statusCode: 409,
        error: 'ITEM_UNIDADE_UNICA',
        message: 'Item com patrimônio (NP) é unidade única.',
      }),
    );
    renderWithProviders(<AppRoutes />, { route: '/entrada?itemId=1' });
    await screen.findByText('RES-10K');

    await user.type(screen.getByLabelText(/^Quantidade/), '1');
    await user.click(registrar());

    expect(
      await screen.findByText(/unidade única: o saldo não pode passar de 1/),
    ).toBeInTheDocument();
  });

  it('after a network failure warns to check the history before repeating', async () => {
    const user = userEvent.setup();
    api.movimentacoesApi.movimentacoesControllerEntrada.mockRejectedValue(
      new TypeError('Failed to fetch'),
    );
    renderWithProviders(<AppRoutes />, { route: '/entrada?itemId=1' });
    await screen.findByText('RES-10K');

    await user.type(screen.getByLabelText(/^Quantidade/), '5');
    await user.click(registrar());

    expect(
      await screen.findByText(
        /Confira o histórico antes de repetir o lançamento/,
      ),
    ).toBeInTheDocument();
    // No automatic retry: a movement must never be sent twice by accident.
    expect(
      api.movimentacoesApi.movimentacoesControllerEntrada,
    ).toHaveBeenCalledTimes(1);
  });
});
