import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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

/** O servidor grava o usuário logado quando o responsável fica vazio; a tela avisa quem será. */
describe('Lançamentos: responsável padrão é o usuário logado', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([]);
    api.usuariosApi.usuariosControllerResponsaveis.mockResolvedValue([]);
    api.itensApi.itensControllerList.mockResolvedValue({
      items: [],
      meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
    });
    api.itensApi.itensControllerFindById.mockResolvedValue(makeItem());
  });

  it.each([
    ['/entrada?itemId=1', 'Quem entregou o material'],
    ['/saida?itemId=1', 'Quem retirou o material'],
  ])(
    '%s: o campo diz que, vazio, será o usuário logado',
    async (rota, quem) => {
      renderWithProviders(
        <Routes>
          <Route path="/entrada" element={<LancamentoForm tipo="ENTRADA" />} />
          <Route path="/saida" element={<LancamentoForm tipo="SAIDA" />} />
        </Routes>,
        { route: rota, usuario: makeLogado({ nome: 'Carla Dias' }) },
      );
      await screen.findByText('RES-10K');

      expect(
        screen.getByText(
          new RegExp(
            `${quem} \\(usuário cadastrado\\)\\. Vazio: será Carla Dias\\.`,
          ),
        ),
      ).toBeVisible();
    },
  );
});
