import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeItem, makeMovimentacao } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { ItemHistorico } from './ItemHistorico';

const api = vi.hoisted(() => ({
  itensApi: {
    itensControllerFindById: vi.fn(),
    itemMovimentacoesControllerListarDoItem: vi.fn(),
  },
}));
vi.mock('../../api/client', () => api);

const OBSERVACAO =
  'Conferido no recebimento: a caixa chegou com a lacre rompido e duas peças trocadas.';

describe('Histórico do item: coluna Observação', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.itensApi.itensControllerFindById.mockResolvedValue(makeItem());
    api.itensApi.itemMovimentacoesControllerListarDoItem.mockResolvedValue({
      items: [
        makeMovimentacao({ id: 1, observacao: OBSERVACAO }),
        makeMovimentacao({ id: 2, observacao: null }),
      ],
      meta: { page: 1, pageSize: 20, totalItems: 2, totalPages: 1 },
    });
    renderWithProviders(
      <Routes>
        <Route path="/itens/:id/historico" element={<ItemHistorico />} />
      </Routes>,
      { route: '/itens/1/historico' },
    );
  });

  it('comes right after Volume, before Projeto, so it is on screen without scrolling sideways', async () => {
    const tabela = await screen.findByRole('table');
    const cabecalhos = within(tabela)
      .getAllByRole('columnheader')
      .map(c => c.textContent?.trim());

    const volume = cabecalhos.indexOf('Volume');
    expect(volume).toBeGreaterThanOrEqual(0);
    expect(cabecalhos[volume + 1]).toBe('Observação');
    expect(cabecalhos.indexOf('Projeto')).toBeGreaterThan(volume + 1);
    // It is no longer the last column.
    expect(cabecalhos.at(-1)).not.toBe('Observação');
  });

  it('the cell shows only a "ver" button, never the text itself (F-04)', async () => {
    await screen.findByRole('button', { name: 'Ver a observação completa' });

    expect(screen.queryByText(OBSERVACAO)).toBeNull();
    expect(screen.queryByTitle(OBSERVACAO)).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Ver a observação completa' }),
    ).toHaveTextContent('ver');
  });

  it('the whole text only appears in the popup, and goes away when it closes', async () => {
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: 'Ver a observação completa' }),
    );

    const janela = await screen.findByRole('dialog', {
      name: 'Observação completa',
    });
    expect(within(janela).getByText(OBSERVACAO)).toBeVisible();

    await user.keyboard('{Escape}');
    expect(screen.queryByText(OBSERVACAO)).toBeNull();
  });

  it('keeps the dash for a movement without observation', async () => {
    await screen.findByRole('button', { name: 'Ver a observação completa' });
    const linhas = screen.getAllByRole('row').slice(1);
    const semObs = linhas[1];

    expect(within(semObs).queryByTitle(OBSERVACAO)).toBeNull();
    expect(within(semObs).getAllByText('—').length).toBeGreaterThan(0);
  });

  it('has a "ver" button only where there is an observation', async () => {
    await screen.findByRole('button', { name: 'Ver a observação completa' });
    const linhas = screen.getAllByRole('row').slice(1);

    expect(
      within(linhas[0]).getByRole('button', {
        name: 'Ver a observação completa',
      }),
    ).toBeInTheDocument();
    expect(
      within(linhas[1]).queryByRole('button', {
        name: 'Ver a observação completa',
      }),
    ).toBeNull();
  });

  it('"ver" opens the whole text; Esc closes it and the focus goes back to the button', async () => {
    const user = userEvent.setup();
    await screen.findByRole('button', { name: 'Ver a observação completa' });
    const ver = screen.getByRole('button', {
      name: 'Ver a observação completa',
    });

    await user.click(ver);
    const janela = await screen.findByRole('dialog', {
      name: 'Observação completa',
    });
    expect(within(janela).getByText(OBSERVACAO)).toBeInTheDocument();

    await user.keyboard('{Escape}');

    expect(
      screen.queryByRole('dialog', { name: 'Observação completa' }),
    ).toBeNull();
    expect(ver).toHaveFocus();
  });

  it('a click outside closes it', async () => {
    const user = userEvent.setup();
    await screen.findByRole('button', { name: 'Ver a observação completa' });
    await user.click(
      screen.getByRole('button', { name: 'Ver a observação completa' }),
    );
    await screen.findByRole('dialog', { name: 'Observação completa' });

    await user.click(document.body);

    expect(
      screen.queryByRole('dialog', { name: 'Observação completa' }),
    ).toBeNull();
  });
});

describe('Histórico do item: texto da observação', () => {
  it('keeps the line breaks and never interprets HTML', async () => {
    vi.resetAllMocks();
    const texto =
      'linha 1\nlinha 2 <b>negrito?</b> <img src=x onerror=alert(1)>';
    api.itensApi.itensControllerFindById.mockResolvedValue(makeItem());
    api.itensApi.itemMovimentacoesControllerListarDoItem.mockResolvedValue({
      items: [makeMovimentacao({ id: 1, observacao: texto })],
      meta: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
    });
    renderWithProviders(
      <Routes>
        <Route path="/itens/:id/historico" element={<ItemHistorico />} />
      </Routes>,
      { route: '/itens/1/historico' },
    );
    await userEvent.setup().click(
      await screen.findByRole('button', {
        name: 'Ver a observação completa',
      }),
    );

    const janela = await screen.findByRole('dialog', {
      name: 'Observação completa',
    });
    const paragrafo = janela.querySelector('p') as HTMLElement;
    expect(paragrafo.textContent).toBe(texto);
    expect(paragrafo.textContent).toContain('\n');
    expect(paragrafo.querySelector('b, img')).toBeNull();
  });
});
