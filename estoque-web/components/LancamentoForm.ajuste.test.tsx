import { screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Perfil } from '../api/generated';
import { makeItem, makeLogado } from '../test/fixtures';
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

const telas = (
  <Routes>
    <Route path="/entrada" element={<LancamentoForm tipo="ENTRADA" />} />
    <Route path="/saida" element={<LancamentoForm tipo="SAIDA" />} />
    <Route
      path="/projeto-saida"
      element={
        <LancamentoForm
          tipo="SAIDA"
          incorporado={{
            itemId: 1,
            projeto: { id: 1, codigo: 'P1', nome: 'Projeto' },
            quantidadeNoProjeto: 5,
            onConcluir: () => {},
            onCancelar: () => {},
          }}
        />
      }
    />
  </Routes>
);

/** O ajuste de saldo é só do Admin: o Editor não vê nem seleciona a opção, em nenhum lançamento. */
describe('Lançamentos: o motivo "Ajuste de saldo" é só do Admin', () => {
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
    ['entrada', '/entrada?itemId=1', 'Devolução'],
    ['saída', '/saida?itemId=1', 'Empréstimo'],
    ['saída do projeto', '/projeto-saida?itemId=1', 'Empréstimo'],
  ])('Editor, %s: a opção não aparece', async (_nome, rota, outroMotivo) => {
    renderWithProviders(telas, {
      route: rota,
      usuario: makeLogado({ perfil: Perfil.Editor }),
    });
    await screen.findByRole('radio', { name: outroMotivo });
    expect(screen.queryByRole('radio', { name: 'Ajuste de saldo' })).toBeNull();
  });

  it.each([
    ['entrada', '/entrada?itemId=1'],
    ['saída', '/saida?itemId=1'],
    ['saída do projeto', '/projeto-saida?itemId=1'],
  ])('Admin, %s: a opção aparece', async (_nome, rota) => {
    renderWithProviders(telas, {
      route: rota,
      usuario: makeLogado({ perfil: Perfil.Admin }),
    });
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: 'Ajuste de saldo' })).toBeInTheDocument(),
    );
  });
});
