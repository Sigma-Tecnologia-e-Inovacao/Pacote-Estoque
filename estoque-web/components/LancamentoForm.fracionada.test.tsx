import { screen, waitFor } from '@testing-library/react';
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

const renderTela = (rota: string) =>
  renderWithProviders(
    <Routes>
      <Route path="/entrada" element={<LancamentoForm tipo="ENTRADA" />} />
      <Route path="/saida" element={<LancamentoForm tipo="SAIDA" />} />
    </Routes>,
    { route: rota },
  );

/** ADR 0014: a fraction is only for the units that take it (M, KG, L...). */
describe('Lançamentos: quantidade fracionada por unidade', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([]);
    api.usuariosApi.usuariosControllerResponsaveis.mockResolvedValue([]);
    api.itensApi.itensControllerList.mockResolvedValue({
      items: [],
      meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
    });
    api.movimentacoesApi.movimentacoesControllerEntrada.mockResolvedValue(
      makeMovimentacao({ tipo: 'ENTRADA' }),
    );
    api.movimentacoesApi.movimentacoesControllerSaida.mockResolvedValue(
      makeMovimentacao({ tipo: 'SAIDA' }),
    );
  });

  it('em unidade fracionável (M) aceita 2,5 e envia 2.5', async () => {
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ unidade: 'M', unidadeFracionavel: true, quantidade: 10 }),
    );
    const user = userEvent.setup();
    renderTela('/entrada?itemId=1');
    await screen.findByText('RES-10K');
    const quantidade = screen.getByLabelText(/^Quantidade/);
    expect(quantidade).toHaveAttribute('inputmode', 'decimal');

    await user.clear(quantidade);
    await user.type(quantidade, '2,5');
    await user.click(screen.getByRole('button', { name: 'Registrar entrada' }));

    await waitFor(() =>
      expect(
        api.movimentacoesApi.movimentacoesControllerEntrada,
      ).toHaveBeenCalledTimes(1),
    );
    expect(
      api.movimentacoesApi.movimentacoesControllerEntrada.mock.calls[0][0]
        .createEntradaDto.quantidade,
    ).toBe(2.5);
  });

  it('em unidade só de inteiros (UN) recusa 1,5 com a mensagem e não envia', async () => {
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ unidade: 'UN', unidadeFracionavel: false, quantidade: 10 }),
    );
    const user = userEvent.setup();
    renderTela('/saida?itemId=1');
    await screen.findByText('RES-10K');
    const quantidade = screen.getByLabelText(/^Quantidade/);
    expect(quantidade).toHaveAttribute('inputmode', 'numeric');

    await user.clear(quantidade);
    await user.type(quantidade, '1,5');

    expect(
      await screen.findByText(/Informe um número inteiro/),
    ).toBeInTheDocument();
    // It also says where to change the unit.
    expect(
      screen.getByText(
        /Permite quantidade fracionada.*Gerenciamento > Unidades/,
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Registrar saída' }));
    expect(
      api.movimentacoesApi.movimentacoesControllerSaida,
    ).not.toHaveBeenCalled();
  });

  it('o volume continua só inteiro, mesmo em unidade fracionável', async () => {
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ unidade: 'M', unidadeFracionavel: true, quantidade: 10 }),
    );
    const user = userEvent.setup();
    renderTela('/entrada?itemId=1');
    await screen.findByText('RES-10K');

    await user.type(screen.getByRole('textbox', { name: /^Volume/ }), '1,5');

    expect(
      await screen.findByText(/Informe um número inteiro/),
    ).toBeInTheDocument();
  });

  it('a saída em unidade fracionável respeita o saldo com casas (2,5 de 2,25 é recusado)', async () => {
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ unidade: 'KG', unidadeFracionavel: true, quantidade: 2.25 }),
    );
    const user = userEvent.setup();
    renderTela('/saida?itemId=1');
    await screen.findByText('RES-10K');
    const quantidade = screen.getByLabelText(/^Quantidade/);

    await user.clear(quantidade);
    await user.type(quantidade, '2,5');

    expect(
      await screen.findByText('Saldo insuficiente: disponível 2,25 KG.'),
    ).toBeInTheDocument();
  });
});
