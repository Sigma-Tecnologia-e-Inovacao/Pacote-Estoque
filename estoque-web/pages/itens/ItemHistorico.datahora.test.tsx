import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeItem, makeLogado, makeMovimentacao } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { ItemHistorico } from './ItemHistorico';

const api = vi.hoisted(() => ({
  itensApi: {
    itensControllerFindById: vi.fn(),
    itemMovimentacoesControllerListarDoItem: vi.fn(),
  },
}));
vi.mock('../../api/client', () => api);

describe('Histórico do item: data e hora', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.itensApi.itensControllerFindById.mockResolvedValue(makeItem());
    api.itensApi.itemMovimentacoesControllerListarDoItem.mockResolvedValue({
      items: [makeMovimentacao({ dataMov: new Date('2026-10-13T14:30:00') })],
      meta: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
    });
  });

  it('keeps date and time on one line and the table inside its own scroll box', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/itens/:id/historico" element={<ItemHistorico />} />
      </Routes>,
      { route: '/itens/1/historico', usuario: makeLogado() },
    );

    const dataHora = await screen.findByText('13/10/2026 14:30');
    expect(dataHora).toHaveClass('app-nowrap');
    expect(dataHora.closest('.app-tabela-rolavel')).not.toBeNull();
  });

  it('lets the person hide columns, like the item list, and remembers it', async () => {
    window.localStorage.clear();
    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route path="/itens/:id/historico" element={<ItemHistorico />} />
      </Routes>,
      { route: '/itens/1/historico', usuario: makeLogado() },
    );
    await screen.findByText('13/10/2026 14:30');
    expect(
      screen.getByRole('columnheader', { name: 'Volume' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^Colunas/ }));
    const dialogo = await screen.findByRole('dialog', {
      name: 'Escolher as colunas visíveis',
    });
    const nomes = within(dialogo)
      .getAllByRole('checkbox')
      .map(c => c.closest('label')?.textContent);
    // Data/hora and Tipo can never be hidden.
    expect(nomes).not.toContain('Data/hora');
    expect(nomes).not.toContain('Tipo');
    await user.click(within(dialogo).getByRole('checkbox', { name: 'Volume' }));

    expect(
      screen.queryByRole('columnheader', { name: 'Volume' }),
    ).not.toBeInTheDocument();
    expect(window.localStorage.getItem('estoque.colunas.historico')).toBe(
      JSON.stringify(['volume']),
    );
    window.localStorage.clear();
  });

  it('offers the export (CSV and Excel) next to the column chooser', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/itens/:id/historico" element={<ItemHistorico />} />
      </Routes>,
      { route: '/itens/1/historico', usuario: makeLogado() },
    );
    await screen.findByText('13/10/2026 14:30');

    const exportar = screen.getByRole('button', { name: /Exportar/ });
    expect(exportar).toBeEnabled();
    expect(exportar.closest('.app-table-tools')).toContainElement(
      screen.getByRole('button', { name: /^Colunas/ }),
    );

    await userEvent.setup().click(exportar);
    expect(
      await screen.findByRole('menuitem', { name: /^CSV/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('menuitem', { name: /^Excel/ }),
    ).toBeInTheDocument();
  });
});
