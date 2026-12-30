import { screen } from '@testing-library/react';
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

/** Trocar o tipo (motivo) do lançamento não pode registrar nada: só o botão "Registrar" registra. */
describe('Lançamentos: trocar o motivo não envia o formulário', () => {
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
    api.movimentacoesApi.movimentacoesControllerEntrada.mockResolvedValue(
      makeMovimentacao({ tipo: 'ENTRADA' }),
    );
    api.movimentacoesApi.movimentacoesControllerSaida.mockResolvedValue(
      makeMovimentacao({ tipo: 'SAIDA' }),
    );
  });

  it.each([
    ['ENTRADA', '/entrada?itemId=1', 'Devolução', 'Registrar entrada'],
    ['SAIDA', '/saida?itemId=1', 'Empréstimo', 'Registrar saída'],
  ] as const)(
    '%s: com a quantidade preenchida, escolher outro motivo só muda o motivo',
    async (tipo, rota, motivo, rotuloRegistrar) => {
      const user = userEvent.setup();
      const enviar =
        tipo === 'ENTRADA'
          ? api.movimentacoesApi.movimentacoesControllerEntrada
          : api.movimentacoesApi.movimentacoesControllerSaida;
      renderWithProviders(
        <Routes>
          <Route path="/entrada" element={<LancamentoForm tipo="ENTRADA" />} />
          <Route path="/saida" element={<LancamentoForm tipo="SAIDA" />} />
        </Routes>,
        { route: rota },
      );
      await screen.findByText('RES-10K');
      const quantidade = screen.getByLabelText(/^Quantidade/);
      await user.clear(quantidade);
      await user.type(quantidade, '3');

      await user.click(screen.getByRole('radio', { name: motivo }));

      expect(enviar).not.toHaveBeenCalled();
      expect(screen.getByRole('radio', { name: motivo })).toBeChecked();
      expect(quantidade).toHaveValue('3');
      expect(
        screen.getByRole('button', { name: rotuloRegistrar }),
      ).toBeEnabled();
    },
  );

  it('com o teclado (setas) também só muda o motivo', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route path="/entrada" element={<LancamentoForm tipo="ENTRADA" />} />
      </Routes>,
      { route: '/entrada?itemId=1' },
    );
    await screen.findByText('RES-10K');
    const quantidade = screen.getByLabelText(/^Quantidade/);
    await user.clear(quantidade);
    await user.type(quantidade, '3');

    screen.getByRole('radio', { name: 'Compra' }).focus();
    await user.keyboard('{ArrowRight}');

    expect(
      api.movimentacoesApi.movimentacoesControllerEntrada,
    ).not.toHaveBeenCalled();
    expect(screen.getByRole('radio', { name: 'Devolução' })).toBeChecked();
  });

  it('o botão "Registrar" continua registrando, com o motivo escolhido', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route path="/entrada" element={<LancamentoForm tipo="ENTRADA" />} />
      </Routes>,
      { route: '/entrada?itemId=1' },
    );
    await screen.findByText('RES-10K');
    const quantidade = screen.getByLabelText(/^Quantidade/);
    await user.clear(quantidade);
    await user.type(quantidade, '3');
    await user.click(screen.getByRole('radio', { name: 'Devolução' }));

    await user.click(screen.getByRole('button', { name: 'Registrar entrada' }));

    await vi.waitFor(() =>
      expect(
        api.movimentacoesApi.movimentacoesControllerEntrada,
      ).toHaveBeenCalledTimes(1),
    );
    expect(
      api.movimentacoesApi.movimentacoesControllerEntrada.mock.calls[0][0]
        .createEntradaDto,
    ).toMatchObject({ motivo: 'DEVOLUCAO', quantidade: 3 });
  });
});
