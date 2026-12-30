import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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

describe('Lançamentos: duplo clique em "Registrar"', () => {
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

  it.each([
    ['ENTRADA', '/entrada?itemId=1', 'Registrar entrada'],
    ['SAIDA', '/saida?itemId=1', 'Registrar saída'],
  ] as const)(
    '%s: dois cliques no mesmo instante enviam um único lançamento',
    async (tipo, rota, rotulo) => {
      const user = userEvent.setup();
      const enviar =
        tipo === 'ENTRADA'
          ? api.movimentacoesApi.movimentacoesControllerEntrada
          : api.movimentacoesApi.movimentacoesControllerSaida;
      // Never answers during the test: the request stays pending.
      enviar.mockReturnValue(new Promise(() => undefined));
      renderWithProviders(
        <Routes>
          <Route path="/entrada" element={<LancamentoForm tipo="ENTRADA" />} />
          <Route path="/saida" element={<LancamentoForm tipo="SAIDA" />} />
        </Routes>,
        { route: rota },
      );
      await screen.findByText('RES-10K');
      const campo = screen.getByLabelText(/^Quantidade/);
      await user.clear(campo);
      await user.type(campo, '2');
      const botao = screen.getByRole('button', { name: rotulo });

      // Both clicks in the same task, before React can re-render the button as disabled.
      act(() => {
        botao.click();
        botao.click();
      });

      // The request starts a tick later (async mutation): wait, then count.
      await vi.waitFor(() => expect(enviar).toHaveBeenCalled());
      await new Promise(resolve => setTimeout(resolve, 80));
      expect(enviar).toHaveBeenCalledTimes(1);
    },
  );

  it('depois de uma recusa do servidor o botão volta a funcionar (a trava não prende)', async () => {
    const user = userEvent.setup();
    api.movimentacoesApi.movimentacoesControllerEntrada
      .mockRejectedValueOnce(new Error('falha'))
      .mockResolvedValueOnce(makeMovimentacao({ tipo: 'ENTRADA' }));
    renderWithProviders(
      <Routes>
        <Route path="/entrada" element={<LancamentoForm tipo="ENTRADA" />} />
        <Route path="/itens" element={<span>lista</span>} />
      </Routes>,
      { route: '/entrada?itemId=1' },
    );
    await screen.findByText('RES-10K');
    const campo = screen.getByLabelText(/^Quantidade/);
    await user.clear(campo);
    await user.type(campo, '2');

    await user.click(screen.getByRole('button', { name: 'Registrar entrada' }));
    await screen.findByRole('button', { name: 'Registrar entrada' });
    await vi.waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Registrar entrada' }),
      ).toBeEnabled(),
    );
    await user.click(screen.getByRole('button', { name: 'Registrar entrada' }));

    await vi.waitFor(() =>
      expect(
        api.movimentacoesApi.movimentacoesControllerEntrada,
      ).toHaveBeenCalledTimes(2),
    );
  });
});
