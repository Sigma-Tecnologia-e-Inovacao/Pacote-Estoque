import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StatusItem } from '../../api/generated';
import { httpError, makeItem, makeMovimentacao } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { Saida } from './Saida';

// The generated client is the only way the app talks to the API: mocking
// `api/client` replaces the network for the whole screen.
const api = vi.hoisted(() => ({
  itensApi: {
    itensControllerFindById: vi.fn(),
    itensControllerList: vi.fn(),
  },
  projetosApi: { projetosControllerFindAll: vi.fn() },
  movimentacoesApi: { movimentacoesControllerSaida: vi.fn() },
}));
vi.mock('../../api/client', () => api);

function renderSaida() {
  return renderWithProviders(
    <Routes>
      <Route path="/saida" element={<Saida />} />
    </Routes>,
    { route: '/saida?itemId=1' },
  );
}

const registrar = () => screen.getByRole('button', { name: 'Registrar saída' });

async function preencher(
  user: ReturnType<typeof userEvent.setup>,
  { quantidade }: { quantidade: string },
) {
  await user.type(screen.getByLabelText(/^Quantidade/), quantidade);
}

describe('Tela de saída', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ quantidade: 3, volume: 1 }),
    );
  });

  it('shows the item and its current balance', async () => {
    renderSaida();

    expect(await screen.findByText('RES-10K')).toBeInTheDocument();
    expect(screen.getByText('3 UN')).toBeInTheDocument();
  });

  it('blocks a quantity above the balance, explains why and unblocks when it fits', async () => {
    const user = userEvent.setup();
    renderSaida();
    await screen.findByText('RES-10K');

    await preencher(user, { quantidade: '5' });

    expect(
      await screen.findByText('Saldo insuficiente: disponível 3 UN.'),
    ).toBeInTheDocument();
    expect(registrar()).toBeDisabled();

    await user.clear(screen.getByLabelText(/^Quantidade/));
    await user.type(screen.getByLabelText(/^Quantidade/), '3');

    expect(
      screen.queryByText(/Saldo insuficiente: disponível/),
    ).not.toBeInTheDocument();
    expect(registrar()).toBeEnabled();
    expect(
      api.movimentacoesApi.movimentacoesControllerSaida,
    ).not.toHaveBeenCalled();
  });

  it('registers the saida with the typed data and shows the balance the API returns', async () => {
    const user = userEvent.setup();
    api.movimentacoesApi.movimentacoesControllerSaida.mockResolvedValue(
      makeMovimentacao({ quantidade: 2, saldoAposQuantidade: 1 }),
    );
    renderSaida();
    await screen.findByText('RES-10K');

    await preencher(user, { quantidade: '2' });
    await user.click(registrar());

    await waitFor(() =>
      expect(
        api.movimentacoesApi.movimentacoesControllerSaida,
      ).toHaveBeenCalledWith({
        idempotencyKey: expect.any(String),
        createSaidaDto: expect.objectContaining({
          itemId: 1,
          motivo: 'CONSUMO',
          quantidade: 2,
        }),
      }),
    );
    expect(
      await screen.findByText(/Saída registrada\. Saldo de RES-10K: 1/),
    ).toBeInTheDocument();
  });

  it('does not ask who is registering: the server uses the signed-in usuário', async () => {
    const user = userEvent.setup();
    api.movimentacoesApi.movimentacoesControllerSaida.mockResolvedValue(
      makeMovimentacao(),
    );
    renderSaida();
    await screen.findByText('RES-10K');

    expect(screen.queryByLabelText(/^Usuário/)).not.toBeInTheDocument();
    await preencher(user, { quantidade: '1' });
    await user.click(registrar());

    await waitFor(() =>
      expect(
        api.movimentacoesApi.movimentacoesControllerSaida.mock.calls[0][0]
          .createSaidaDto,
      ).not.toHaveProperty('usuario'),
    );
  });

  it('treats the 409 of the server as a normal case: shows the real balance and keeps what was typed', async () => {
    const user = userEvent.setup();
    // The screen still thinks there are 3 (stale); someone else took 2 before.
    api.itensApi.itensControllerFindById
      .mockResolvedValueOnce(makeItem({ quantidade: 3 }))
      .mockResolvedValue(makeItem({ quantidade: 1 }));
    api.movimentacoesApi.movimentacoesControllerSaida.mockRejectedValue(
      httpError(409, {
        statusCode: 409,
        error: 'SALDO_INSUFICIENTE',
        message: 'Saldo insuficiente para a saída: disponível 1 UN.',
        saldoAtualQuantidade: 1,
        saldoAtualVolume: 1,
        quantidadeSolicitada: 2,
      }),
    );
    renderSaida();
    await screen.findByText('RES-10K');

    await preencher(user, { quantidade: '2' });
    await user.click(registrar());

    expect(
      await screen.findByText(/O saldo atual é 1 UN; você pediu 2/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^Quantidade/)).toHaveValue('2');
    // The card was refreshed with the balance the server knows.
    await waitFor(() => expect(screen.getByText('1 UN')).toBeInTheDocument());
  });

  it('does not allow a saida from a BAIXADO item', async () => {
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ status: StatusItem.Baixado }),
    );
    renderSaida();

    expect(
      await screen.findByText(
        'Este item está baixado e não aceita movimentação.',
      ),
    ).toBeInTheDocument();
    expect(registrar()).toBeDisabled();
  });

  it('tells the user to register an entrada when the item has no balance', async () => {
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ quantidade: 0, volume: 0 }),
    );
    renderSaida();

    expect(
      await screen.findByText(/Este item está sem saldo/),
    ).toBeInTheDocument();
    expect(registrar()).toBeDisabled();
  });

  it('suggests quantity 1 for an item with NP (single unit)', async () => {
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ np: '12345', quantidade: 1 }),
    );
    renderSaida();
    await screen.findByText('RES-10K');

    expect(
      screen.getByText('Item com patrimônio: unidade única.'),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByLabelText(/^Quantidade/)).toHaveValue('1'),
    );
  });

  it('brings the quantity 1 suggestion back after a successful movement of an item with NP', async () => {
    const user = userEvent.setup();
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ np: '12345', quantidade: 1 }),
    );
    api.movimentacoesApi.movimentacoesControllerSaida.mockResolvedValue(
      makeMovimentacao({ quantidade: 1, saldoAposQuantidade: 0 }),
    );
    renderSaida();
    await screen.findByText('RES-10K');
    await waitFor(() =>
      expect(screen.getByLabelText(/^Quantidade/)).toHaveValue('1'),
    );

    await user.click(registrar());
    await screen.findByText(/Saída registrada/);

    // The form was cleared for the next movement, but the suggestion is back.
    expect(screen.getByLabelText(/^Quantidade/)).toHaveValue('1');
  });
});
