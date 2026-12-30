import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeItem } from '../test/fixtures';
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

const renderLancamento = (tipo: 'ENTRADA' | 'SAIDA') =>
  renderWithProviders(
    <Routes>
      <Route path="/entrada" element={<LancamentoForm tipo="ENTRADA" />} />
      <Route path="/saida" element={<LancamentoForm tipo="SAIDA" />} />
    </Routes>,
    {
      route: tipo === 'ENTRADA' ? '/entrada?itemId=1' : '/saida?itemId=1',
    },
  );

describe('Lançamentos: quantidade negativa ou zero', () => {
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
    ['ENTRADA', 'Registrar entrada', '-3'],
    ['SAIDA', 'Registrar saída', '-3'],
    ['ENTRADA', 'Registrar entrada', '0'],
  ] as const)(
    '%s com "%s" digitado %s: recusa, mostra o motivo e mantém o texto',
    async (tipo, rotulo, digitado) => {
      const user = userEvent.setup();
      renderLancamento(tipo);
      await screen.findByText('RES-10K');
      const campo = screen.getByLabelText(/^Quantidade/);
      await user.clear(campo);
      await user.type(campo, digitado);

      await user.click(screen.getByRole('button', { name: rotulo }));

      expect(campo).toHaveValue(digitado);
      expect(
        await screen.findByText('Informe uma quantidade maior que zero.'),
      ).toBeInTheDocument();
      expect(
        api.movimentacoesApi.movimentacoesControllerEntrada,
      ).not.toHaveBeenCalled();
      expect(
        api.movimentacoesApi.movimentacoesControllerSaida,
      ).not.toHaveBeenCalled();
    },
  );
});
