import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeLogado } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { ItemHistorico } from './ItemHistorico';

const api = vi.hoisted(() => ({
  itensApi: {
    itensControllerFindById: vi.fn(),
    itemMovimentacoesControllerListarDoItem: vi.fn(),
  },
}));
vi.mock('../../api/client', () => api);

describe('Histórico do item: id da rota inválido', () => {
  beforeEach(() => vi.resetAllMocks());

  it('um id que não é número (ex.: um uuid antigo) mostra "Item não encontrado" sem chamar a API', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/itens/:id/historico" element={<ItemHistorico />} />
      </Routes>,
      {
        route: '/itens/3f2b8e0e-6d1c-4c7e-9a52-0b6f5d2a1c11/historico',
        usuario: makeLogado(),
      },
    );
    expect(await screen.findByText('Item não encontrado')).toBeInTheDocument();
    expect(api.itensApi.itensControllerFindById).not.toHaveBeenCalled();
  });
});
