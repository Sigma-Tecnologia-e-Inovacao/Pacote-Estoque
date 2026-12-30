import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ResponseError } from '../api/generated';
import { makeItem, makeMovimentacao } from '../test/fixtures';
import { renderWithProviders } from '../test/render';
import { LancamentoForm } from './LancamentoForm';

const api = vi.hoisted(() => ({
  itensApi: {
    itensControllerFindById: vi.fn(),
    itensControllerList: vi.fn(),
  },
  categoriasApi: { categoriasControllerFindAll: vi.fn() },
  projetosApi: { projetosControllerFindAll: vi.fn() },
  usuariosApi: { usuariosControllerResponsaveis: vi.fn() },
  movimentacoesApi: {
    movimentacoesControllerEntrada: vi.fn(),
    movimentacoesControllerSaida: vi.fn(),
  },
}));
vi.mock('../api/client', () => api);

const entrada = api.movimentacoesApi.movimentacoesControllerEntrada;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const recusaHttp = (status: number) =>
  new ResponseError(
    new Response(JSON.stringify({ message: 'Recusado.' }), { status }),
  );
const chaveDaChamada = (n: number) => entrada.mock.calls[n][0].idempotencyKey;

describe('Lançamentos: chave de idempotência', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([]);
    api.usuariosApi.usuariosControllerResponsaveis.mockResolvedValue([]);
    api.itensApi.itensControllerList.mockResolvedValue({
      items: [],
      meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
    });
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ quantidade: 10, unidade: 'UN' }),
    );
  });

  const abrir = async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route path="/entrada" element={<LancamentoForm tipo="ENTRADA" />} />
      </Routes>,
      { route: '/entrada?itemId=1' },
    );
    await screen.findByText('RES-10K');
    const campo = screen.getByLabelText(/^Quantidade/);
    await user.clear(campo);
    await user.type(campo, '2');
    return user;
  };

  const registrar = async (user: ReturnType<typeof userEvent.setup>) => {
    await vi.waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Registrar entrada' }),
      ).toBeEnabled(),
    );
    await user.click(screen.getByRole('button', { name: 'Registrar entrada' }));
  };

  it('envia uma chave UUID com o lançamento', async () => {
    entrada.mockResolvedValue(makeMovimentacao({ tipo: 'ENTRADA' }));
    const user = await abrir();

    await registrar(user);

    await vi.waitFor(() => expect(entrada).toHaveBeenCalledTimes(1));
    expect(chaveDaChamada(0)).toMatch(UUID);
  });

  it('falha de rede: o reenvio usa a MESMA chave (o servidor pode já ter gravado)', async () => {
    entrada
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(makeMovimentacao({ tipo: 'ENTRADA' }));
    const user = await abrir();

    await registrar(user);
    await vi.waitFor(() => expect(entrada).toHaveBeenCalledTimes(1));
    await registrar(user);
    await vi.waitFor(() => expect(entrada).toHaveBeenCalledTimes(2));

    expect(chaveDaChamada(1)).toBe(chaveDaChamada(0));
  });

  it('recusa 4xx: nada foi gravado, o próximo envio usa chave nova', async () => {
    entrada
      .mockRejectedValueOnce(recusaHttp(409))
      .mockResolvedValueOnce(makeMovimentacao({ tipo: 'ENTRADA' }));
    const user = await abrir();

    await registrar(user);
    await vi.waitFor(() => expect(entrada).toHaveBeenCalledTimes(1));
    await registrar(user);
    await vi.waitFor(() => expect(entrada).toHaveBeenCalledTimes(2));

    expect(chaveDaChamada(1)).not.toBe(chaveDaChamada(0));
  });

  it('depois de um sucesso, o lançamento seguinte usa chave nova', async () => {
    entrada.mockResolvedValue(makeMovimentacao({ tipo: 'ENTRADA' }));
    const user = await abrir();

    await registrar(user);
    await vi.waitFor(() => expect(entrada).toHaveBeenCalledTimes(1));
    const campo = screen.getByLabelText(/^Quantidade/);
    await vi.waitFor(() => expect(campo).toHaveValue(''));
    await user.type(campo, '3');
    await registrar(user);
    await vi.waitFor(() => expect(entrada).toHaveBeenCalledTimes(2));

    expect(chaveDaChamada(1)).not.toBe(chaveDaChamada(0));
  });
});
